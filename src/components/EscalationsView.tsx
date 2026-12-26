import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowUpRight,
  Building2,
  CheckCircle2,
  Clock,
  Copy,
  Eye,
  Package,
  Search,
  ShieldAlert,
  User,
} from 'lucide-react';
import {
  ActivityEntry,
  ComplaintRecord,
  EscalationStatus,
  InternalNote,
  WorkspaceSettings,
} from '../types';
import { ApiError, api } from '../api/client';
import { evaluateSla, formatDurationLong } from '../utils/sla';
import {
  ESCALATION_STATUS_DESCRIPTIONS,
  TICKET_STATUS_DESCRIPTIONS,
  analyzeDuplicateRelationships,
  getClearedEscalationInfo,
  getEscalationExplanation,
  isFinancialOrSecurityRisk,
} from '../utils/escalation';
import {
  EscalationBadge,
  StatusBadge,
  UrgencyBadge,
  formatRelativeTime,
  formatShortDateTime,
} from './StatusVisuals';
import { InfoTip } from './ui/InfoTip';
import { ReasonModal, useToast } from './ui/Primitives';

interface EscalationsViewProps {
  complaints: ComplaintRecord[];
  activities?: ActivityEntry[];
  settings: WorkspaceSettings;
  currentActor: string;
  onSelectTicket: (ticketId: string) => void;
  onTicketUpdated: (payload: {
    complaint: ComplaintRecord;
    activities: ActivityEntry[];
    notes: InternalNote[];
  }) => void;
}

type EscalationBucket = 'all' | 'sla_breached' | 'financial_security' | 'unresolved_repeat';

const URGENCY_RANK: Record<ComplaintRecord['finalUrgency'], number> = {
  Critical: 4,
  High: 3,
  Medium: 2,
  Low: 1,
};

const ESC_RANK: Record<EscalationStatus, number> = {
  Escalated: 4,
  Acknowledged: 3,
  'In Review': 2,
  None: 1,
  Resolved: 0,
};

