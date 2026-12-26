import {
  ComplaintRecord,
  DuplicateRelationship,
  EscalationStatus,
  SlaEvaluation,
  TicketStatus,
} from '../types';

/**
 * Clear, unambiguous UI labels distinguishing Ticket Status from Escalation Status.
 * Backend values remain backwards-compatible with existing persisted records.
 */
export const ESCALATION_STATUS_LABELS: Record<EscalationStatus, string> = {
  None: 'Not Escalated',
  Escalated: 'Escalated',
  Acknowledged: 'Acknowledged',
  'In Review': 'Under Review',
  Resolved: 'Escalation Cleared',
};

export const ESCALATION_STATUS_DESCRIPTIONS: Record<EscalationStatus, string> = {
  None: 'This ticket is handled in the normal support queue and has not been escalated.',
  Escalated: 'Flagged for priority attention from a supervisor or specialist team.',
  Acknowledged: 'The responsible team has received this escalation and confirmed ownership.',
  'In Review': 'The responsible team is actively investigating the escalated issue.',
  Resolved:
    'Escalation is closed because higher-level review is no longer needed. The ticket itself may still remain open.',
};

export const TICKET_STATUS_DESCRIPTIONS: Record<TicketStatus, string> = {
  New: 'Just submitted and waiting for initial triage or agent assignment.',
  Open: 'Assigned and ready for a support agent to begin work.',
  'In Progress': 'Actively being investigated or resolved by support.',
  'Waiting for Customer': 'Waiting for additional details or confirmation from the customer.',
  Resolved: 'The customer problem has been resolved and the ticket is closed.',
  Reopened: 'Previously resolved, then reopened because the issue continued.',
};

export function getEscalationStatusLabel(status: EscalationStatus): string {
  return ESCALATION_STATUS_LABELS[status] ?? status;
}

export function getOriginalEscalationReason(complaint: ComplaintRecord): string | null {
  const firstEscalated = complaint.escalationHistory.find((h) => h.status === 'Escalated');
  if (firstEscalated?.reason && firstEscalated.reason.trim()) {
    return firstEscalated.reason.trim();
  }
  if (complaint.escalationReason && complaint.escalationReason.trim()) {
    return complaint.escalationReason.trim();
  }
  return null;
}

export function getClearedEscalationInfo(complaint: ComplaintRecord): {
  reason: string;
  actor: string;
  timestamp: string;
} | null {
  if (complaint.escalationStatus !== 'Resolved') return null;
  for (let i = complaint.escalationHistory.length - 1; i >= 0; i -= 1) {
    const entry = complaint.escalationHistory[i];
    if (entry.status === 'Resolved') {
      return {
        reason: entry.reason,
        actor: entry.actor,
        timestamp: entry.timestamp,
      };
    }
  }
  return null;
}

