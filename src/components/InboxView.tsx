import { FormEvent, useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  ArrowUpRight,
  Check,
  CheckCircle2,
  ClipboardCopy,
  Clock,
  Info,
  Loader2,
  Mail,
  MessageSquare,
  Package,
  Paperclip,
  PanelRightClose,
  PanelRightOpen,
  Plus,
  Search,
  Send,
  Sparkles,
  StickyNote,
  UserCheck,
  X,
} from 'lucide-react';
import {
  ActivityEntry,
  ComplaintRecord,
  ESCALATION_STATUSES,
  EscalationStatus,
  InternalNote,
  TICKET_STATUSES,
  TicketStatus,
  URGENCY_LEVELS,
  UrgencyLevel,
  WorkspaceSettings,
} from '../types';
import { ApiError, api } from '../api/client';
import { evaluateSla, formatDurationLong } from '../utils/sla';
import {
  ESCALATION_STATUS_DESCRIPTIONS,
  TICKET_STATUS_DESCRIPTIONS,
  getEscalationStatusLabel,
  getOriginalEscalationReason,
} from '../utils/escalation';
import {
  formatRelativeTime,
  formatShortDateTime,
} from './StatusVisuals';
import { InfoTip } from './ui/InfoTip';
import { ReasonModal, useToast } from './ui/Primitives';

interface InboxViewProps {
  complaints: ComplaintRecord[];
  activities: ActivityEntry[];
  notes: InternalNote[];
  settings: WorkspaceSettings;
  currentActor: string;
  selectedTicketId: string | null;
  globalSearch: string;
  onSelectTicket: (ticketId: string) => void;
  onOpenResultPage?: (ticketId: string) => void;
  onTicketUpdated: (payload: {
    complaint: ComplaintRecord;
    activities: ActivityEntry[];
    notes: InternalNote[];
  }) => void;
  onNavigateToAnalyze: () => void;
}

type InboxFolder = 'all_open' | 'unassigned' | 'critical_high' | 'escalated' | 'resolved';
type ThreadTab = 'conversation' | 'notes' | 'history';

const SELECT_CLS =
  'w-full min-w-0 rounded-lg border border-[#E5E7EB] dark:border-[#2E2E32] bg-white dark:bg-[#141416] px-2.5 py-1.5 text-xs text-[#252525] dark:text-[#F5F5F5] focus:outline-none focus:border-[#F07878] focus:ring-2 focus:ring-[#F07878]/15 transition-colors';

