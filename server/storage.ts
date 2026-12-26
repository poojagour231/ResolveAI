import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import {
  ActivityEntry,
  AgentOption,
  AuthUser,
  ComplaintRecord,
  EscalationStatus,
  HumanHandoffReport,
  InternalNote,
  KnowledgeDoc,
  NotificationItem,
  TICKET_STATUSES,
  TicketStatus,
  UserRole,
  WorkspaceSettings,
} from '../src/types';
import { evaluateSla } from '../src/utils/sla';

export interface StoredUser {
  id: string;
  name: string;
  email: string;
  role: UserRole;
  passwordHash: string;
  createdAt: string;
}

export interface StoredSession {
  tokenHash: string;
  userId: string;
  createdAt: string;
  expiresAt: string;
}

export interface StoreSchema {
  complaints: ComplaintRecord[];
  activities: ActivityEntry[];
  notes: InternalNote[];
  notifications: NotificationItem[];
  knowledgeBase: KnowledgeDoc[];
  settings: WorkspaceSettings;
  nextTicketSeq: number;
  users: StoredUser[];
  sessions: StoredSession[];
}

const DATA_DIR = path.resolve(process.cwd(), 'data');
const STORE_PATH = path.join(DATA_DIR, 'resolveai-store.json');

export const DEFAULT_SETTINGS: WorkspaceSettings = {
  workspaceName: 'Northstar Commerce Operations',
  categories: [
    'Payment',
    'Delivery',
    'Product Quality',
    'Technical Issue',
    'Account',
    'Refund',
    'Other',
  ],
  departments: [
    'Billing & Payments',
    'Logistics & Fulfillment',
    'Quality Assurance',
    'Technical Support',
    'Account Security',
    'Refunds & Claims',
    'General Support',
  ],
  agents: [
    {
      id: 'agent-1',
      name: 'Maya Lin',
      role: 'Manager',
      department: 'General Support',
      availability: 'Available',
    },
    {
      id: 'agent-2',
      name: 'Devon Brooks',
      role: 'Agent',
      department: 'Billing & Payments',
      availability: 'Available',
    },
    {
      id: 'agent-3',
      name: 'Priya Nair',
      role: 'Agent',
      department: 'Logistics & Fulfillment',
      availability: 'Available',
    },
    {
      id: 'agent-4',
      name: 'Lucas Meyer',
      role: 'Agent',
      department: 'Technical Support',
      availability: 'Available',
    },
    {
      id: 'agent-5',
      name: 'Elena Rostova',
      role: 'Admin',
      department: 'Quality Assurance',
      availability: 'Available',
    },
  ],
  slaPoliciesMinutes: {
    Critical: 15,
    High: 60,
    Medium: 240,
    Low: 1440,
  },
  theme: 'light',
};

const SEED_ISO = '2026-11-01T09:00:00.000Z';

