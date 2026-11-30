import {
  AgentAvailability,
  EscalationStatus,
  Sentiment,
  SlaEvaluation,
  SolutionClassification,
  TicketStatus,
  UrgencyLevel,
} from '../types';

export function UrgencyBadge({ urgency }: { urgency: UrgencyLevel }) {
  const styles: Record<UrgencyLevel, string> = {
    Critical: 'bg-[#EF4444]/15 text-[#EF4444] border-[#EF4444]/35',
    High: 'bg-[#F59E0B]/15 text-[#F59E0B] border-[#F59E0B]/35',
    Medium: 'bg-[#22D3EE]/15 text-[#0EA5E9] dark:text-[#22D3EE] border-[#22D3EE]/35',
    Low: 'bg-slate-500/15 text-slate-600 dark:text-[#94A3B8] border-slate-500/30',
  };

  return (
    <span
      className={`inline-flex items-center px-2 py-0.5 rounded text-[11px] font-medium border whitespace-nowrap ${styles[urgency]}`}
    >
      {urgency}
    </span>
  );
}

export function StatusBadge({ status }: { status: TicketStatus }) {
  const styles: Record<TicketStatus, string> = {
    New: 'bg-[#8B5CF6]/15 text-[#7C3AED] dark:text-[#A78BFA] border-[#8B5CF6]/35',
    Open: 'bg-[#22D3EE]/15 text-[#0284C7] dark:text-[#22D3EE] border-[#22D3EE]/35',
    'In Progress': 'bg-indigo-500/15 text-indigo-600 dark:text-indigo-300 border-indigo-500/30',
    'Waiting for Customer': 'bg-[#F59E0B]/15 text-[#D97706] dark:text-[#F59E0B] border-[#F59E0B]/35',
    Resolved: 'bg-[#22C55E]/15 text-[#16A34A] dark:text-[#22C55E] border-[#22C55E]/35',
    Reopened: 'bg-[#EF4444]/15 text-[#EF4444] border-[#EF4444]/35',
  };

  return (
    <span
      className={`inline-flex items-center px-2 py-0.5 rounded text-[11px] font-medium border whitespace-nowrap ${styles[status]}`}
    >
      {status}
    </span>
  );
}

export function EscalationBadge({ status }: { status: EscalationStatus }) {
  if (status === 'None') return null;

  const styles: Record<Exclude<EscalationStatus, 'None'>, string> = {
    Escalated: 'bg-[#EF4444]/15 text-[#EF4444] border-[#EF4444]/35',
    Acknowledged: 'bg-[#F59E0B]/15 text-[#D97706] dark:text-[#F59E0B] border-[#F59E0B]/35',
    'In Review': 'bg-[#8B5CF6]/15 text-[#7C3AED] dark:text-[#A78BFA] border-[#8B5CF6]/35',
    Resolved: 'bg-[#22C55E]/15 text-[#16A34A] dark:text-[#22C55E] border-[#22C55E]/35',
  };

  return (
    <span
      className={`inline-flex items-center px-2 py-0.5 rounded text-[11px] font-medium border whitespace-nowrap ${styles[status]}`}
    >
      Esc: {status}
    </span>
  );
}

export function SlaPill({ sla }: { sla: SlaEvaluation }) {
  const styles: Record<SlaEvaluation['status'], string> = {
    Breached: 'text-[#EF4444]',
    'At Risk': 'text-[#D97706] dark:text-[#F59E0B]',
    'On Track': 'text-[#0891B2] dark:text-[#22D3EE]',
    Resolved: 'text-[#16A34A] dark:text-[#22C55E]',
  };

  return (
    <span className={`font-mono text-[11px] font-medium tabular-nums whitespace-nowrap ${styles[sla.status]}`}>
      {sla.label}
    </span>
  );
}

export function SentimentLabel({ sentiment }: { sentiment: Sentiment }) {
  const styles: Record<Sentiment, string> = {
    Negative: 'text-[#EF4444]',
    Neutral: 'text-slate-500 dark:text-[#94A3B8]',
    Positive: 'text-[#16A34A] dark:text-[#22C55E]',
  };

  return <span className={`text-xs font-medium ${styles[sentiment]}`}>{sentiment}</span>;
}

export function ClassificationBadge({
  classification,
}: {
  classification: SolutionClassification;
}) {
  const styles: Record<SolutionClassification, string> = {
    'Self-Service Solution':
      'bg-[#22C55E]/15 text-[#16A34A] dark:text-[#22C55E] border-[#22C55E]/35',
    'Employee-Assisted Solution':
      'bg-[#22D3EE]/15 text-[#0284C7] dark:text-[#22D3EE] border-[#22D3EE]/35',
    'Requires Technical Investigation':
      'bg-[#8B5CF6]/15 text-[#7C3AED] dark:text-[#A78BFA] border-[#8B5CF6]/35',
    'Requires Company Approval':
      'bg-[#F59E0B]/15 text-[#D97706] dark:text-[#F59E0B] border-[#F59E0B]/35',
    'Requires External Verification':
      'bg-slate-500/15 text-slate-600 dark:text-[#94A3B8] border-slate-500/30',
  };

  return (
    <span
      className={`inline-flex items-center px-2 py-0.5 rounded text-[11px] font-medium border whitespace-nowrap ${styles[classification]}`}
    >
      {classification}
    </span>
  );
}

export function AvailabilityBadge({ availability }: { availability: AgentAvailability }) {
  const styles: Record<AgentAvailability, string> = {
    Available: 'bg-[#22C55E]/15 text-[#16A34A] dark:text-[#22C55E] border-[#22C55E]/35',
    Busy: 'bg-[#F59E0B]/15 text-[#D97706] dark:text-[#F59E0B] border-[#F59E0B]/35',
    Away: 'bg-slate-500/15 text-slate-600 dark:text-[#94A3B8] border-slate-500/30',
    Offline: 'bg-[#EF4444]/15 text-[#EF4444] border-[#EF4444]/35',
  };

  return (
    <span
      className={`inline-flex items-center px-2 py-0.5 rounded text-[11px] font-medium border whitespace-nowrap ${styles[availability]}`}
    >
      {availability}
    </span>
  );
}

export function formatRelativeTime(iso: string | null | undefined): string {
  if (!iso) return '—';
  const ms = new Date(iso).getTime();
  if (!Number.isFinite(ms)) return '—';
  const diffMins = Math.round((Date.now() - ms) / 60_000);
  if (diffMins < 1) return 'Just now';
  if (diffMins < 60) return `${diffMins}m ago`;
  const hours = Math.floor(diffMins / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.floor(hours / 24);
  return `${days}d ago`;
}

export function formatShortDateTime(iso: string | null | undefined): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}
