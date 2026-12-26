export const COMPLAINT_CATEGORIES = [
  'Payment',
  'Delivery',
  'Product Quality',
  'Technical Issue',
  'Account',
  'Refund',
  'Other',
] as const;

export type ComplaintCategory = (typeof COMPLAINT_CATEGORIES)[number];

export const URGENCY_LEVELS = ['Critical', 'High', 'Medium', 'Low'] as const;
export type UrgencyLevel = (typeof URGENCY_LEVELS)[number];

export const SENTIMENTS = ['Positive', 'Neutral', 'Negative'] as const;
export type Sentiment = (typeof SENTIMENTS)[number];

// Strict lifecycle statuses — escalation is tracked separately (Bug 3 fix)
export const TICKET_STATUSES = [
  'New',
  'Open',
  'In Progress',
  'Waiting for Customer',
  'Resolved',
  'Reopened',
] as const;
export type TicketStatus = (typeof TICKET_STATUSES)[number];

export const ESCALATION_STATUSES = [
  'None',
  'Escalated',
  'Acknowledged',
  'In Review',
  'Resolved',
] as const;
export type EscalationStatus = (typeof ESCALATION_STATUSES)[number];

export const COMPLAINT_CHANNELS = ['Email', 'Website', 'Phone', 'Chat', 'Other'] as const;
export type ComplaintChannel = (typeof COMPLAINT_CHANNELS)[number];

export const SOLUTION_CLASSIFICATIONS = [
  'Self-Service Solution',
  'Employee-Assisted Solution',
  'Requires Technical Investigation',
  'Requires Company Approval',
  'Requires External Verification',
] as const;
export type SolutionClassification = (typeof SOLUTION_CLASSIFICATIONS)[number];

export const KNOWLEDGE_CATEGORIES = [
  'FAQ',
  'Troubleshooting Guide',
  'Refund & Return Policy',
  'Delivery Policy',
  'Product Support',
  'Account & Security',
] as const;
export type KnowledgeCategory = (typeof KNOWLEDGE_CATEGORIES)[number];

export const AGENT_AVAILABILITIES = ['Available', 'Busy', 'Away', 'Offline'] as const;
export type AgentAvailability = (typeof AGENT_AVAILABILITIES)[number];

export type SlaStatus = 'Resolved' | 'On Track' | 'At Risk' | 'Breached';

export interface SlaEvaluation {
  slaStartAt: string;
  targetMinutes: number;
  targetAt: string;
  elapsedMinutes: number;
  remainingMinutes: number;
  status: SlaStatus;
  label: string;
}

export interface DiagnosisDetails {
  problemStatement: string;
  customerIntent: string;
  affectedFunctionality: string;
  confirmedFacts: string[];
  possibleCauses: string[];
  rootCauseHypothesis: string;
  supportingEvidence: string[];
  missingInformation: string[];
  diagnosticQuestions: string[];
  recommendedInvestigationSteps: string[];
  confidenceEstimate: number; // 0..1 AI-Generated Confidence Estimate
  confidenceLimitations: string;
  contradictions: string[];
}

export interface ResolutionStep {
  stepNumber: number;
  title: string;
  instruction: string;
  expectedOutcome: string;
}

export type ResolutionVerificationStatus =
  | 'Pending'
  | 'Resolved'
  | 'Partially Resolved'
  | 'Unresolved';

export interface ResolutionFeedbackEntry {
  id: string;
  outcome: 'Resolved' | 'Partially Resolved' | 'Unresolved';
  customerFeedback: string;
  aiResponseSummary: string;
  nextAction: string;
  escalationTriggered: boolean;
  actor: string;
  timestamp: string;
}

export interface HumanHandoffReport {
  generatedAt: string;
  originalComplaint: string;
  aiDiagnosis: string;
  possibleRootCauses: string[];
  attemptedSolutions: string[];
  customerResponses: string[];
  missingInformation: string[];
  recommendedDepartment: string;
  recommendedNextAction: string;
}