export const DEFAULT_KNOWLEDGE_BASE: KnowledgeDoc[] = [
  {
    id: 'kb-payment-duplicate',
    title: 'Duplicate Charge & Checkout Timeout Verification Guide',
    category: 'Troubleshooting Guide',
    tags: ['payment', 'duplicate charge', 'double charge', 'checkout', 'authorization', 'billing'],
    content:
      'When a customer reports a checkout timeout paired with two charges: (1) Distinguish pending authorizations from settled captures in the payment gateway ledger; pending holds typically drop off within 3-5 business days depending on the issuing bank. (2) Ask only for missing transaction reference IDs or card last-4 digits if Order ID is already supplied. (3) Never confirm or guarantee an immediate reversal before gateway settlement state is inspected by Billing & Payments. (4) Escalate unconfirmed settled duplicate charges for supervisor/billing verification.',
    createdAt: SEED_ISO,
    updatedAt: SEED_ISO,
  },
  {
    id: 'kb-account-2fa',
    title: 'Web Portal Login Failure & 2FA Session Expired Loop Runbook',
    category: 'Account & Security',
    tags: ['login', '2fa', 'session expired', 'locked out', 'cookies', 'authentication', 'portal'],
    content:
      'For repeated 2FA "Session expired" loops across multiple browsers: (1) Have the customer verify device system clock automatic time sync (TOTP verification fails if local clock drifts >30s). (2) Ask them to disable strict privacy extensions/ad-blockers temporarily and test an incognito window without cached auth cookies. (3) Confirm workspace ID/email and approximate failure timestamp. (4) If the loop reproduces across clean sessions, escalate to Technical Support / Account Security to check auth token TTL and session store health.',
    createdAt: SEED_ISO,
    updatedAt: SEED_ISO,
  },
  {
    id: 'kb-delivery-policy',
    title: 'Express & Standard Delivery Delay and Carrier Trace Policy',
    category: 'Delivery Policy',
    tags: ['delivery', 'delayed', 'shipping', 'express', 'carrier', 'tracking', 'stalled'],
    content:
      'If an order has missed its promised delivery date or tracking shows no carrier scan for >48 hours: (1) Verify shipping zip/postal code and carrier tracking ID. (2) Open an urgent carrier trace with Logistics & Fulfillment before promising a replacement shipment or fee adjustment. (3) Express shipping fee refunds require logistics verification that the carrier missed the committed service window and company approval before issuance.',
    createdAt: SEED_ISO,
    updatedAt: SEED_ISO,
  },
  {
    id: 'kb-damaged-goods',
    title: 'Damaged Product Arrival & Packaging Claim Procedure',
    category: 'Product Support',
    tags: ['damaged', 'broken', 'shattered', 'defective', 'packaging', 'photo', 'quality'],
    content:
      'When items arrive broken or defective inside transit packaging: (1) Advise the customer to handle broken fragments safely and keep the outer/inner packaging until claim review finishes. (2) Require photo evidence of damaged goods and packing slip (do not re-request photos if an attachment reference is already on file). (3) Route to Quality Assurance to log fulfillment packaging defects. (4) Replacement or refund eligibility requires QA claim approval and cannot be guaranteed automatically.',
    createdAt: SEED_ISO,
    updatedAt: SEED_ISO,
  },
  {
    id: 'kb-refund-policy',
    title: 'Refund Settlement Timelines & ARN Tracking Policy',
    category: 'Refund & Return Policy',
    tags: ['refund', 'return', 'arn', 'mastercard', 'visa', 'settlement', 'business days'],
    content:
      'Approved refunds require 5-10 business days to post depending on the card issuer after settlement batch completion. Support agents must verify payment processor status and provide the Acquirer Reference Number (ARN) only after processor settlement is confirmed. Never state a refund is processed or guarantee a posting date without confirmed processor records.',
    createdAt: SEED_ISO,
    updatedAt: SEED_ISO,
  },
];

function createInitialStore(): StoreSchema {
  return {
    complaints: [],
    activities: [],
    notes: [],
    notifications: [],
    knowledgeBase: structuredClone(DEFAULT_KNOWLEDGE_BASE),
    settings: structuredClone(DEFAULT_SETTINGS),
    nextTicketSeq: 1001,
    users: [],
    sessions: [],
  };
}

function ensureDataDir(): void {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
}

export function buildHumanHandoffReport(
  complaint: ComplaintRecord,
  notes: InternalNote[] = []
): HumanHandoffReport {
  const ticketNotes = notes.filter((n) => n.ticketId === complaint.id).map((n) => n.content);
  const feedbackResponses = (complaint.resolutionPlan?.feedbackHistory ?? []).map(
    (f) => `${f.outcome} (${f.timestamp.slice(0, 10)}): ${f.customerFeedback || 'No details'}`
  );

  return {
    generatedAt: new Date().toISOString(),
    originalComplaint: `${complaint.title}\n\n${complaint.description}`,
    aiDiagnosis: complaint.diagnosis?.problemStatement || complaint.summary,
    possibleRootCauses:
      complaint.diagnosis?.possibleCauses?.length > 0
        ? complaint.diagnosis.possibleCauses
        : [complaint.possibleRootCause],
    attemptedSolutions: (complaint.resolutionPlan?.troubleshootingSteps ?? []).map(
      (s) => `Step ${s.stepNumber}: ${s.title} — ${s.instruction}`
    ),
    customerResponses: [...feedbackResponses, ...ticketNotes],
    missingInformation: complaint.missingInformation ?? [],
    recommendedDepartment: complaint.assignedDepartment,
    recommendedNextAction: complaint.recommendedAction,
  };
}

