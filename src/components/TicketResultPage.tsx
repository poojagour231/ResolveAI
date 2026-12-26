import { FormEvent, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  BookOpen,
  Check,
  CheckCircle2,
  ChevronDown,
  ClipboardCopy,
  FileText,
  HelpCircle,
  Loader2,
  MessageSquare,
  Paperclip,
  Plus,
  RefreshCw,
  ShieldAlert,
  Sparkles,
  UserCheck,
} from 'lucide-react';
import {
  ActivityEntry,
  ComplaintRecord,
  ESCALATION_STATUSES,
  EscalationStatus,
  InternalNote,
  KnowledgeDoc,
  TICKET_STATUSES,
  TicketStatus,
  URGENCY_LEVELS,
  UrgencyLevel,
  WorkspaceSettings,
} from '../types';
import { ApiError, api } from '../api/client';
import { evaluateSla } from '../utils/sla';
import {
  ClassificationBadge,
  EscalationBadge,
  SentimentLabel,
  SlaPill,
  StatusBadge,
  UrgencyBadge,
  formatShortDateTime,
} from './StatusVisuals';
import { ConfirmModal, ReasonModal, useToast } from './ui/Primitives';
import { InfoTip } from './ui/InfoTip';
import {
  ESCALATION_STATUS_DESCRIPTIONS,
  analyzeDuplicateRelationships,
  getClearedEscalationInfo,
  getEscalationStatusLabel,
  getOriginalEscalationReason,
} from '../utils/escalation';

interface TicketResultPageProps {
  ticketId: string;
  complaints: ComplaintRecord[];
  activities: ActivityEntry[];
  notes: InternalNote[];
  knowledgeBase: KnowledgeDoc[];
  settings: WorkspaceSettings;
  currentActor: string;
  justAnalyzed?: boolean;
  onDismissBanner?: () => void;
  onTicketUpdated: (payload: {
    complaint: ComplaintRecord;
    activities: ActivityEntry[];
    notes: InternalNote[];
  }) => void;
  onBackToTickets: () => void;
  onNewAnalysis: () => void;
  onOpenInInbox: (ticketId: string) => void;
  onOpenTicket: (ticketId: string) => void;
}

const STEP_STORAGE_PREFIX = 'resolveai-step-checks-';

function loadCheckedSteps(ticketId: string): number[] {
  try {
    const raw = window.localStorage.getItem(`${STEP_STORAGE_PREFIX}${ticketId}`);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((n): n is number => typeof n === 'number') : [];
  } catch {
    return [];
  }
}

function saveCheckedSteps(ticketId: string, steps: number[]): void {
  try {
    window.localStorage.setItem(`${STEP_STORAGE_PREFIX}${ticketId}`, JSON.stringify(steps));
  } catch {
    // ignore storage errors
  }
}

const SELECT_CLS =
  'w-full min-w-0 rounded-lg border border-[#E5E7EB] dark:border-[#2E2E32] bg-[#F9FAFB] dark:bg-[#141416] px-3 py-2 text-[13px] text-[#252525] dark:text-[#F5F5F5] focus:outline-none focus:bg-white dark:focus:bg-[#141416] focus:border-[#F07878] focus:ring-2 focus:ring-[#F07878]/15 transition-colors';

const TEXTAREA_CLS =
  'w-full rounded-lg border border-[#E5E7EB] dark:border-[#2E2E32] bg-[#F9FAFB] dark:bg-[#141416] px-3.5 py-2.5 text-[13px] text-[#252525] dark:text-[#F5F5F5] placeholder:text-[#9CA3AF] dark:placeholder:text-[#66666B] focus:outline-none focus:bg-white dark:focus:bg-[#141416] focus:border-[#F07878] focus:ring-2 focus:ring-[#F07878]/15 transition-colors leading-relaxed';

