import { useMemo, useState } from 'react';
import { AlertTriangle, CheckCircle2, Eye, ShieldAlert } from 'lucide-react';
import {
  ActivityEntry,
  ComplaintRecord,
  EscalationStatus,
  InternalNote,
  WorkspaceSettings,
} from '../types';
import { ApiError, api } from '../api/client';
import { evaluateSla } from '../utils/sla';
import {
  EscalationBadge,
  SlaPill,
  StatusBadge,
  UrgencyBadge,
  formatShortDateTime,
} from './StatusVisuals';

interface EscalationsViewProps {
  complaints: ComplaintRecord[];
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

export function EscalationsView({
  complaints,
  settings,
  currentActor,
  onSelectTicket,
  onTicketUpdated,
}: EscalationsViewProps) {
  const [bucket, setBucket] = useState<EscalationBucket>('all');
  const [includeResolvedEsc, setIncludeResolvedEsc] = useState(false);
  const [updatingId, setUpdatingId] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const escalatedCases = useMemo(() => {
    const now = Date.now();
    return complaints
      .filter((c) => {
        const sla = evaluateSla(c, settings.slaPoliciesMinutes, now);
        const isAttention =
          c.escalationRequired ||
          c.escalationStatus !== 'None' ||
          c.finalUrgency === 'Critical' ||
          sla.status === 'Breached';

        if (!isAttention) return false;
        if (!includeResolvedEsc && (c.status === 'Resolved' || c.escalationStatus === 'Resolved')) {
          return false;
        }

        if (bucket === 'sla_breached') return sla.status === 'Breached';
        if (bucket === 'financial_security') {
          return (
            c.category === 'Payment' ||
            c.category === 'Refund' ||
            c.category === 'Account' ||
            /fraud|unauthorized|double|deducted|2fa|locked/i.test(`${c.title} ${c.description}`)
          );
        }
        if (bucket === 'unresolved_repeat') {
          return (
            c.reopenedCount > 0 ||
            c.duplicateSuggestions.length > 0 ||
            c.resolutionPlan?.verificationStatus === 'Unresolved'
          );
        }
        return true;
      })
      .sort((a, b) => {
        const rank = { Critical: 4, High: 3, Medium: 2, Low: 1 };
        return rank[b.finalUrgency] - rank[a.finalUrgency];
      });
  }, [complaints, settings.slaPoliciesMinutes, bucket, includeResolvedEsc]);

  const handleEscalationAction = async (
    ticketId: string,
    escalationStatus: EscalationStatus,
    reason: string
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
    } catch (err) {
      setErrorMsg(err instanceof ApiError ? err.message : 'Unable to update escalation status.');
    } finally {
      setUpdatingId(null);
    }
  };