export function getEscalationExplanation(
  complaint: ComplaintRecord,
  sla: SlaEvaluation,
  duplicateInfo: TicketDuplicateAnalysis
): {
  primaryReason: string;
  sourceLabel: string;
  tags: string[];
} {
  const originalReason = getOriginalEscalationReason(complaint);
  const tags: string[] = [];

  if (sla.status === 'Breached') {
    tags.push(`SLA breached (${sla.label})`);
  }
  if (duplicateInfo.isConfirmedDuplicate && duplicateInfo.originalTicketId) {
    tags.push(`Duplicate of ${duplicateInfo.originalTicketId}`);
  } else if (duplicateInfo.duplicateTicketIds.length > 0) {
    tags.push(
      `Has ${duplicateInfo.duplicateTicketIds.length} duplicate submission${
        duplicateInfo.duplicateTicketIds.length === 1 ? '' : 's'
      }`
    );
  }
  if (complaint.reopenedCount > 0) {
    tags.push(`Reopened ${complaint.reopenedCount}x`);
  }
  if (complaint.resolutionPlan?.verificationStatus === 'Unresolved') {
    tags.push('Marked unresolved after troubleshooting');
  }

  let primaryReason = originalReason || '';

  // Avoid inventing reasons — only derive factual fallbacks from real ticket fields/rules
  if (!primaryReason) {
    if (sla.status === 'Breached') {
      primaryReason = `SLA deadline exceeded (${sla.label}) for ${complaint.assignedDepartment} review.`;
    } else if (duplicateInfo.isConfirmedDuplicate && duplicateInfo.originalTicketId) {
      primaryReason = `Repeated submission from ${complaint.customer.name} matching ${duplicateInfo.originalTicketId}${
        complaint.customer.orderId ? ` (order #${complaint.customer.orderId})` : ''
      }.`;
    } else if (complaint.finalUrgency === 'Critical') {
      primaryReason = `Critical priority ticket requires immediate ${complaint.assignedDepartment} review.`;
    } else if (complaint.escalationStatus === 'None') {
      primaryReason = 'Not escalated — displayed here because priority or SLA requires attention.';
    } else {
      primaryReason = `Escalated for ${complaint.assignedDepartment} verification.`;
    }
  }

  const sourceLabel =
    complaint.escalationSource === 'None'
      ? sla.status === 'Breached'
        ? 'SLA Monitor'
        : 'Priority Queue'
      : complaint.escalationSource;

  return {
    primaryReason,
    sourceLabel,
    tags,
  };
}

export function isFinancialOrSecurityRisk(complaint: ComplaintRecord): boolean {
  if (
    complaint.category === 'Payment' ||
    complaint.category === 'Refund' ||
    complaint.category === 'Account'
  ) {
    return true;
  }
  return /\b(fraud|scam|unauthorized|double charge|charged twice|duplicate payment|duplicate charge|deducted|debited|2fa|locked out|account compromised|chargeback)\b/i.test(
    `${complaint.title} ${complaint.description}`
  );
}

export interface RelatedDuplicateLink {
  ticketId: string;
  title: string;
  customerName: string;
  orderId: string;
  status: TicketStatus;
  createdAt: string;
  minutesApart: number;
  sameCustomer: boolean;
  sameOrderId: boolean;
  similarityScore: number;
  relationship: DuplicateRelationship;
  isOriginal: boolean;
}

export interface TicketDuplicateAnalysis {
  isConfirmedDuplicate: boolean;
  originalTicketId: string | null;
  duplicateTicketIds: string[];
  sameOrderRelatedIds: string[];
  similarPatternIds: string[];
  links: RelatedDuplicateLink[];
}

const DUP_STOP_WORDS = new Set([
  'the',
  'and',
  'for',
  'that',
  'this',
  'with',
  'from',
  'have',
  'been',
  'was',
  'were',
  'are',
  'not',
  'but',
  'you',
  'your',
  'our',
  'my',
  'still',
  'please',
  'help',
  'issue',
  'problem',
  'complaint',
  'order',
  'customer',
  'when',
  'what',
  'where',
  'which',
  'about',
  'there',
  'their',
  'they',
]);

function normalizeTokens(text: string): Set<string> {
  return new Set(
    text
      .toLowerCase()
      .replace(/[^a-z0-9\s-]/g, ' ')
      .split(/\s+/)
      .map((t) => t.trim())
      .filter((t) => t.length >= 3 && !DUP_STOP_WORDS.has(t))
  );
}

function jaccard(a: Set<string>, b: Set<string>): number {
  if (a.size === 0 || b.size === 0) return 0;
  let inter = 0;
  for (const t of a) {
    if (b.has(t)) inter += 1;
  }
  const union = a.size + b.size - inter;
  return union === 0 ? 0 : inter / union;
}

function isSameCustomer(a: ComplaintRecord, b: ComplaintRecord): boolean {
  const emailA = (a.customer.email || '').trim().toLowerCase();
  const emailB = (b.customer.email || '').trim().toLowerCase();
  if (emailA && emailB && emailA === emailB) return true;

  const nameA = (a.customer.name || '').trim().toLowerCase();
  const nameB = (b.customer.name || '').trim().toLowerCase();
  if (
    nameA &&
    nameB &&
    nameA !== 'anonymous customer' &&
    nameB !== 'anonymous customer' &&
    nameA === nameB
  ) {
    return true;
  }
  return false;
}

export function analyzeDuplicateRelationships(
  target: ComplaintRecord,
  allComplaints: ComplaintRecord[]
): TicketDuplicateAnalysis {
  const targetTokens = normalizeTokens(`${target.title} ${target.description}`);
  const targetOrder = (target.customer.orderId || '').trim().toLowerCase();
  const targetMs = new Date(target.createdAt).getTime();

  const links: RelatedDuplicateLink[] = [];
  const confirmedGroup: ComplaintRecord[] = [target];

  for (const other of allComplaints) {
    if (other.id === target.id) continue;

    const otherTokens = normalizeTokens(`${other.title} ${other.description}`);
    const sim = jaccard(targetTokens, otherTokens);
    const otherOrder = (other.customer.orderId || '').trim().toLowerCase();
    const sameOrderId =
      targetOrder.length >= 4 && otherOrder.length >= 4 && targetOrder === otherOrder;
    const sameCust = isSameCustomer(target, other);
    const otherMs = new Date(other.createdAt).getTime();
    const minutesApart =
      Number.isFinite(targetMs) && Number.isFinite(otherMs)
        ? Math.round(Math.abs(targetMs - otherMs) / 60_000)
        : 0;

    let relationship: DuplicateRelationship | null = null;
    if (
      sameCust &&
      ((sameOrderId && sim >= 0.45) || sim >= 0.8)
    ) {
      relationship = 'confirmed_duplicate';
      confirmedGroup.push(other);
    } else if (sameOrderId) {
      relationship = 'same_order_related';
    } else if (sim >= 0.25) {
      // Different customers with similar complaint text stay separate tickets
      relationship = 'similar_pattern';
    }

    if (relationship) {
      links.push({
        ticketId: other.id,
        title: other.title,
        customerName: other.customer.name,
        orderId: other.customer.orderId,
        status: other.status,
        createdAt: other.createdAt,
        minutesApart,
        sameCustomer: sameCust,
        sameOrderId,
        similarityScore: Number(Math.min(0.99, sameOrderId && sameCust ? Math.max(sim, 0.72) : sim).toFixed(2)),
        relationship,
        isOriginal: false,
      });
    }
  }

  let originalTicketId: string | null = null;
  if (confirmedGroup.length > 1) {
    const sorted = [...confirmedGroup].sort(
      (a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime()
    );
    originalTicketId = sorted[0].id;
  }

  const enrichedLinks = links
    .map((l) => ({
      ...l,
      isOriginal: originalTicketId !== null && l.ticketId === originalTicketId,
    }))
    .sort((a, b) => {
      const rank: Record<DuplicateRelationship, number> = {
        confirmed_duplicate: 3,
        same_order_related: 2,
        similar_pattern: 1,
      };
      if (rank[b.relationship] !== rank[a.relationship]) {
        return rank[b.relationship] - rank[a.relationship];
      }
      return b.similarityScore - a.similarityScore;
    });

  const isConfirmedDuplicate = originalTicketId !== null && originalTicketId !== target.id;
  const duplicateTicketIds = enrichedLinks
    .filter((l) => l.relationship === 'confirmed_duplicate')
    .map((l) => l.ticketId);
  const sameOrderRelatedIds = enrichedLinks
    .filter((l) => l.relationship === 'same_order_related')
    .map((l) => l.ticketId);
  const similarPatternIds = enrichedLinks
    .filter((l) => l.relationship === 'similar_pattern')
    .map((l) => l.ticketId);

  return {
    isConfirmedDuplicate,
    originalTicketId: isConfirmedDuplicate ? originalTicketId : null,
    duplicateTicketIds,
    sameOrderRelatedIds,
    similarPatternIds,
    links: enrichedLinks,
  };
}
