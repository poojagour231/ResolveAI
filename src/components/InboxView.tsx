import { FormEvent, useEffect, useMemo, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  CheckCircle2,
  ClipboardCopy,
  FileText,
  Loader2,
  MessageSquare,
  Plus,
  Search,
  ShieldAlert,
  Sparkles,
  UserCheck,
  Wrench,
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
import { evaluateSla } from '../utils/sla';
import {
  ClassificationBadge,
  EscalationBadge,
  SentimentLabel,
  SlaPill,
  StatusBadge,
  UrgencyBadge,
  formatRelativeTime,
  formatShortDateTime,
} from './StatusVisuals';

interface InboxViewProps {
  complaints: ComplaintRecord[];
  activities: ActivityEntry[];
  notes: InternalNote[];
  settings: WorkspaceSettings;
  currentActor: string;
  selectedTicketId: string | null;
  globalSearch: string;
  onSelectTicket: (ticketId: string) => void;
  onTicketUpdated: (payload: {
    complaint: ComplaintRecord;
    activities: ActivityEntry[];
    notes: InternalNote[];
  }) => void;
  onNavigateToAnalyze: () => void;
}

type InboxTab =
  | 'summary'
  | 'diagnosis'
  | 'resolution'
  | 'conversation'
  | 'notes'
  | 'history';

type InboxFolder = 'all_open' | 'unassigned' | 'critical_high' | 'escalated' | 'resolved' | 'all';

export function InboxView({
  complaints,
  activities,
  notes,
  settings,
  currentActor,
  selectedTicketId,
  globalSearch,
  onSelectTicket,
  onTicketUpdated,
  onNavigateToAnalyze,
}: InboxViewProps) {
  const [folder, setFolder] = useState<InboxFolder>('all_open');
  const [search, setSearch] = useState('');
  const [deptFilter, setDeptFilter] = useState('All');
  const [urgencyFilter, setUrgencyFilter] = useState('All');
  const [activeTab, setActiveTab] = useState<InboxTab>('summary');

  const [saving, setSaving] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);

  const [draftReply, setDraftReply] = useState('');
  const [copilotLoading, setCopilotLoading] = useState(false);
  const [translateLang, setTranslateLang] = useState('Spanish');
  const [copiedDraft, setCopiedDraft] = useState(false);

  const [noteInput, setNoteInput] = useState('');
  const [noteSubmitting, setNoteSubmitting] = useState(false);

  const [verifyFeedback, setVerifyFeedback] = useState('');
  const [verifying, setVerifying] = useState(false);

  const [similarityLoadingId, setSimilarityLoadingId] = useState<string | null>(null);
  const [similarityExplanations, setSimilarityExplanations] = useState<Record<string, string>>({});

  const effectiveQuery = (search || globalSearch).trim().toLowerCase();

  const filteredTickets = useMemo(() => {
    return complaints.filter((c) => {
      if (folder === 'all_open' && c.status === 'Resolved') return false;
      if (folder === 'unassigned' && (c.status === 'Resolved' || c.assignedAgent !== 'Unassigned'))
        return false;
      if (
        folder === 'critical_high' &&
        (c.status === 'Resolved' ||
          (c.finalUrgency !== 'Critical' && c.finalUrgency !== 'High'))
      )
        return false;
      if (
        folder === 'escalated' &&
        (!c.escalationRequired || c.escalationStatus === 'None' || c.escalationStatus === 'Resolved')
      )
        return false;
      if (folder === 'resolved' && c.status !== 'Resolved') return false;

      if (deptFilter !== 'All' && c.assignedDepartment !== deptFilter) return false;
      if (urgencyFilter !== 'All' && c.finalUrgency !== urgencyFilter) return false;

      if (effectiveQuery) {
        const hay = [
          c.id,
          c.title,
          c.customer.name,
          c.customer.email,
          c.customer.orderId,
          c.category,
          c.assignedDepartment,
        ]
          .join(' ')
          .toLowerCase();
        if (!hay.includes(effectiveQuery)) return false;
      }
      return true;
    });
  }, [complaints, folder, deptFilter, urgencyFilter, effectiveQuery]);

  const activeTicket = useMemo(() => {
    if (selectedTicketId) {
      const match = complaints.find((c) => c.id === selectedTicketId);
      if (match) return match;
    }
    return filteredTickets[0] ?? complaints[0] ?? null;
  }, [selectedTicketId, complaints, filteredTickets]);

  useEffect(() => {
    if (activeTicket) {
      setDraftReply(activeTicket.customerReplyDraft);
      setActionError(null);
    }
  }, [activeTicket?.id, activeTicket?.customerReplyDraft]);

  const ticketActivities = useMemo(
    () => (activeTicket ? activities.filter((a) => a.ticketId === activeTicket.id) : []),
    [activities, activeTicket]
  );

  const ticketNotes = useMemo(
    () => (activeTicket ? notes.filter((n) => n.ticketId === activeTicket.id) : []),
    [notes, activeTicket]
  );

  const handlePatch = async (payload: Parameters<typeof api.updateComplaint>[1]) => {
    if (!activeTicket) return;
    setSaving(true);
    setActionError(null);
    try {
      const res = await api.updateComplaint(activeTicket.id, payload);
      onTicketUpdated(res);
    } catch (err) {
      setActionError(err instanceof ApiError ? err.message : 'Unable to update ticket.');
    } finally {
      setSaving(false);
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
    } catch (err) {
      setActionError(err instanceof ApiError ? err.message : 'Unable to save internal note.');
    } finally {
      setNoteSubmitting(false);
    }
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
    } catch (err) {
      setActionError(err instanceof ApiError ? err.message : 'Unable to run Reply Copilot.');
    } finally {
      setCopilotLoading(false);
    }
  };

  const handleVerifyResolution = async (
    outcome: 'Resolved' | 'Partially Resolved' | 'Unresolved'
  ) => {
    if (!activeTicket) return;
    setVerifying(true);
    setActionError(null);
    try {
      const res = await api.verifyResolution(activeTicket.id, {
        outcome,
        customerFeedback: verifyFeedback.trim() || undefined,
        actor: currentActor,
      });
      setVerifyFeedback('');
      onTicketUpdated(res);
    } catch (err) {
      setActionError(err instanceof ApiError ? err.message : 'Verification update failed.');
    } finally {
      setVerifying(false);
    }
  };

  const handleGenerateHandoff = async () => {
    if (!activeTicket) return;
    setSaving(true);
    setActionError(null);
    try {
      const res = await api.generateHandoffReport(activeTicket.id, currentActor);
      onTicketUpdated(res);
    } catch (err) {
      setActionError(err instanceof ApiError ? err.message : 'Unable to build handoff report.');
    } finally {
      setSaving(false);
    }
  };

  const handleExplainSimilarity = async (candidateId: string) => {
    if (!activeTicket) return;
    setSimilarityLoadingId(candidateId);
    try {
      const res = await api.explainSimilarity(activeTicket.id, candidateId);
      setSimilarityExplanations((prev) => ({
        ...prev,
        [`${activeTicket.id}:${candidateId}`]: res.explanation,
      }));
    } catch (err) {
      setActionError(err instanceof ApiError ? err.message : 'Unable to compare tickets.');
    } finally {
      setSimilarityLoadingId(null);
    }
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
    { id: 'all', label: 'All Tickets', count: complaints.length },
  ];

  const tabs: Array<{ id: InboxTab; label: string }> = [
    { id: 'summary', label: 'Summary' },
    { id: 'diagnosis', label: 'AI Diagnosis' },
    { id: 'resolution', label: 'Resolution Plan' },
    { id: 'conversation', label: 'Conversation' },
    { id: 'notes', label: `Internal Notes (${ticketNotes.length})` },
    { id: 'history', label: 'Activity History' },
  ];

  return (
    <div className="h-[calc(100vh-3.5rem)] flex flex-col lg:flex-row overflow-hidden">
      {/* Left Panel: Queue Views & Filters */}
      <div className="w-full lg:w-56 shrink-0 border-b lg:border-b-0 lg:border-r border-slate-200 dark:border-[#26344B] bg-white dark:bg-[#0D1424] p-3 flex flex-col gap-4 overflow-y-auto">
        <div className="flex items-center justify-between">
          <span className="text-xs font-semibold text-slate-900 dark:text-[#F8FAFC]">
            Inbox Views
          </span>
          <button
            type="button"
            onClick={onNavigateToAnalyze}
            className="p-1 rounded bg-[#8B5CF6] text-white hover:bg-[#7C3AED]"
            title="New Diagnosis"
          >
            <Plus className="w-3.5 h-3.5" />
          </button>
        </div>

        <div className="space-y-0.5">
          {folderItems.map((f) => (
            <button
              key={f.id}
              type="button"
              onClick={() => setFolder(f.id)}
              className={`w-full flex items-center justify-between px-2.5 py-1.5 rounded text-xs transition-colors ${
                folder === f.id
                  ? 'bg-[#8B5CF6]/15 text-[#7C3AED] dark:text-[#A78BFA] font-medium'
                  : 'text-slate-600 dark:text-[#94A3B8] hover:bg-slate-100 dark:hover:bg-[#17243A]'
              }`}
            >
              <span>{f.label}</span>
              <span className="font-mono text-[11px] tabular-nums">{f.count}</span>
            </button>
          ))}
        </div>

        <div className="space-y-2.5 pt-3 border-t border-slate-200 dark:border-[#26344B]">
          <div className="text-[11px] font-medium text-slate-500 dark:text-[#94A3B8]">Filters</div>
          <select
            value={deptFilter}
            onChange={(e) => setDeptFilter(e.target.value)}
            className="w-full rounded border border-slate-300 dark:border-[#26344B] bg-slate-50 dark:bg-[#0B1020] px-2 py-1.5 text-xs"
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
            className="w-full rounded border border-slate-300 dark:border-[#26344B] bg-slate-50 dark:bg-[#0B1020] px-2 py-1.5 text-xs"
          >
            <option value="All">All Urgencies</option>
            {URGENCY_LEVELS.map((u) => (
              <option key={u} value={u}>
                {u}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Center Panel: Ticket Queue */}
      <div className="w-full lg:w-80 xl:w-96 shrink-0 border-b lg:border-b-0 lg:border-r border-slate-200 dark:border-[#26344B] bg-white dark:bg-[#111B2E] flex flex-col min-h-[260px] lg:min-h-0">
        <div className="p-3 border-b border-slate-200 dark:border-[#26344B]">
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Filter inbox queue..."
              className="w-full rounded-md border border-slate-300 dark:border-[#26344B] bg-slate-50 dark:bg-[#0B1020] pl-8 pr-3 py-1.5 text-xs"
            />
          </div>
        </div>

        <div className="flex-1 overflow-y-auto divide-y divide-slate-200 dark:divide-[#26344B]">
          {filteredTickets.length === 0 ? (
            <div className="p-8 text-center text-xs text-slate-500">
              No tickets match this inbox view.
            </div>
          ) : (
            filteredTickets.map((c) => {
              const selected = activeTicket?.id === c.id;
              const sla = evaluateSla(c, settings.slaPoliciesMinutes);
              return (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => onSelectTicket(c.id)}
                  className={`w-full text-left p-3.5 space-y-1.5 transition-colors ${
                    selected
                      ? 'bg-[#8B5CF6]/10'
                      : 'hover:bg-slate-50 dark:hover:bg-[#17243A]/70'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5">
                      <span className="font-mono text-[11px] font-semibold text-[#22D3EE]">
                        {c.id}
                      </span>
                      <UrgencyBadge urgency={c.finalUrgency} />
                      <StatusBadge status={c.status} />
                    </div>
                    <SlaPill sla={sla} />
                  </div>
                  <div className="text-xs font-medium text-slate-900 dark:text-[#F8FAFC] line-clamp-2">
                    {c.title}
                  </div>
                  <div className="flex items-center justify-between gap-2 text-[11px] text-slate-500 dark:text-[#94A3B8]">
                    <span className="truncate">
                      {c.customer.name} · {c.assignedDepartment}
                    </span>
                    <span className="shrink-0 font-mono">{formatRelativeTime(c.updatedAt)}</span>
                  </div>
                  {c.escalationStatus !== 'None' && (
                    <div>
                      <EscalationBadge status={c.escalationStatus} />
                    </div>
                  )}
                </button>
              );
            })
          )}
        </div>
      </div>

      {/* Right Panel: Detailed Workspace */}
      <div className="flex-1 min-w-0 bg-slate-50 dark:bg-[#0B1020] flex flex-col overflow-hidden">
        {!activeTicket ? (
          <div className="flex-1 flex items-center justify-center p-8 text-xs text-slate-500">
            Select a ticket from the queue to inspect diagnosis, troubleshooting, and controls.
          </div>
        ) : (
          <>
            {/* Ticket Sticky Header & Controls */}
            <div className="p-4 sm:p-5 lg:px-6 border-b border-slate-200 dark:border-[#26344B] bg-white dark:bg-[#111B2E] space-y-4">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="space-y-1 min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono text-sm font-semibold text-[#22D3EE]">
                      {activeTicket.id}
                    </span>
                    <UrgencyBadge urgency={activeTicket.finalUrgency} />
                    <SentimentLabel sentiment={activeTicket.sentiment} />
                    <SlaPill
                      sla={evaluateSla(activeTicket, settings.slaPoliciesMinutes)}
                    />
                  </div>
                  <h2 className="text-base font-semibold leading-snug text-slate-900 dark:text-[#F8FAFC]">
                    {activeTicket.title}
                  </h2>
                  <div className="break-words text-xs leading-relaxed text-slate-500 dark:text-[#94A3B8]">
                    {activeTicket.customer.name}
                    {activeTicket.customer.email ? ` · ${activeTicket.customer.email}` : ''}
                    {activeTicket.customer.orderId ? ` · Order #${activeTicket.customer.orderId}` : ''}
                    {activeTicket.customer.attachmentRef
                      ? ` · Attachment: ${activeTicket.customer.attachmentRef}`
                      : ''}
                  </div>
                </div>
                {saving && (
                  <span className="inline-flex items-center gap-1 text-xs text-[#8B5CF6]">
                    <Loader2 className="w-3.5 h-3.5 animate-spin" /> Saving...
                  </span>
                )}
              </div>

              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                <div className="flex min-w-0 items-center justify-between gap-3 rounded-lg border border-[#22D3EE]/25 bg-[#22D3EE]/5 px-3 py-2.5">
                  <div className="min-w-0">
                    <div className="text-xs font-semibold text-slate-200">Lifecycle status</div>
                    <p className="mt-0.5 text-xs text-slate-500 dark:text-[#94A3B8]">
                      Progress through the support workflow
                    </p>
                  </div>
                  <StatusBadge status={activeTicket.status} />
                </div>
                <div className="flex min-w-0 items-center justify-between gap-3 rounded-lg border border-[#8B5CF6]/25 bg-[#8B5CF6]/5 px-3 py-2.5">
                  <div className="min-w-0">
                    <div className="text-xs font-semibold text-slate-200">Escalation status</div>
                    <p className="mt-0.5 text-xs text-slate-500 dark:text-[#94A3B8]">
                      {activeTicket.escalationStatus === 'None'
                        ? 'No additional review is active'
                        : 'Additional priority review is active'}
                    </p>
                  </div>
                  {activeTicket.escalationStatus === 'None' ? (
                    <span className="shrink-0 rounded border border-slate-500/30 bg-slate-500/10 px-2 py-0.5 text-xs text-slate-400">
                      None
                    </span>
                  ) : (
                    <EscalationBadge status={activeTicket.escalationStatus} />
                  )}
                </div>
              </div>

              {actionError && (
                <div className="rounded border border-[#EF4444]/40 bg-[#EF4444]/10 px-3 py-2 text-xs text-[#EF4444]">
                  {actionError}
                </div>
              )}

              {/* Quick Assignment & Workflow Controls */}
              <div className="grid grid-cols-1 gap-3 text-sm sm:grid-cols-2">
                <div>
                  <label className="mb-1.5 block text-xs font-medium text-slate-500 dark:text-[#94A3B8]">
                    Lifecycle Status
                  </label>
                  <select
                    value={activeTicket.status}
                    onChange={(e) =>
                      void handlePatch({
                        status: e.target.value as TicketStatus,
                        actor: currentActor,
                      })
                    }
                    className="w-full min-w-0 rounded-lg border border-slate-300 bg-slate-50 px-3 py-2 text-sm dark:border-[#26344B] dark:bg-[#0B1020] dark:text-slate-100"
                  >
                    {TICKET_STATUSES.map((s) => (
                      <option key={s} value={s}>
                        {s}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="mb-1.5 block text-xs font-medium text-slate-500 dark:text-[#94A3B8]">
                    Escalation Status
                  </label>
                  <select
                    value={activeTicket.escalationStatus}
                    onChange={(e) =>
                      void handlePatch({
                        escalationStatus: e.target.value as EscalationStatus,
                        escalationRequired: e.target.value !== 'None',
                        actor: currentActor,
                      })
                    }
                    className="w-full min-w-0 rounded-lg border border-slate-300 bg-slate-50 px-3 py-2 text-sm dark:border-[#26344B] dark:bg-[#0B1020] dark:text-slate-100"
                  >
                    {ESCALATION_STATUSES.map((es) => (
                      <option key={es} value={es}>
                        {es}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="mb-1.5 block text-xs font-medium text-slate-500 dark:text-[#94A3B8]">
                    Priority / Urgency
                  </label>
                  <select
                    value={activeTicket.finalUrgency}
                    onChange={(e) =>
                      void handlePatch({
                        finalUrgency: e.target.value as UrgencyLevel,
                        priorityChangeReason: 'Adjusted from Inbox workspace',
                        actor: currentActor,
                      })
                    }
                    className="w-full min-w-0 rounded-lg border border-slate-300 bg-slate-50 px-3 py-2 text-sm dark:border-[#26344B] dark:bg-[#0B1020] dark:text-slate-100"
                  >
                    {URGENCY_LEVELS.map((u) => (
                      <option key={u} value={u}>
                        {u}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="mb-1.5 block text-xs font-medium text-slate-500 dark:text-[#94A3B8]">
                    Department
                  </label>
                  <select
                    title={activeTicket.assignedDepartment}
                    value={activeTicket.assignedDepartment}
                    onChange={(e) =>
                      void handlePatch({
                        assignedDepartment: e.target.value,
                        actor: currentActor,
                      })
                    }
                    className="w-full min-w-0 rounded-lg border border-slate-300 bg-slate-50 px-3 py-2 text-sm dark:border-[#26344B] dark:bg-[#0B1020] dark:text-slate-100"
                  >
                    {settings.departments.map((d) => (
                      <option key={d} value={d}>
                        {d}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="mb-1.5 block text-xs font-medium text-slate-500 dark:text-[#94A3B8]">
                    Assigned Agent
                  </label>
                  <div className="flex min-w-0 gap-2">
                    <select
                      title={activeTicket.assignedAgent}
                      value={activeTicket.assignedAgent}
                      onChange={(e) =>
                        void handlePatch({
                          assignedAgent: e.target.value,
                          actor: currentActor,
                        })
                      }
                      className="w-full min-w-0 flex-1 rounded-lg border border-slate-300 bg-slate-50 px-3 py-2 text-sm dark:border-[#26344B] dark:bg-[#0B1020] dark:text-slate-100"
                    >
                      <option value="Unassigned">Unassigned</option>
                      {settings.agents.map((ag) => (
                        <option key={ag.id} value={ag.name}>
                          {ag.name} ({ag.department.split(' ')[0]})
                        </option>
                      ))}
                    </select>
                    {activeTicket.assignedAgent === 'Unassigned' &&
                      activeTicket.suggestedAgent !== 'Unassigned' && (
                        <button
                          type="button"
                          onClick={() =>
                            void handlePatch({
                              assignedAgent: activeTicket.suggestedAgent,
                              actor: currentActor,
                            })
                          }
                          title={`Assign suggested agent: ${activeTicket.suggestedAgent}`}
                          className="px-2 py-1 rounded bg-[#22D3EE]/15 text-[#0284C7] dark:text-[#22D3EE] border border-[#22D3EE]/35 text-[11px] font-medium shrink-0"
                        >
                          <UserCheck className="w-3.5 h-3.5" />
                        </button>
                      )}
                  </div>
                </div>
              </div>

              <div
                role="group"
                aria-label="Ticket detail sections"
                className="grid grid-cols-2 gap-1.5 border-t border-[#26344B] pt-3 sm:grid-cols-3 2xl:grid-cols-6"
              >
                {tabs.map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    aria-pressed={activeTab === tab.id}
                    onClick={() => setActiveTab(tab.id)}
                    className={`w-full min-w-0 rounded-md px-2 py-2 text-center text-xs font-medium leading-4 transition-colors ${
                      activeTab === tab.id
                        ? 'bg-[#8B5CF6] text-white'
                        : 'text-slate-600 dark:text-[#94A3B8] hover:bg-slate-100 dark:hover:bg-[#17243A]'
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>
            </div>

            {/* Tab Content Area */}
            <div className="flex-1 overflow-y-auto p-5 lg:p-6 space-y-5">
              {/* TAB 1: SUMMARY */}
              {activeTab === 'summary' && (
                <div className="space-y-5 max-w-4xl">
                  <div className="rounded-lg border border-slate-200 dark:border-[#26344B] bg-white dark:bg-[#111B2E] p-4 space-y-3">
                    <div className="text-xs font-semibold text-slate-900 dark:text-[#F8FAFC]">
                      Original Customer Complaint
                    </div>
                    <p className="text-xs text-slate-700 dark:text-[#F8FAFC] whitespace-pre-wrap leading-relaxed">
                      {activeTicket.description}
                    </p>
                    <div className="pt-3 border-t border-slate-200 dark:border-[#26344B] text-xs space-y-1">
                      <div className="font-semibold text-[#22D3EE]">
                        Recommended Next Team Action
                      </div>
                      <p className="text-slate-600 dark:text-[#94A3B8]">
                        {activeTicket.recommendedAction}
                      </p>
                      <div className="text-[11px] text-slate-500 pt-1">
                        <strong>Priority Basis:</strong> {activeTicket.priorityReason}
                      </div>
                    </div>
                  </div>

                  {/* Separated Lifecycle & SLA Timestamps (Bug 4 fix) */}
                  <div className="rounded-lg border border-slate-200 dark:border-[#26344B] bg-white dark:bg-[#111B2E] p-4 space-y-3">
                    <div className="text-xs font-semibold text-slate-900 dark:text-[#F8FAFC]">
                      Lifecycle & SLA Timestamps
                    </div>
                    <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 text-xs">
                      <div>
                        <div className="text-[11px] text-slate-500 dark:text-[#94A3B8]">
                          Original Contact Time
                        </div>
                        <div className="font-mono mt-0.5">
                          {formatShortDateTime(activeTicket.originalContactAt)}
                        </div>
                      </div>
                      <div>
                        <div className="text-[11px] text-slate-500 dark:text-[#94A3B8]">
                          Ticket Created
                        </div>
                        <div className="font-mono mt-0.5">
                          {formatShortDateTime(activeTicket.createdAt)}
                        </div>
                      </div>
                      <div>
                        <div className="text-[11px] text-slate-500 dark:text-[#94A3B8]">
                          SLA Clock Start
                        </div>
                        <div className="font-mono mt-0.5">
                          {formatShortDateTime(activeTicket.slaStartAt)}
                        </div>
                      </div>
                      <div>
                        <div className="text-[11px] text-slate-500 dark:text-[#94A3B8]">
                          First Response / Review
                        </div>
                        <div className="font-mono mt-0.5">
                          {formatShortDateTime(activeTicket.firstRespondedAt)}
                        </div>
                      </div>
                      <div>
                        <div className="text-[11px] text-slate-500 dark:text-[#94A3B8]">
                          Last Customer Response
                        </div>
                        <div className="font-mono mt-0.5">
                          {formatShortDateTime(activeTicket.lastCustomerResponseAt)}
                        </div>
                      </div>
                      <div>
                        <div className="text-[11px] text-slate-500 dark:text-[#94A3B8]">
                          Resolved At
                        </div>
                        <div className="font-mono mt-0.5">
                          {formatShortDateTime(activeTicket.resolvedAt)}
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* Duplicate / Recurring Candidates */}
                  {activeTicket.duplicateSuggestions.length > 0 && (
                    <div className="rounded-lg border border-slate-200 dark:border-[#26344B] bg-white dark:bg-[#111B2E] p-4 space-y-3">
                      <div className="flex items-center gap-2 text-xs font-semibold text-[#F59E0B]">
                        <AlertTriangle className="w-4 h-4" />
                        Related / Potential Duplicate Tickets (Review Suggested)
                      </div>
                      <div className="space-y-2">
                        {activeTicket.duplicateSuggestions.map((dup) => {
                          const expKey = `${activeTicket.id}:${dup.ticketId}`;
                          const exp = similarityExplanations[expKey];
                          return (
                            <div
                              key={dup.ticketId}
                              className="rounded border border-slate-200 dark:border-[#26344B] bg-slate-50 dark:bg-[#17243A] p-3 text-xs space-y-1.5"
                            >
                              <div className="flex items-center justify-between gap-2">
                                <button
                                  type="button"
                                  onClick={() => onSelectTicket(dup.ticketId)}
                                  className="font-mono font-semibold text-[#22D3EE] hover:underline"
                                >
                                  {dup.ticketId} · {dup.title}
                                </button>
                                <span className="font-mono text-[11px] text-slate-400">
                                  {Math.round(dup.similarityScore * 100)}% match
                                  {dup.sameOrderId ? ' · Same Order ID' : ''}
                                </span>
                              </div>
                              <div className="flex items-center gap-2">
                                <button
                                  type="button"
                                  disabled={similarityLoadingId === dup.ticketId}
                                  onClick={() => void handleExplainSimilarity(dup.ticketId)}
                                  className="text-[11px] text-[#8B5CF6] hover:underline flex items-center gap-1"
                                >
                                  <Sparkles className="w-3 h-3" />
                                  {similarityLoadingId === dup.ticketId
                                    ? 'Comparing with OpenRouter...'
                                    : 'Compare with OpenRouter AI'}
                                </button>
                              </div>
                              {exp && (
                                <p className="text-[11px] text-slate-600 dark:text-[#94A3B8] pt-1">
                                  {exp}
                                </p>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  )}
                </div>
              )}

              {/* TAB 2: AI DIAGNOSIS */}
              {activeTab === 'diagnosis' && (
                <div className="space-y-4 max-w-4xl">
                  <div className="rounded-lg border border-slate-200 dark:border-[#26344B] bg-white dark:bg-[#111B2E] p-5 space-y-4 text-xs">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2 text-sm font-semibold">
                        <Wrench className="w-4 h-4 text-[#22D3EE]" />
                        Structured Problem Diagnosis
                      </div>
                      <span className="font-mono text-xs text-[#8B5CF6]">
                        AI-Generated Confidence Estimate:{' '}
                        {Math.round(activeTicket.diagnosis.confidenceEstimate * 100)}%
                      </span>
                    </div>
                    <p className="text-[11px] text-slate-500 dark:text-[#94A3B8]">
                      <strong>Limitations:</strong> {activeTicket.diagnosis.confidenceLimitations}
                    </p>

                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                      <div className="rounded bg-slate-50 dark:bg-[#17243A] border border-slate-200 dark:border-[#26344B] p-3 space-y-1.5">
                        <div className="font-semibold">Problem Statement</div>
                        <p className="text-slate-600 dark:text-[#94A3B8]">
                          {activeTicket.diagnosis.problemStatement}
                        </p>
                        <div className="font-semibold pt-1">Customer Intent</div>
                        <p className="text-slate-600 dark:text-[#94A3B8]">
                          {activeTicket.diagnosis.customerIntent}
                        </p>
                        <div className="font-semibold pt-1">Affected Functionality</div>
                        <p className="text-slate-600 dark:text-[#94A3B8]">
                          {activeTicket.diagnosis.affectedFunctionality}
                        </p>
                      </div>
                      <div className="rounded bg-slate-50 dark:bg-[#17243A] border border-slate-200 dark:border-[#26344B] p-3 space-y-1.5">
                        <div className="font-semibold">Root Cause Hypothesis (Unverified)</div>
                        <p className="text-slate-600 dark:text-[#94A3B8]">
                          {activeTicket.diagnosis.rootCauseHypothesis}
                        </p>
                        <div className="font-semibold pt-1">Supporting Evidence</div>
                        <ul className="list-disc pl-4 text-slate-600 dark:text-[#94A3B8]">
                          {activeTicket.diagnosis.supportingEvidence.map((e, idx) => (
                            <li key={idx}>{e}</li>
                          ))}
                        </ul>
                      </div>
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                      <div>
                        <div className="font-semibold text-[#16A34A] dark:text-[#22C55E] mb-1">
                          Confirmed Facts
                        </div>
                        <ul className="list-disc pl-4 space-y-1 text-slate-600 dark:text-[#94A3B8]">
                          {activeTicket.diagnosis.confirmedFacts.map((f, idx) => (
                            <li key={idx}>{f}</li>
                          ))}
                        </ul>
                      </div>
                      <div>
                        <div className="font-semibold text-[#D97706] dark:text-[#F59E0B] mb-1">
                          Possible Causes
                        </div>
                        <ul className="list-disc pl-4 space-y-1 text-slate-600 dark:text-[#94A3B8]">
                          {activeTicket.diagnosis.possibleCauses.map((c, idx) => (
                            <li key={idx}>{c}</li>
                          ))}
                        </ul>
                      </div>
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-3 gap-4 pt-3 border-t border-slate-200 dark:border-[#26344B]">
                      <div>
                        <div className="font-semibold mb-1">Missing Information</div>
                        {activeTicket.diagnosis.missingInformation.length === 0 ? (
                          <span className="text-slate-500">None flagged.</span>
                        ) : (
                          <ul className="list-disc pl-4 space-y-1 text-slate-600 dark:text-[#94A3B8]">
                            {activeTicket.diagnosis.missingInformation.map((m, i) => (
                              <li key={i}>{m}</li>
                            ))}
                          </ul>
                        )}
                      </div>
                      <div>
                        <div className="font-semibold mb-1">Diagnostic Questions</div>
                        {activeTicket.diagnosis.diagnosticQuestions.length === 0 ? (
                          <span className="text-slate-500">None pending.</span>
                        ) : (
                          <ul className="list-disc pl-4 space-y-1 text-slate-600 dark:text-[#94A3B8]">
                            {activeTicket.diagnosis.diagnosticQuestions.map((q, i) => (
                              <li key={i}>{q}</li>
                            ))}
                          </ul>
                        )}
                      </div>
                      <div>
                        <div className="font-semibold mb-1">Investigation Steps</div>
                        <ul className="list-disc pl-4 space-y-1 text-slate-600 dark:text-[#94A3B8]">
                          {activeTicket.diagnosis.recommendedInvestigationSteps.map((s, i) => (
                            <li key={i}>{s}</li>
                          ))}
                        </ul>
                      </div>
                    </div>

                    {activeTicket.diagnosis.contradictions.length > 0 && (
                      <div className="rounded border border-[#F59E0B]/40 bg-[#F59E0B]/10 p-3">
                        <div className="font-semibold text-[#F59E0B] mb-1">
                          Contradictions / Conflicts Detected
                        </div>
                        <ul className="list-disc pl-4 space-y-0.5 text-slate-700 dark:text-[#F8FAFC]">
                          {activeTicket.diagnosis.contradictions.map((c, i) => (
                            <li key={i}>{c}</li>
                          ))}
                        </ul>
                      </div>
                    )}
                  </div>
                </div>
              )}

              {/* TAB 3: RESOLUTION PLAN */}
              {activeTab === 'resolution' && (
                <div className="space-y-4 max-w-4xl">
                  <div className="rounded-lg border border-slate-200 dark:border-[#26344B] bg-white dark:bg-[#111B2E] p-5 space-y-4 text-xs">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <ClassificationBadge
                        classification={activeTicket.resolutionPlan.solutionClassification}
                      />
                      <span className="font-mono text-slate-500">
                        Verification: {activeTicket.resolutionPlan.verificationStatus}
                        {activeTicket.resolutionPlan.resolutionType
                          ? ` · ${activeTicket.resolutionPlan.resolutionType}`
                          : ''}
                      </span>
                    </div>

                    {activeTicket.resolutionPlan.citedKnowledgeTitles.length > 0 && (
                      <div className="text-[11px] text-slate-500 dark:text-[#94A3B8]">
                        Knowledge Base References:{' '}
                        <span className="text-[#22D3EE]">
                          {activeTicket.resolutionPlan.citedKnowledgeTitles.join(' · ')}
                        </span>
                      </div>
                    )}

                    <div className="rounded bg-slate-50 dark:bg-[#17243A] border border-slate-200 dark:border-[#26344B] p-3 space-y-1">
                      <div className="font-semibold">Customer-Friendly Explanation</div>
                      <p className="text-slate-600 dark:text-[#94A3B8]">
                        {activeTicket.resolutionPlan.customerFriendlyExplanation}
                      </p>
                    </div>

                    <div className="space-y-2">
                      <div className="font-semibold">Troubleshooting Steps</div>
                      {activeTicket.resolutionPlan.troubleshootingSteps.map((st) => (
                        <div
                          key={st.stepNumber}
                          className="rounded border border-slate-200 dark:border-[#26344B] p-3 space-y-1"
                        >
                          <div className="font-semibold">
                            <span className="font-mono text-[#8B5CF6] mr-1.5">
                              Step {st.stepNumber}.
                            </span>
                            {st.title}
                          </div>
                          <p className="text-slate-600 dark:text-[#94A3B8]">{st.instruction}</p>
                          <div className="text-[11px] text-[#22D3EE]">
                            Expected: {st.expectedOutcome}
                          </div>
                        </div>
                      ))}
                    </div>

                    {/* Verification Loop */}
                    <div className="pt-3 border-t border-slate-200 dark:border-[#26344B] space-y-2.5">
                      <div className="font-semibold">
                        {activeTicket.resolutionPlan.verificationPrompt}
                      </div>
                      <textarea
                        rows={2}
                        value={verifyFeedback}
                        onChange={(e) => setVerifyFeedback(e.target.value)}
                        placeholder="Record customer feedback after attempting steps..."
                        className="w-full rounded border border-slate-300 dark:border-[#26344B] bg-slate-50 dark:bg-[#0B1020] px-3 py-2 text-xs"
                      />
                      <div className="flex flex-wrap gap-2">
                        <button
                          type="button"
                          disabled={verifying}
                          onClick={() => void handleVerifyResolution('Resolved')}
                          className="px-3 py-1.5 rounded bg-[#22C55E] hover:bg-[#16A34A] text-white font-medium flex items-center gap-1.5 disabled:opacity-50"
                        >
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          Yes, problem resolved
                        </button>
                        <button
                          type="button"
                          disabled={verifying}
                          onClick={() => void handleVerifyResolution('Partially Resolved')}
                          className="px-3 py-1.5 rounded border border-[#F59E0B]/40 bg-[#F59E0B]/15 text-[#D97706] dark:text-[#F59E0B] font-medium disabled:opacity-50"
                        >
                          Partially resolved
                        </button>
                        <button
                          type="button"
                          disabled={verifying}
                          onClick={() => void handleVerifyResolution('Unresolved')}
                          className="px-3 py-1.5 rounded border border-[#EF4444]/40 bg-[#EF4444]/15 text-[#EF4444] font-medium flex items-center gap-1.5 disabled:opacity-50"
                        >
                          <ShieldAlert className="w-3.5 h-3.5" />
                          No, problem still exists
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleGenerateHandoff()}
                          className="ml-auto px-3 py-1.5 rounded border border-slate-300 dark:border-[#26344B] hover:bg-slate-100 dark:hover:bg-[#17243A] font-medium flex items-center gap-1.5"
                        >
                          <FileText className="w-3.5 h-3.5" />
                          Refresh Handoff Report
                        </button>
                      </div>
                    </div>

                    {activeTicket.resolutionPlan.handoffReport && (
                      <div className="rounded border border-[#8B5CF6]/35 bg-[#8B5CF6]/5 p-4 space-y-2">
                        <div className="font-semibold text-[#8B5CF6]">
                          Human Support Handoff Dossier
                        </div>
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-slate-600 dark:text-[#94A3B8]">
                          <div>
                            <strong>AI Diagnosis:</strong>{' '}
                            {activeTicket.resolutionPlan.handoffReport.aiDiagnosis}
                          </div>
                          <div>
                            <strong>Target Team:</strong>{' '}
                            {activeTicket.resolutionPlan.handoffReport.recommendedDepartment}
                          </div>
                          <div>
                            <strong>Attempted Solutions:</strong>
                            <ul className="list-disc pl-4 mt-1">
                              {activeTicket.resolutionPlan.handoffReport.attemptedSolutions.map(
                                (s, idx) => (
                                  <li key={idx}>{s}</li>
                                )
                              )}
                            </ul>
                          </div>
                          <div>
                            <strong>Customer Responses & Notes:</strong>
                            {activeTicket.resolutionPlan.handoffReport.customerResponses.length ===
                            0 ? (
                              <div className="mt-1">No follow-up responses logged yet.</div>
                            ) : (
                              <ul className="list-disc pl-4 mt-1">
                                {activeTicket.resolutionPlan.handoffReport.customerResponses.map(
                                  (r, idx) => (
                                    <li key={idx}>{r}</li>
                                  )
                                )}
                              </ul>
                            )}
                          </div>
                        </div>
                      </div>
                    )}
                  </div>
                </div>
              )}

              {/* TAB 4: CONVERSATION & REPLY COPILOT */}
              {activeTab === 'conversation' && (
                <div className="space-y-4 max-w-4xl">
                  <div className="rounded-lg border border-slate-200 dark:border-[#26344B] bg-white dark:bg-[#111B2E] p-5 space-y-4 text-xs">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <div className="flex items-center gap-2 text-sm font-semibold">
                          <MessageSquare className="w-4 h-4 text-[#8B5CF6]" />
                          Reply Draft Copilot
                        </div>
                        <p className="text-[11px] text-slate-500 dark:text-[#94A3B8] mt-0.5">
                          Drafts are stored locally for agent review. No external email or SMS
                          sending integration is connected.
                        </p>
                      </div>
                      <span
                        className={`px-2 py-0.5 rounded font-mono text-[11px] border ${
                          activeTicket.replyDraftStatus === 'Reviewed'
                            ? 'border-[#22C55E]/35 bg-[#22C55E]/15 text-[#22C55E]'
                            : 'border-[#F59E0B]/35 bg-[#F59E0B]/15 text-[#F59E0B]'
                        }`}
                      >
                        Draft Status: {activeTicket.replyDraftStatus}
                      </span>
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5">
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
                          className="px-2.5 py-1.5 rounded border border-slate-200 dark:border-[#26344B] bg-slate-50 dark:bg-[#17243A] hover:border-[#8B5CF6] text-xs font-medium disabled:opacity-50"
                        >
                          {m.label}
                        </button>
                      ))}
                      <div className="flex items-center gap-1 ml-auto">
                        <select
                          value={translateLang}
                          onChange={(e) => setTranslateLang(e.target.value)}
                          className="rounded border border-slate-300 dark:border-[#26344B] bg-slate-50 dark:bg-[#0B1020] px-2 py-1 text-xs"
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
                          className="px-2.5 py-1.5 rounded border border-slate-200 dark:border-[#26344B] bg-slate-50 dark:bg-[#17243A] hover:border-[#22D3EE] text-xs font-medium disabled:opacity-50"
                        >
                          Translate
                        </button>
                      </div>
                    </div>

                    <textarea
                      rows={8}
                      value={draftReply}
                      onChange={(e) => setDraftReply(e.target.value)}
                      className="w-full rounded-md border border-slate-300 dark:border-[#26344B] bg-slate-50 dark:bg-[#0B1020] p-3 text-xs leading-relaxed"
                    />

                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          disabled={saving}
                          onClick={() =>
                            void handlePatch({
                              customerReplyDraft: draftReply,
                              actor: currentActor,
                            })
                          }
                          className="px-3.5 py-1.5 rounded-md bg-[#8B5CF6] hover:bg-[#7C3AED] text-white font-medium"
                        >
                          Save Draft
                        </button>
                        <button
                          type="button"
                          disabled={saving}
                          onClick={() =>
                            void handlePatch({
                              customerReplyDraft: draftReply,
                              replyDraftStatus:
                                activeTicket.replyDraftStatus === 'Reviewed'
                                  ? 'Unreviewed'
                                  : 'Reviewed',
                              actor: currentActor,
                            })
                          }
                          className="px-3.5 py-1.5 rounded-md border border-[#22C55E]/40 bg-[#22C55E]/15 text-[#16A34A] dark:text-[#22C55E] font-medium"
                        >
                          {activeTicket.replyDraftStatus === 'Reviewed'
                            ? 'Mark Unreviewed'
                            : 'Mark as Reviewed'}
                        </button>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          void navigator.clipboard?.writeText(draftReply);
                          setCopiedDraft(true);
                          setTimeout(() => setCopiedDraft(false), 1800);
                        }}
                        className="px-3 py-1.5 rounded border border-slate-300 dark:border-[#26344B] text-xs flex items-center gap-1.5"
                      >
                        <ClipboardCopy className="w-3.5 h-3.5" />
                        {copiedDraft ? 'Copied' : 'Copy Draft'}
                      </button>
                    </div>
                  </div>
                </div>
              )}

              {/* TAB 5: INTERNAL NOTES */}
              {activeTab === 'notes' && (
                <div className="space-y-4 max-w-3xl">
                  <form
                    onSubmit={handleAddNote}
                    className="rounded-lg border border-slate-200 dark:border-[#26344B] bg-white dark:bg-[#111B2E] p-4 space-y-3"
                  >
                    <div className="text-xs font-semibold">Add Internal Team Note</div>
                    <textarea
                      rows={3}
                      value={noteInput}
                      onChange={(e) => setNoteInput(e.target.value)}
                      placeholder="Record billing lookup findings, carrier trace IDs, or escalation context..."
                      className="w-full rounded border border-slate-300 dark:border-[#26344B] bg-slate-50 dark:bg-[#0B1020] p-2.5 text-xs"
                    />
                    <button
                      type="submit"
                      disabled={noteSubmitting || !noteInput.trim()}
                      className="px-3.5 py-1.5 rounded bg-[#8B5CF6] hover:bg-[#7C3AED] text-white text-xs font-medium disabled:opacity-50"
                    >
                      {noteSubmitting ? 'Saving...' : 'Post Internal Note'}
                    </button>
                  </form>

                  <div className="space-y-2.5">
                    {ticketNotes.length === 0 ? (
                      <div className="text-xs text-slate-500 py-4 text-center">
                        No internal notes yet.
                      </div>
                    ) : (
                      ticketNotes.map((n) => (
                        <div
                          key={n.id}
                          className="rounded-lg border border-slate-200 dark:border-[#26344B] bg-white dark:bg-[#111B2E] p-3.5 text-xs space-y-1"
                        >
                          <div className="flex items-center justify-between text-[11px] text-slate-500">
                            <span className="font-semibold text-slate-900 dark:text-[#F8FAFC]">
                              {n.author}
                            </span>
                            <span className="font-mono">{formatShortDateTime(n.timestamp)}</span>
                          </div>
                          <p className="text-slate-700 dark:text-[#94A3B8] whitespace-pre-wrap">
                            {n.content}
                          </p>
                        </div>
                      ))
                    )}
                  </div>
                </div>
              )}

              {/* TAB 6: ACTIVITY HISTORY */}
              {activeTab === 'history' && (
                <div className="space-y-4 max-w-4xl">
                  {activeTicket.escalationHistory.length > 0 && (
                    <div className="rounded-lg border border-slate-200 dark:border-[#26344B] bg-white dark:bg-[#111B2E] p-4 space-y-2.5">
                      <div className="text-xs font-semibold text-[#EF4444]">
                        Escalation Audit History
                      </div>
                      <div className="space-y-2 text-xs">
                        {activeTicket.escalationHistory.map((eh) => (
                          <div
                            key={eh.id}
                            className="flex items-start justify-between gap-3 border-b border-slate-200 dark:border-[#26344B] pb-2 last:border-0 last:pb-0"
                          >
                            <div>
                              <EscalationBadge status={eh.status} />
                              <span className="ml-2 text-slate-600 dark:text-[#94A3B8]">
                                {eh.reason}
                              </span>
                            </div>
                            <span className="font-mono text-[11px] text-slate-400 shrink-0">
                              {eh.actor} · {formatShortDateTime(eh.timestamp)}
                            </span>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  <div className="rounded-lg border border-slate-200 dark:border-[#26344B] bg-white dark:bg-[#111B2E] p-4 space-y-2.5">
                    <div className="flex items-center gap-2 text-xs font-semibold">
                      <Activity className="w-4 h-4 text-[#22D3EE]" />
                      Ticket Activity Timeline
                    </div>
                    {ticketActivities.length === 0 ? (
                      <div className="text-xs text-slate-500">No activity entries recorded.</div>
                    ) : (
                      <div className="divide-y divide-slate-200 dark:divide-[#26344B] text-xs">
                        {ticketActivities.map((act) => (
                          <div
                            key={act.id}
                            className="py-2.5 flex flex-wrap items-center justify-between gap-2"
                          >
                            <div>
                              <span className="font-medium text-slate-900 dark:text-[#F8FAFC]">
                                {act.action}
                              </span>
                              {act.newValue && (
                                <span className="ml-2 text-slate-500 dark:text-[#94A3B8]">
                                  {act.previousValue ? `${act.previousValue} → ` : ''}
                                  {act.newValue}
                                </span>
                              )}
                            </div>
                            <span className="font-mono text-[11px] text-slate-400">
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
          </>
        )}
      </div>
    </div>
  );
}