  return (
    <div className="p-6 space-y-5 max-w-[1600px] mx-auto">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-lg font-semibold font-display text-slate-900 dark:text-[#F8FAFC]">
            Escalation Center
          </h1>
          <p className="text-xs text-slate-500 dark:text-[#94A3B8]">
            Manage high-risk escalations, SLA breaches, financial/security reviews, and supervisor
            acknowledgments independently of ticket lifecycle status.
          </p>
        </div>
        <label className="flex items-center gap-2 text-xs text-slate-600 dark:text-[#94A3B8] cursor-pointer">
          <input
            type="checkbox"
            checked={includeResolvedEsc}
            onChange={(e) => setIncludeResolvedEsc(e.target.checked)}
            className="rounded border-slate-400 dark:border-[#26344B] text-[#8B5CF6]"
          />
          Show resolved escalations
        </label>
      </div>

      {/* Filter Tabs */}
      <div className="flex flex-wrap items-center gap-2">
        {(
          [
            { id: 'all', label: 'All Attention Cases' },
            { id: 'sla_breached', label: 'SLA Breached' },
            { id: 'financial_security', label: 'Financial & Security' },
            { id: 'unresolved_repeat', label: 'Repeated / Reopened / Unresolved' },
          ] as const
        ).map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => setBucket(tab.id)}
            className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors ${
              bucket === tab.id
                ? 'bg-[#8B5CF6] text-white'
                : 'border border-slate-200 dark:border-[#26344B] bg-white dark:bg-[#111B2E] text-slate-600 dark:text-[#94A3B8] hover:border-[#8B5CF6]'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {errorMsg && (
        <div className="rounded-md border border-[#EF4444]/40 bg-[#EF4444]/10 p-3 text-xs text-[#EF4444]">
          {errorMsg}
        </div>
      )}

      {escalatedCases.length === 0 ? (
        <div className="rounded-lg border border-slate-200 dark:border-[#26344B] bg-white dark:bg-[#111B2E] p-10 text-center space-y-2">
          <ShieldAlert className="w-7 h-7 text-[#22C55E] mx-auto" />
          <div className="text-sm font-semibold text-slate-900 dark:text-[#F8FAFC]">
            No active escalations in this queue
          </div>
          <p className="text-xs text-slate-500 dark:text-[#94A3B8]">
            Escalated tickets, Critical priorities, and SLA breaches appear here automatically.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {escalatedCases.map((c) => {
            const sla = evaluateSla(c, settings.slaPoliciesMinutes);
            return (
              <div
                key={c.id}
                className="rounded-lg border border-slate-200 dark:border-[#26344B] bg-white dark:bg-[#111B2E] p-4 space-y-3"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => onSelectTicket(c.id)}
                      className="font-mono text-xs font-semibold text-[#22D3EE] hover:underline"
                    >
                      {c.id}
                    </button>
                    <UrgencyBadge urgency={c.finalUrgency} />
                    <StatusBadge status={c.status} />
                    <EscalationBadge status={c.escalationStatus} />
                  </div>
                  <SlaPill sla={sla} />
                </div>

                <div>
                  <button
                    type="button"
                    onClick={() => onSelectTicket(c.id)}
                    className="text-sm font-semibold text-left text-slate-900 dark:text-[#F8FAFC] hover:text-[#8B5CF6]"
                  >
                    {c.title}
                  </button>
                  <div className="text-[11px] text-slate-500 dark:text-[#94A3B8] mt-1">
                    {c.customer.name} · {c.assignedDepartment} · Agent:{' '}
                    <span className="text-slate-700 dark:text-[#F8FAFC]">{c.assignedAgent}</span>
                  </div>
                </div>

                <div className="rounded bg-slate-50 dark:bg-[#17243A] border border-slate-200 dark:border-[#26344B] p-3 text-xs space-y-1">
                  <div className="flex items-center gap-1.5 font-semibold text-[#EF4444]">
                    <AlertTriangle className="w-3.5 h-3.5" />
                    Escalation Reason ({c.escalationSource})
                  </div>
                  <p className="text-slate-600 dark:text-[#94A3B8]">
                    {c.escalationReason || 'Priority/SLA escalation trigger.'}
                  </p>
                  {c.escalationHistory.length > 0 && (
                    <div className="text-[11px] text-slate-500 pt-1">
                      Last event:{' '}
                      {formatShortDateTime(
                        c.escalationHistory[c.escalationHistory.length - 1]?.timestamp
                      )}{' '}
                      by {c.escalationHistory[c.escalationHistory.length - 1]?.actor}
                    </div>
                  )}
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                  <div className="flex flex-wrap gap-1.5">
                    {c.escalationStatus !== 'Acknowledged' &&
                      c.escalationStatus !== 'Resolved' && (
                        <button
                          type="button"
                          disabled={updatingId === c.id}
                          onClick={() =>
                            void handleEscalationAction(
                              c.id,
                              'Acknowledged',
                              `Acknowledged by ${currentActor}`
                            )
                          }
                          className="px-2.5 py-1 rounded border border-[#F59E0B]/40 bg-[#F59E0B]/15 text-[#D97706] dark:text-[#F59E0B] text-[11px] font-medium flex items-center gap-1 disabled:opacity-50"
                        >
                          <Eye className="w-3 h-3" />
                          Acknowledge
                        </button>
                      )}
                    {c.escalationStatus !== 'In Review' && c.escalationStatus !== 'Resolved' && (
                      <button
                        type="button"
                        disabled={updatingId === c.id}
                        onClick={() =>
                          void handleEscalationAction(
                            c.id,
                            'In Review',
                            `Under supervisor review by ${currentActor}`
                          )
                        }
                        className="px-2.5 py-1 rounded border border-[#8B5CF6]/40 bg-[#8B5CF6]/15 text-[#7C3AED] dark:text-[#A78BFA] text-[11px] font-medium disabled:opacity-50"
                      >
                        Mark In Review
                      </button>
                    )}
                    {c.escalationStatus !== 'Resolved' && (
                      <button
                        type="button"
                        disabled={updatingId === c.id}
                        onClick={() =>
                          void handleEscalationAction(
                            c.id,
                            'Resolved',
                            `Escalation cleared by ${currentActor}`
                          )
                        }
                        className="px-2.5 py-1 rounded border border-[#22C55E]/40 bg-[#22C55E]/15 text-[#16A34A] dark:text-[#22C55E] text-[11px] font-medium flex items-center gap-1 disabled:opacity-50"
                      >
                        <CheckCircle2 className="w-3 h-3" />
                        Resolve Escalation
                      </button>
                    )}
                  </div>

                  <button
                    type="button"
                    onClick={() => onSelectTicket(c.id)}
                    className="text-xs text-[#22D3EE] hover:underline font-medium"
                  >
                    Open Ticket
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