export function TicketResultPage({
  ticketId,
  complaints,
  activities,
  notes,
  knowledgeBase,
  settings,
  currentActor,
  justAnalyzed = false,
  onDismissBanner,
  onTicketUpdated,
  onBackToTickets,
  onNewAnalysis,
  onOpenInInbox,
  onOpenTicket,
}: TicketResultPageProps) {
  const { pushToast } = useToast();

  const cachedTicket = useMemo(
    () => complaints.find((c) => c.id === ticketId) ?? null,
    [complaints, ticketId]
  );

  const [fetchedTicket, setFetchedTicket] = useState<ComplaintRecord | null>(null);
  const [fetchedActivities, setFetchedActivities] = useState<ActivityEntry[]>([]);
  const [fetchedNotes, setFetchedNotes] = useState<InternalNote[]>([]);
  const [loading, setLoading] = useState(!cachedTicket);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [notFound, setNotFound] = useState(false);

  const [saving, setSaving] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);

  const [draftReply, setDraftReply] = useState('');
  const [copilotLoading, setCopilotLoading] = useState(false);
  const [translateLang, setTranslateLang] = useState('Spanish');
  const [copiedDraft, setCopiedDraft] = useState(false);

  const [checkedSteps, setCheckedSteps] = useState<number[]>([]);
  const [verifyFeedback, setVerifyFeedback] = useState('');
  const [verifying, setVerifying] = useState(false);

  const [noteInput, setNoteInput] = useState('');
  const [noteSubmitting, setNoteSubmitting] = useState(false);

  const [expandedKbId, setExpandedKbId] = useState<string | null>(null);
  const [resolveConfirmOpen, setResolveConfirmOpen] = useState(false);
  const [escalateModalOpen, setEscalateModalOpen] = useState(false);
  const [clearEscalateModalOpen, setClearEscalateModalOpen] = useState(false);

  const [similarityLoadingId, setSimilarityLoadingId] = useState<string | null>(null);
  const [similarityExplanations, setSimilarityExplanations] = useState<Record<string, string>>({});

  const ticket = fetchedTicket ?? cachedTicket;

  const ticketActivities = useMemo(() => {
    const source = fetchedActivities.length > 0 ? fetchedActivities : activities.filter((a) => a.ticketId === ticketId);
    return [...source].sort(
      (a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime()
    );
  }, [fetchedActivities, activities, ticketId]);

  const ticketNotes = useMemo(() => {
    const source = fetchedNotes.length > 0 ? fetchedNotes : notes.filter((n) => n.ticketId === ticketId);
    return [...source].sort(
      (a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime()
    );
  }, [fetchedNotes, notes, ticketId]);

  const fetchTicketFromServer = async (showSpinner = true) => {
    if (showSpinner) setLoading(true);
    setLoadError(null);
    setNotFound(false);
    try {
      const res = await api.getComplaintDetails(ticketId);
      setFetchedTicket(res.complaint);
      setFetchedActivities(res.activities);
      setFetchedNotes(res.notes);
    } catch (err) {
      if (err instanceof ApiError && err.status === 404) {
        setNotFound(true);
      } else {
        setLoadError(
          err instanceof ApiError ? err.message : 'Unable to load complaint details from server.'
        );
      }
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    setFetchedTicket(null);
    setFetchedActivities([]);
    setFetchedNotes([]);
    setActionError(null);
    setVerifyFeedback('');
    setExpandedKbId(null);
    setCheckedSteps(loadCheckedSteps(ticketId));
    void fetchTicketFromServer(!complaints.some((c) => c.id === ticketId));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ticketId]);

  useEffect(() => {
    if (ticket) {
      setDraftReply(ticket.customerReplyDraft);
    }
  }, [ticket?.id, ticket?.customerReplyDraft]);

  const relevantKbDocs = useMemo(() => {
    if (!ticket) return [];
    const citedIds = new Set(ticket.resolutionPlan.citedKnowledgeIds ?? []);
    const citedTitles = new Set(
      (ticket.resolutionPlan.citedKnowledgeTitles ?? []).map((t) => t.toLowerCase())
    );
    const direct = knowledgeBase.filter(
      (doc) => citedIds.has(doc.id) || citedTitles.has(doc.title.toLowerCase())
    );
    if (direct.length > 0) return direct;
    // Fallback: match by category keyword so users still see helpful guides
    const catLower = ticket.category.toLowerCase();
    return knowledgeBase
      .filter(
        (doc) =>
          doc.category.toLowerCase().includes(catLower) ||
          doc.tags.some((tag) => tag.toLowerCase().includes(catLower))
      )
      .slice(0, 3);
  }, [ticket, knowledgeBase]);

  const toggleStep = (stepNumber: number) => {
    setCheckedSteps((prev) => {
      const next = prev.includes(stepNumber)
        ? prev.filter((n) => n !== stepNumber)
        : [...prev, stepNumber];
      saveCheckedSteps(ticketId, next);
      return next;
    });
  };

  const applyUpdatedPayload = (payload: {
    complaint: ComplaintRecord;
    activities: ActivityEntry[];
    notes: InternalNote[];
  }) => {
    setFetchedTicket(payload.complaint);
    setFetchedActivities(payload.activities);
    setFetchedNotes(payload.notes);
    onTicketUpdated(payload);
  };

  const handlePatch = async (
    payload: Parameters<typeof api.updateComplaint>[1],
    successTitle?: string
  ) => {
    if (!ticket) return;
    setSaving(true);
    setActionError(null);
    try {
      const res = await api.updateComplaint(ticket.id, payload);
      applyUpdatedPayload(res);
      if (successTitle) {
        pushToast({ type: 'success', title: successTitle });
      }
    } catch (err) {
      const message = err instanceof ApiError ? err.message : 'Unable to update ticket.';
      setActionError(message);
      pushToast({ type: 'error', title: 'Update failed', message });
    } finally {
      setSaving(false);
    }
  };

  const handleStatusChangeRequest = (nextStatus: TicketStatus) => {
    if (!ticket || nextStatus === ticket.status) return;
    if (nextStatus === 'Resolved') {
      setResolveConfirmOpen(true);
      return;
    }
    void handlePatch({ status: nextStatus, actor: currentActor }, `Status updated to ${nextStatus}`);
  };

  const handleConfirmResolve = async () => {
    setResolveConfirmOpen(false);
    await handlePatch(
      { status: 'Resolved', actor: currentActor },
      'Complaint marked as resolved'
    );
  };

  const handleEscalateConfirm = async (reason: string) => {
    setEscalateModalOpen(false);
    await handlePatch(
      {
        escalationStatus: 'Escalated',
        escalationRequired: true,
        escalationReason: reason,
        actor: currentActor,
      },
      'Ticket escalated for senior review'
    );
  };

  const handleClearEscalationConfirm = async (reason: string) => {
    setClearEscalateModalOpen(false);
    await handlePatch(
      {
        escalationStatus: 'Resolved',
        escalationRequired: true,
        escalationReason: reason,
        actor: currentActor,
      },
      'Escalation cleared (ticket status unchanged)'
    );
  };

  const handleVerifyResolution = async (
    outcome: 'Resolved' | 'Partially Resolved' | 'Unresolved'
  ) => {
    if (!ticket) return;
    setVerifying(true);
    setActionError(null);
    try {
      const res = await api.verifyResolution(ticket.id, {
        outcome,
        customerFeedback: verifyFeedback.trim() || undefined,
        actor: currentActor,
      });
      setVerifyFeedback('');
      applyUpdatedPayload(res);
      pushToast({
        type: 'success',
        title: outcome === 'Resolved' ? 'Resolution confirmed' : 'Follow-up recorded',
        message:
          outcome === 'Resolved'
            ? `${ticket.id} is now marked Resolved.`
            : `Updated verification outcome to ${outcome}.`,
      });
    } catch (err) {
      const message = err instanceof ApiError ? err.message : 'Unable to record outcome.';
      setActionError(message);
      pushToast({ type: 'error', title: 'Verification failed', message });
    } finally {
      setVerifying(false);
    }
  };

  const handleGenerateHandoff = async () => {
    if (!ticket) return;
    setSaving(true);
    setActionError(null);
    try {
      const res = await api.generateHandoffReport(ticket.id, currentActor);
      applyUpdatedPayload(res);
      pushToast({ type: 'success', title: 'Handoff summary updated' });
    } catch (err) {
      const message = err instanceof ApiError ? err.message : 'Unable to build handoff summary.';
      setActionError(message);
    } finally {
      setSaving(false);
    }
  };

  const handleCopilot = async (
    mode: 'professional' | 'empathetic' | 'shorter' | 'simplify' | 'translate'
  ) => {
    if (!ticket) return;
    setCopilotLoading(true);
    setActionError(null);
    try {
      const res = await api.generateCopilotReply({
        ticketId: ticket.id,
        mode,
        targetLanguage: mode === 'translate' ? translateLang : undefined,
        currentDraft: draftReply,
      });
      setDraftReply(res.draft);
      pushToast({ type: 'info', title: 'Reply updated', message: 'Review before sending or copying.' });
    } catch (err) {
      const message = err instanceof ApiError ? err.message : 'Unable to refine customer response.';
      setActionError(message);
    } finally {
      setCopilotLoading(false);
    }
  };

  const handleAddNote = async (e: FormEvent) => {
    e.preventDefault();
    if (!ticket || !noteInput.trim()) return;
    setNoteSubmitting(true);
    setActionError(null);
    try {
      const res = await api.addInternalNote(ticket.id, {
        content: noteInput.trim(),
        author: currentActor,
      });
      setNoteInput('');
      applyUpdatedPayload({
        complaint: ticket,
        activities: res.activities,
        notes: res.notes,
      });
      pushToast({ type: 'success', title: 'Internal note added' });
    } catch (err) {
      const message = err instanceof ApiError ? err.message : 'Unable to save note.';
      setActionError(message);
    } finally {
      setNoteSubmitting(false);
    }
  };

  const handleExplainSimilarity = async (candidateId: string) => {
    if (!ticket) return;
    setSimilarityLoadingId(candidateId);
    try {
      const res = await api.explainSimilarity(ticket.id, candidateId);
      setSimilarityExplanations((prev) => ({
        ...prev,
        [`${ticket.id}:${candidateId}`]: res.explanation,
      }));
    } catch (err) {
      setActionError(err instanceof ApiError ? err.message : 'Unable to compare tickets.');
    } finally {
      setSimilarityLoadingId(null);
    }
  };

  if (loading && !ticket) {
    return (
      <div className="p-4 sm:p-6 max-w-[1440px] mx-auto space-y-5">
        <div className="h-8 w-56 rounded-md bg-[#E5E7EB] dark:bg-[#242427] animate-pulse" />
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-5">
          <div className="xl:col-span-8 space-y-4">
            <div className="h-44 rounded-xl bg-white dark:bg-[#171717] border border-[#E5E7EB] dark:border-[#29292B] animate-pulse" />
            <div className="h-56 rounded-xl bg-white dark:bg-[#171717] border border-[#E5E7EB] dark:border-[#29292B] animate-pulse" />
            <div className="h-64 rounded-xl bg-white dark:bg-[#171717] border border-[#E5E7EB] dark:border-[#29292B] animate-pulse" />
          </div>
          <div className="xl:col-span-4 h-96 rounded-xl bg-white dark:bg-[#171717] border border-[#E5E7EB] dark:border-[#29292B] animate-pulse" />
        </div>
      </div>
    );
  }

  if (notFound || (!ticket && !loading && !loadError)) {
    return (
      <div className="p-6 max-w-2xl mx-auto">
        <div className="surface-card rounded-xl p-10 text-center space-y-4">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-xl bg-[#F07878]/10 text-[#C4454F]">
            <AlertTriangle className="w-6 h-6" />
          </div>
          <h1 className="font-display text-xl font-bold text-[#252525] dark:text-[#F5F5F5]">
            Complaint ticket not found
          </h1>
          <p className="text-[13px] text-neutral-600 dark:text-neutral-400">
            We could not find ticket <span className="font-mono font-semibold">{ticketId}</span>.
            It may have been removed or the link may be incomplete.
          </p>
          <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
            <button
              type="button"
              onClick={onBackToTickets}
              className="px-4 py-2 rounded-lg border border-[#E5E7EB] dark:border-[#323236] bg-white dark:bg-[#1E1E20] text-[13px] font-medium text-[#252525] dark:text-[#F5F5F5] hover:bg-[#F4F4F5] dark:hover:bg-[#262629] inline-flex items-center gap-1.5 cursor-pointer"
            >
              <ArrowLeft className="w-4 h-4" />
              Back to All Support Tickets
            </button>
            <button
              type="button"
              onClick={onNewAnalysis}
              className="px-4 py-2 rounded-lg bg-[#E85D68] hover:bg-[#D94C58] text-white text-[13px] font-semibold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              Start New Analysis
            </button>
          </div>
        </div>
      </div>
    );
  }

  if (loadError && !ticket) {
    return (
      <div className="p-6 max-w-2xl mx-auto">
        <div className="surface-card rounded-xl p-10 text-center space-y-4">
          <AlertTriangle className="w-7 h-7 text-[#C4454F] mx-auto" />
          <h1 className="font-display text-xl font-bold text-[#252525] dark:text-[#F5F5F5]">
            Unable to load ticket
          </h1>
          <p className="text-[13px] text-neutral-600 dark:text-neutral-400">{loadError}</p>
          <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
            <button
              type="button"
              onClick={() => void fetchTicketFromServer(true)}
              className="px-4 py-2 rounded-lg bg-[#E85D68] hover:bg-[#D94C58] text-white text-[13px] font-semibold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <RefreshCw className="w-4 h-4" />
              Retry
            </button>
            <button
              type="button"
              onClick={onBackToTickets}
              className="px-4 py-2 rounded-lg border border-[#E5E7EB] dark:border-[#323236] bg-white dark:bg-[#1E1E20] text-[13px] font-medium text-[#252525] dark:text-[#F5F5F5] cursor-pointer"
            >
              All Support Tickets
            </button>
          </div>
        </div>
      </div>
    );
  }

  if (!ticket) return null;

  const sla = evaluateSla(ticket, settings.slaPoliciesMinutes);
  const totalSteps = ticket.resolutionPlan.troubleshootingSteps.length;
  const completedStepCount = ticket.resolutionPlan.troubleshootingSteps.filter((st) =>
    checkedSteps.includes(st.stepNumber)
  ).length;
  const hasEvidence = Boolean(ticket.customer.attachmentRef?.trim());
  const verificationMissingCount =
    ticket.diagnosis.missingInformation.length + ticket.diagnosis.contradictions.length;

  return (
    <div className="p-4 sm:p-6 max-w-[1460px] mx-auto space-y-5 animate-fade-up">
      {/* Top Action Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={onBackToTickets}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[#E5E7EB] dark:border-[#323236] bg-white dark:bg-[#171717] hover:bg-[#F4F4F5] dark:hover:bg-[#242427] text-xs font-medium text-[#252525] dark:text-[#F5F5F5] transition-colors cursor-pointer whitespace-nowrap"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            All Support Tickets
          </button>
          <span className="text-neutral-300 dark:text-neutral-600" aria-hidden="true">
            /
          </span>
          <span className="font-mono text-xs font-semibold text-[#C4454F]">{ticket.id}</span>
          {ticket.isDemo && (
            <span className="text-xs text-neutral-500 dark:text-neutral-400">· Demo Sample</span>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => void fetchTicketFromServer(false)}
            disabled={loading}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[#E5E7EB] dark:border-[#323236] bg-white dark:bg-[#171717] hover:bg-[#F4F4F5] dark:hover:bg-[#242427] text-xs font-medium text-[#252525] dark:text-[#F5F5F5] transition-colors cursor-pointer whitespace-nowrap"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            Refresh
          </button>
          <button
            type="button"
            onClick={() => onOpenInInbox(ticket.id)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[#E5E7EB] dark:border-[#323236] bg-white dark:bg-[#171717] hover:bg-[#F4F4F5] dark:hover:bg-[#242427] text-xs font-medium text-[#252525] dark:text-[#F5F5F5] transition-colors cursor-pointer whitespace-nowrap"
          >
            <MessageSquare className="w-3.5 h-3.5" />
            Open in Conversations
          </button>
          <button
            type="button"
            onClick={onNewAnalysis}
            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-[#E85D68] hover:bg-[#D94C58] text-white text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap"
          >
            <Plus className="w-3.5 h-3.5" />
            New AI Analysis
          </button>
        </div>
      </div>

      {/* Fresh Analysis Confirmation Banner */}
      {justAnalyzed && (
        <div
          role="status"
          className="rounded-xl border border-[#15803D]/30 bg-[#15803D]/[0.07] dark:bg-[#15803D]/15 px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-[13px]"
        >
          <div className="flex items-start gap-2.5 text-[#14532D] dark:text-[#86EFAC]">
            <CheckCircle2 className="w-4.5 h-4.5 shrink-0 mt-0.5 text-[#15803D] dark:text-[#4ADE80]" />
            <div>
              <span className="font-semibold">AI analysis complete and saved as {ticket.id}.</span>{' '}
              Review the complaint summary, suggested solution, and next actions below. This page
              stays available even if you refresh.
            </div>
          </div>
          {onDismissBanner && (
            <button
              type="button"
              onClick={onDismissBanner}
              className="text-xs font-medium text-[#15803D] dark:text-[#4ADE80] hover:underline cursor-pointer whitespace-nowrap"
            >
              Dismiss
            </button>
          )}
        </div>
      )}

      {actionError && (
        <div
          role="alert"
          className="rounded-lg border border-[#F07878]/35 bg-[#F07878]/[0.06] px-4 py-2.5 text-xs text-[#C4454F]"
        >
          {actionError}
        </div>
      )}

      {/* Main Two-Column Result Layout */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
        {/* Primary Reading Column (Sections A–H) */}
        <div className="xl:col-span-8 space-y-5 min-w-0">
          {/* A. Complaint Summary */}
          <section className="surface-card rounded-xl p-5 sm:p-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[#6B7280] dark:text-neutral-400">
              <span className="font-medium text-[#C4454F]">Complaint Summary</span>
              <span className="font-mono tabular-nums">
                Ticket {ticket.id} · Submitted {formatShortDateTime(ticket.createdAt)}
              </span>
            </div>

            <h1 className="font-display text-[22px] sm:text-[26px] font-bold tracking-[-0.025em] text-[#252525] dark:text-[#F5F5F5] leading-snug">
              {ticket.title}
            </h1>

            <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-[12.5px] text-neutral-600 dark:text-neutral-400 pb-4 border-b border-[#E5E7EB] dark:border-[#29292B]">
              <span>
                Customer:{' '}
                <strong className="font-semibold text-[#252525] dark:text-[#F5F5F5]">
                  {ticket.customer.name}
                </strong>
                {ticket.customer.email ? ` (${ticket.customer.email})` : ''}
              </span>
              <span aria-hidden="true">·</span>
              <span>Channel: {ticket.channel}</span>
              {ticket.customer.orderId && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="font-mono">Order #{ticket.customer.orderId}</span>
                </>
              )}
              <span aria-hidden="true">·</span>
              <SentimentLabel sentiment={ticket.sentiment} />
            </div>

            <div className="space-y-1.5">
              <div className="text-xs font-semibold text-[#252525] dark:text-[#F5F5F5]">
                Exact complaint submitted
              </div>
              <p className="text-[13.5px] text-[#374151] dark:text-neutral-200 whitespace-pre-wrap leading-relaxed bg-[#F9FAFB] dark:bg-[#1E1E20] rounded-lg p-4">
                {ticket.description}
              </p>
            </div>
          </section>

          {/* C. Classification Snapshot (shown early so managers scan status immediately) */}
          <section className="surface-card rounded-xl p-5 sm:p-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="font-display text-base font-bold text-[#252525] dark:text-[#F5F5F5]">
                Classification &amp; Status
              </h2>
              <ClassificationBadge classification={ticket.resolutionPlan.solutionClassification} />
            </div>

            <dl className="grid grid-cols-2 sm:grid-cols-4 gap-4 pt-1 text-xs">
              <div>
                <dt className="text-[#6B7280] dark:text-neutral-400">Category</dt>
                <dd className="mt-1 text-[13.5px] font-semibold text-[#252525] dark:text-[#F5F5F5]">
                  {ticket.category}
                </dd>
              </div>
              <div>
                <dt className="text-[#6B7280] dark:text-neutral-400 inline-flex items-center gap-1">
                  Priority / Urgency
                  <InfoTip text="How quickly the team should handle this complaint based on customer impact, payment or security risk, and policy rules." />
                </dt>
                <dd className="mt-1 text-[13.5px]">
                  <UrgencyBadge urgency={ticket.finalUrgency} />
                </dd>
              </div>
              <div>
                <dt className="text-[#6B7280] dark:text-neutral-400">Ticket Status</dt>
                <dd className="mt-1 text-[13.5px]">
                  <StatusBadge status={ticket.status} />
                  {ticket.escalationStatus !== 'None' && (
                    <span className="ml-2">
                      <EscalationBadge status={ticket.escalationStatus} />
                    </span>
                  )}
                </dd>
              </div>
              <div>
                <dt className="text-[#6B7280] dark:text-neutral-400 inline-flex items-center gap-1">
                  Target Time (SLA)
                  <InfoTip text="SLA (Service Level Agreement) is the expected time to resolve this complaint based on its priority level." />
                </dt>
                <dd className="mt-1 text-[13.5px]">
                  <SlaPill sla={sla} />
                </dd>
              </div>
            </dl>

            <div className="pt-3 border-t border-[#E5E7EB] dark:border-[#29292B] text-xs text-neutral-600 dark:text-neutral-400">
              <strong className="text-[#252525] dark:text-[#F5F5F5]">Why this priority:</strong>{' '}
              {ticket.priorityReason}
            </div>
          </section>

          {/* B. Problem Identification */}
          <section className="surface-card rounded-xl p-5 sm:p-6 space-y-4">
            <h2 className="font-display text-base font-bold text-[#252525] dark:text-[#F5F5F5]">
              Problem Identification
            </h2>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-5 text-[13px]">
              <div className="space-y-1.5">
                <div className="text-xs font-semibold text-[#6B7280] dark:text-neutral-400">
                  What problem did the customer report?
                </div>
                <p className="text-[#252525] dark:text-neutral-200 leading-relaxed">
                  {ticket.diagnosis.problemStatement || ticket.summary}
                </p>
              </div>
              <div className="space-y-1.5">
                <div className="text-xs font-semibold text-[#6B7280] dark:text-neutral-400">
                  What actually happened &amp; what they need
                </div>
                <p className="text-[#252525] dark:text-neutral-200 leading-relaxed">
                  {ticket.diagnosis.affectedFunctionality}
                  {ticket.diagnosis.customerIntent
                    ? ` Customer goal: ${ticket.diagnosis.customerIntent}`
                    : ''}
                </p>
              </div>
            </div>
            {ticket.keyIssues.length > 0 && (
              <div className="pt-3 border-t border-[#E5E7EB] dark:border-[#29292B] text-xs text-neutral-600 dark:text-neutral-400">
                <strong className="text-[#252525] dark:text-[#F5F5F5]">Key points:</strong>{' '}
                {ticket.keyIssues.join(' · ')}
              </div>
            )}
          </section>

          {/* D. Evidence Analysis */}
          <section className="surface-card rounded-xl p-5 sm:p-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="font-display text-base font-bold text-[#252525] dark:text-[#F5F5F5]">
                Evidence Analysis
              </h2>
              <span
                className={`text-xs font-medium ${
                  verificationMissingCount > 0
                    ? 'text-[#B45309] dark:text-[#FBBF24]'
                    : 'text-[#15803D] dark:text-[#4ADE80]'
                }`}
              >
                {verificationMissingCount > 0
                  ? 'Needs verification details'
                  : 'Key details provided'}
              </span>
            </div>

            <div className="rounded-lg bg-[#F9FAFB] dark:bg-[#1E1E20] px-4 py-3 flex flex-wrap items-center justify-between gap-2 text-[13px]">
              <div className="flex items-center gap-2 text-[#252525] dark:text-[#F5F5F5]">
                <Paperclip className="w-4 h-4 text-[#C4454F] shrink-0" />
                {hasEvidence ? (
                  <span>
                    Attached evidence reference:{' '}
                    <span className="font-mono font-medium">{ticket.customer.attachmentRef}</span>
                  </span>
                ) : (
                  <span className="text-neutral-500 dark:text-neutral-400">
                    No file or screenshot reference was attached with this complaint.
                  </span>
                )}
              </div>
              <span className="text-[11.5px] text-neutral-500 dark:text-neutral-400">
                {hasEvidence ? 'Reference recorded (manual review required)' : 'Optional'}
              </span>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-5 text-[13px]">
              <div className="space-y-2">
                <div className="text-xs font-semibold text-[#15803D] dark:text-[#4ADE80]">
                  Confirmed from the complaint
                </div>
                {ticket.diagnosis.confirmedFacts.length === 0 ? (
                  <p className="text-xs text-neutral-500">No confirmed facts listed.</p>
                ) : (
                  <ul className="list-disc pl-4 space-y-1.5 text-[#374151] dark:text-neutral-300 leading-relaxed">
                    {ticket.diagnosis.confirmedFacts.map((fact, idx) => (
                      <li key={idx}>{fact}</li>
                    ))}
                  </ul>
                )}
                {ticket.diagnosis.supportingEvidence.length > 0 && (
                  <div className="pt-2">
                    <div className="text-xs font-semibold text-[#252525] dark:text-[#F5F5F5] mb-1">
                      Evidence observations
                    </div>
                    <ul className="list-disc pl-4 space-y-1 text-neutral-600 dark:text-neutral-400 leading-relaxed">
                      {ticket.diagnosis.supportingEvidence.map((item, idx) => (
                        <li key={idx}>{item}</li>
                      ))}
                    </ul>
                  </div>
                )}
              </div>

              <div className="space-y-2">
                <div className="text-xs font-semibold text-[#B45309] dark:text-[#FBBF24]">
                  Unverified or missing information
                </div>
                {ticket.diagnosis.missingInformation.length === 0 ? (
                  <p className="text-xs text-neutral-500">
                    No missing verification details were flagged.
                  </p>
                ) : (
                  <ul className="list-disc pl-4 space-y-1.5 text-[#374151] dark:text-neutral-300 leading-relaxed">
                    {ticket.diagnosis.missingInformation.map((item, idx) => (
                      <li key={idx}>{item}</li>
                    ))}
                  </ul>
                )}

                {ticket.diagnosis.contradictions.length > 0 && (
                  <div className="pt-2">
                    <div className="text-xs font-semibold text-[#C4454F] mb-1">
                      Conflicts to double-check
                    </div>
                    <ul className="list-disc pl-4 space-y-1 text-neutral-600 dark:text-neutral-400">
                      {ticket.diagnosis.contradictions.map((c, idx) => (
                        <li key={idx}>{c}</li>
                      ))}
                    </ul>
                  </div>
                )}
              </div>
            </div>
          </section>

          {/* E. Root Cause Analysis (Why the problem happened) */}
          <section className="surface-card rounded-xl p-5 sm:p-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="font-display text-base font-bold text-[#252525] dark:text-[#F5F5F5] inline-flex items-center gap-1.5">
                Why the Problem Happened
                <InfoTip text="In technical terms, this is called Root Cause Analysis — the most likely reason the issue occurred, based on what the customer reported." />
              </h2>
              <span className="text-xs font-mono tabular-nums text-neutral-500 dark:text-neutral-400 inline-flex items-center gap-1">
                AI certainty estimate: {Math.round(ticket.diagnosis.confidenceEstimate * 100)}%
                <InfoTip
                  align="right"
                  text="This is an AI estimate of how clearly the complaint points to a cause. Always verify facts before taking final action."
                />
              </span>
            </div>

            <div className="rounded-lg bg-[#F9FAFB] dark:bg-[#1E1E20] p-4 space-y-1.5 text-[13px]">
              <div className="text-xs font-semibold text-[#6B7280] dark:text-neutral-400">
                Most likely cause (needs agent confirmation)
              </div>
              <p className="text-[#252525] dark:text-neutral-200 leading-relaxed">
                {ticket.diagnosis.rootCauseHypothesis || ticket.possibleRootCause}
              </p>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-5 text-[13px]">
              <div className="space-y-1.5">
                <div className="text-xs font-semibold text-[#252525] dark:text-[#F5F5F5]">
                  Other possible causes
                </div>
                {ticket.diagnosis.possibleCauses.length === 0 ? (
                  <p className="text-xs text-neutral-500">None listed.</p>
                ) : (
                  <ul className="list-disc pl-4 space-y-1 text-neutral-600 dark:text-neutral-400 leading-relaxed">
                    {ticket.diagnosis.possibleCauses.map((cause, idx) => (
                      <li key={idx}>{cause}</li>
                    ))}
                  </ul>
                )}
              </div>

              <div className="space-y-1.5">
                <div className="text-xs font-semibold text-[#252525] dark:text-[#F5F5F5]">
                  Uncertainties to keep in mind
                </div>
                <p className="text-neutral-600 dark:text-neutral-400 leading-relaxed">
                  {ticket.diagnosis.confidenceLimitations ||
                    'Verify account, order, or system records before confirming final cause.'}
                </p>
                {ticket.diagnosis.diagnosticQuestions.length > 0 && (
                  <div className="pt-2">
                    <div className="text-xs font-semibold text-[#252525] dark:text-[#F5F5F5] mb-1">
                      Helpful questions to ask the customer
                    </div>
                    <ul className="list-disc pl-4 space-y-1 text-neutral-600 dark:text-neutral-400">
                      {ticket.diagnosis.diagnosticQuestions.map((q, idx) => (
                        <li key={idx}>{q}</li>
                      ))}
                    </ul>
                  </div>
                )}
              </div>
            </div>
          </section>

          {/* F. AI Resolution Recommendation (Suggested Solution) */}
          <section className="surface-card rounded-xl p-5 sm:p-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="font-display text-base font-bold text-[#252525] dark:text-[#F5F5F5] inline-flex items-center gap-1.5">
                <Sparkles className="w-4 h-4 text-[#C4454F]" />
                Suggested Solution
                <InfoTip text="Also called Resolution Recommendation — plain-language guidance on what your team should do and what to offer the customer." />
              </h2>
              {ticket.resolutionPlan.policyClarificationNeeded && (
                <span className="text-xs font-medium text-[#B45309] dark:text-[#FBBF24]">
                  Check company policy approval before promising
                </span>
              )}
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-[13px]">
              <div className="rounded-lg bg-[#FDF2F2] dark:bg-[#F07878]/10 p-4 space-y-1.5">
                <div className="text-xs font-semibold text-[#C4454F]">
                  What your support team should do
                </div>
                <p className="text-[#252525] dark:text-neutral-100 leading-relaxed">
                  {ticket.recommendedAction}
                </p>
              </div>
              <div className="rounded-lg bg-[#F9FAFB] dark:bg-[#1E1E20] p-4 space-y-1.5">
                <div className="text-xs font-semibold text-[#252525] dark:text-[#F5F5F5]">
                  What you can explain or offer the customer
                </div>
                <p className="text-[#374151] dark:text-neutral-300 leading-relaxed">
                  {ticket.resolutionPlan.customerFriendlyExplanation}
                </p>
              </div>
            </div>

            <div className="text-xs text-neutral-600 dark:text-neutral-400">
              <strong className="text-[#252525] dark:text-[#F5F5F5]">
                Why this solution is recommended:
              </strong>{' '}
              Classified as <span className="font-medium">{ticket.resolutionPlan.solutionClassification}</span>{' '}
              for <span className="font-medium">{ticket.assignedDepartment}</span>
              {ticket.resolutionPlan.citedKnowledgeTitles.length > 0
                ? `, based on your team's policy guides: ${ticket.resolutionPlan.citedKnowledgeTitles.join(', ')}.`
                : ' based on the complaint details and standard support practices.'}
            </div>

            {/* Linked Knowledge Base Guides */}
            {relevantKbDocs.length > 0 && (
              <div className="pt-3 border-t border-[#E5E7EB] dark:border-[#29292B] space-y-2">
                <div className="flex items-center gap-1.5 text-xs font-semibold text-[#252525] dark:text-[#F5F5F5]">
                  <BookOpen className="w-3.5 h-3.5 text-[#C4454F]" />
                  Relevant Knowledge Base Guides
                </div>
                <div className="divide-y divide-[#E5E7EB] dark:divide-[#29292B] rounded-lg bg-[#F9FAFB] dark:bg-[#1E1E20]">
                  {relevantKbDocs.map((doc) => {
                    const isOpen = expandedKbId === doc.id;
                    return (
                      <div key={doc.id} className="px-3.5 py-2.5 text-xs">
                        <button
                          type="button"
                          onClick={() => setExpandedKbId(isOpen ? null : doc.id)}
                          className="w-full flex items-center justify-between gap-3 text-left cursor-pointer"
                        >
                          <div className="min-w-0">
                            <span className="font-semibold text-[#252525] dark:text-[#F5F5F5]">
                              {doc.title}
                            </span>
                            <span className="ml-2 text-[11px] text-neutral-500">
                              {doc.category}
                            </span>
                          </div>
                          <ChevronDown
                            className={`w-4 h-4 text-neutral-400 shrink-0 transition-transform ${
                              isOpen ? 'rotate-180' : ''
                            }`}
                          />
                        </button>
                        {isOpen && (
                          <p className="mt-2.5 pt-2.5 border-t border-[#E5E7EB] dark:border-[#29292B] whitespace-pre-wrap text-[#374151] dark:text-neutral-300 leading-relaxed">
                            {doc.content}
                          </p>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </section>

          {/* G. Resolution Steps & Outcome Verification */}
          <section className="surface-card rounded-xl p-5 sm:p-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="font-display text-base font-bold text-[#252525] dark:text-[#F5F5F5]">
                Resolution Steps
              </h2>
              <span className="font-mono text-xs tabular-nums text-neutral-500 dark:text-neutral-400">
                {completedStepCount} of {totalSteps} steps checked
              </span>
            </div>

            <div className="space-y-2.5">
              {ticket.resolutionPlan.troubleshootingSteps.map((step) => {
                const done = checkedSteps.includes(step.stepNumber);
                return (
                  <label
                    key={step.stepNumber}
                    className={`flex items-start gap-3 rounded-lg p-3.5 text-[13px] transition-colors cursor-pointer ${
                      done
                        ? 'bg-[#15803D]/[0.06] dark:bg-[#15803D]/15'
                        : 'bg-[#F9FAFB] dark:bg-[#1E1E20] hover:bg-[#F4F4F5] dark:hover:bg-[#242427]'
                    }`}
                  >
                    <input
                      type="checkbox"
                      checked={done}
                      onChange={() => toggleStep(step.stepNumber)}
                      className="mt-1 h-4 w-4 rounded accent-[#15803D] cursor-pointer shrink-0"
                    />
                    <div className="min-w-0 space-y-1">
                      <div
                        className={`font-semibold ${
                          done
                            ? 'line-through text-neutral-500 dark:text-neutral-400'
                            : 'text-[#252525] dark:text-[#F5F5F5]'
                        }`}
                      >
                        <span className="font-mono text-[#C4454F] mr-1.5">
                          Step {step.stepNumber}.
                        </span>
                        {step.title}
                      </div>
                      <p className="text-[#374151] dark:text-neutral-300 leading-relaxed">
                        {step.instruction}
                      </p>
                      <div className="text-xs text-neutral-500 dark:text-neutral-400">
                        <strong className="text-[#252525] dark:text-neutral-200">
                          Check that:
                        </strong>{' '}
                        {step.expectedOutcome}
                      </div>
                    </div>
                  </label>
                );
              })}
            </div>

            {/* Confirm Actual Resolution */}
            <div className="pt-4 border-t border-[#E5E7EB] dark:border-[#29292B] space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <div className="flex items-center gap-2 font-semibold text-[#252525] dark:text-[#F5F5F5]">
                  <HelpCircle className="w-4 h-4 text-[#C4454F]" />
                  {ticket.resolutionPlan.verificationPrompt ||
                    'Did these steps actually solve the customer problem?'}
                </div>
                <span className="font-mono text-[11.5px] text-neutral-500">
                  Verification: {ticket.resolutionPlan.verificationStatus}
                </span>
              </div>

              <textarea
                rows={2}
                value={verifyFeedback}
                onChange={(e) => setVerifyFeedback(e.target.value)}
                placeholder="Optional note on what happened (for example: 'Refund processed and customer confirmed receipt' or 'Issue still occurs on Safari')..."
                className={TEXTAREA_CLS}
              />

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  disabled={verifying}
                  onClick={() => void handleVerifyResolution('Resolved')}
                  className="px-3.5 py-2 rounded-lg bg-[#15803D] hover:bg-[#166534] text-white text-xs font-semibold inline-flex items-center gap-1.5 disabled:opacity-50 transition-colors cursor-pointer whitespace-nowrap"
                >
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  Yes, problem resolved
                </button>
                <button
                  type="button"
                  disabled={verifying}
                  onClick={() => void handleVerifyResolution('Partially Resolved')}
                  className="px-3.5 py-2 rounded-lg border border-amber-500/40 bg-amber-500/10 text-[#B45309] dark:text-[#FBBF24] hover:bg-amber-500/15 text-xs font-medium disabled:opacity-50 transition-colors cursor-pointer whitespace-nowrap"
                >
                  Partially resolved
                </button>
                <button
                  type="button"
                  disabled={verifying}
                  onClick={() => void handleVerifyResolution('Unresolved')}
                  className="px-3.5 py-2 rounded-lg border border-[#F07878]/35 bg-[#F07878]/10 text-[#C4454F] hover:bg-[#F07878]/15 text-xs font-medium inline-flex items-center gap-1.5 disabled:opacity-50 transition-colors cursor-pointer whitespace-nowrap"
                >
                  <ShieldAlert className="w-3.5 h-3.5" />
                  Still unresolved (escalate)
                </button>
                {verifying && (
                  <span className="inline-flex items-center gap-1.5 text-xs text-neutral-500">
                    <Loader2 className="w-3.5 h-3.5 animate-spin text-[#C4454F]" />
                    Saving outcome...
                  </span>
                )}
              </div>
            </div>

            {ticket.resolutionPlan.handoffReport && (
              <div className="rounded-lg bg-[#FDF2F2] dark:bg-[#F07878]/10 p-4 space-y-2 text-xs">
                <div className="font-display font-semibold text-sm text-[#C4454F]">
                  Escalation Handoff Summary
                </div>
                <p className="text-[#374151] dark:text-neutral-200 leading-relaxed">
                  <strong>Summary:</strong> {ticket.resolutionPlan.handoffReport.aiDiagnosis}
                </p>
                <p className="text-[#374151] dark:text-neutral-200 leading-relaxed">
                  <strong>Send to team:</strong>{' '}
                  {ticket.resolutionPlan.handoffReport.recommendedDepartment} ·{' '}
                  <strong>Next step:</strong>{' '}
                  {ticket.resolutionPlan.handoffReport.recommendedNextAction}
                </p>
              </div>
            )}
          </section>

          {/* H. Customer Response */}
          <section className="surface-card rounded-xl p-5 sm:p-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="font-display text-base font-bold text-[#252525] dark:text-[#F5F5F5]">
                  Suggested Customer Response
                </h2>
                <p className="text-xs text-neutral-500 dark:text-neutral-400 mt-0.5">
                  Review and edit before sharing with the customer. Drafts stay saved here — external
                  email or SMS sending is not connected.
                </p>
              </div>
              <span
                className={`text-xs font-medium ${
                  ticket.replyDraftStatus === 'Reviewed'
                    ? 'text-[#15803D] dark:text-[#4ADE80]'
                    : 'text-[#B45309] dark:text-[#FBBF24]'
                }`}
              >
                {ticket.replyDraftStatus === 'Reviewed' ? 'Reviewed' : 'Needs review'}
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              {(
                [
                  { id: 'professional', label: 'More formal' },
                  { id: 'empathetic', label: 'Warmer tone' },
                  { id: 'shorter', label: 'Shorter' },
                  { id: 'simplify', label: 'Simpler words' },
                ] as const
              ).map((m) => (
                <button
                  key={m.id}
                  type="button"
                  disabled={copilotLoading}
                  onClick={() => void handleCopilot(m.id)}
                  className="px-3 py-1.5 rounded-lg border border-[#E5E7EB] dark:border-[#2E2E32] bg-[#F9FAFB] dark:bg-[#1E1E20] hover:border-[#F07878] hover:text-[#E85D68] text-xs font-medium text-[#252525] dark:text-[#F5F5F5] disabled:opacity-50 transition-colors cursor-pointer whitespace-nowrap"
                >
                  {m.label}
                </button>
              ))}
              <div className="flex items-center gap-1.5 sm:ml-auto">
                <select
                  value={translateLang}
                  onChange={(e) => setTranslateLang(e.target.value)}
                  aria-label="Language to translate draft into"
                  className="rounded-lg border border-[#E5E7EB] dark:border-[#2E2E32] bg-[#F9FAFB] dark:bg-[#1E1E20] px-2.5 py-1.5 text-xs text-[#252525] dark:text-[#F5F5F5] focus:outline-none focus:border-[#F07878]"
                >
                  <option value="Spanish">Spanish</option>
                  <option value="French">French</option>
                  <option value="German">German</option>
                  <option value="Japanese">Japanese</option>
                  <option value="Portuguese">Portuguese</option>
                </select>
                <button
                  type="button"
                  disabled={copilotLoading}
                  onClick={() => void handleCopilot('translate')}
                  className="px-3 py-1.5 rounded-lg border border-[#E5E7EB] dark:border-[#2E2E32] bg-[#F9FAFB] dark:bg-[#1E1E20] hover:border-[#F07878] hover:text-[#E85D68] text-xs font-medium text-[#252525] dark:text-[#F5F5F5] disabled:opacity-50 transition-colors cursor-pointer whitespace-nowrap"
                >
                  {copilotLoading ? 'Rewriting...' : 'Translate'}
                </button>
              </div>
            </div>

            <textarea
              rows={7}
              value={draftReply}
              onChange={(e) => setDraftReply(e.target.value)}
              aria-label="Suggested customer response"
              className={TEXTAREA_CLS}
            />

            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  disabled={saving}
                  onClick={() =>
                    void handlePatch(
                      { customerReplyDraft: draftReply, actor: currentActor },
                      'Reply draft saved'
                    )
                  }
                  className="px-4 py-2 rounded-lg bg-[#E85D68] hover:bg-[#D94C58] text-white text-xs font-semibold disabled:opacity-50 transition-colors cursor-pointer whitespace-nowrap"
                >
                  Save Draft
                </button>
                <button
                  type="button"
                  disabled={saving}
                  onClick={() =>
                    void handlePatch(
                      {
                        customerReplyDraft: draftReply,
                        replyDraftStatus:
                          ticket.replyDraftStatus === 'Reviewed' ? 'Unreviewed' : 'Reviewed',
                        actor: currentActor,
                      },
                      ticket.replyDraftStatus === 'Reviewed'
                        ? 'Marked as needing review'
                        : 'Draft marked as reviewed'
                    )
                  }
                  className="px-4 py-2 rounded-lg border border-[#15803D]/35 bg-[#15803D]/10 text-[#15803D] dark:text-[#4ADE80] hover:bg-[#15803D]/15 text-xs font-medium disabled:opacity-50 transition-colors cursor-pointer inline-flex items-center gap-1.5 whitespace-nowrap"
                >
                  <Check className="w-3.5 h-3.5" />
                  {ticket.replyDraftStatus === 'Reviewed' ? 'Mark Unreviewed' : 'Mark Reviewed'}
                </button>
              </div>
              <button
                type="button"
                onClick={() => {
                  void navigator.clipboard?.writeText(draftReply);
                  setCopiedDraft(true);
                  setTimeout(() => setCopiedDraft(false), 1800);
                }}
                className="px-3.5 py-2 rounded-lg border border-[#E5E7EB] dark:border-[#2E2E32] bg-white dark:bg-[#1E1E20] hover:bg-[#F4F4F5] dark:hover:bg-[#242427] text-xs font-medium text-[#252525] dark:text-[#F5F5F5] inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap"
              >
                <ClipboardCopy className="w-3.5 h-3.5" />
                {copiedDraft ? 'Copied' : 'Copy Response'}
              </button>
            </div>
          </section>
        </div>

        {/* Right Action Column (Section I: Ticket Actions + Notes + History) */}
        <aside className="xl:col-span-4 space-y-5 xl:sticky xl:top-5">
          {/* I. Ticket Actions */}
          <section className="surface-card rounded-xl p-5 space-y-4">
            <div className="flex items-center justify-between gap-2 pb-2 border-b border-[#E5E7EB] dark:border-[#29292B]">
              <h2 className="font-display text-base font-bold text-[#252525] dark:text-[#F5F5F5]">
                Ticket Actions
              </h2>
              {saving && (
                <span className="inline-flex items-center gap-1 text-xs text-[#C4454F]">
                  <Loader2 className="w-3.5 h-3.5 animate-spin" /> Saving
                </span>
              )}
            </div>

            <div className="space-y-3.5 text-xs">
              {/* Assign Agent */}
              <div className="space-y-1">
                <label className="block font-medium text-[#252525] dark:text-[#F5F5F5]">
                  Assigned Team Member
                </label>
                <select
                  value={ticket.assignedAgent}
                  onChange={(e) =>
                    void handlePatch(
                      { assignedAgent: e.target.value, actor: currentActor },
                      `Assigned to ${e.target.value}`
                    )
                  }
                  className={SELECT_CLS}
                >
                  <option value="Unassigned">Unassigned</option>
                  {settings.agents.map((ag) => (
                    <option key={ag.id} value={ag.name}>
                      {ag.name} ({ag.department})
                    </option>
                  ))}
                </select>
                {ticket.assignedAgent === 'Unassigned' &&
                  ticket.suggestedAgent !== 'Unassigned' && (
                    <button
                      type="button"
                      disabled={saving}
                      onClick={() =>
                        void handlePatch(
                          { assignedAgent: ticket.suggestedAgent, actor: currentActor },
                          `Assigned to ${ticket.suggestedAgent}`
                        )
                      }
                      className="mt-1 inline-flex items-center gap-1.5 text-xs font-medium text-[#C4454F] hover:underline cursor-pointer"
                    >
                      <UserCheck className="w-3.5 h-3.5" />
                      Assign suggested person ({ticket.suggestedAgent})
                    </button>
                  )}
              </div>

              {/* Department */}
              <div className="space-y-1">
                <label className="block font-medium text-[#252525] dark:text-[#F5F5F5]">
                  Department
                </label>
                <select
                  value={ticket.assignedDepartment}
                  onChange={(e) =>
                    void handlePatch(
                      { assignedDepartment: e.target.value, actor: currentActor },
                      `Moved to ${e.target.value}`
                    )
                  }
                  className={SELECT_CLS}
                >
                  {settings.departments.map((d) => (
                    <option key={d} value={d}>
                      {d}
                    </option>
                  ))}
                </select>
              </div>

              {/* Update Status */}
              <div className="space-y-1">
                <label className="block font-medium text-[#252525] dark:text-[#F5F5F5]">
                  Ticket Status
                </label>
                <select
                  value={ticket.status}
                  onChange={(e) => handleStatusChangeRequest(e.target.value as TicketStatus)}
                  className={SELECT_CLS}
                >
                  {TICKET_STATUSES.map((s) => (
                    <option key={s} value={s}>
                      {s}
                    </option>
                  ))}
                </select>
              </div>

              {/* Priority */}
              <div className="space-y-1">
                <label className="block font-medium text-[#252525] dark:text-[#F5F5F5]">
                  Priority Level
                </label>
                <select
                  value={ticket.finalUrgency}
                  onChange={(e) =>
                    void handlePatch(
                      {
                        finalUrgency: e.target.value as UrgencyLevel,
                        priorityChangeReason: 'Adjusted on Result Page',
                        actor: currentActor,
                      },
                      `Priority changed to ${e.target.value}`
                    )
                  }
                  className={SELECT_CLS}
                >
                  {URGENCY_LEVELS.map((u) => (
                    <option key={u} value={u}>
                      {u}
                    </option>
                  ))}
                </select>
              </div>

              {/* Escalation */}
              <div className="space-y-1">
                <label className="font-medium text-[#252525] dark:text-[#F5F5F5] inline-flex items-center gap-1">
                  Escalation Status
                  <InfoTip text={ESCALATION_STATUS_DESCRIPTIONS[ticket.escalationStatus]} />
                </label>
                <select
                  value={ticket.escalationStatus}
                  onChange={(e) => {
                    const next = e.target.value as EscalationStatus;
                    if (next === 'Escalated' && ticket.escalationStatus === 'None') {
                      setEscalateModalOpen(true);
                      return;
                    }
                    if (next === 'Resolved' && ticket.escalationStatus !== 'Resolved') {
                      setClearEscalateModalOpen(true);
                      return;
                    }
                    void handlePatch(
                      {
                        escalationStatus: next,
                        escalationRequired: next !== 'None',
                        actor: currentActor,
                      },
                      `Escalation status set to ${getEscalationStatusLabel(next)}`
                    );
                  }}
                  className={SELECT_CLS}
                >
                  {ESCALATION_STATUSES.map((es) => (
                    <option key={es} value={es}>
                      {getEscalationStatusLabel(es)}
                    </option>
                  ))}
                </select>
                {(() => {
                  const origReason = getOriginalEscalationReason(ticket);
                  const cleared = getClearedEscalationInfo(ticket);
                  return (
                    <>
                      {origReason && ticket.escalationStatus !== 'None' && (
                        <p className="text-[11.5px] text-neutral-500 dark:text-neutral-400 pt-0.5 leading-snug">
                          Escalation reason: {origReason}
                        </p>
                      )}
                      {cleared && (
                        <p className="text-[11.5px] text-[#166534] dark:text-[#86EFAC] leading-snug">
                          Cleared: {cleared.reason} ({cleared.actor})
                        </p>
                      )}
                    </>
                  );
                })()}
              </div>

              {/* Quick Action Buttons */}
              <div className="pt-3 border-t border-[#E5E7EB] dark:border-[#29292B] flex flex-col gap-2">
                {ticket.escalationStatus === 'None' && (
                  <button
                    type="button"
                    disabled={saving}
                    onClick={() => setEscalateModalOpen(true)}
                    className="w-full py-2 px-3 rounded-lg border border-[#F07878]/40 bg-[#F07878]/10 hover:bg-[#F07878]/18 text-[#A6323C] dark:text-[#FCA5A5] font-semibold inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                  >
                    <ShieldAlert className="w-4 h-4" />
                    Escalate to Senior Team
                  </button>
                )}
                {ticket.status !== 'Resolved' && (
                  <button
                    type="button"
                    disabled={saving}
                    onClick={() => setResolveConfirmOpen(true)}
                    className="w-full py-2 px-3 rounded-lg bg-[#15803D] hover:bg-[#166534] text-white font-semibold inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                  >
                    <CheckCircle2 className="w-4 h-4" />
                    Mark as Resolved
                  </button>
                )}
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => void handleGenerateHandoff()}
                  className="w-full py-2 px-3 rounded-lg border border-[#E5E7EB] dark:border-[#2E2E32] bg-white dark:bg-[#1E1E20] hover:bg-[#F4F4F5] dark:hover:bg-[#242427] text-[#252525] dark:text-[#F5F5F5] font-medium inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                >
                  <FileText className="w-4 h-4" />
                  Build Handoff Summary
                </button>
              </div>
            </div>
          </section>

          {/* Related / Duplicate Tickets (bidirectional across workspace) */}
          {(() => {
            const dupAnalysis = analyzeDuplicateRelationships(ticket, complaints);
            if (dupAnalysis.links.length === 0 && ticket.duplicateSuggestions.length === 0) {
              return null;
            }
            const items =
              dupAnalysis.links.length > 0
                ? dupAnalysis.links
                : ticket.duplicateSuggestions.map((d) => ({
                    ticketId: d.ticketId,
                    title: d.title,
                    customerName: '',
                    orderId: '',
                    status: d.status,
                    createdAt: d.createdAt,
                    minutesApart: d.minutesApart ?? 0,
                    sameCustomer: Boolean(d.sameCustomer),
                    sameOrderId: d.sameOrderId,
                    similarityScore: d.similarityScore,
                    relationship: d.relationship ?? (d.sameOrderId ? 'same_order_related' : 'similar_pattern'),
                    isOriginal: false,
                  }));
            return (
              <section className="surface-card rounded-xl p-5 space-y-3 text-xs">
                <div className="font-display text-sm font-bold text-[#9A5B06] dark:text-[#FCD34D] inline-flex items-center gap-1.5">
                  <AlertTriangle className="w-4 h-4" />
                  {dupAnalysis.isConfirmedDuplicate
                    ? `Duplicate of ${dupAnalysis.originalTicketId}`
                    : dupAnalysis.duplicateTicketIds.length > 0
                      ? 'Linked Duplicate Submissions'
                      : 'Similar Existing Tickets'}
                </div>
                <div className="space-y-2.5">
                  {items.map((dup) => {
                    const expKey = `${ticket.id}:${dup.ticketId}`;
                    const exp = similarityExplanations[expKey];
                    const relLabel =
                      dup.relationship === 'confirmed_duplicate'
                        ? dup.isOriginal
                          ? 'Original ticket'
                          : 'Confirmed duplicate'
                        : dup.relationship === 'same_order_related'
                          ? 'Same order'
                          : 'Similar (different customer)';
                    return (
                      <div
                        key={dup.ticketId}
                        className="rounded-lg bg-[#F4F4F5] dark:bg-[#1E1E20] p-3 space-y-1.5"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="inline-flex items-center gap-2">
                            <button
                              type="button"
                              onClick={() => onOpenTicket(dup.ticketId)}
                              className="font-mono font-semibold text-[#B83B45] dark:text-[#F8A5A5] hover:underline cursor-pointer"
                            >
                              {dup.ticketId}
                            </button>
                            <span className="rounded bg-white/80 dark:bg-[#2A2A2E] border border-[#E5E7EB] dark:border-[#343438] px-1.5 py-0.5 text-[10.5px] font-medium text-[#252525] dark:text-neutral-200">
                              {relLabel}
                            </span>
                          </div>
                          <span className="font-mono text-[11px] tabular-nums text-neutral-500">
                            {Math.round(dup.similarityScore * 100)}% match
                          </span>
                        </div>
                        <div className="font-medium text-[#252525] dark:text-[#F5F5F5] line-clamp-2">
                          {dup.title}
                        </div>
                        <button
                          type="button"
                          disabled={similarityLoadingId === dup.ticketId}
                          onClick={() => void handleExplainSimilarity(dup.ticketId)}
                          className="text-[11.5px] font-medium text-[#B83B45] dark:text-[#F8A5A5] hover:underline cursor-pointer disabled:opacity-50"
                        >
                          {similarityLoadingId === dup.ticketId
                            ? 'Comparing...'
                            : 'Explain similarity'}
                        </button>
                        {exp && (
                          <p className="text-[11.5px] text-neutral-600 dark:text-neutral-400 pt-1 leading-relaxed border-t border-[#E5E7EB] dark:border-[#29292B]">
                            {exp}
                          </p>
                        )}
                      </div>
                    );
                  })}
                </div>
              </section>
            );
          })()}

          {/* Internal Team Notes */}
          <section className="surface-card rounded-xl p-5 space-y-3 text-xs">
            <h2 className="font-display text-sm font-bold text-[#252525] dark:text-[#F5F5F5]">
              Internal Team Notes ({ticketNotes.length})
            </h2>
            <form onSubmit={handleAddNote} className="space-y-2">
              <textarea
                rows={2}
                value={noteInput}
                onChange={(e) => setNoteInput(e.target.value)}
                placeholder="Add a private note for your team..."
                className={TEXTAREA_CLS}
              />
              <button
                type="submit"
                disabled={noteSubmitting || !noteInput.trim()}
                className="px-3.5 py-1.5 rounded-lg bg-[#171717] dark:bg-white text-white dark:text-[#252525] font-semibold disabled:opacity-50 transition-opacity cursor-pointer"
              >
                {noteSubmitting ? 'Saving...' : 'Add Note'}
              </button>
            </form>
            {ticketNotes.length > 0 && (
              <div className="divide-y divide-[#E5E7EB] dark:divide-[#29292B] pt-1 max-h-56 overflow-y-auto">
                {ticketNotes.map((n) => (
                  <div key={n.id} className="py-2.5 space-y-0.5">
                    <div className="flex items-center justify-between text-[11px] text-neutral-500">
                      <span className="font-semibold text-[#252525] dark:text-[#F5F5F5]">
                        {n.author}
                      </span>
                      <span className="font-mono tabular-nums">
                        {formatShortDateTime(n.timestamp)}
                      </span>
                    </div>
                    <p className="text-[#374151] dark:text-neutral-300 whitespace-pre-wrap leading-relaxed">
                      {n.content}
                    </p>
                  </div>
                ))}
              </div>
            )}
          </section>

          {/* Activity History (Collapsible) */}
          <details className="surface-card rounded-xl p-5 group text-xs">
            <summary className="list-none flex items-center justify-between cursor-pointer font-display text-sm font-bold text-[#252525] dark:text-[#F5F5F5]">
              <span>Activity History ({ticketActivities.length})</span>
              <ChevronDown className="w-4 h-4 text-neutral-400 transition-transform group-open:rotate-180" />
            </summary>
            <div className="pt-3 mt-3 border-t border-[#E5E7EB] dark:border-[#29292B] divide-y divide-[#E5E7EB] dark:divide-[#29292B] max-h-64 overflow-y-auto">
              {ticketActivities.length === 0 ? (
                <p className="text-neutral-500 py-2">No activity recorded yet.</p>
              ) : (
                ticketActivities.map((act) => (
                  <div key={act.id} className="py-2 space-y-0.5">
                    <div className="font-medium text-[#252525] dark:text-[#F5F5F5]">
                      {act.action}
                      {act.newValue ? ` — ${act.newValue}` : ''}
                    </div>
                    <div className="text-[11px] font-mono tabular-nums text-neutral-500">
                      {act.actor} · {formatShortDateTime(act.timestamp)}
                    </div>
                  </div>
                ))
              )}
            </div>
          </details>
        </aside>
      </div>

      {/* Confirm Resolution Modal */}
      <ConfirmModal
        open={resolveConfirmOpen}
        variant="primary"
        title="Confirm actual resolution"
        description={`Mark ticket ${ticket.id} as Resolved? Only confirm this once the customer's issue has actually been fixed and verified.`}
        confirmLabel="Yes, mark resolved"
        cancelLabel="Keep open"
        loading={saving}
        onCancel={() => setResolveConfirmOpen(false)}
        onConfirm={() => void handleConfirmResolve()}
      />

      {/* Escalation Reason Modal */}
      <ReasonModal
        open={escalateModalOpen}
        title="Escalate complaint to senior team"
        description={`Explain why ticket ${ticket.id} needs attention from a supervisor or specialist team.`}
        label="Reason for escalation"
        placeholder="e.g., Customer was charged twice and bank refund needs manager approval..."
        confirmLabel="Escalate Ticket"
        loading={saving}
        onCancel={() => setEscalateModalOpen(false)}
        onConfirm={(reason) => void handleEscalateConfirm(reason)}
      />

      {/* Clear Escalation Reason Modal */}
      <ReasonModal
        open={clearEscalateModalOpen}
        title={`Clear escalation for ${ticket.id}?`}
        description="This sets Escalation Status to Escalation Cleared and preserves escalation history. The ticket status will NOT automatically change to Resolved."
        label="Reason for clearing escalation"
        placeholder="e.g., Quality Assurance confirmed replacement dispatched; standard follow-up continues..."
        confirmLabel="Clear Escalation"
        loading={saving}
        onCancel={() => setClearEscalateModalOpen(false)}
        onConfirm={(reason) => void handleClearEscalationConfirm(reason)}
      />
    </div>
  );
}