function normalizeComplaintRecord(raw: ComplaintRecord): ComplaintRecord {
  const rawStatus = raw.status as string;
  const migratedStatus: TicketStatus = TICKET_STATUSES.includes(rawStatus as TicketStatus)
    ? (rawStatus as TicketStatus)
    : rawStatus === 'Escalated'
      ? 'Open'
      : 'New';

  const escalationRequired = Boolean(raw.escalationRequired || rawStatus === 'Escalated');
  const escalationStatus: EscalationStatus =
    raw.escalationStatus ?? (escalationRequired ? 'Escalated' : 'None');

  const originalContactAt = raw.originalContactAt || raw.createdAt;
  const slaStartAt = raw.slaStartAt || raw.createdAt;

  const diagnosis = raw.diagnosis ?? {
    problemStatement: raw.summary,
    customerIntent: 'Resolve reported complaint and receive clear status confirmation.',
    affectedFunctionality: `${raw.category} workflow`,
    confirmedFacts: raw.keyIssues ?? [],
    possibleCauses: raw.possibleRootCause ? [raw.possibleRootCause] : [],
    rootCauseHypothesis: raw.possibleRootCause || 'Hypothesis pending investigation.',
    supportingEvidence: raw.detectedEntities ?? [],
    missingInformation: raw.missingInformation ?? [],
    diagnosticQuestions: (raw.missingInformation ?? []).map((m) => `Could you share: ${m}?`),
    recommendedInvestigationSteps: raw.recommendedAction ? [raw.recommendedAction] : [],
    confidenceEstimate: raw.confidence ?? 0.5,
    confidenceLimitations:
      'AI-generated estimate based on intake text only; backend system logs were not queried.',
    contradictions: [],
  };

  const resolutionPlan = raw.resolutionPlan ?? {
    customerFriendlyExplanation: raw.customerReplyDraft,
    troubleshootingSteps: raw.recommendedAction
      ? [
          {
            stepNumber: 1,
            title: 'Recommended Action',
            instruction: raw.recommendedAction,
            expectedOutcome: 'Confirm investigation status or resolve issue.',
          },
        ]
      : [],
    solutionClassification: escalationRequired
      ? 'Requires Technical Investigation'
      : 'Employee-Assisted Solution',
    policyClarificationNeeded: false,
    citedKnowledgeIds: [],
    citedKnowledgeTitles: [],
    verificationPrompt: 'Did this solution resolve your problem?',
    verificationStatus: raw.status === 'Resolved' ? 'Resolved' : 'Pending',
    resolutionType: raw.status === 'Resolved' ? 'Human-Assisted' : null,
    feedbackHistory: [],
    handoffReport: null,
  };

  return {
    ...raw,
    status: migratedStatus,
    suggestedAgent: raw.suggestedAgent || raw.assignedAgent || 'Unassigned',
    escalationRequired,
    escalationStatus,
    escalationHistory: Array.isArray(raw.escalationHistory)
      ? raw.escalationHistory
      : escalationRequired
        ? [
            {
              id: `esc-init-${raw.id}`,
              status: escalationStatus,
              reason: raw.escalationReason || 'Escalation flagged during triage.',
              actor: raw.escalationSource || 'Policy Engine',
              timestamp: raw.createdAt,
            },
          ]
        : [],
    diagnosis,
    resolutionPlan,
    reopenedCount: typeof raw.reopenedCount === 'number' ? raw.reopenedCount : 0,
    originalContactAt,
    lastCustomerResponseAt: raw.lastCustomerResponseAt ?? null,
    slaStartAt,
  };
}

function normalizeAgent(ag: Partial<AgentOption>, idx: number): AgentOption {
  return {
    id: ag.id || `agent-${idx + 1}`,
    name: ag.name || `Operator ${idx + 1}`,
    role: ag.role || 'Agent',
    department: ag.department || 'General Support',
    availability: ag.availability || 'Available',
  };
}