export interface ResolutionPlan {
  customerFriendlyExplanation: string;
  troubleshootingSteps: ResolutionStep[];
  solutionClassification: SolutionClassification;
  policyClarificationNeeded: boolean;
  citedKnowledgeIds: string[];
  citedKnowledgeTitles: string[];
  verificationPrompt: string;
  verificationStatus: ResolutionVerificationStatus;
  resolutionType: 'AI-Assisted' | 'Human-Assisted' | null;
  feedbackHistory: ResolutionFeedbackEntry[];
  handoffReport: HumanHandoffReport | null;
}

export interface AIAnalysisResult {
  summary: string;
  category: ComplaintCategory;
  urgency: UrgencyLevel;
  sentiment: Sentiment;
  key_issues: string[];
  detected_entities: string[];
  possible_root_cause: string;
  missing_information: string[];
  recommended_action: string;
  recommended_department: string;
  escalation_required: boolean;
  escalation_reason: string | null;
  customer_reply_draft: string;
  confidence: number;
  // Phase 4 & 5 structured problem diagnosis & resolution guidance
  problem_statement: string;
  customer_intent: string;
  affected_functionality: string;
  confirmed_facts: string[];
  possible_causes: string[];
  supporting_evidence: string[];
  diagnostic_questions: string[];
  recommended_investigation_steps: string[];
  confidence_limitations: string;
  contradictions: string[];
  customer_friendly_explanation: string;
  troubleshooting_steps: ResolutionStep[];
  solution_classification: SolutionClassification;
  policy_clarification_needed: boolean;
  cited_knowledge_ids: string[];
}

export type GeminiAnalysisResult = AIAnalysisResult;

export interface PriorityChangeRecord {
  id: string;
  fromUrgency: UrgencyLevel | null;
  toUrgency: UrgencyLevel;
  source: 'AI' | 'Policy Engine' | 'Manual';
  reason: string;
  actor: string;
  timestamp: string;
}

export interface EscalationHistoryEntry {
  id: string;
  status: EscalationStatus;
  reason: string;
  actor: string;
  timestamp: string;
}

export type DuplicateRelationship =
  | 'confirmed_duplicate'
  | 'same_order_related'
  | 'similar_pattern';

export interface DuplicateCandidate {
  ticketId: string;
  title: string;
  category: ComplaintCategory;
  status: TicketStatus;
  similarityScore: number; // 0..1
  matchedTerms: string[];
  sameOrderId: boolean;
  sameCustomer?: boolean;
  customerEmailMatch?: boolean;
  customerNameMatch?: boolean;
  minutesApart?: number;
  relationship?: DuplicateRelationship;
  createdAt: string;
  explanation?: string;
}

export interface CustomerDetails {
  name: string;
  email: string;
  orderId: string;
  attachmentRef: string;
}

export interface ComplaintRecord {
  id: string;
  title: string;
  description: string;
  customer: CustomerDetails;
  channel: ComplaintChannel;
  category: ComplaintCategory;
  aiUrgency: UrgencyLevel;
  finalUrgency: UrgencyLevel;
  priorityReason: string;
  priorityHistory: PriorityChangeRecord[];
  sentiment: Sentiment;
  summary: string;
  keyIssues: string[];
  detectedEntities: string[];
  possibleRootCause: string;
  missingInformation: string[];
  recommendedAction: string;
  assignedDepartment: string;
  assignedAgent: string;
  suggestedAgent: string;
  status: TicketStatus;
  escalationRequired: boolean;
  escalationStatus: EscalationStatus;
  escalationReason: string | null;
  escalationSource: 'None' | 'AI' | 'Policy Engine' | 'Manual';
  escalationHistory: EscalationHistoryEntry[];
  customerReplyDraft: string;
  replyDraftStatus: 'Unreviewed' | 'Reviewed';
  confidence: number;
  duplicateSuggestions: DuplicateCandidate[];
  diagnosis: DiagnosisDetails;
  resolutionPlan: ResolutionPlan;
  reopenedCount: number;
  isDemo: boolean;
  originalContactAt: string;
  lastCustomerResponseAt: string | null;
  slaStartAt: string;
  firstRespondedAt: string | null;
  createdAt: string;
  updatedAt: string;
  resolvedAt: string | null;
}

