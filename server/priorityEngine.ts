import {
  AgentOption,
  ComplaintRecord,
  DuplicateCandidate,
  EscalationStatus,
  AIAnalysisResult,
  PriorityChangeRecord,
  UrgencyLevel,
} from '../src/types';

const URGENCY_RANK: Record<UrgencyLevel, number> = {
  Low: 1,
  Medium: 2,
  High: 3,
  Critical: 4,
};

const RANK_TO_URGENCY: Record<number, UrgencyLevel> = {
  1: 'Low',
  2: 'Medium',
  3: 'High',
  4: 'Critical',
};

export interface PriorityEvaluationInput {
  title: string;
  description: string;
  analysis: AIAnalysisResult;
  duplicateMatches: DuplicateCandidate[];
  actor?: string;
  modelLabel?: string;
}

export interface PriorityEvaluationOutput {
  aiUrgency: UrgencyLevel;
  finalUrgency: UrgencyLevel;
  priorityReason: string;
  escalationRequired: boolean;
  escalationStatus: EscalationStatus;
  escalationReason: string | null;
  escalationSource: 'None' | 'AI' | 'Policy Engine';
  priorityHistory: PriorityChangeRecord[];
}

export function evaluateDeterministicPriority(
  input: PriorityEvaluationInput
): PriorityEvaluationOutput {
  const { title, description, analysis, duplicateMatches } = input;
  const combinedText = `${title}\n${description}`.toLowerCase();
  const now = new Date().toISOString();

  const aiUrgency = analysis.urgency;
  let rank = URGENCY_RANK[aiUrgency];
  const reasons: string[] = [];

  let escalationRequired = analysis.escalation_required;
  let escalationReason = analysis.escalation_reason;
  let escalationSource: 'None' | 'AI' | 'Policy Engine' = analysis.escalation_required
    ? 'AI'
    : 'None';

  // Rule 1: Safety, legal, regulatory, fraud, or unauthorized access -> Force Critical + Escalation
  const safetyOrFraudPatterns = [
    /\b(unsafe|hazard|injury|burn|fire|shock|allergic|toxic|smoke|spark)\b/i,
    /\b(fraud|scam|unauthorized|hacked|compromised|stolen|data breach|identity theft)\b/i,
    /\b(lawyer|legal|attorney|chargeback|ombudsman|consumer court|ftc|regulator)\b/i,
  ];
  if (safetyOrFraudPatterns.some((re) => re.test(combinedText))) {
    if (rank < URGENCY_RANK.Critical) {
      rank = URGENCY_RANK.Critical;
    }
    reasons.push('Safety, fraud, unauthorized access, or legal escalation indicator detected');
    escalationRequired = true;
    escalationSource = 'Policy Engine';
    escalationReason =
      escalationReason ||
      'Policy override: Safety, fraud, or legal/regulatory risk requires immediate review.';
  }

  // Rule 2: Financial loss / double charge / payment deducted without confirmation -> Minimum High
  const financialPatterns = [
    /\b(charged twice|double charge|deducted|debited|billed twice|unauthorized charge|duplicate charge|duplicate payment)\b/i,
    /\$\s?([5-9]\d{2,}|\d{4,})/, // $500+
    /\b(failed payment|payment taken|money deducted)\b/i,
  ];
  if (financialPatterns.some((re) => re.test(combinedText))) {
    if (rank < URGENCY_RANK.High) {
      rank = URGENCY_RANK.High;
    }
    reasons.push('Confirmed financial deduction or high-value billing impact');
    if (!escalationRequired && (/\$\s?([1-9]\d{3,})/.test(combinedText) || /charged twice|double charge|duplicate/i.test(combinedText))) {
      escalationRequired = true;
      escalationSource = 'Policy Engine';
      escalationReason = 'Policy rule: Financial deduction or duplicate charge requires supervisor/billing verification.';
    }
  }

  // Rule 3: Complete service outage / account lockout -> Minimum High
  const outagePatterns = [
    /\b(locked out|cannot log ?in|can't log ?in|login fail|service down|completely unusable|outage|2fa loop)\b/i,
  ];
  if (outagePatterns.some((re) => re.test(combinedText))) {
    if (rank < URGENCY_RANK.High) {
      rank = URGENCY_RANK.High;
    }
    reasons.push('Active service interruption or account access blockage');
  }

  // Rule 4: Repeated complaint or duplicate cluster -> Upgrade 1 tier & flag escalation
  const repeatPatterns = [
    /\b(third time|fourth time|multiple times|repeatedly|still no response|days without|again and again|follow[- ]?up)\b/i,
  ];
  const hasStrongDuplicate = duplicateMatches.some((d) => d.similarityScore >= 0.45 || d.sameOrderId);
  if (repeatPatterns.some((re) => re.test(combinedText)) || hasStrongDuplicate) {
    if (rank < URGENCY_RANK.Critical) {
      rank += 1;
    }
    reasons.push(
      hasStrongDuplicate
        ? 'Potential duplicate or recurring complaint pattern detected'
        : 'Repeated follow-up / unresolved history indicated by customer'
    );
    if (!escalationRequired) {
      escalationRequired = true;
      escalationSource = 'Policy Engine';
      escalationReason = 'Policy rule: Repeated customer complaint escalated for priority resolution.';
    }
  }

  // Rule 5: Critical urgency always requires escalation review
  const finalUrgency = RANK_TO_URGENCY[Math.min(4, Math.max(1, rank))];
  if (finalUrgency === 'Critical' && !escalationRequired) {
    escalationRequired = true;
    escalationSource = 'Policy Engine';
    escalationReason = 'Policy rule: All Critical tickets require immediate escalation review.';
  }

  if (analysis.missing_information.length > 0) {
    reasons.push(
      `Missing ${analysis.missing_information.length} verification detail(s) noted for intake`
    );
  }

  const aiLabel = input.modelLabel || 'OpenRouter AI';
  const priorityHistory: PriorityChangeRecord[] = [
    {
      id: `pch-${Date.now()}-ai`,
      fromUrgency: null,
      toUrgency: aiUrgency,
      source: 'AI',
      reason: `${aiLabel} initial triage (${Math.round(analysis.confidence * 100)}% AI-generated confidence estimate)`,
      actor: 'OpenRouter AI Triage Engine',
      timestamp: now,
    },
  ];

  if (finalUrgency !== aiUrgency) {
    priorityHistory.push({
      id: `pch-${Date.now()}-policy`,
      fromUrgency: aiUrgency,
      toUrgency: finalUrgency,
      source: 'Policy Engine',
      reason: reasons.join('; '),
      actor: 'ResolveAI Policy Engine',
      timestamp: now,
    });
  }

  const queueGuidance: Record<UrgencyLevel, string> = {
    Critical: 'Immediate review required',
    High: 'Priority review queue',
    Medium: 'Standard triage queue',
    Low: 'Normal queue',
  };

  const priorityReason =
    reasons.length > 0
      ? `${queueGuidance[finalUrgency]} — ${reasons.join('; ')}.`
      : `${queueGuidance[finalUrgency]} — Aligned with AI triage assessment.`;

  return {
    aiUrgency,
    finalUrgency,
    priorityReason,
    escalationRequired,
    escalationStatus: escalationRequired ? 'Escalated' : 'None',
    escalationReason: escalationRequired ? escalationReason || 'Policy escalation triggered.' : null,
    escalationSource,
    priorityHistory,
  };
}

export function mapDepartmentFromCategory(
  recommendedDepartment: string,
  category: string,
  allowedDepartments: string[]
): string {
  const normalizedRec = recommendedDepartment.trim().toLowerCase();
  const direct = allowedDepartments.find((d) => d.toLowerCase() === normalizedRec);
  if (direct) return direct;

  const partial = allowedDepartments.find(
    (d) =>
      d.toLowerCase().includes(normalizedRec) ||
      normalizedRec.includes(d.toLowerCase().split(' ')[0])
  );
  if (partial) return partial;

  const fallbackMap: Record<string, string> = {
    Payment: 'Billing & Payments',
    Delivery: 'Logistics & Fulfillment',
    'Product Quality': 'Quality Assurance',
    'Technical Issue': 'Technical Support',
    Account: 'Account Security',
    Refund: 'Refunds & Claims',
    Other: 'General Support',
  };

  const candidate = fallbackMap[category] ?? 'General Support';
  return allowedDepartments.includes(candidate)
    ? candidate
    : allowedDepartments[0] ?? 'General Support';
}

// Bug 5 fix: Department-aware agent recommendation using availability + current open workload
export function suggestAgentForDepartment(
  department: string,
  complaints: ComplaintRecord[],
  agents: AgentOption[]
): string {
  if (!agents || agents.length === 0) return 'Unassigned';

  const openLoads = new Map<string, number>();
  for (const ag of agents) {
    openLoads.set(ag.name, 0);
  }
  for (const c of complaints) {
    if (c.status !== 'Resolved' && c.assignedAgent && c.assignedAgent !== 'Unassigned') {
      openLoads.set(c.assignedAgent, (openLoads.get(c.assignedAgent) ?? 0) + 1);
    }
  }

  const availRank: Record<AgentOption['availability'], number> = {
    Available: 0,
    Busy: 1,
    Away: 2,
    Offline: 3,
  };

  const deptMatches = agents.filter(
    (a) => a.department.toLowerCase() === department.toLowerCase() && a.availability !== 'Offline'
  );
  const pool =
    deptMatches.length > 0
      ? deptMatches
      : agents.filter((a) => a.availability !== 'Offline').length > 0
        ? agents.filter((a) => a.availability !== 'Offline')
        : agents;

  const sorted = [...pool].sort((a, b) => {
    const deptA = a.department.toLowerCase() === department.toLowerCase() ? 0 : 1;
    const deptB = b.department.toLowerCase() === department.toLowerCase() ? 0 : 1;
    if (deptA !== deptB) return deptA - deptB;

    const avDiff = availRank[a.availability ?? 'Available'] - availRank[b.availability ?? 'Available'];
    if (avDiff !== 0) return avDiff;

    return (openLoads.get(a.name) ?? 0) - (openLoads.get(b.name) ?? 0);
  });

  return sorted[0]?.name ?? 'Unassigned';
}