export function EscalationsView({
  complaints,
  activities = [],
  settings,
  currentActor,
  onSelectTicket,
  onTicketUpdated,
}: EscalationsViewProps) {
  const { pushToast } = useToast();
  const [bucket, setBucket] = useState<EscalationBucket>('all');
  const [includeCleared, setIncludeCleared] = useState(false);
  const [updatingId, setUpdatingId] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [clearTarget, setClearTarget] = useState<ComplaintRecord | null>(null);

  const enriched = useMemo(() => {
    const now = Date.now();
    const latestActivityByTicket = new Map<string, ActivityEntry>();
    for (const act of activities) {
      const existing = latestActivityByTicket.get(act.ticketId);
      if (!existing || new Date(act.timestamp).getTime() > new Date(existing.timestamp).getTime()) {
        latestActivityByTicket.set(act.ticketId, act);
      }
    }

    return complaints.map((c) => {
      const sla = evaluateSla(c, settings.slaPoliciesMinutes, now);
      const duplicates = analyzeDuplicateRelationships(c, complaints);
      const explanation = getEscalationExplanation(c, sla, duplicates);
      const clearedInfo = getClearedEscalationInfo(c);
      const latestAct = latestActivityByTicket.get(c.id) ?? null;
      return { complaint: c, sla, duplicates, explanation, clearedInfo, latestAct };
    });
  }, [complaints, activities, settings.slaPoliciesMinutes]);

  const bucketMatches = useMemo(() => {
    const isVisibleByCleared = (c: ComplaintRecord) => {
      if (includeCleared) return true;
      return c.status !== 'Resolved' && c.escalationStatus !== 'Resolved';
    };

    const all = enriched.filter(({ complaint: c, sla }) => {
      if (!isVisibleByCleared(c)) return false;
      const isActiveEscalation = c.escalationRequired || c.escalationStatus !== 'None';
      const isUrgentPriority = c.finalUrgency === 'Critical' || c.finalUrgency === 'High';
      return (isActiveEscalation && isUrgentPriority) || c.finalUrgency === 'Critical' || sla.status === 'Breached';
    });

    const slaBreached = enriched.filter(({ complaint: c, sla }) => {
      if (!isVisibleByCleared(c)) return false;
      return sla.status === 'Breached';
    });

    const financialSecurity = enriched.filter(({ complaint: c }) => {
      if (!isVisibleByCleared(c)) return false;
      return isFinancialOrSecurityRisk(c);
    });

    const unresolvedRepeat = enriched.filter(({ complaint: c, duplicates }) => {
      if (!includeCleared && c.status === 'Resolved') return false;
      const hasRepeatOrDuplicate =
        duplicates.isConfirmedDuplicate ||
        duplicates.duplicateTicketIds.length > 0 ||
        duplicates.sameOrderRelatedIds.length > 0 ||
        c.reopenedCount > 0;
      const isUnresolvedOutcome =
        c.resolutionPlan?.verificationStatus === 'Unresolved' ||
        c.resolutionPlan?.verificationStatus === 'Partially Resolved';
      return hasRepeatOrDuplicate || isUnresolvedOutcome;
    });

    return {
      all,
      sla_breached: slaBreached,
      financial_security: financialSecurity,
      unresolved_repeat: unresolvedRepeat,
    };
  }, [enriched, includeCleared]);

  const visibleCases = useMemo(() => {
    return [...bucketMatches[bucket]].sort((a, b) => {
      const breachDiff = Number(b.sla.status === 'Breached') - Number(a.sla.status === 'Breached');
      if (breachDiff !== 0) return breachDiff;
      const urgDiff = URGENCY_RANK[b.complaint.finalUrgency] - URGENCY_RANK[a.complaint.finalUrgency];
      if (urgDiff !== 0) return urgDiff;
      const escDiff = ESC_RANK[b.complaint.escalationStatus] - ESC_RANK[a.complaint.escalationStatus];
      if (escDiff !== 0) return escDiff;
      return new Date(b.complaint.updatedAt).getTime() - new Date(a.complaint.updatedAt).getTime();
    });
  }, [bucketMatches, bucket]);

  const summaryCounts = useMemo(() => {
    const active = enriched.filter(
      ({ complaint: c }) => c.status !== 'Resolved' && c.escalationStatus !== 'Resolved'
    );
    return {
      activeEscalated: active.filter(
        ({ complaint: c }) => c.escalationStatus === 'Escalated' || c.escalationStatus === 'Acknowledged' || c.escalationStatus === 'In Review'
      ).length,
      slaBreached: active.filter(({ sla }) => sla.status === 'Breached').length,
      duplicates: enriched.filter(({ duplicates }) => duplicates.isConfirmedDuplicate).length,
    };
  }, [enriched]);

  const handleEscalationAction = async (
    ticketId: string,
    escalationStatus: EscalationStatus,
    reason: string,
    toastTitle: string,
    toastMessage: string
  ) => {
    setUpdatingId(ticketId);
    setErrorMsg(null);
    try {
      const res = await api.updateComplaint(ticketId, {
        escalationStatus,
        escalationRequired: escalationStatus !== 'None',
        escalationReason: reason,
        actor: currentActor,
      });
      onTicketUpdated(res);
      pushToast({
        type: 'success',
        title: toastTitle,
        message: toastMessage,
      });
    } catch (err) {
      const message = err instanceof ApiError ? err.message : 'Unable to update escalation status.';
      setErrorMsg(message);
      pushToast({
        type: 'error',
        title: 'Update failed',
        message,
      });
    } finally {
      setUpdatingId(null);
    }
  };

  const handleConfirmClearEscalation = async (reason: string) => {
    if (!clearTarget) return;
    const target = clearTarget;
    await handleEscalationAction(
      target.id,
      'Resolved',
      reason,
      `Escalation cleared for ${target.id}`,
      'Escalation history was preserved and the ticket remains in its current status.'
    );
    setClearTarget(null);
  };

  const tabs: Array<{ id: EscalationBucket; label: string; count: number; tip: string }> = [
    {
      id: 'all',
      label: 'All Urgent Cases',
      count: bucketMatches.all.length,
      tip: 'Active High and Critical priority escalations plus any overdue (SLA breached) cases.',
    },
    {
      id: 'sla_breached',
      label: 'Overdue (SLA)',
      count: bucketMatches.sla_breached.length,
      tip: 'Tickets whose configured SLA resolution deadline has passed.',
    },
    {
      id: 'financial_security',
      label: 'Payment & Account Risk',
      count: bucketMatches.financial_security.length,
      tip: 'Payment, refund, transaction, duplicate charge, and account-security complaints.',
    },
    {
      id: 'unresolved_repeat',
      label: 'Repeated or Unresolved',
      count: bucketMatches.unresolved_repeat.length,
      tip: 'Confirmed duplicate submissions (including original tickets), reopened issues, and unresolved verification cases.',
    },
  ];

  return (
    <div className="p-4 sm:p-6 space-y-6 max-w-[1520px] mx-auto animate-fade-up">
      {/* Header */}
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-[#E5E7EB] dark:border-[#29292B] pb-5">
        <div className="space-y-1">
          <h1 className="font-display text-2xl sm:text-[26px] font-bold tracking-[-0.025em] text-[#252525] dark:text-[#F5F5F5] inline-flex items-center gap-2">
            Escalation Center
            <InfoTip text="Escalation routes high-impact, overdue, or repeated complaints to a supervisor or specialist team. Ticket Status and Escalation Status are tracked separately." />
          </h1>
          <p className="text-[13.5px] text-neutral-600 dark:text-neutral-400 max-w-2xl leading-relaxed">
            See which complaints need attention, why they were escalated, whether their SLA is
            breached, which team owns them, and the next action to take.
          </p>
        </div>

        <label className="flex items-center gap-2 text-xs font-medium text-neutral-600 dark:text-neutral-400 cursor-pointer select-none">
          <input
            type="checkbox"
            checked={includeCleared}
            onChange={(e) => setIncludeCleared(e.target.checked)}
            className="rounded border-[#D1D5DB] dark:border-[#3A3A3E] accent-[#E85D68]"
          />
          Show cleared & resolved tickets
        </label>
      </div>

      {/* Compact operational summary strip */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
        <div className="surface-card rounded-xl px-4 py-3.5 flex items-center justify-between gap-3">
          <div>
            <div className="text-[11.5px] font-medium text-neutral-500 dark:text-neutral-400">
              Active Escalations
            </div>
            <div className="font-display text-xl font-bold tabular-nums text-[#252525] dark:text-[#F5F5F5] mt-0.5">
              {summaryCounts.activeEscalated}
            </div>
          </div>
          <div className="w-9 h-9 rounded-lg bg-[#F07878]/12 text-[#B83B45] dark:text-[#F8A5A5] flex items-center justify-center shrink-0">
            <ShieldAlert className="w-4.5 h-4.5" />
          </div>
        </div>
        <div className="surface-card rounded-xl px-4 py-3.5 flex items-center justify-between gap-3">
          <div>
            <div className="text-[11.5px] font-medium text-neutral-500 dark:text-neutral-400">
              Overdue (SLA Breached)
            </div>
            <div className="font-display text-xl font-bold tabular-nums text-[#A6323C] dark:text-[#FCA5A5] mt-0.5">
              {summaryCounts.slaBreached}
            </div>
          </div>
          <div className="w-9 h-9 rounded-lg bg-[#F07878]/12 text-[#B83B45] dark:text-[#F8A5A5] flex items-center justify-center shrink-0">
            <Clock className="w-4.5 h-4.5" />
          </div>
        </div>
        <div className="surface-card rounded-xl px-4 py-3.5 flex items-center justify-between gap-3">
          <div>
            <div className="text-[11.5px] font-medium text-neutral-500 dark:text-neutral-400">
              Confirmed Duplicate Submissions
            </div>
            <div className="font-display text-xl font-bold tabular-nums text-[#9A5B06] dark:text-[#FCD34D] mt-0.5">
              {summaryCounts.duplicates}
            </div>
          </div>
          <div className="w-9 h-9 rounded-lg bg-amber-500/12 text-[#9A5B06] dark:text-[#FCD34D] flex items-center justify-center shrink-0">
            <Copy className="w-4.5 h-4.5" />
          </div>
        </div>
      </div>

      {/* Filter Tabs */}
      <div className="flex flex-wrap items-center gap-2" role="tablist" aria-label="Escalation filters">
        {tabs.map((tab) => {
          const active = bucket === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => setBucket(tab.id)}
              title={tab.tip}
              className={`inline-flex items-center gap-2 px-3.5 py-2 rounded-lg text-xs font-medium transition-all cursor-pointer whitespace-nowrap border ${
                active
                  ? 'border-[#F07878] bg-[#F07878]/14 text-[#A6323C] dark:bg-[#F07878]/20 dark:text-[#FCA5A5]'
                  : 'border-[#E5E7EB] dark:border-[#2E2E32] bg-white dark:bg-[#1A1A1C] text-neutral-600 dark:text-neutral-300 hover:border-[#F07878]/60 hover:text-[#252525] dark:hover:text-white'
              }`}
            >
              <span>{tab.label}</span>
              <span
                className={`font-mono text-[11px] tabular-nums px-1.5 py-0.5 rounded ${
                  active
                    ? 'bg-[#F07878]/20 text-[#A6323C] dark:text-[#FCA5A5]'
                    : 'bg-[#F4F4F5] dark:bg-[#262629] text-neutral-500 dark:text-neutral-400'
                }`}
              >
                {tab.count}
              </span>
            </button>
          );
        })}
      </div>

      {errorMsg && (
        <div
          role="alert"
          className="rounded-xl border border-[#F07878]/40 bg-[#F07878]/10 px-4 py-3 text-xs text-[#A6323C] dark:text-[#FCA5A5]"
        >
          {errorMsg}
        </div>
      )}

      {visibleCases.length === 0 ? (
        <div className="surface-card rounded-xl p-12 text-center space-y-2.5">
          <div className="mx-auto flex h-11 w-11 items-center justify-center rounded-xl bg-[#15803D]/10 text-[#166534] dark:text-[#86EFAC]">
            <ShieldAlert className="w-5 h-5" />
          </div>
          <div className="font-display text-base font-semibold text-[#252525] dark:text-[#F5F5F5]">
            No cases match this filter
          </div>
          <p className="text-xs text-neutral-500 dark:text-neutral-400 max-w-md mx-auto">
            {includeCleared
              ? 'No tickets in your workspace currently match this escalation filter.'
              : 'All urgent cases in this view are resolved or cleared. Enable "Show cleared & resolved tickets" to review past escalations.'}
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 xl:grid-cols-2 gap-5">
          {visibleCases.map(({ complaint: c, sla, duplicates, explanation, clearedInfo, latestAct }) => {
            const isBusy = updatingId === c.id;
            const isCleared = c.escalationStatus === 'Resolved';
            const canAcknowledge =
              c.escalationStatus !== 'Acknowledged' &&
              c.escalationStatus !== 'Resolved';
            const canMarkReview =
              c.escalationStatus !== 'In Review' &&
              c.escalationStatus !== 'Resolved';
            const canClear =
              c.escalationStatus !== 'None' && c.escalationStatus !== 'Resolved';
            const lastActivityIso =
              latestAct?.timestamp ||
              (c.escalationHistory.length > 0
                ? c.escalationHistory[c.escalationHistory.length - 1]?.timestamp
                : c.updatedAt);
            const lastActivityText =
              latestAct?.action ||
              (c.escalationHistory.length > 0
                ? `Escalation ${c.escalationHistory[c.escalationHistory.length - 1]?.status}`
                : 'Updated');
            const slaTargetText = formatDurationLong(sla.targetMinutes);

            return (
              <article
                key={c.id}
                className="surface-card surface-card-hover rounded-xl p-5 sm:p-6 flex flex-col gap-4"
              >
                {/* Row 1: Ticket ID, Priority & Separate Ticket / Escalation Statuses */}
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => onSelectTicket(c.id)}
                      className="font-mono text-xs font-bold text-[#B83B45] dark:text-[#F8A5A5] hover:underline cursor-pointer"
                    >
                      {c.id}
                    </button>
                    <UrgencyBadge urgency={c.finalUrgency} />
                    {c.customer.orderId && (
                      <span className="inline-flex items-center gap-1 font-mono text-[11px] text-neutral-500 dark:text-neutral-400">
                        <Package className="w-3.5 h-3.5" />
                        #{c.customer.orderId}
                      </span>
                    )}
                  </div>
                  <div className="flex items-center gap-1.5">
                    <span
                      className={`inline-flex items-center gap-1.5 rounded-md border px-2 py-0.5 font-mono text-[11px] font-semibold tabular-nums whitespace-nowrap ${
                        sla.status === 'Breached'
                          ? 'border-[#F07878]/35 bg-[#F07878]/12 text-[#A6323C] dark:bg-[#F07878]/18 dark:text-[#FCA5A5]'
                          : sla.status === 'At Risk'
                            ? 'border-amber-500/30 bg-amber-500/12 text-[#9A5B06] dark:text-[#FCD34D]'
                            : 'border-[#15803D]/25 bg-[#15803D]/10 text-[#166534] dark:text-[#86EFAC]'
                      }`}
                    >
                      <Clock className="w-3 h-3" />
                      {sla.label}
                    </span>
                  </div>
                </div>

                {/* Row 2: Title */}
                <div className="space-y-2">
                  <button
                    type="button"
                    onClick={() => onSelectTicket(c.id)}
                    className="font-display text-[17px] leading-snug font-semibold text-left text-[#252525] dark:text-[#F5F5F5] hover:text-[#E85D68] transition-colors cursor-pointer"
                  >
                    {c.title}
                  </button>

                  {/* Customer, Department & Agent Metadata */}
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 text-xs text-neutral-600 dark:text-neutral-400">
                    <div className="inline-flex items-center gap-1.5 min-w-0">
                      <User className="w-3.5 h-3.5 text-neutral-400 shrink-0" />
                      <span className="truncate font-medium text-[#252525] dark:text-neutral-200">
                        {c.customer.name}
                      </span>
                    </div>
                    <div className="inline-flex items-center gap-1.5 min-w-0">
                      <Building2 className="w-3.5 h-3.5 text-neutral-400 shrink-0" />
                      <span className="truncate">{c.assignedDepartment}</span>
                    </div>
                    <div className="inline-flex items-center gap-1.5 min-w-0">
                      <span className="text-neutral-400">Agent:</span>
                      <span className="truncate font-medium text-[#252525] dark:text-neutral-200">
                        {c.assignedAgent}
                      </span>
                    </div>
                  </div>
                </div>

                {/* Row 3: Distinct Ticket Status vs Escalation Status */}
                <div className="grid grid-cols-2 gap-3 rounded-lg bg-[#F4F4F5] dark:bg-[#1E1E21] border border-[#E5E7EB] dark:border-[#2C2C30] px-3.5 py-2.5 text-xs">
                  <div className="space-y-0.5">
                    <div className="inline-flex items-center gap-1 text-[11px] font-medium text-neutral-500 dark:text-neutral-400">
                      Ticket Status
                      <InfoTip text={TICKET_STATUS_DESCRIPTIONS[c.status]} />
                    </div>
                    <div>
                      <StatusBadge status={c.status} />
                    </div>
                  </div>
                  <div className="space-y-0.5 border-l border-[#E5E7EB] dark:border-[#2E2E32] pl-3">
                    <div className="inline-flex items-center gap-1 text-[11px] font-medium text-neutral-500 dark:text-neutral-400">
                      Escalation Status
                      <InfoTip text={ESCALATION_STATUS_DESCRIPTIONS[c.escalationStatus]} />
                    </div>
                    <div>
                      <EscalationBadge status={c.escalationStatus} showWhenNone />
                    </div>
                  </div>
                </div>

                {/* Row 4: Reason for Escalation */}
                <div className="rounded-lg bg-[#F07878]/[0.06] dark:bg-[#F07878]/10 border border-[#F07878]/25 p-3.5 text-xs space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="inline-flex items-center gap-1.5 font-semibold text-[#A6323C] dark:text-[#FCA5A5]">
                      <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                      Why this was escalated
                    </div>
                    <span className="text-[11px] font-medium text-neutral-500 dark:text-neutral-400">
                      Source: {explanation.sourceLabel}
                    </span>
                  </div>
                  <p className="text-[#252525] dark:text-neutral-200 leading-relaxed">
                    {explanation.primaryReason}
                  </p>
                  {explanation.tags.length > 0 && (
                    <div className="flex flex-wrap gap-1.5 pt-0.5">
                      {explanation.tags.map((tag) => (
                        <span
                          key={tag}
                          className="rounded border border-[#F07878]/25 bg-white/80 dark:bg-[#171719] px-2 py-0.5 text-[11px] font-medium text-[#A6323C] dark:text-[#FCA5A5]"
                        >
                          {tag}
                        </span>
                      ))}
                    </div>
                  )}
                  {clearedInfo && isCleared && (
                    <div className="rounded-md bg-[#15803D]/10 border border-[#15803D]/20 px-2.5 py-2 text-[11.5px] text-[#166534] dark:text-[#86EFAC]">
                      <strong>Cleared:</strong> {clearedInfo.reason} ({clearedInfo.actor},{' '}
                      {formatShortDateTime(clearedInfo.timestamp)})
                    </div>
                  )}
                </div>

                {/* Row 5: Duplicate Relationship Callout (non-destructive) */}
                {(duplicates.isConfirmedDuplicate || duplicates.duplicateTicketIds.length > 0) && (
                  <div className="rounded-lg bg-amber-500/[0.08] border border-amber-500/25 px-3.5 py-2.5 text-xs flex flex-wrap items-center justify-between gap-2">
                    <div className="inline-flex items-center gap-2 text-[#9A5B06] dark:text-[#FCD34D] min-w-0">
                      <Copy className="w-3.5 h-3.5 shrink-0" />
                      {duplicates.isConfirmedDuplicate && duplicates.originalTicketId ? (
                        <span>
                          Possible duplicate of original ticket{' '}
                          <button
                            type="button"
                            onClick={() => onSelectTicket(duplicates.originalTicketId!)}
                            className="font-mono font-bold underline cursor-pointer"
                          >
                            {duplicates.originalTicketId}
                          </button>{' '}
                          (same customer{c.customer.orderId ? ` & order #${c.customer.orderId}` : ''})
                        </span>
                      ) : (
                        <span>
                          Original ticket — {duplicates.duplicateTicketIds.length} duplicate
                          submission{duplicates.duplicateTicketIds.length === 1 ? '' : 's'} linked:{' '}
                          {duplicates.duplicateTicketIds.map((id, i) => (
                            <span key={id}>
                              {i > 0 && ', '}
                              <button
                                type="button"
                                onClick={() => onSelectTicket(id)}
                                className="font-mono font-bold underline cursor-pointer"
                              >
                                {id}
                              </button>
                            </span>
                          ))}
                        </span>
                      )}
                    </div>
                  </div>
                )}

                {/* Row 6: SLA Details & Last Activity */}
                <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1.5 text-[11.5px] text-neutral-500 dark:text-neutral-400 border-t border-[#E5E7EB] dark:border-[#29292B] pt-3">
                  <div className="inline-flex flex-wrap items-center gap-x-3 gap-y-1">
                    <span>
                      SLA Target:{' '}
                      <strong className="font-mono text-[#252525] dark:text-neutral-200">
                        {slaTargetText}
                      </strong>
                    </span>
                    <span className="text-[#D1D5DB] dark:text-[#3A3A3E]">·</span>
                    <span>
                      Responsible:{' '}
                      <strong className="text-[#252525] dark:text-neutral-200">
                        {c.assignedDepartment}
                      </strong>
                    </span>
                    <span className="text-[#D1D5DB] dark:text-[#3A3A3E]">·</span>
                    <span>
                      Status:{' '}
                      <strong
                        className={
                          sla.status === 'Breached'
                            ? 'text-[#A6323C] dark:text-[#FCA5A5]'
                            : sla.status === 'At Risk'
                              ? 'text-[#9A5B06] dark:text-[#FCD34D]'
                              : 'text-[#166534] dark:text-[#86EFAC]'
                        }
                      >
                        {sla.status === 'Breached'
                          ? 'Breached'
                          : sla.status === 'At Risk'
                            ? 'At Risk'
                            : 'Within SLA'}
                      </strong>
                    </span>
                  </div>
                  <div className="font-mono tabular-nums" title={formatShortDateTime(lastActivityIso)}>
                    Last activity: {lastActivityText} ({formatRelativeTime(lastActivityIso)})
                  </div>
                </div>

                {/* Row 7: Action Buttons */}
                <div className="flex flex-wrap items-center justify-between gap-2.5 pt-1 mt-auto">
                  <div className="flex flex-wrap items-center gap-2">
                    {canAcknowledge && (
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() =>
                          void handleEscalationAction(
                            c.id,
                            'Acknowledged',
                            `Escalation acknowledged by ${currentActor} (${c.assignedDepartment}).`,
                            `Acknowledged ${c.id}`,
                            `Recorded ownership by ${currentActor}.`
                          )
                        }
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-amber-500/35 bg-amber-500/10 text-[#9A5B06] dark:text-[#FCD34D] hover:bg-amber-500/18 text-xs font-medium disabled:opacity-50 transition-colors cursor-pointer whitespace-nowrap"
                      >
                        <Eye className="w-3.5 h-3.5" />
                        Acknowledge
                      </button>
                    )}

                    {canMarkReview && (
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() =>
                          void handleEscalationAction(
                            c.id,
                            'In Review',
                            `Marked Under Review by ${currentActor} for investigation.`,
                            `${c.id} marked Under Review`,
                            'Added to activity history.'
                          )
                        }
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[#E5E7EB] dark:border-[#323236] bg-[#F4F4F5] dark:bg-[#242427] text-[#252525] dark:text-[#F5F5F5] hover:border-[#F07878] hover:text-[#B83B45] dark:hover:text-[#F8A5A5] text-xs font-medium disabled:opacity-50 transition-colors cursor-pointer whitespace-nowrap"
                      >
                        <Search className="w-3.5 h-3.5" />
                        Mark In Review
                      </button>
                    )}

                    {canClear && (
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => setClearTarget(c)}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[#15803D]/30 bg-[#15803D]/10 text-[#166534] dark:text-[#86EFAC] hover:bg-[#15803D]/18 text-xs font-medium disabled:opacity-50 transition-colors cursor-pointer whitespace-nowrap"
                      >
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        Clear Escalation
                      </button>
                    )}
                  </div>

                  <button
                    type="button"
                    onClick={() => onSelectTicket(c.id)}
                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-[#E85D68] hover:bg-[#D94C58] text-white text-xs font-medium transition-colors cursor-pointer whitespace-nowrap"
                  >
                    View Result Page
                    <ArrowUpRight className="w-3.5 h-3.5" />
                  </button>
                </div>
              </article>
            );
          })}
        </div>
      )}

      {/* Confirm & Record Reason Modal for Clear Escalation */}
      <ReasonModal
        open={Boolean(clearTarget)}
        title={`Clear escalation for ${clearTarget?.id ?? ''}?`}
        description="This marks the escalation as Escalation Cleared and preserves the original escalation history. It does NOT mark the ticket as Resolved."
        label="Reason for clearing escalation"
        placeholder="e.g., Billing verified duplicate hold expired, or QA dispatched replacement — monitoring in standard queue."
        confirmLabel="Clear Escalation"
        loading={clearTarget ? updatingId === clearTarget.id : false}
        onConfirm={(reason) => void handleConfirmClearEscalation(reason)}
        onCancel={() => setClearTarget(null)}
      />
    </div>
  );
}