export function loadStore(storePath: string = STORE_PATH): StoreSchema {
  const dir = path.dirname(storePath);
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
  if (!fs.existsSync(storePath)) {
    const initial = createInitialStore();
    saveStore(initial, storePath);
    return initial;
  }

  try {
    const raw = fs.readFileSync(storePath, 'utf8');
    const parsed = JSON.parse(raw) as Partial<StoreSchema>;
    const rawAgents =
      Array.isArray(parsed.settings?.agents) && parsed.settings.agents.length > 0
        ? parsed.settings.agents
        : DEFAULT_SETTINGS.agents;

    const complaints = Array.isArray(parsed.complaints)
      ? parsed.complaints.map(normalizeComplaintRecord)
      : [];
    const highestTicketSequence = complaints.reduce((maxSequence, complaint) => {
      const match = /^CMP-(\d+)$/i.exec(complaint.id);
      return match ? Math.max(maxSequence, Number(match[1])) : maxSequence;
    }, 1000);
    const persistedNextSequence =
      typeof parsed.nextTicketSeq === 'number' && Number.isSafeInteger(parsed.nextTicketSeq)
        ? parsed.nextTicketSeq
        : 1001;

    const knowledgeBase =
      Array.isArray(parsed.knowledgeBase) && parsed.knowledgeBase.length > 0
        ? parsed.knowledgeBase
        : structuredClone(DEFAULT_KNOWLEDGE_BASE);

    return {
      complaints,
      activities: Array.isArray(parsed.activities) ? parsed.activities : [],
      notes: Array.isArray(parsed.notes) ? parsed.notes : [],
      notifications: Array.isArray(parsed.notifications) ? parsed.notifications : [],
      knowledgeBase,
      settings: {
        ...structuredClone(DEFAULT_SETTINGS),
        ...(parsed.settings ?? {}),
        agents: rawAgents.map(normalizeAgent),
        slaPoliciesMinutes: {
          ...DEFAULT_SETTINGS.slaPoliciesMinutes,
          ...(parsed.settings?.slaPoliciesMinutes ?? {}),
        },
      },
      nextTicketSeq: Math.max(1001, persistedNextSequence, highestTicketSequence + 1),
      users: Array.isArray(parsed.users)
        ? parsed.users.filter(
            (u): u is StoredUser =>
              Boolean(u && typeof u.id === 'string' && typeof u.email === 'string' && typeof u.passwordHash === 'string')
          )
        : [],
      sessions: Array.isArray(parsed.sessions)
        ? parsed.sessions.filter(
            (s): s is StoredSession =>
              Boolean(s && typeof s.tokenHash === 'string' && typeof s.userId === 'string' && typeof s.expiresAt === 'string')
          )
        : [],
    };
  } catch (err) {
    console.error('Failed to read existing local store; leaving stored data untouched:', err);
    throw new Error('Unable to load the existing local store. Stored data was not modified.');
  }
}

export function saveStore(store: StoreSchema, storePath: string = STORE_PATH): void {
  const dir = path.dirname(storePath);
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
  const serialized = JSON.stringify(store, null, 2);
  const tmpPath = `${storePath}.${crypto.randomUUID()}.tmp`;
  fs.writeFileSync(tmpPath, serialized, 'utf8');
  try {
    fs.renameSync(tmpPath, storePath);
  } catch (err) {
    // Fallback for Windows file-indexer/AV transient EPERM/EBUSY on atomic rename
    try {
      fs.writeFileSync(storePath, serialized, 'utf8');
    } finally {
      if (fs.existsSync(tmpPath)) {
        try {
          fs.unlinkSync(tmpPath);
        } catch {
          // ignore cleanup failure
        }
      }
    }
    if ((err as NodeJS.ErrnoException)?.code !== 'EPERM' && (err as NodeJS.ErrnoException)?.code !== 'EBUSY') {
      throw err;
    }
  }
}

const storeWriteQueues = new Map<string, Promise<unknown>>();

/**
 * Serializes read-modify-write store operations per store file path so concurrent
 * async requests (including long-running AI calls) cannot overwrite each other.
 */
export function updateStore<T>(
  mutator: (store: StoreSchema) => T | Promise<T>,
  storePath: string = STORE_PATH
): Promise<T> {
  const prev = storeWriteQueues.get(storePath) ?? Promise.resolve();
  const run = prev.then(async () => {
    const store = loadStore(storePath);
    const result = await mutator(store);
    saveStore(store, storePath);
    return result;
  });

  const queueTail = run.catch(() => undefined);
  storeWriteQueues.set(storePath, queueTail);
  return run;
}

export function generateId(prefix: string): string {
  return `${prefix}-${crypto.randomUUID().slice(0, 8)}`;
}

export function allocateTicketId(store: StoreSchema): string {
  const id = `CMP-${store.nextTicketSeq}`;
  store.nextTicketSeq += 1;
  return id;
}