export interface KnowledgeDoc {
  id: string;
  title: string;
  category: KnowledgeCategory;
  content: string;
  tags: string[];
  fileName?: string;
  createdAt: string;
  updatedAt: string;
}

export interface CustomerProfileSummary {
  customerKey: string;
  name: string;
  email: string;
  totalTickets: number;
  openTickets: number;
  unresolvedTickets: number;
  resolvedTickets: number;
  criticalOrHighCount: number;
  escalatedCount: number;
  orderIds: string[];
  lastContactAt: string;
  latestTicketId: string;
  ticketIds: string[];
}

export interface ActivityEntry {
  id: string;
  ticketId: string;
  action: string;
  previousValue: string | null;
  newValue: string | null;
  actor: string;
  timestamp: string;
}

export interface InternalNote {
  id: string;
  ticketId: string;
  content: string;
  author: string;
  timestamp: string;
}

export interface NotificationItem {
  id: string;
  type: 'critical_complaint' | 'escalation' | 'sla_breach' | 'assignment' | 'resolution';
  ticketId: string;
  title: string;
  message: string;
  read: boolean;
  createdAt: string;
}

export interface AgentOption {
  id: string;
  name: string;
  role: 'Admin' | 'Manager' | 'Agent';
  department: string;
  availability: AgentAvailability;
}

export interface WorkspaceSettings {
  workspaceName: string;
  categories: string[];
  departments: string[];
  agents: AgentOption[];
  slaPoliciesMinutes: Record<UrgencyLevel, number>;
  theme: 'dark' | 'light';
}

export interface DepartmentPerformanceRow {
  label: string;
  count: number;
  resolved: number;
  open: number;
  escalated: number;
  avgResolutionMinutes: number | null;
}

export interface AgentWorkloadRow {
  agent: string;
  department: string;
  availability: AgentAvailability;
  total: number;
  open: number;
  resolved: number;
  escalated: number;
  avgResolutionMinutes: number | null;
}

export interface AnalyticsSummary {
  totalComplaints: number;
  openComplaints: number;
  criticalComplaints: number;
  highPriorityComplaints: number;
  resolvedComplaints: number;
  reopenedComplaints: number;
  reopenRate: number;
  aiAssistedResolutions: number;
  humanAssistedResolutions: number;
  aiAssistedResolutionRate: number;
  escalatedComplaints: number;
  escalationRate: number;
  overdueSlaCount: number;
  atRiskSlaCount: number;
  slaComplianceRate: number;
  slaBreachRate: number;
  avgFirstResponseMinutes: number | null;
  avgResolutionMinutes: number | null;
  byCategory: Array<{ label: string; count: number; percentage: number }>;
  byUrgency: Array<{ label: UrgencyLevel; count: number; percentage: number }>;
  byStatus: Array<{ label: TicketStatus; count: number; percentage: number }>;
  byDepartment: DepartmentPerformanceRow[];
  byAgent: AgentWorkloadRow[];
  trendsOverTime: Array<{
    date: string;
    count: number;
    criticalOrHigh: number;
    resolved: number;
    open: number;
  }>;
  weeklyTrends: Array<{
    week: string;
    count: number;
    resolved: number;
    open: number;
  }>;
  recurringPatterns: Array<{
    pattern: string;
    category: ComplaintCategory;
    count: number;
    sampleTicketIds: string[];
  }>;
  metricDefinitions: Record<string, string>;
  demoCount: number;
  liveCount: number;
}

export type UserRole = 'Admin' | 'Manager' | 'Agent';

export interface AuthUser {
  id: string;
  name: string;
  email: string;
  role: UserRole;
  createdAt: string;
}

export interface PublicStats {
  ticketCount: number;
  openCount: number;
  resolvedCount: number;
  criticalCount: number;
  escalatedCount: number;
  knowledgeCount: number;
  agentCount: number;
}

export type NavSection =
  | 'overview'
  | 'inbox'
  | 'tickets'
  | 'resolution'
  | 'escalations'
  | 'customers'
  | 'knowledge'
  | 'analytics'
  | 'team'
  | 'settings';
