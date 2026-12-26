import {
  AgentAvailability,
  EscalationStatus,
  Sentiment,
  SlaEvaluation,
  SolutionClassification,
  TicketStatus,
  UrgencyLevel,
} from '../types';
import { getEscalationStatusLabel } from '../utils/escalation';

export function UrgencyBadge({ urgency }: { urgency: UrgencyLevel }) {
  const styles: Record<UrgencyLevel, string> = {
    Critical:
      'bg-[#F07878]/14 text-[#A6323C] dark:bg-[#F07878]/20 dark:text-[#FCA5A5] border border-[#F07878]/30 px-2 py-0.5 rounded-md font-semibold',
    High:
      'bg-amber-500/12 text-[#9A5B06] dark:bg-amber-500/18 dark:text-[#FCD34D] border border-amber-500/25 px-2 py-0.5 rounded-md font-semibold',
    Medium:
      'bg-[#F4F4F5] text-[#252525] dark:bg-[#252528] dark:text-neutral-200 border border-[#E5E7EB] dark:border-[#343438] px-2 py-0.5 rounded-md font-medium',
    Low:
      'bg-transparent text-neutral-500 dark:text-neutral-400 border border-[#E5E7EB] dark:border-[#2E2E32] px-2 py-0.5 rounded-md font-normal',
  };

  return (
    <span className={`inline-flex items-center text-[11px] leading-tight whitespace-nowrap ${styles[urgency]}`}>
      {urgency}
    </span>
  );
}

export function StatusBadge({ status }: { status: TicketStatus }) {
  const styles: Record<TicketStatus, string> = {
    New: 'text-[#B83B45] dark:text-[#F8A5A5] font-medium',
    Open: 'text-[#252525] dark:text-neutral-100 font-medium',
    'In Progress': 'text-[#9A5B06] dark:text-[#FCD34D] font-medium',
    'Waiting for Customer': 'text-neutral-600 dark:text-neutral-300 font-medium',
    Resolved: 'text-[#166534] dark:text-[#86EFAC] font-medium',
    Reopened: 'text-[#A6323C] dark:text-[#FCA5A5] font-semibold',
  };

  return (
    <span className={`inline-flex items-center text-[11.5px] whitespace-nowrap ${styles[status]}`}>
      {status}
    </span>
  );
}

export function EscalationBadge({
  status,
  showWhenNone = false,
}: {
  status: EscalationStatus;
  showWhenNone?: boolean;
}) {
  if (status === 'None' && !showWhenNone) return null;

  const styles: Record<EscalationStatus, string> = {
    None: 'bg-[#F4F4F5] dark:bg-[#242427] text-neutral-600 dark:text-neutral-400 border-[#E5E7EB] dark:border-[#323236] font-normal',
    Escalated:
      'bg-[#F07878]/12 dark:bg-[#F07878]/18 text-[#A6323C] dark:text-[#FCA5A5] border-[#F07878]/35 font-semibold',
    Acknowledged:
      'bg-amber-500/12 dark:bg-amber-500/18 text-[#9A5B06] dark:text-[#FCD34D] border-amber-500/30 font-medium',
    'In Review':
      'bg-[#252525]/[0.06] dark:bg-white/10 text-[#252525] dark:text-neutral-100 border-[#252525]/20 dark:border-white/20 font-medium',
    Resolved:
      'bg-[#15803D]/10 dark:bg-[#22C55E]/16 text-[#166534] dark:text-[#86EFAC] border-[#15803D]/25 font-medium',
  };

  return (
    <span
      className={`inline-flex items-center rounded-md border px-2 py-0.5 text-[11px] leading-tight whitespace-nowrap ${styles[status]}`}
    >
      {getEscalationStatusLabel(status)}
    </span>
  );
}

export function SlaPill({ sla }: { sla: SlaEvaluation }) {
  const styles: Record<SlaEvaluation['status'], string> = {
    Breached: 'text-[#A6323C] dark:text-[#FCA5A5] font-semibold',
    'At Risk': 'text-[#9A5B06] dark:text-[#FCD34D] font-medium',
    'On Track': 'text-[#166534] dark:text-[#86EFAC] font-medium',
    Resolved: 'text-[#166534] dark:text-[#86EFAC] font-medium',
  };

  return (
    <span
      className={`font-mono text-[11.5px] tabular-nums whitespace-nowrap ${styles[sla.status]}`}
    >
      {sla.label}
    </span>
  );
}

export function SentimentLabel({ sentiment }: { sentiment: Sentiment }) {
  const styles: Record<Sentiment, string> = {
    Negative: 'text-[#B83B45] dark:text-[#F8A5A5] font-medium',
    Neutral: 'text-neutral-500 dark:text-neutral-400',
    Positive: 'text-[#166534] dark:text-[#86EFAC] font-medium',
  };

  return <span className={`text-[12px] whitespace-nowrap ${styles[sentiment]}`}>{sentiment}</span>;
}

export function ClassificationBadge({
  classification,
}: {
  classification: SolutionClassification;
}) {
  const styles: Record<SolutionClassification, string> = {
    'Self-Service Solution': 'text-[#166534] dark:text-[#86EFAC]',
    'Employee-Assisted Solution': 'text-[#252525] dark:text-neutral-200',
    'Requires Technical Investigation': 'text-[#B83B45] dark:text-[#F8A5A5]',
    'Requires Company Approval': 'text-[#9A5B06] dark:text-[#FCD34D]',
    'Requires External Verification': 'text-neutral-600 dark:text-neutral-400',
  };

  return (
    <span
      className={`inline-flex items-center text-[11.5px] font-medium whitespace-nowrap ${styles[classification]}`}
    >
      {classification}
    </span>
  );
}

export function AvailabilityBadge({ availability }: { availability: AgentAvailability }) {
  const styles: Record<AgentAvailability, string> = {
    Available: 'text-[#166534] dark:text-[#86EFAC] font-medium',
    Busy: 'text-[#9A5B06] dark:text-[#FCD34D] font-medium',
    Away: 'text-neutral-500 dark:text-neutral-400 font-medium',
    Offline: 'text-[#B83B45] dark:text-[#F8A5A5] font-medium',
  };

  return (
    <span className={`inline-flex items-center text-[11.5px] whitespace-nowrap ${styles[availability]}`}>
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