export function createNotification(
  store: StoreSchema,
  input: Omit<NotificationItem, 'id' | 'read' | 'createdAt'>
): NotificationItem {
  const item: NotificationItem = {
    id: generateId('notif'),
    read: false,
    createdAt: new Date().toISOString(),
    ...input,
  };
  store.notifications.unshift(item);
  if (store.notifications.length > 100) {
    store.notifications = store.notifications.slice(0, 100);
  }
  return item;
}

export function syncSlaBreachNotifications(store: StoreSchema): boolean {
  let changed = false;
  const nowMs = Date.now();

  for (const complaint of store.complaints) {
    if (complaint.status === 'Resolved') continue;
    const sla = evaluateSla(complaint, store.settings.slaPoliciesMinutes, nowMs);
    if (sla.status === 'Breached') {
      const alreadyNotified = store.notifications.some(
        (n) => n.type === 'sla_breach' && n.ticketId === complaint.id
      );
      if (!alreadyNotified) {
        createNotification(store, {
          type: 'sla_breach',
          ticketId: complaint.id,
          title: `SLA Breached · ${complaint.id}`,
          message: `${complaint.finalUrgency} ticket "${complaint.title}" exceeded its ${sla.targetMinutes}m response target.`,
        });
        changed = true;
      }
    }
  }
  return changed;
}

const SESSION_TTL_MS = 24 * 60 * 60 * 1000; // 24 hours

export function toPublicUser(user: StoredUser): AuthUser {
  return {
    id: user.id,
    name: user.name,
    email: user.email,
    role: user.role,
    createdAt: user.createdAt,
  };
}

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync(password, salt, 64).toString('hex');
  return `scrypt$${salt}$${hash}`;
}

export function verifyPassword(password: string, storedHash: string): boolean {
  const parts = storedHash.split('$');
  if (parts.length !== 3 || parts[0] !== 'scrypt') return false;
  const [, salt, expectedHex] = parts;
  if (!salt || !expectedHex) return false;
  try {
    const derived = crypto.scryptSync(password, salt, 64);
    const expected = Buffer.from(expectedHex, 'hex');
    if (derived.length !== expected.length) return false;
    return crypto.timingSafeEqual(derived, expected);
  } catch {
    return false;
  }
}

export function hashSessionToken(token: string): string {
  return crypto.createHash('sha256').update(token).digest('hex');
}

export function pruneExpiredSessions(store: StoreSchema, nowMs: number = Date.now()): void {
  store.sessions = store.sessions.filter((s) => {
    const exp = new Date(s.expiresAt).getTime();
    return !Number.isNaN(exp) && exp > nowMs;
  });
}

export function createSession(store: StoreSchema, userId: string): string {
  const nowMs = Date.now();
  pruneExpiredSessions(store, nowMs);
  const rawToken = crypto.randomBytes(32).toString('base64url');
  const tokenHash = hashSessionToken(rawToken);
  store.sessions.push({
    tokenHash,
    userId,
    createdAt: new Date(nowMs).toISOString(),
    expiresAt: new Date(nowMs + SESSION_TTL_MS).toISOString(),
  });
  return rawToken;
}

export function findActiveSessionUser(store: StoreSchema, rawToken: string): AuthUser | null {
  if (!rawToken || rawToken.length < 16) return null;
  const tokenHash = hashSessionToken(rawToken);
  const nowMs = Date.now();
  const session = store.sessions.find((s) => {
    if (s.tokenHash.length !== tokenHash.length) return false;
    const match = crypto.timingSafeEqual(
      Buffer.from(s.tokenHash, 'hex'),
      Buffer.from(tokenHash, 'hex')
    );
    if (!match) return false;
    const exp = new Date(s.expiresAt).getTime();
    return !Number.isNaN(exp) && exp > nowMs;
  });
  if (!session) return null;
  const user = store.users.find((u) => u.id === session.userId);
  return user ? toPublicUser(user) : null;
}

export function deleteSessionByToken(store: StoreSchema, rawToken: string): boolean {
  if (!rawToken) return false;
  const tokenHash = hashSessionToken(rawToken);
  const before = store.sessions.length;
  store.sessions = store.sessions.filter((s) => s.tokenHash !== tokenHash);
  return store.sessions.length !== before;
}