function getLastMessagePreview(c: ComplaintRecord): { text: string; timestamp: string } {
  const feedback = c.resolutionPlan?.feedbackHistory;
  if (feedback && feedback.length > 0) {
    const latest = [...feedback].sort(
      (a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime()
    )[0];
    return {
      text: latest.customerFeedback || latest.aiResponseSummary,
      timestamp: latest.timestamp,
    };
  }
  if (c.customerReplyDraft && c.customerReplyDraft.trim()) {
    return {
      text: `Draft: ${c.customerReplyDraft.trim().replace(/\s+/g, ' ')}`,
      timestamp: c.updatedAt,
    };
  }
  return {
    text: c.description.trim().replace(/\s+/g, ' '),
    timestamp: c.originalContactAt || c.createdAt,
  };
}

function PriorityText({ urgency }: { urgency: UrgencyLevel }) {
  const cls: Record<UrgencyLevel, string> = {
    Critical: 'text-[#A6323C] dark:text-[#FCA5A5] font-medium',
    High: 'text-[#9A5B06] dark:text-[#FCD34D] font-medium',
    Medium: 'text-neutral-500 dark:text-neutral-400',
    Low: 'text-neutral-400 dark:text-neutral-500',
  };
  return <span className={`text-[11px] whitespace-nowrap ${cls[urgency]}`}>{urgency}</span>;
}

function NeutralStatusLabel({ status }: { status: TicketStatus }) {
  if (status === 'Resolved') {
    return (
      <span className="inline-flex items-center rounded-md bg-[#15803D]/10 px-2 py-0.5 text-[11px] font-medium text-[#166534] dark:bg-[#22C55E]/15 dark:text-[#86EFAC] whitespace-nowrap">
        {status}
      </span>
    );
  }
  return (
    <span className="inline-flex items-center rounded-md bg-[#F4F4F5] dark:bg-[#26262A] px-2 py-0.5 text-[11px] font-medium text-[#525252] dark:text-neutral-300 whitespace-nowrap">
      {status}
    </span>
  );
}

function EscalationChip({ status }: { status: EscalationStatus }) {
  if (status === 'None') return null;
  if (status === 'Resolved') {
    return (
      <span className="inline-flex items-center rounded-md bg-[#15803D]/10 px-2 py-0.5 text-[11px] font-medium text-[#166534] dark:bg-[#22C55E]/15 dark:text-[#86EFAC] whitespace-nowrap">
        Escalation Cleared
      </span>
    );
  }
  return (
    <span className="inline-flex items-center rounded-md bg-[#F07878]/12 px-2 py-0.5 text-[11px] font-medium text-[#A6323C] dark:bg-[#F07878]/18 dark:text-[#FCA5A5] whitespace-nowrap">
      {getEscalationStatusLabel(status)}
    </span>
  );
}

export function InboxView({
  complaints,
  activities,
  notes,
  settings,
  currentActor,
  selectedTicketId,
  globalSearch,
  onSelectTicket,
  onOpenResultPage,
  onTicketUpdated,
  onNavigateToAnalyze,
}: InboxViewProps) {
  const { pushToast } = useToast();
  const chatEndRef = useRef<HTMLDivElement | null>(null);

  const [folder, setFolder] = useState<InboxFolder>('all_open');
  const [search, setSearch] = useState('');
  const [deptFilter, setDeptFilter] = useState('All');
  const [urgencyFilter, setUrgencyFilter] = useState('All');
  const [threadTab, setThreadTab] = useState<ThreadTab>('conversation');
  const [infoOpen, setInfoOpen] = useState(false);

  const [saving, setSaving] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);

  const [draftReply, setDraftReply] = useState('');
  const [dirtyDraft, setDirtyDraft] = useState(false);
  const [copilotOpen, setCopilotOpen] = useState(false);
  const [copilotLoading, setCopilotLoading] = useState(false);
  const [translateLang, setTranslateLang] = useState('Spanish');
  const [copiedDraft, setCopiedDraft] = useState(false);

  const [noteInput, setNoteInput] = useState('');
  const [noteSubmitting, setNoteSubmitting] = useState(false);

  const [clearEscModalOpen, setClearEscModalOpen] = useState(false);
  const [escalateModalOpen, setEscalateModalOpen] = useState(false);

  const effectiveQuery = (search || globalSearch).trim().toLowerCase();

  const filteredTickets = useMemo(() => {
    return complaints
      .filter((c) => {
        if (folder === 'all_open' && c.status === 'Resolved') return false;
        if (folder === 'unassigned' && (c.status === 'Resolved' || c.assignedAgent !== 'Unassigned'))
          return false;
        if (
          folder === 'critical_high' &&
          (c.status === 'Resolved' || (c.finalUrgency !== 'Critical' && c.finalUrgency !== 'High'))
        )
          return false;
        if (
          folder === 'escalated' &&
          (!c.escalationRequired ||
            c.escalationStatus === 'None' ||
            c.escalationStatus === 'Resolved')
        )
          return false;
        if (folder === 'resolved' && c.status !== 'Resolved') return false;

        if (deptFilter !== 'All' && c.assignedDepartment !== deptFilter) return false;
        if (urgencyFilter !== 'All' && c.finalUrgency !== urgencyFilter) return false;

        if (effectiveQuery) {
          const hay = [
            c.id,
            c.title,
            c.description,
            c.customer.name,
            c.customer.email,
            c.customer.orderId,
            c.category,
            c.assignedDepartment,
            c.assignedAgent,
          ]
            .join(' ')
            .toLowerCase();
          if (!hay.includes(effectiveQuery)) return false;
        }
        return true;
      })
      .sort((a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime());
  }, [complaints, folder, deptFilter, urgencyFilter, effectiveQuery]);

  const activeTicket = useMemo(() => {
    if (selectedTicketId) {
      const match = complaints.find((c) => c.id === selectedTicketId);
      if (match) return match;
    }
    return filteredTickets[0] ?? null;
  }, [selectedTicketId, complaints, filteredTickets]);

  useEffect(() => {
    if (activeTicket) {
      setDraftReply(activeTicket.customerReplyDraft || '');
      setDirtyDraft(false);
      setActionError(null);
      setCopilotOpen(false);
    }
  }, [activeTicket?.id, activeTicket?.customerReplyDraft]);

  useEffect(() => {
    if (threadTab === 'conversation') {
      chatEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
    }
  }, [activeTicket?.id, threadTab]);

  const ticketActivities = useMemo(() => {
    if (!activeTicket) return [];
    return activities
      .filter((a) => a.ticketId === activeTicket.id)
      .sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime());
  }, [activities, activeTicket]);

  const ticketNotes = useMemo(() => {
    if (!activeTicket) return [];
    return notes
      .filter((n) => n.ticketId === activeTicket.id)
      .sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime());
  }, [notes, activeTicket]);

  const feedbackChronological = useMemo(() => {
    if (!activeTicket?.resolutionPlan?.feedbackHistory) return [];
    return [...activeTicket.resolutionPlan.feedbackHistory].sort(
      (a, b) => new Date(a.timestamp).getTime() - new Date(b.timestamp).getTime()
    );
  }, [activeTicket]);

  const handlePatch = async (
    payload: Parameters<typeof api.updateComplaint>[1],
    successTitle?: string,
    successMessage?: string
  ) => {
    if (!activeTicket) return;
    setSaving(true);
    setActionError(null);
    try {
      const res = await api.updateComplaint(activeTicket.id, payload);
      onTicketUpdated(res);
      if (successTitle) {
        pushToast({ type: 'success', title: successTitle, message: successMessage });
      }
    } catch (err) {
      const message = err instanceof ApiError ? err.message : 'Unable to update conversation.';
      setActionError(message);
      pushToast({ type: 'error', title: 'Update failed', message });
    } finally {
      setSaving(false);
    }
  };

  const handleSaveDraft = async (markReviewed?: boolean) => {
    if (!activeTicket) return;
    const trimmed = draftReply.trim();
    if (!trimmed) {
      setActionError('Please write or generate a reply before saving.');
      return;
    }
    const nextReviewStatus =
      markReviewed === undefined
        ? activeTicket.replyDraftStatus
        : markReviewed
          ? 'Reviewed'
          : 'Unreviewed';
    await handlePatch(
      {
        customerReplyDraft: trimmed,
        replyDraftStatus: nextReviewStatus,
        actor: currentActor,
      },
      markReviewed ? 'Draft saved & marked reviewed' : 'Reply draft saved',
      'Stored locally for review — external email/SMS sending is not connected.'
    );
    setDirtyDraft(false);
  };

  const handleCopilot = async (
    mode: 'professional' | 'empathetic' | 'shorter' | 'simplify' | 'translate'
  ) => {
    if (!activeTicket) return;
    setCopilotLoading(true);
    setActionError(null);
    try {
      const res = await api.generateCopilotReply({
        ticketId: activeTicket.id,
        mode,
        targetLanguage: mode === 'translate' ? translateLang : undefined,
        currentDraft: draftReply,
      });
      setDraftReply(res.draft);
      setDirtyDraft(true);
      setCopilotOpen(false);
      pushToast({
        type: 'info',
        title: 'AI reply suggestion ready',
        message: 'Review and edit the reply below before saving or copying.',
      });
    } catch (err) {
      const message = err instanceof ApiError ? err.message : 'Unable to generate AI reply suggestion.';
      setActionError(message);
    } finally {
      setCopilotLoading(false);
    }
  };

  const handleAddNote = async (e: FormEvent) => {
    e.preventDefault();
    if (!activeTicket || !noteInput.trim()) return;
    setNoteSubmitting(true);
    setActionError(null);
    try {
      const res = await api.addInternalNote(activeTicket.id, {
        content: noteInput.trim(),
        author: currentActor,
      });
      setNoteInput('');
      onTicketUpdated({
        complaint: activeTicket,
        activities: res.activities,
        notes: res.notes,
      });
      pushToast({ type: 'success', title: 'Internal note added' });
    } catch (err) {
      setActionError(err instanceof ApiError ? err.message : 'Unable to save internal note.');
    } finally {
      setNoteSubmitting(false);
    }
  };

  const handleCopyReply = () => {
    if (!draftReply.trim()) return;
    void navigator.clipboard?.writeText(draftReply);
    setCopiedDraft(true);
    setTimeout(() => setCopiedDraft(false), 1800);
    pushToast({ type: 'success', title: 'Reply copied to clipboard' });
  };

  const folderItems: Array<{ id: InboxFolder; label: string; count: number }> = [
    {
      id: 'all_open',
      label: 'All Open',
      count: complaints.filter((c) => c.status !== 'Resolved').length,
    },
    {
      id: 'unassigned',
      label: 'Unassigned',
      count: complaints.filter((c) => c.status !== 'Resolved' && c.assignedAgent === 'Unassigned')
        .length,
    },
    {
      id: 'critical_high',
      label: 'Critical & High',
      count: complaints.filter(
        (c) =>
          c.status !== 'Resolved' &&
          (c.finalUrgency === 'Critical' || c.finalUrgency === 'High')
      ).length,
    },
    {
      id: 'escalated',
      label: 'Escalated',
      count: complaints.filter(
        (c) =>
          c.escalationRequired &&
          c.escalationStatus !== 'None' &&
          c.escalationStatus !== 'Resolved'
      ).length,
    },
    {
      id: 'resolved',
      label: 'Resolved',
      count: complaints.filter((c) => c.status === 'Resolved').length,
    },
  ];

  const hasActiveFilters = deptFilter !== 'All' || urgencyFilter !== 'All';
  const activeSla = activeTicket ? evaluateSla(activeTicket, settings.slaPoliciesMinutes) : null;

  return (
    <div className="min-h-[calc(100vh-3.75rem)] lg:h-[calc(100vh-3.75rem)] flex flex-col lg:flex-row lg:overflow-hidden bg-white dark:bg-[#111113]">
      {/* LEFT PANEL – Inbox Navigation */}
      <aside className="w-full lg:w-52 shrink-0 border-b lg:border-b-0 lg:border-r border-[#E5E7EB] dark:border-[#262629] bg-[#F4F4F5]/60 dark:bg-[#141416] p-3.5 flex flex-col gap-4 lg:overflow-y-auto">
        <div className="flex items-center justify-between px-1">
          <h1 className="font-display text-sm font-bold tracking-tight text-[#252525] dark:text-[#F5F5F5]">
            Conversations
          </h1>
          <button
            type="button"
            onClick={onNavigateToAnalyze}
            title="New AI Analysis"
            aria-label="New AI Analysis"
            className="inline-flex h-7 w-7 items-center justify-center rounded-lg border border-[#E5E7EB] dark:border-[#2E2E32] bg-white dark:bg-[#1E1E21] text-[#252525] dark:text-[#F5F5F5] hover:border-[#F07878] hover:text-[#E85D68] transition-colors cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
          </button>
        </div>

        <nav
          aria-label="Inbox views"
          className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-1 gap-1"
        >
          {folderItems.map((f) => {
            const active = folder === f.id;
            return (
              <button
                key={f.id}
                type="button"
                onClick={() => setFolder(f.id)}
                className={`w-full flex items-center justify-between gap-2 px-2.5 py-2 rounded-lg text-[13px] transition-colors cursor-pointer whitespace-nowrap ${
                  active
                    ? 'bg-white dark:bg-[#1F1F22] text-[#252525] dark:text-white font-semibold border border-[#E5E7EB] dark:border-[#2E2E32] shadow-[inset_2px_0_0_#F07878]'
                    : 'border border-transparent text-neutral-600 dark:text-neutral-400 hover:bg-white/70 dark:hover:bg-[#1C1C1F] hover:text-[#252525] dark:hover:text-white'
                }`}
              >
                <span className="truncate">{f.label}</span>
                <span className="rounded bg-[#E5E7EB]/70 dark:bg-[#2A2A2E] px-1.5 py-0.5 font-mono text-[10.5px] tabular-nums text-neutral-600 dark:text-neutral-300">
                  {f.count}
                </span>
              </button>
            );
          })}
        </nav>

        {/* Compact Filters */}
        <div className="space-y-2 pt-3 border-t border-[#E5E7EB] dark:border-[#262629]">
          <div className="flex items-center justify-between px-1">
            <span className="text-[11px] font-medium uppercase tracking-[0.05em] text-neutral-500 dark:text-neutral-400">
              Filters
            </span>
            {hasActiveFilters && (
              <button
                type="button"
                onClick={() => {
                  setDeptFilter('All');
                  setUrgencyFilter('All');
                }}
                className="text-[11px] text-neutral-500 hover:text-[#252525] dark:hover:text-white underline cursor-pointer"
              >
                Clear
              </button>
            )}
          </div>
          <select
            value={deptFilter}
            onChange={(e) => setDeptFilter(e.target.value)}
            aria-label="Filter by department"
            className={SELECT_CLS}
          >
            <option value="All">All Departments</option>
            {settings.departments.map((d) => (
              <option key={d} value={d}>
                {d}
              </option>
            ))}
          </select>
          <select
            value={urgencyFilter}
            onChange={(e) => setUrgencyFilter(e.target.value)}
            aria-label="Filter by priority"
            className={SELECT_CLS}
          >
            <option value="All">All Priorities</option>
            {URGENCY_LEVELS.map((u) => (
              <option key={u} value={u}>
                {u}
              </option>
            ))}
          </select>
        </div>
      </aside>

      {/* MIDDLE PANEL – Conversation List */}
      <section className="w-full lg:w-80 xl:w-[340px] shrink-0 border-b lg:border-b-0 lg:border-r border-[#E5E7EB] dark:border-[#262629] bg-white dark:bg-[#171719] flex flex-col max-h-[320px] lg:max-h-none">
        <div className="p-3 border-b border-[#E5E7EB] dark:border-[#262629]">
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-neutral-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search conversations..."
              aria-label="Search conversations"
              className="w-full rounded-lg border border-[#E5E7EB] dark:border-[#2E2E32] bg-[#F4F4F5] dark:bg-[#1E1E21] pl-9 pr-3 py-2 text-xs text-[#252525] dark:text-[#F5F5F5] placeholder:text-neutral-400 focus:outline-none focus:bg-white dark:focus:bg-[#141416] focus:border-[#F07878] transition-colors"
            />
          </div>
        </div>

        <div className="flex-1 overflow-y-auto divide-y divide-[#E5E7EB]/80 dark:divide-[#262629]">
          {filteredTickets.length === 0 ? (
            <div className="p-8 text-center space-y-2">
              <MessageSquare className="w-5 h-5 text-neutral-300 dark:text-neutral-600 mx-auto" />
              <div className="text-xs font-medium text-neutral-600 dark:text-neutral-300">
                No conversations found
              </div>
              <p className="text-[11.5px] text-neutral-400">
                Try switching inbox views or clearing your search filter.
              </p>
            </div>
          ) : (
            filteredTickets.map((c) => {
              const selected = activeTicket?.id === c.id;
              const preview = getLastMessagePreview(c);
              const isNew = c.status === 'New';
              const isEscalated =
                c.escalationRequired &&
                c.escalationStatus !== 'None' &&
                c.escalationStatus !== 'Resolved';

              return (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => onSelectTicket(c.id)}
                  className={`w-full text-left px-4 py-3.5 space-y-1 transition-colors cursor-pointer ${
                    selected
                      ? 'bg-[#F4F4F5] dark:bg-[#202024] shadow-[inset_2.5px_0_0_#F07878]'
                      : 'hover:bg-[#F4F4F5]/55 dark:hover:bg-[#1D1D20]'
                  }`}
                >
                  {/* Row 1: Customer name + timestamp */}
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5 min-w-0">
                      {isNew && (
                        <span
                          className="h-1.5 w-1.5 rounded-full bg-[#E85D68] shrink-0"
                          title="New complaint awaiting first triage"
                          aria-label="New complaint"
                        />
                      )}
                      <span className="truncate text-[13px] font-semibold text-[#252525] dark:text-[#F5F5F5]">
                        {c.customer.name}
                      </span>
                    </div>
                    <span className="shrink-0 font-mono text-[10.5px] tabular-nums text-neutral-400">
                      {formatRelativeTime(preview.timestamp)}
                    </span>
                  </div>

                  {/* Row 2: Ticket ID + short complaint title */}
                  <div className="flex items-center gap-1.5 min-w-0 text-xs">
                    <span className="font-mono text-[11px] text-neutral-500 dark:text-neutral-400 shrink-0">
                      {c.id}
                    </span>
                    <span className="text-neutral-300 dark:text-neutral-600">·</span>
                    <span className="truncate font-medium text-[#252525] dark:text-neutral-200">
                      {c.title}
                    </span>
                  </div>

                  {/* Row 3: Last message preview */}
                  <p className="text-[11.5px] text-neutral-500 dark:text-neutral-400 line-clamp-1 leading-relaxed">
                    {preview.text}
                  </p>

                  {/* Row 4: Assigned agent + Priority + Escalation chip */}
                  <div className="flex items-center justify-between gap-2 pt-0.5">
                    <span className="truncate text-[11px] text-neutral-500 dark:text-neutral-400">
                      {c.assignedAgent === 'Unassigned' ? 'Unassigned' : c.assignedAgent}
                    </span>
                    <div className="flex items-center gap-2 shrink-0">
                      <PriorityText urgency={c.finalUrgency} />
                      {isEscalated && (
                        <span className="rounded bg-[#F07878]/12 px-1.5 py-0.5 text-[10.5px] font-medium text-[#A6323C] dark:text-[#FCA5A5]">
                          Escalated
                        </span>
                      )}
                    </div>
                  </div>
                </button>
              );
            })
          )}
        </div>
      </section>

      {/* RIGHT PANEL – Customer Chat Window + Optional Collapsible Ticket Info */}
      <section className="flex-1 min-w-0 flex flex-col lg:flex-row lg:overflow-hidden bg-white dark:bg-[#111113]">
        {!activeTicket ? (
          <div className="flex-1 flex flex-col items-center justify-center p-10 text-center space-y-2.5">
            <div className="w-11 h-11 rounded-xl bg-[#F4F4F5] dark:bg-[#1E1E21] text-neutral-400 flex items-center justify-center">
              <MessageSquare className="w-5 h-5" />
            </div>
            <div className="font-display text-base font-semibold text-[#252525] dark:text-[#F5F5F5]">
              Select a conversation
            </div>
            <p className="text-xs text-neutral-500 dark:text-neutral-400 max-w-sm">
              Choose a customer ticket from the list to read their message, review history, and
              prepare a reply.
            </p>
          </div>
        ) : (
          <>
            {/* MAIN CHAT COLUMN */}
            <div className="flex-1 min-w-0 flex flex-col lg:overflow-hidden">
              {/* Calm Header */}
              <header className="px-4 sm:px-6 py-3.5 border-b border-[#E5E7EB] dark:border-[#262629] bg-white dark:bg-[#141416] space-y-3 shrink-0">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0 space-y-0.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <h2 className="font-display text-base sm:text-[17px] font-bold tracking-tight text-[#252525] dark:text-[#F5F5F5] truncate">
                        {activeTicket.customer.name}
                      </h2>
                      <span className="font-mono text-xs text-neutral-500 dark:text-neutral-400">
                        {activeTicket.id}
                      </span>
                      <NeutralStatusLabel status={activeTicket.status} />
                      <EscalationChip status={activeTicket.escalationStatus} />
                    </div>
                    <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 text-xs text-neutral-500 dark:text-neutral-400">
                      {activeTicket.customer.email && (
                        <span className="inline-flex items-center gap-1">
                          <Mail className="w-3 h-3" />
                          {activeTicket.customer.email}
                        </span>
                      )}
                      {activeTicket.customer.orderId && (
                        <span className="inline-flex items-center gap-1 font-mono">
                          <Package className="w-3 h-3" />
                          #{activeTicket.customer.orderId}
                        </span>
                      )}
                      <span className="truncate max-w-md">{activeTicket.title}</span>
                    </div>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    {saving && (
                      <span className="inline-flex items-center gap-1 text-xs text-neutral-500">
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        Saving
                      </span>
                    )}
                    {onOpenResultPage && (
                      <button
                        type="button"
                        onClick={() => onOpenResultPage(activeTicket.id)}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-[#E5E7EB] dark:border-[#2E2E32] bg-white dark:bg-[#1E1E21] hover:bg-[#F4F4F5] dark:hover:bg-[#26262A] text-xs font-medium text-[#252525] dark:text-[#F5F5F5] transition-colors cursor-pointer whitespace-nowrap"
                        title="Open full AI Analysis, root cause, and resolution plan"
                      >
                        AI Analysis
                        <ArrowUpRight className="w-3.5 h-3.5" />
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => setInfoOpen((prev) => !prev)}
                      className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
                        infoOpen
                          ? 'border-[#F07878]/50 bg-[#F07878]/10 text-[#A6323C] dark:text-[#FCA5A5]'
                          : 'border-[#E5E7EB] dark:border-[#2E2E32] bg-white dark:bg-[#1E1E21] text-[#252525] dark:text-[#F5F5F5] hover:bg-[#F4F4F5] dark:hover:bg-[#26262A]'
                      }`}
                      aria-expanded={infoOpen}
                      title="Show or hide ticket details, assignment, status, and SLA"
                    >
                      {infoOpen ? (
                        <PanelRightClose className="w-3.5 h-3.5" />
                      ) : (
                        <PanelRightOpen className="w-3.5 h-3.5" />
                      )}
                      Ticket Info
                    </button>
                  </div>
                </div>

                {/* Clean 3-tab Sub-Navigation */}
                <div className="flex items-center gap-1 border-t border-[#E5E7EB]/80 dark:border-[#262629] pt-2.5">
                  {(
                    [
                      { id: 'conversation', label: 'Conversation', icon: MessageSquare },
                      {
                        id: 'notes',
                        label: `Team Notes (${ticketNotes.length})`,
                        icon: StickyNote,
                      },
                      { id: 'history', label: 'Activity History', icon: Activity },
                    ] as const
                  ).map((tab) => {
                    const Icon = tab.icon;
                    const active = threadTab === tab.id;
                    return (
                      <button
                        key={tab.id}
                        type="button"
                        onClick={() => setThreadTab(tab.id)}
                        className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
                          active
                            ? 'bg-[#F4F4F5] dark:bg-[#232327] text-[#252525] dark:text-white font-semibold'
                            : 'text-neutral-500 dark:text-neutral-400 hover:text-[#252525] dark:hover:text-white hover:bg-[#F4F4F5]/60 dark:hover:bg-[#1D1D20]'
                        }`}
                      >
                        <Icon className="w-3.5 h-3.5" />
                        {tab.label}
                      </button>
                    );
                  })}
                </div>
              </header>

              {actionError && (
                <div
                  role="alert"
                  className="mx-4 sm:mx-6 mt-3 rounded-lg border border-[#F07878]/40 bg-[#F07878]/10 px-3.5 py-2.5 text-xs text-[#A6323C] dark:text-[#FCA5A5] flex items-center justify-between gap-2"
                >
                  <span>{actionError}</span>
                  <button
                    type="button"
                    onClick={() => setActionError(null)}
                    aria-label="Dismiss error"
                    className="cursor-pointer opacity-75 hover:opacity-100"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              )}

              {/* TAB 1: CONVERSATION STREAM + COMPOSER */}
              {threadTab === 'conversation' && (
                <div className="flex-1 min-h-0 flex flex-col">
                  {/* Scrollable Chat History */}
                  <div className="flex-1 overflow-y-auto px-4 sm:px-6 py-5 space-y-5 bg-[#FAFAFA] dark:bg-[#0F0F11]">
                    {/* Original Customer Message */}
                    <div className="flex flex-col items-start gap-1 max-w-2xl">
                      <div className="flex items-center gap-2 text-[11px] text-neutral-500 dark:text-neutral-400 px-1">
                        <span className="font-semibold text-[#252525] dark:text-neutral-200">
                          {activeTicket.customer.name}
                        </span>
                        <span>via {activeTicket.channel}</span>
                        <span>·</span>
                        <span className="font-mono tabular-nums">
                          {formatShortDateTime(
                            activeTicket.originalContactAt || activeTicket.createdAt
                          )}
                        </span>
                      </div>
                      <div className="rounded-2xl rounded-tl-sm border border-[#E5E7EB] dark:border-[#2A2A2E] bg-white dark:bg-[#19191C] px-4 py-3 text-[13.5px] leading-relaxed text-[#252525] dark:text-neutral-100 shadow-[0_1px_2px_rgba(0,0,0,0.03)] space-y-2">
                        <div className="font-semibold text-[13px] text-[#252525] dark:text-white">
                          {activeTicket.title}
                        </div>
                        <p className="whitespace-pre-wrap">{activeTicket.description}</p>
                        {activeTicket.customer.attachmentRef && (
                          <div className="inline-flex items-center gap-1.5 rounded-md bg-[#F4F4F5] dark:bg-[#242428] px-2.5 py-1 text-[11.5px] text-neutral-600 dark:text-neutral-300">
                            <Paperclip className="w-3 h-3" />
                            <span>Referenced attachment: {activeTicket.customer.attachmentRef}</span>
                          </div>
                        )}
                      </div>
                    </div>

                    {/* Customer Verification Feedback Messages (real persisted records) */}
                    {feedbackChronological.map((fb) => (
                      <div key={fb.id} className="space-y-3">
                        <div className="flex flex-col items-start gap-1 max-w-2xl">
                          <div className="flex items-center gap-2 text-[11px] text-neutral-500 dark:text-neutral-400 px-1">
                            <span className="font-semibold text-[#252525] dark:text-neutral-200">
                              {activeTicket.customer.name}
                            </span>
                            <span>follow-up · {fb.outcome}</span>
                            <span>·</span>
                            <span className="font-mono tabular-nums">
                              {formatShortDateTime(fb.timestamp)}
                            </span>
                          </div>
                          <div className="rounded-2xl rounded-tl-sm border border-[#E5E7EB] dark:border-[#2A2A2E] bg-white dark:bg-[#19191C] px-4 py-3 text-[13.5px] leading-relaxed text-[#252525] dark:text-neutral-100">
                            {fb.customerFeedback}
                          </div>
                        </div>

                        {fb.aiResponseSummary && (
                          <div className="flex flex-col items-end gap-1 max-w-2xl ml-auto">
                            <div className="flex items-center gap-2 text-[11px] text-neutral-500 dark:text-neutral-400 px-1">
                              <span className="font-semibold text-[#252525] dark:text-neutral-200">
                                Support Update
                              </span>
                              <span>·</span>
                              <span className="font-mono tabular-nums">
                                {formatShortDateTime(fb.timestamp)}
                              </span>
                            </div>
                            <div className="rounded-2xl rounded-tr-sm bg-[#F4F4F5] dark:bg-[#222226] border border-[#E5E7EB] dark:border-[#2E2E32] px-4 py-3 text-[13px] leading-relaxed text-[#252525] dark:text-neutral-100">
                              <p>{fb.aiResponseSummary}</p>
                              {fb.nextAction && (
                                <p className="mt-1 text-xs text-neutral-500 dark:text-neutral-400">
                                  Next action: {fb.nextAction}
                                </p>
                              )}
                            </div>
                          </div>
                        )}
                      </div>
                    ))}

                    {/* Saved Support Reply Draft (Honest delivery state — never simulated as Sent) */}
                    {activeTicket.customerReplyDraft.trim() && (
                      <div className="flex flex-col items-end gap-1 max-w-2xl ml-auto">
                        <div className="flex flex-wrap items-center justify-end gap-2 text-[11px] text-neutral-500 dark:text-neutral-400 px-1">
                          <span className="font-semibold text-[#252525] dark:text-neutral-200">
                            {activeTicket.assignedAgent === 'Unassigned'
                              ? 'Support Team'
                              : activeTicket.assignedAgent}
                          </span>
                          <span
                            className={`inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[10.5px] font-medium ${
                              activeTicket.replyDraftStatus === 'Reviewed'
                                ? 'bg-[#15803D]/10 text-[#166534] dark:text-[#86EFAC]'
                                : 'bg-amber-500/12 text-[#9A5B06] dark:text-[#FCD34D]'
                            }`}
                          >
                            {activeTicket.replyDraftStatus === 'Reviewed' ? (
                              <>
                                <Check className="w-3 h-3" />
                                Reviewed Draft (Not Sent)
                              </>
                            ) : (
                              'Draft — Not Sent'
                            )}
                          </span>
                          <span className="font-mono tabular-nums">
                            {formatShortDateTime(activeTicket.updatedAt)}
                          </span>
                        </div>
                        <div className="rounded-2xl rounded-tr-sm border border-[#E5E7EB] dark:border-[#2E2E32] bg-[#F4F4F5] dark:bg-[#222226] px-4 py-3 text-[13.5px] leading-relaxed text-[#252525] dark:text-neutral-100 whitespace-pre-wrap">
                          {activeTicket.customerReplyDraft}
                        </div>
                      </div>
                    )}

                    {/* Compact link to full AI Analysis (keeps Conversations uncluttered) */}
                    {onOpenResultPage && (
                      <div className="pt-2 flex justify-center">
                        <button
                          type="button"
                          onClick={() => onOpenResultPage(activeTicket.id)}
                          className="inline-flex items-center gap-1.5 text-[11.5px] text-neutral-500 dark:text-neutral-400 hover:text-[#252525] dark:hover:text-white transition-colors cursor-pointer"
                        >
                          <Sparkles className="w-3.5 h-3.5 text-[#F07878]" />
                          View full AI diagnosis, root cause &amp; resolution steps on Result Page
                          <ArrowUpRight className="w-3 h-3" />
                        </button>
                      </div>
                    )}
                    <div ref={chatEndRef} />
                  </div>

                  {/* Clean Message Composer */}
                  <div className="border-t border-[#E5E7EB] dark:border-[#262629] bg-white dark:bg-[#141416] px-4 sm:px-6 py-3.5 space-y-2.5 shrink-0">
                    {/* Honest Integration Banner */}
                    <div className="flex items-start gap-2 rounded-lg bg-[#F4F4F5] dark:bg-[#1E1E21] px-3 py-2 text-[11.5px] text-neutral-600 dark:text-neutral-300">
                      <Info className="w-3.5 h-3.5 text-neutral-400 shrink-0 mt-0.5" />
                      <span>
                        External email/SMS delivery is not connected yet. Replies are saved as
                        local drafts you can review, edit, and copy — no message is dispatched
                        outside ResolveAI.
                      </span>
                    </div>

                    {/* AI Suggested Reply Popover Bar */}
                    {copilotOpen && (
                      <div className="flex flex-wrap items-center gap-1.5 rounded-lg border border-[#E5E7EB] dark:border-[#2E2E32] bg-[#FAFAFA] dark:bg-[#1A1A1D] px-3 py-2">
                        <span className="text-[11px] font-medium text-neutral-500 mr-1">
                          Rewrite with AI:
                        </span>
                        {(
                          [
                            { id: 'professional', label: 'Professional' },
                            { id: 'empathetic', label: 'Empathetic' },
                            { id: 'shorter', label: 'Shorter' },
                            { id: 'simplify', label: 'Simplify' },
                          ] as const
                        ).map((m) => (
                          <button
                            key={m.id}
                            type="button"
                            disabled={copilotLoading}
                            onClick={() => void handleCopilot(m.id)}
                            className="px-2.5 py-1 rounded-md border border-[#E5E7EB] dark:border-[#323236] bg-white dark:bg-[#222226] hover:border-[#F07878] text-[11.5px] font-medium text-[#252525] dark:text-neutral-100 disabled:opacity-50 transition-colors cursor-pointer whitespace-nowrap"
                          >
                            {m.label}
                          </button>
                        ))}
                        <div className="flex items-center gap-1.5 sm:ml-auto">
                          <select
                            value={translateLang}
                            onChange={(e) => setTranslateLang(e.target.value)}
                            aria-label="Translation language"
                            className="rounded-md border border-[#E5E7EB] dark:border-[#323236] bg-white dark:bg-[#222226] px-2 py-1 text-[11.5px] text-[#252525] dark:text-neutral-100"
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
                            className="px-2.5 py-1 rounded-md border border-[#E5E7EB] dark:border-[#323236] bg-white dark:bg-[#222226] hover:border-[#F07878] text-[11.5px] font-medium text-[#252525] dark:text-neutral-100 disabled:opacity-50 transition-colors cursor-pointer whitespace-nowrap"
                          >
                            Translate
                          </button>
                        </div>
                      </div>
                    )}

                    {/* Composer Box */}
                    <div className="rounded-xl border border-[#E5E7EB] dark:border-[#2E2E32] bg-white dark:bg-[#19191C] focus-within:border-[#F07878] focus-within:ring-2 focus-within:ring-[#F07878]/15 transition-all">
                      <textarea
                        rows={3}
                        value={draftReply}
                        onChange={(e) => {
                          setDraftReply(e.target.value);
                          setDirtyDraft(true);
                        }}
                        placeholder="Write your reply to the customer, or click AI Suggested Reply..."
                        aria-label="Customer reply message"
                        className="w-full resize-none bg-transparent px-3.5 pt-3 pb-2 text-[13.5px] leading-relaxed text-[#252525] dark:text-[#F5F5F5] placeholder:text-neutral-400 focus:outline-none"
                      />

                      <div className="flex flex-wrap items-center justify-between gap-2 px-3 pb-2.5 pt-1 border-t border-[#F4F4F5] dark:border-[#252529]">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <button
                            type="button"
                            disabled={copilotLoading}
                            onClick={() => setCopilotOpen((prev) => !prev)}
                            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium text-[#252525] dark:text-neutral-200 hover:bg-[#F4F4F5] dark:hover:bg-[#242428] transition-colors cursor-pointer whitespace-nowrap disabled:opacity-50"
                            title="Generate or refine an AI reply suggestion to review before saving"
                          >
                            {copilotLoading ? (
                              <Loader2 className="w-3.5 h-3.5 animate-spin text-[#E85D68]" />
                            ) : (
                              <Sparkles className="w-3.5 h-3.5 text-[#E85D68]" />
                            )}
                            {copilotLoading ? 'Generating...' : 'AI Suggested Reply'}
                          </button>

                          <button
                            type="button"
                            onClick={handleCopyReply}
                            disabled={!draftReply.trim()}
                            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium text-neutral-600 dark:text-neutral-300 hover:bg-[#F4F4F5] dark:hover:bg-[#242428] disabled:opacity-40 transition-colors cursor-pointer whitespace-nowrap"
                          >
                            <ClipboardCopy className="w-3.5 h-3.5" />
                            {copiedDraft ? 'Copied' : 'Copy'}
                          </button>
                        </div>

                        <div className="flex flex-wrap items-center gap-2">
                          <button
                            type="button"
                            disabled={saving || !draftReply.trim()}
                            onClick={() =>
                              void handleSaveDraft(activeTicket.replyDraftStatus !== 'Reviewed')
                            }
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[#E5E7EB] dark:border-[#323236] bg-white dark:bg-[#222226] hover:bg-[#F4F4F5] dark:hover:bg-[#2A2A2F] text-xs font-medium text-[#252525] dark:text-neutral-100 disabled:opacity-45 transition-colors cursor-pointer whitespace-nowrap"
                          >
                            <CheckCircle2 className="w-3.5 h-3.5 text-[#166534] dark:text-[#86EFAC]" />
                            {activeTicket.replyDraftStatus === 'Reviewed'
                              ? 'Mark Unreviewed'
                              : 'Save & Review'}
                          </button>

                          <button
                            type="button"
                            disabled={saving || !draftReply.trim()}
                            onClick={() => void handleSaveDraft()}
                            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-[#E85D68] hover:bg-[#D94C58] text-white text-xs font-semibold disabled:opacity-45 transition-colors cursor-pointer whitespace-nowrap"
                            title="Save reply draft locally (external email/SMS sending is not connected)"
                          >
                            <Send className="w-3.5 h-3.5" />
                            {dirtyDraft ? 'Save Draft' : 'Saved Draft'}
                          </button>
                        </div>
                      </div>
                    </div>
                  </div>
                </div>
              )}

              {/* TAB 2: INTERNAL TEAM NOTES */}
              {threadTab === 'notes' && (
                <div className="flex-1 overflow-y-auto px-4 sm:px-6 py-5 space-y-4 bg-[#FAFAFA] dark:bg-[#0F0F11]">
                  <form
                    onSubmit={handleAddNote}
                    className="max-w-2xl rounded-xl border border-[#E5E7EB] dark:border-[#2A2A2E] bg-white dark:bg-[#19191C] p-4 space-y-3"
                  >
                    <div className="text-xs font-semibold text-[#252525] dark:text-white">
                      Internal Team Note
                    </div>
                    <textarea
                      rows={3}
                      value={noteInput}
                      onChange={(e) => setNoteInput(e.target.value)}
                      placeholder="Add internal findings, order lookups, or handoff notes (customers cannot see these)..."
                      className="w-full rounded-lg border border-[#E5E7EB] dark:border-[#2E2E32] bg-[#FAFAFA] dark:bg-[#121215] px-3 py-2 text-[13px] text-[#252525] dark:text-neutral-100 placeholder:text-neutral-400 focus:outline-none focus:border-[#F07878]"
                    />
                    <div className="flex justify-end">
                      <button
                        type="submit"
                        disabled={noteSubmitting || !noteInput.trim()}
                        className="px-4 py-1.5 rounded-lg bg-[#E85D68] hover:bg-[#D94C58] text-white text-xs font-semibold disabled:opacity-50 transition-colors cursor-pointer"
                      >
                        {noteSubmitting ? 'Saving...' : 'Add Note'}
                      </button>
                    </div>
                  </form>

                  <div className="max-w-2xl space-y-2.5">
                    {ticketNotes.length === 0 ? (
                      <div className="text-xs text-neutral-500 py-8 text-center">
                        No internal notes yet for {activeTicket.id}.
                      </div>
                    ) : (
                      ticketNotes.map((n) => (
                        <div
                          key={n.id}
                          className="rounded-xl border border-[#E5E7EB] dark:border-[#2A2A2E] bg-white dark:bg-[#19191C] p-4 space-y-1.5 text-xs"
                        >
                          <div className="flex items-center justify-between gap-2 text-[11px] text-neutral-500 dark:text-neutral-400">
                            <span className="font-semibold text-[#252525] dark:text-neutral-100">
                              {n.author}
                            </span>
                            <span className="font-mono tabular-nums">
                              {formatShortDateTime(n.timestamp)}
                            </span>
                          </div>
                          <p className="text-[#252525] dark:text-neutral-200 whitespace-pre-wrap leading-relaxed">
                            {n.content}
                          </p>
                        </div>
                      ))
                    )}
                  </div>
                </div>
              )}

              {/* TAB 3: ACTIVITY HISTORY */}
              {threadTab === 'history' && (
                <div className="flex-1 overflow-y-auto px-4 sm:px-6 py-5 space-y-4 bg-[#FAFAFA] dark:bg-[#0F0F11]">
                  {activeTicket.escalationHistory.length > 0 && (
                    <div className="max-w-2xl rounded-xl border border-[#E5E7EB] dark:border-[#2A2A2E] bg-white dark:bg-[#19191C] p-4 space-y-3">
                      <div className="text-xs font-semibold text-[#252525] dark:text-white">
                        Escalation History
                      </div>
                      <div className="divide-y divide-[#E5E7EB] dark:divide-[#262629] text-xs">
                        {activeTicket.escalationHistory.map((eh) => (
                          <div
                            key={eh.id}
                            className="py-2.5 flex flex-wrap items-start justify-between gap-2"
                          >
                            <div className="space-y-1 min-w-0">
                              <EscalationChip status={eh.status} />
                              <div className="text-neutral-600 dark:text-neutral-300">
                                {eh.reason}
                              </div>
                            </div>
                            <span className="font-mono text-[11px] tabular-nums text-neutral-400 shrink-0">
                              {eh.actor} · {formatShortDateTime(eh.timestamp)}
                            </span>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  <div className="max-w-2xl rounded-xl border border-[#E5E7EB] dark:border-[#2A2A2E] bg-white dark:bg-[#19191C] p-4 space-y-3">
                    <div className="text-xs font-semibold text-[#252525] dark:text-white">
                      Activity Timeline
                    </div>
                    {ticketActivities.length === 0 ? (
                      <div className="text-xs text-neutral-500 py-4 text-center">
                        No activity recorded yet.
                      </div>
                    ) : (
                      <div className="divide-y divide-[#E5E7EB] dark:divide-[#262629] text-xs">
                        {ticketActivities.map((act) => (
                          <div
                            key={act.id}
                            className="py-2.5 flex flex-wrap items-start justify-between gap-2"
                          >
                            <div className="min-w-0">
                              <span className="font-medium text-[#252525] dark:text-neutral-100">
                                {act.action}
                              </span>
                              {act.newValue && (
                                <span className="ml-2 text-neutral-500 dark:text-neutral-400">
                                  {act.previousValue ? `${act.previousValue} → ` : ''}
                                  {act.newValue}
                                </span>
                              )}
                            </div>
                            <span className="font-mono text-[11px] tabular-nums text-neutral-400 shrink-0">
                              {act.actor} · {formatShortDateTime(act.timestamp)}
                            </span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              )}
            </div>

            {/* COLLAPSIBLE TICKET INFORMATION PANEL */}
            {infoOpen && (
              <aside className="w-full lg:w-72 xl:w-80 shrink-0 border-t lg:border-t-0 lg:border-l border-[#E5E7EB] dark:border-[#262629] bg-white dark:bg-[#141416] p-4 space-y-5 lg:overflow-y-auto">
                <div className="flex items-center justify-between">
                  <h3 className="font-display text-sm font-bold text-[#252525] dark:text-white">
                    Ticket Information
                  </h3>
                  <button
                    type="button"
                    onClick={() => setInfoOpen(false)}
                    aria-label="Close ticket information"
                    className="p-1 rounded-md text-neutral-400 hover:text-[#252525] dark:hover:text-white cursor-pointer"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>

                {/* Controls */}
                <div className="space-y-3.5 text-xs">
                  <div className="space-y-1">
                    <label className="font-medium text-neutral-600 dark:text-neutral-300 inline-flex items-center gap-1">
                      Ticket Status
                      <InfoTip text={TICKET_STATUS_DESCRIPTIONS[activeTicket.status]} />
                    </label>
                    <select
                      value={activeTicket.status}
                      onChange={(e) =>
                        void handlePatch(
                          { status: e.target.value as TicketStatus, actor: currentActor },
                          `Status updated to ${e.target.value}`
                        )
                      }
                      className={SELECT_CLS}
                    >
                      {TICKET_STATUSES.map((s) => (
                        <option key={s} value={s}>
                          {s}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="space-y-1">
                    <label className="font-medium text-neutral-600 dark:text-neutral-300 inline-flex items-center gap-1">
                      Escalation Status
                      <InfoTip text={ESCALATION_STATUS_DESCRIPTIONS[activeTicket.escalationStatus]} />
                    </label>
                    <select
                      value={activeTicket.escalationStatus}
                      onChange={(e) => {
                        const next = e.target.value as EscalationStatus;
                        if (next === 'Escalated' && activeTicket.escalationStatus === 'None') {
                          setEscalateModalOpen(true);
                          return;
                        }
                        if (next === 'Resolved' && activeTicket.escalationStatus !== 'Resolved') {
                          setClearEscModalOpen(true);
                          return;
                        }
                        void handlePatch(
                          {
                            escalationStatus: next,
                            escalationRequired: next !== 'None',
                            actor: currentActor,
                          },
                          `Escalation set to ${getEscalationStatusLabel(next)}`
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
                      const origReason = getOriginalEscalationReason(activeTicket);
                      if (!origReason || activeTicket.escalationStatus === 'None') return null;
                      return (
                        <p className="text-[11px] text-neutral-500 dark:text-neutral-400 leading-snug pt-0.5">
                          Reason: {origReason}
                        </p>
                      );
                    })()}
                  </div>

                  <div className="space-y-1">
                    <label className="font-medium text-neutral-600 dark:text-neutral-300">
                      Priority
                    </label>
                    <select
                      value={activeTicket.finalUrgency}
                      onChange={(e) =>
                        void handlePatch(
                          {
                            finalUrgency: e.target.value as UrgencyLevel,
                            priorityChangeReason: 'Adjusted from Conversations panel',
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

                  <div className="space-y-1">
                    <label className="font-medium text-neutral-600 dark:text-neutral-300">
                      Department
                    </label>
                    <select
                      value={activeTicket.assignedDepartment}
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

                  <div className="space-y-1">
                    <label className="font-medium text-neutral-600 dark:text-neutral-300">
                      Assigned Agent
                    </label>
                    <div className="flex gap-1.5">
                      <select
                        value={activeTicket.assignedAgent}
                        onChange={(e) =>
                          void handlePatch(
                            { assignedAgent: e.target.value, actor: currentActor },
                            `Assigned to ${e.target.value}`
                          )
                        }
                        className={`${SELECT_CLS} flex-1`}
                      >
                        <option value="Unassigned">Unassigned</option>
                        {settings.agents.map((ag) => (
                          <option key={ag.id} value={ag.name}>
                            {ag.name}
                          </option>
                        ))}
                      </select>
                      {activeTicket.assignedAgent === 'Unassigned' &&
                        activeTicket.suggestedAgent !== 'Unassigned' && (
                          <button
                            type="button"
                            onClick={() =>
                              void handlePatch(
                                {
                                  assignedAgent: activeTicket.suggestedAgent,
                                  actor: currentActor,
                                },
                                `Assigned to ${activeTicket.suggestedAgent}`
                              )
                            }
                            title={`Assign suggested agent: ${activeTicket.suggestedAgent}`}
                            aria-label={`Assign suggested agent ${activeTicket.suggestedAgent}`}
                            className="inline-flex items-center justify-center px-2 rounded-lg border border-[#E5E7EB] dark:border-[#2E2E32] bg-[#F4F4F5] dark:bg-[#222226] text-[#252525] dark:text-neutral-200 hover:border-[#F07878] transition-colors shrink-0 cursor-pointer"
                          >
                            <UserCheck className="w-3.5 h-3.5" />
                          </button>
                        )}
                    </div>
                  </div>
                </div>

                {/* SLA & Metadata Summary */}
                <div className="border-t border-[#E5E7EB] dark:border-[#262629] pt-4 space-y-2.5 text-xs">
                  {activeSla && (
                    <div className="flex items-start justify-between gap-2">
                      <span className="text-neutral-500 inline-flex items-center gap-1">
                        <Clock className="w-3.5 h-3.5" />
                        SLA
                      </span>
                      <div className="text-right">
                        <div
                          className={`font-mono text-[11.5px] font-medium ${
                            activeSla.status === 'Breached'
                              ? 'text-[#A6323C] dark:text-[#FCA5A5]'
                              : activeSla.status === 'At Risk'
                                ? 'text-[#9A5B06] dark:text-[#FCD34D]'
                                : 'text-[#166534] dark:text-[#86EFAC]'
                          }`}
                        >
                          {activeSla.label}
                        </div>
                        <div className="text-[11px] text-neutral-400">
                          Target: {formatDurationLong(activeSla.targetMinutes)}
                        </div>
                      </div>
                    </div>
                  )}

                  <div className="flex items-center justify-between gap-2">
                    <span className="text-neutral-500">Category</span>
                    <span className="font-medium text-[#252525] dark:text-neutral-200">
                      {activeTicket.category}
                    </span>
                  </div>

                  <div className="flex items-center justify-between gap-2">
                    <span className="text-neutral-500">Channel</span>
                    <span className="text-[#252525] dark:text-neutral-200">
                      {activeTicket.channel}
                    </span>
                  </div>

                  {activeTicket.customer.orderId && (
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-neutral-500">Order ID</span>
                      <span className="font-mono text-[#252525] dark:text-neutral-200">
                        #{activeTicket.customer.orderId}
                      </span>
                    </div>
                  )}

                  <div className="flex items-center justify-between gap-2">
                    <span className="text-neutral-500">Created</span>
                    <span className="font-mono text-[11px] text-neutral-600 dark:text-neutral-300">
                      {formatShortDateTime(activeTicket.createdAt)}
                    </span>
                  </div>
                </div>

                {/* Direct link to full AI Analysis */}
                {onOpenResultPage && (
                  <div className="border-t border-[#E5E7EB] dark:border-[#262629] pt-4">
                    <button
                      type="button"
                      onClick={() => onOpenResultPage(activeTicket.id)}
                      className="w-full inline-flex items-center justify-center gap-1.5 rounded-lg border border-[#E5E7EB] dark:border-[#323236] bg-[#F4F4F5] dark:bg-[#1E1E21] hover:border-[#F07878] px-3 py-2 text-xs font-semibold text-[#252525] dark:text-white transition-colors cursor-pointer"
                    >
                      <Sparkles className="w-3.5 h-3.5 text-[#E85D68]" />
                      Open Full AI Analysis
                      <ArrowUpRight className="w-3.5 h-3.5" />
                    </button>
                  </div>
                )}
              </aside>
            )}
          </>
        )}
      </section>

      {/* Escalation Reason Modal */}
      {activeTicket && (
        <>
          <ReasonModal
            open={escalateModalOpen}
            title={`Escalate ${activeTicket.id}?`}
            description="Explain why this complaint needs supervisor or specialist team review."
            label="Reason for escalation"
            placeholder="e.g., Customer reported a duplicate charge requiring billing approval..."
            confirmLabel="Escalate Ticket"
            loading={saving}
            onCancel={() => setEscalateModalOpen(false)}
            onConfirm={(reason) => {
              setEscalateModalOpen(false);
              void handlePatch(
                {
                  escalationStatus: 'Escalated',
                  escalationRequired: true,
                  escalationReason: reason,
                  actor: currentActor,
                },
                `Escalated ${activeTicket.id}`
              );
            }}
          />

          <ReasonModal
            open={clearEscModalOpen}
            title={`Clear escalation for ${activeTicket.id}?`}
            description="Original escalation history is preserved. Clearing escalation does NOT mark the ticket as Resolved."
            label="Reason for clearing escalation"
            placeholder="e.g., Issue reviewed with Billing; continuing in normal support queue."
            confirmLabel="Clear Escalation"
            loading={saving}
            onCancel={() => setClearEscModalOpen(false)}
            onConfirm={(reason) => {
              setClearEscModalOpen(false);
              void handlePatch(
                {
                  escalationStatus: 'Resolved',
                  escalationRequired: true,
                  escalationReason: reason,
                  actor: currentActor,
                },
                `Escalation cleared for ${activeTicket.id}`,
                'Ticket status remains unchanged.'
              );
            }}
          />
        </>
      )}
    </div>
  );
}
