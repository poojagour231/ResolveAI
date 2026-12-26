import 'dotenv/config';
import express, { NextFunction, Request, Response } from 'express';
import path from 'node:path';
import { createServer as createViteServer } from 'vite';
import {
  AGENT_AVAILABILITIES,
  ActivityEntry,
  AgentAvailability,
  AgentOption,
  AuthUser,
  COMPLAINT_CHANNELS,
  ComplaintChannel,
  ComplaintRecord,
  ESCALATION_STATUSES,
  EscalationStatus,
  InternalNote,
  KNOWLEDGE_CATEGORIES,
  KnowledgeCategory,
  KnowledgeDoc,
  TICKET_STATUSES,
  TicketStatus,
  URGENCY_LEVELS,
  UrgencyLevel,
  WorkspaceSettings,
} from './src/types';
import {
  allocateTicketId,
  buildHumanHandoffReport,
  createNotification,
  createSession,
  deleteSessionByToken,
  findActiveSessionUser,
  generateId,
  hashPassword,
  loadStore,
  pruneExpiredSessions,
  saveStore,
  syncSlaBreachNotifications,
  toPublicUser,
  updateStore,
  verifyPassword,
} from './server/storage';
import {
  AIServiceError,
  analyzeComplaintWithAI,
  CopilotMode,
  explainSimilarityWithAI,
  generateCopilotReplyWithAI,
  getActiveModel,
  getFallbackModel,
  isOpenRouterKeyConfigured,
  verifyResolutionStepWithAI,
} from './server/openrouter';
import {
  evaluateDeterministicPriority,
  mapDepartmentFromCategory,
  suggestAgentForDepartment,
} from './server/priorityEngine';
import { findDuplicateCandidates } from './server/duplicateEngine';
import {
  buildComplaintsCsv,
  buildCustomerDirectory,
  computeAnalytics,
  filterComplaintsForAnalytics,
} from './server/analytics';
import { buildSampleSeedData } from './server/sampleData';

const PORT = Number(process.env.PORT) || 3000;
const URGENCY_ORDER: Record<UrgencyLevel, number> = {
  Critical: 4,
  High: 3,
  Medium: 2,
  Low: 1,
};

// Bounded in-memory rate limiter for AI endpoints
const aiRateWindow = new Map<string, number[]>();
function aiRateLimit(req: Request, res: Response, next: NextFunction): void {
  const key = req.ip || 'local';
  const now = Date.now();
  const windowMs = 60_000;
  const maxRequests = 40;

  if (aiRateWindow.size > 500) {
    for (const [k, list] of aiRateWindow.entries()) {
      const fresh = list.filter((t) => now - t < windowMs);
      if (fresh.length === 0) aiRateWindow.delete(k);
      else aiRateWindow.set(k, fresh);
    }
  }

  const timestamps = (aiRateWindow.get(key) ?? []).filter((t) => now - t < windowMs);
  if (timestamps.length >= maxRequests) {
    res.status(429).json({
      error: 'Too many AI requests in a short window. Please wait a few seconds and try again.',
      code: 'RATE_LIMITED',
    });
    return;
  }
  timestamps.push(now);
  aiRateWindow.set(key, timestamps);
  next();
}

// Bounded in-memory rate limiter for auth endpoints (brute-force protection)
const authRateWindow = new Map<string, number[]>();
function authRateLimit(req: Request, res: Response, next: NextFunction): void {
  const key = req.ip || 'local';
  const now = Date.now();
  const windowMs = 60_000;
  const maxRequests = 20;

  if (authRateWindow.size > 500) {
    for (const [k, list] of authRateWindow.entries()) {
      const fresh = list.filter((t) => now - t < windowMs);
      if (fresh.length === 0) authRateWindow.delete(k);
      else authRateWindow.set(k, fresh);
    }
  }

  const timestamps = (authRateWindow.get(key) ?? []).filter((t) => now - t < windowMs);
  if (timestamps.length >= maxRequests) {
    res.status(429).json({
      error: 'Too many authentication attempts. Please wait a minute and try again.',
      code: 'RATE_LIMITED',
    });
    return;
  }
  timestamps.push(now);
  authRateWindow.set(key, timestamps);
  next();
}

function extractBearerToken(req: Request): string | null {
  const header = req.headers.authorization;
  if (!header || typeof header !== 'string') return null;
  const match = /^Bearer\s+(.+)$/i.exec(header.trim());
  return match ? match[1].trim() : null;
}

const requestUserMap = new WeakMap<Request, AuthUser>();
function getAuthUser(req: Request): AuthUser | undefined {
  return requestUserMap.get(req);
}

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function cleanStr(val: unknown, maxLen: number): string {
  if (typeof val !== 'string') return '';
  return val.trim().slice(0, maxLen);
}

function parseIsoOrFallback(val: unknown, fallbackIso: string): string {
  if (typeof val !== 'string' || !val.trim()) return fallbackIso;
  const parsed = new Date(val.trim());
  if (Number.isNaN(parsed.getTime())) return fallbackIso;
  return parsed.toISOString();
}

function safeApiErrorStatus(statusCode: number): number {
  return statusCode >= 400 && statusCode < 600 ? statusCode : 500;
}

export interface CreateAppOptions {
  storePath?: string;
  fetchImpl?: typeof fetch;
  skipVite?: boolean;
}

export async function createResolveApp(options: CreateAppOptions = {}) {
  const storePath = options.storePath;
  const fetchImpl = options.fetchImpl;
  const aiDiagnosisMetrics = { successful: 0, failed: 0 };
  const app = express();
  app.disable('x-powered-by');
  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('X-Frame-Options', 'SAMEORIGIN');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    next();
  });
  app.use(express.json({ limit: '1mb' }));

  async function syncSlaIfNeeded() {
    const snapshot = loadStore(storePath);
    if (syncSlaBreachNotifications(snapshot)) {
      return await updateStore((store) => {
        syncSlaBreachNotifications(store);
        return store;
      }, storePath);
    }
    return snapshot;
  }

  // Health & AI provider indicator (boolean only — never exposes key)
  app.get('/api/health', (_req, res) => {
    const aiConfigured = isOpenRouterKeyConfigured();
    res.json({
      status: 'ok',
      aiProvider: 'openrouter',
      model: getActiveModel(),
      fallbackModel: getFallbackModel(),
      aiConfigured,
      persistenceMode: 'local_file_store',
      aiDiagnoses: {
        total: aiDiagnosisMetrics.successful + aiDiagnosisMetrics.failed,
        successful: aiDiagnosisMetrics.successful,
        failed: aiDiagnosisMetrics.failed,
        scope: 'server_process',
      },
      timestamp: new Date().toISOString(),
    });
  });

  // Public aggregate stats for landing page (no PII or ticket text)
  app.get('/api/public/stats', (_req, res) => {
    const store = loadStore(storePath);
    const total = store.complaints.length;
    const resolved = store.complaints.filter((c) => c.status === 'Resolved').length;
    const open = total - resolved;
    const critical = store.complaints.filter((c) => c.finalUrgency === 'Critical').length;
    const escalated = store.complaints.filter(
      (c) => c.escalationRequired && c.escalationStatus !== 'None'
    ).length;
    res.json({
      ticketCount: total,
      openCount: open,
      resolvedCount: resolved,
      criticalCount: critical,
      escalatedCount: escalated,
      knowledgeCount: store.knowledgeBase.length,
      agentCount: store.settings.agents.length,
    });
  });

  // Authentication endpoints (real scrypt password hashing + opaque SHA-256 hashed server sessions)
  app.get('/api/auth/status', (_req, res) => {
    const store = loadStore(storePath);
    res.json({
      hasUsers: store.users.length > 0,
      userCount: store.users.length,
      passwordResetEmailConfigured: false,
    });
  });

  app.post('/api/auth/register', authRateLimit, async (req, res, next) => {
    try {
      const name = cleanStr(req.body?.name, 80);
      const email = cleanStr(req.body?.email, 160).toLowerCase();
      const password = typeof req.body?.password === 'string' ? req.body.password : '';

      if (name.length < 2) {
        res.status(400).json({
          error: 'Full name must be at least 2 characters.',
          code: 'VALIDATION_ERROR',
        });
        return;
      }
      if (!EMAIL_REGEX.test(email)) {
        res.status(400).json({
          error: 'Please enter a valid email address.',
          code: 'VALIDATION_ERROR',
        });
        return;
      }
      if (password.length < 8 || password.length > 128) {
        res.status(400).json({
          error: 'Password must be between 8 and 128 characters.',
          code: 'VALIDATION_ERROR',
        });
        return;
      }

      const result = await updateStore((store) => {
        pruneExpiredSessions(store);
        if (store.users.some((u) => u.email.toLowerCase() === email)) {
          return { duplicate: true as const };
        }
        const isFirstUser = store.users.length === 0;
        const userRecord = {
          id: generateId('usr'),
          name,
          email,
          role: isFirstUser ? ('Admin' as const) : ('Agent' as const),
          passwordHash: hashPassword(password),
          createdAt: new Date().toISOString(),
        };
        store.users.push(userRecord);
        const token = createSession(store, userRecord.id);
        return { duplicate: false as const, token, user: toPublicUser(userRecord) };
      }, storePath);

      if (result.duplicate) {
        res.status(409).json({
          error: 'An account with this email already exists. Please log in instead.',
          code: 'EMAIL_EXISTS',
        });
        return;
      }

      res.status(201).json({ token: result.token, user: result.user });
    } catch (err) {
      next(err);
    }
  });

  app.post('/api/auth/login', authRateLimit, async (req, res, next) => {
    try {
      const email = cleanStr(req.body?.email, 160).toLowerCase();
      const password = typeof req.body?.password === 'string' ? req.body.password : '';

      if (!EMAIL_REGEX.test(email) || !password) {
        res.status(400).json({
          error: 'Please enter both a valid email address and your password.',
          code: 'VALIDATION_ERROR',
        });
        return;
      }

      const result = await updateStore((store) => {
        pruneExpiredSessions(store);
        const userRecord = store.users.find((u) => u.email.toLowerCase() === email);
        if (!userRecord || !verifyPassword(password, userRecord.passwordHash)) {
          return null;
        }
        const token = createSession(store, userRecord.id);
        return { token, user: toPublicUser(userRecord) };
      }, storePath);

      if (!result) {
        res.status(401).json({
          error: 'Invalid email or password.',
          code: 'INVALID_CREDENTIALS',
        });
        return;
      }

      res.json(result);
    } catch (err) {
      next(err);
    }
  });

  app.post('/api/auth/logout', async (req, res, next) => {
    try {
      const token = extractBearerToken(req);
      if (token) {
        await updateStore((store) => {
          deleteSessionByToken(store, token);
          pruneExpiredSessions(store);
        }, storePath);
      }
      res.json({ ok: true });
    } catch (err) {
      next(err);
    }
  });

  app.get('/api/auth/me', (req, res) => {
    const token = extractBearerToken(req);
    if (!token) {
      res.status(401).json({ error: 'Authentication required.', code: 'UNAUTHORIZED' });
      return;
    }
    const store = loadStore(storePath);
    const user = findActiveSessionUser(store, token);
    if (!user) {
      res.status(401).json({ error: 'Session expired or invalid.', code: 'UNAUTHORIZED' });
      return;
    }
    res.json({ user });
  });

  // Require valid Bearer session token for all workspace data and mutation routes
  app.use('/api', (req, res, next) => {
    if (
      req.path === '/health' ||
      req.path === '/public/stats' ||
      req.path.startsWith('/auth/')
    ) {
      next();
      return;
    }
    const token = extractBearerToken(req);
    if (!token) {
      res.status(401).json({ error: 'Authentication required.', code: 'UNAUTHORIZED' });
      return;
    }
    const store = loadStore(storePath);
    const user = findActiveSessionUser(store, token);
    if (!user) {
      res.status(401).json({ error: 'Session expired or invalid. Please sign in again.', code: 'UNAUTHORIZED' });
      return;
    }
    requestUserMap.set(req, user);
    next();
  });

  // Bootstrap workspace state
  app.get('/api/bootstrap', async (_req, res, next) => {
    try {
      const store = await syncSlaIfNeeded();
      const analytics = computeAnalytics(store.complaints, store.settings, { includeDemo: true });
      const customers = buildCustomerDirectory(store.complaints);
      res.json({
        complaints: store.complaints,
        activities: store.activities,
        notes: store.notes,
        notifications: store.notifications,
        knowledgeBase: store.knowledgeBase,
        customers,
        settings: store.settings,
        analytics,
      });
    } catch (err) {
      next(err);
    }
  });

  // List & filter complaints
  app.get('/api/complaints', async (req, res, next) => {
    try {
      const store = await syncSlaIfNeeded();

      const q = cleanStr(req.query.q, 200).toLowerCase();
      const category = cleanStr(req.query.category, 60);
      const urgency = cleanStr(req.query.urgency, 30);
      const status = cleanStr(req.query.status, 40);
      const escalationStatus = cleanStr(req.query.escalationStatus, 40);
      const department = cleanStr(req.query.department, 80);
      const includeDemo = req.query.includeDemo !== 'false';
      const sortBy = req.query.sortBy === 'priority' ? 'priority' : 'createdAt';

      let items = store.complaints.filter((c) => {
        if (!includeDemo && c.isDemo) return false;
        if (category && category !== 'All' && c.category !== category) return false;
        if (urgency && urgency !== 'All' && c.finalUrgency !== urgency) return false;
        if (status && status !== 'All' && c.status !== status) return false;
        if (
          escalationStatus &&
          escalationStatus !== 'All' &&
          c.escalationStatus !== escalationStatus
        ) {
          return false;
        }
        if (department && department !== 'All' && c.assignedDepartment !== department) return false;
        if (q) {
          const haystack = [
            c.id,
            c.title,
            c.description,
            c.customer.name,
            c.customer.email,
            c.customer.orderId,
            c.summary,
            c.category,
            c.assignedDepartment,
            c.assignedAgent,
          ]
            .join(' ')
            .toLowerCase();
          if (!haystack.includes(q)) return false;
        }
        return true;
      });

      items = [...items].sort((a, b) => {
        if (sortBy === 'priority') {
          const diff = URGENCY_ORDER[b.finalUrgency] - URGENCY_ORDER[a.finalUrgency];
          if (diff !== 0) return diff;
        }
        return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
      });

      res.json({ complaints: items });
    } catch (err) {
      next(err);
    }
  });

  // Analyze complaint with OpenRouter AI + KB Grounding + Deterministic Priority + Duplicate Detection
  app.post('/api/complaints/analyze', aiRateLimit, async (req, res) => {
    req.setTimeout(90_000);
    res.setTimeout(90_000);
    let diagnosisCallStarted = false;
    let diagnosisMetricRecorded = false;
    try {
      const title = cleanStr(req.body?.title, 200);
      const description = cleanStr(req.body?.description, 6000);
      const customerName = cleanStr(req.body?.customerName, 120);
      const customerEmail = cleanStr(req.body?.customerEmail, 160);
      const orderId = cleanStr(req.body?.orderId, 80);
      const attachmentRef = cleanStr(req.body?.attachmentRef, 200);
      const actor = cleanStr(req.body?.actor, 80) || getAuthUser(req)?.name || 'Support Operator';
      const channelRaw = cleanStr(req.body?.channel, 30);

      if (title.length < 3) {
        res.status(400).json({
          error: 'Complaint title must be at least 3 characters.',
          code: 'VALIDATION_ERROR',
        });
        return;
      }
      if (description.length < 10) {
        res.status(400).json({
          error: 'Customer complaint description must be at least 10 characters.',
          code: 'VALIDATION_ERROR',
        });
        return;
      }
      if (customerEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(customerEmail)) {
        res.status(400).json({
          error: 'Customer email format is invalid.',
          code: 'VALIDATION_ERROR',
        });
        return;
      }

      const channel: ComplaintChannel = COMPLAINT_CHANNELS.includes(
        channelRaw as ComplaintChannel
      )
        ? (channelRaw as ComplaintChannel)
        : 'Other';

      const allowDuplicate = req.body?.allowDuplicate === true;

      // Read a snapshot for duplicate check + AI prompt context before running async network call (lock-free)
      const snapshot = loadStore(storePath);
      const now = new Date().toISOString();

      // Prevent accidental duplicate ticket creation from the same customer/order/text
      const preCheckDuplicates = findDuplicateCandidates(
        {
          title,
          description,
          orderId,
          customerEmail,
          customerName,
          createdAt: now,
        },
        snapshot.complaints
      );
      const confirmedDuplicates = preCheckDuplicates.filter(
        (d) => d.relationship === 'confirmed_duplicate'
      );
      if (confirmedDuplicates.length > 0 && !allowDuplicate) {
        const earliestOriginal = [...confirmedDuplicates].sort(
          (a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime()
        )[0];
        res.status(409).json({
          error: `Possible duplicate complaint detected. A matching ticket (${earliestOriginal.ticketId}) already exists from the same customer${earliestOriginal.sameOrderId ? ` for order #${orderId}` : ''}. Open ${earliestOriginal.ticketId} or confirm if this should be submitted as a separate ticket.`,
          code: 'CONFIRMED_DUPLICATE',
          duplicateOf: earliestOriginal,
          duplicates: confirmedDuplicates,
        });
        return;
      }

      const originalContactAt = parseIsoOrFallback(req.body?.originalContactAt, now);
      const contactMs = new Date(originalContactAt).getTime();
      const nowMs = new Date(now).getTime();
      const slaStartAt =
        contactMs <= nowMs && nowMs - contactMs <= 30 * 86_400_000 ? originalContactAt : now;

      // 1. Call OpenRouter AI outside store lock
      diagnosisCallStarted = true;
      const analysis = await analyzeComplaintWithAI(
        {
          title,
          description,
          channel,
          customerName: customerName || undefined,
          orderId: orderId || undefined,
          hasOrderId: Boolean(orderId),
          hasEmail: Boolean(customerEmail),
          hasName: Boolean(customerName),
          hasAttachmentRef: Boolean(attachmentRef),
          attachmentRef: attachmentRef || undefined,
          originalContactAt: req.body?.originalContactAt ? originalContactAt : undefined,
          availableDepartments: snapshot.settings.departments,
          knowledgeDocs: snapshot.knowledgeBase,
        },
        fetchImpl
      );
      aiDiagnosisMetrics.successful += 1;
      diagnosisMetricRecorded = true;

      // 2. Acquire atomic store lock AFTER AI response to prevent overwriting concurrent updates
      const modelUsed = analysis._modelUsed || getActiveModel();
      const result = await updateStore((store) => {
        const duplicateSuggestions = findDuplicateCandidates(
          { title, description, orderId, customerEmail, customerName, createdAt: now },
          store.complaints
        );

        const priorityEval = evaluateDeterministicPriority({
          title,
          description,
          analysis,
          duplicateMatches: duplicateSuggestions,
          actor,
          modelLabel: modelUsed,
        });

        const assignedDepartment = mapDepartmentFromCategory(
          analysis.recommended_department,
          analysis.category,
          store.settings.departments
        );

        const suggestedAgent = suggestAgentForDepartment(
          assignedDepartment,
          store.complaints,
          store.settings.agents
        );

        const ticketId = allocateTicketId(store);
        const kbTitleMap = new Map(store.knowledgeBase.map((doc) => [doc.id, doc.title]));
        const citedKnowledgeTitles = analysis.cited_knowledge_ids
          .map((id) => kbTitleMap.get(id))
          .filter((t): t is string => Boolean(t));

        const complaint: ComplaintRecord = {
          id: ticketId,
          title,
          description,
          customer: {
            name: customerName || 'Anonymous Customer',
            email: customerEmail,
            orderId,
            attachmentRef,
          },
          channel,
          category: analysis.category,
          aiUrgency: priorityEval.aiUrgency,
          finalUrgency: priorityEval.finalUrgency,
          priorityReason: priorityEval.priorityReason,
          priorityHistory: priorityEval.priorityHistory,
          sentiment: analysis.sentiment,
          summary: analysis.summary,
          keyIssues: analysis.key_issues,
          detectedEntities: analysis.detected_entities,
          possibleRootCause: analysis.possible_root_cause,
          missingInformation: analysis.missing_information,
          recommendedAction: analysis.recommended_action,
          assignedDepartment,
          assignedAgent: 'Unassigned',
          suggestedAgent,
          status: 'New',
          escalationRequired: priorityEval.escalationRequired,
          escalationStatus: priorityEval.escalationStatus,
          escalationReason: priorityEval.escalationReason,
          escalationSource: priorityEval.escalationSource,
          escalationHistory: priorityEval.escalationRequired
            ? [
                {
                  id: generateId('esc'),
                  status: priorityEval.escalationStatus,
                  reason: priorityEval.escalationReason || 'Escalation flagged at intake.',
                  actor: priorityEval.escalationSource,
                  timestamp: now,
                },
              ]
            : [],
          customerReplyDraft: analysis.customer_reply_draft,
          replyDraftStatus: 'Unreviewed',
          confidence: analysis.confidence,
          duplicateSuggestions,
          diagnosis: {
            problemStatement: analysis.problem_statement,
            customerIntent: analysis.customer_intent,
            affectedFunctionality: analysis.affected_functionality,
            confirmedFacts: analysis.confirmed_facts,
            possibleCauses: analysis.possible_causes,
            rootCauseHypothesis: analysis.possible_root_cause,
            supportingEvidence: analysis.supporting_evidence,
            missingInformation: analysis.missing_information,
            diagnosticQuestions: analysis.diagnostic_questions,
            recommendedInvestigationSteps: analysis.recommended_investigation_steps,
            confidenceEstimate: analysis.confidence,
            confidenceLimitations: analysis.confidence_limitations,
            contradictions: analysis.contradictions,
          },
          resolutionPlan: {
            customerFriendlyExplanation: analysis.customer_friendly_explanation,
            troubleshootingSteps: analysis.troubleshooting_steps,
            solutionClassification: analysis.solution_classification,
            policyClarificationNeeded: analysis.policy_clarification_needed,
            citedKnowledgeIds: analysis.cited_knowledge_ids,
            citedKnowledgeTitles,
            verificationPrompt: 'Did this solution resolve your problem?',
            verificationStatus: 'Pending',
            resolutionType: null,
            feedbackHistory: [],
            handoffReport: null,
          },
          reopenedCount: 0,
          isDemo: false,
          originalContactAt,
          lastCustomerResponseAt: originalContactAt,
          slaStartAt,
          firstRespondedAt: null,
          createdAt: now,
          updatedAt: now,
          resolvedAt: null,
        };

        if (complaint.escalationRequired) {
          complaint.resolutionPlan.handoffReport = buildHumanHandoffReport(complaint, []);
        }

        store.complaints.unshift(complaint);

        store.activities.unshift({
          id: generateId('act'),
          ticketId,
          action: 'Complaint Diagnosed & Ticket Created',
          previousValue: null,
          newValue: `${complaint.category} · ${complaint.finalUrgency} · ${complaint.status}${
            complaint.escalationRequired ? ' [Escalation Flagged]' : ''
          }`,
          actor,
          timestamp: now,
        });

        if (priorityEval.finalUrgency !== priorityEval.aiUrgency) {
          store.activities.unshift({
            id: generateId('act'),
            ticketId,
            action: 'Policy Priority Override',
            previousValue: priorityEval.aiUrgency,
            newValue: priorityEval.finalUrgency,
            actor: 'ResolveAI Policy Engine',
            timestamp: now,
          });
        }

        if (complaint.finalUrgency === 'Critical') {
          createNotification(store, {
            type: 'critical_complaint',
            ticketId,
            title: `New Critical Complaint · ${ticketId}`,
            message: `${complaint.title} routed to ${complaint.assignedDepartment}.`,
          });
        } else if (complaint.escalationRequired) {
          createNotification(store, {
            type: 'escalation',
            ticketId,
            title: `Escalated Complaint · ${ticketId}`,
            message: complaint.escalationReason || `${complaint.title} flagged for escalation.`,
          });
        }

        return { complaint, duplicateSuggestions };
      }, storePath);

      console.info(
        `Analyzed ticket ${result.complaint.id} via ${modelUsed} (${result.complaint.category}, ${result.complaint.finalUrgency})`
      );

      res.status(201).json({
        complaint: result.complaint,
        analysis,
        duplicateSuggestions: result.duplicateSuggestions,
      });
    } catch (err) {
      if (diagnosisCallStarted && !diagnosisMetricRecorded) {
        aiDiagnosisMetrics.failed += 1;
      }
      if (err instanceof AIServiceError) {
        res.status(safeApiErrorStatus(err.statusCode)).json({ error: err.message, code: err.code });
        return;
      }
      console.error('Error analyzing complaint:', err instanceof Error ? err.message : err);
      res.status(500).json({
        error: 'Internal server error while analyzing complaint.',
        code: 'INTERNAL_ERROR',
      });
    }
  });

  // Resolution Verification Loop ("Did this solution resolve your problem?")
  app.post('/api/complaints/:id/resolution-verify', aiRateLimit, async (req, res) => {
    req.setTimeout(90_000);
    res.setTimeout(90_000);
    try {
      const outcomeRaw = cleanStr(req.body?.outcome, 40);
      const allowedOutcomes = ['Resolved', 'Partially Resolved', 'Unresolved'] as const;
      if (!allowedOutcomes.includes(outcomeRaw as (typeof allowedOutcomes)[number])) {
        res.status(400).json({
          error: 'Outcome must be "Resolved", "Partially Resolved", or "Unresolved".',
          code: 'VALIDATION_ERROR',
        });
        return;
      }
      const outcome = outcomeRaw as (typeof allowedOutcomes)[number];
      const customerFeedback = cleanStr(req.body?.customerFeedback, 1500);
      const actor = cleanStr(req.body?.actor, 80) || getAuthUser(req)?.name || 'Customer Verification';

      if (outcome === 'Resolved') {
        const result = await updateStore((store) => {
          const index = store.complaints.findIndex((c) => c.id === req.params.id);
          if (index === -1) return null;

          const ticket = store.complaints[index];
          const now = new Date().toISOString();
          const prevStatus = ticket.status;
          ticket.status = 'Resolved';
          ticket.resolvedAt = now;
          ticket.lastCustomerResponseAt = now;
          if (!ticket.firstRespondedAt) ticket.firstRespondedAt = now;
          ticket.resolutionPlan.verificationStatus = 'Resolved';
          if (!ticket.resolutionPlan.resolutionType) {
            ticket.resolutionPlan.resolutionType = 'AI-Assisted';
          }
          if (ticket.escalationRequired && ticket.escalationStatus !== 'Resolved') {
            ticket.escalationStatus = 'Resolved';
            ticket.escalationHistory.push({
              id: generateId('esc'),
              status: 'Resolved',
              reason: 'Resolved following customer solution verification.',
              actor,
              timestamp: now,
            });
          }
          ticket.resolutionPlan.feedbackHistory.unshift({
            id: generateId('rfb'),
            outcome,
            customerFeedback: customerFeedback || 'Customer confirmed suggested resolution worked.',
            aiResponseSummary: 'Confirmed resolved by customer verification.',
            nextAction: 'Ticket closed and recorded as AI-Assisted resolution.',
            escalationTriggered: false,
            actor,
            timestamp: now,
          });
          ticket.updatedAt = now;

          store.activities.unshift({
            id: generateId('act'),
            ticketId: ticket.id,
            action: 'Resolution Confirmed by Customer',
            previousValue: prevStatus,
            newValue: 'Resolved (AI-Assisted)',
            actor,
            timestamp: now,
          });
          createNotification(store, {
            type: 'resolution',
            ticketId: ticket.id,
            title: `Resolution Confirmed · ${ticket.id}`,
            message: `Customer confirmed ${ticket.title} is resolved.`,
          });

          store.complaints[index] = ticket;
          return {
            complaint: ticket,
            activities: store.activities.filter((a) => a.ticketId === ticket.id),
            notes: store.notes.filter((n) => n.ticketId === ticket.id),
          };
        }, storePath);

        if (!result) {
          res.status(404).json({ error: 'Complaint ticket not found.', code: 'NOT_FOUND' });
          return;
        }

        res.json(result);
        return;
      }

      // Partially Resolved or Unresolved -> read snapshot first, call AI lock-free, then commit atomically
      const snapshot = loadStore(storePath);
      const snapshotTicket = snapshot.complaints.find((c) => c.id === req.params.id);
      if (!snapshotTicket) {
        res.status(404).json({ error: 'Complaint ticket not found.', code: 'NOT_FOUND' });
        return;
      }

      const verifyResult = await verifyResolutionStepWithAI(
        {
          complaint: snapshotTicket,
          outcome,
          customerFeedback,
          knowledgeDocs: snapshot.knowledgeBase,
        },
        fetchImpl
      );

      const result = await updateStore((store) => {
        const index = store.complaints.findIndex((c) => c.id === req.params.id);
        if (index === -1) return null;

        const ticket = store.complaints[index];
        const now = new Date().toISOString();
        const ticketNotes = store.notes.filter((n) => n.ticketId === ticket.id);

        const shouldEscalate =
          verifyResult.recommendEscalation || outcome === 'Unresolved' || ticket.escalationRequired;

        ticket.lastCustomerResponseAt = now;
        ticket.diagnosis.rootCauseHypothesis = verifyResult.updatedRootCauseHypothesis;
        ticket.possibleRootCause = verifyResult.updatedRootCauseHypothesis;
        ticket.resolutionPlan.verificationStatus = outcome;
        ticket.resolutionPlan.troubleshootingSteps = verifyResult.nextSteps;
        ticket.recommendedAction = verifyResult.nextAction;
        ticket.customerReplyDraft = verifyResult.customerReplyDraft;
        ticket.replyDraftStatus = 'Unreviewed';
        ticket.updatedAt = now;

        if (ticket.status === 'Resolved') {
          ticket.status = 'Reopened';
          ticket.resolvedAt = null;
          ticket.reopenedCount = (ticket.reopenedCount ?? 0) + 1;
        } else if (ticket.status === 'New') {
          ticket.status = 'In Progress';
        }

        if (shouldEscalate) {
          const wasEscalated = ticket.escalationRequired && ticket.escalationStatus !== 'None';
          ticket.escalationRequired = true;
          if (!wasEscalated || ticket.escalationStatus === 'Resolved') {
            ticket.escalationStatus = 'Escalated';
            ticket.escalationSource = 'AI';
            ticket.escalationReason =
              verifyResult.escalationReason ||
              `Customer reported "${outcome}" after AI troubleshooting steps.`;
            ticket.escalationHistory.push({
              id: generateId('esc'),
              status: 'Escalated',
              reason: ticket.escalationReason,
              actor: `AI Resolution Verifier (${verifyResult.modelUsed || getActiveModel()})`,
              timestamp: now,
            });
            createNotification(store, {
              type: 'escalation',
              ticketId: ticket.id,
              title: `Escalated After Verification · ${ticket.id}`,
              message: ticket.escalationReason,
            });
          }
        }

        ticket.resolutionPlan.feedbackHistory.unshift({
          id: generateId('rfb'),
          outcome,
          customerFeedback:
            customerFeedback || `Customer reported issue is ${outcome.toLowerCase()}.`,
          aiResponseSummary: verifyResult.aiResponseSummary,
          nextAction: verifyResult.nextAction,
          escalationTriggered: shouldEscalate,
          actor,
          timestamp: now,
        });

        ticket.resolutionPlan.handoffReport = buildHumanHandoffReport(ticket, ticketNotes);

        store.activities.unshift({
          id: generateId('act'),
          ticketId: ticket.id,
          action: `Resolution Feedback: ${outcome}`,
          previousValue: null,
          newValue: shouldEscalate
            ? 'Follow-up step generated & Escalation flagged'
            : 'Follow-up troubleshooting step generated',
          actor,
          timestamp: now,
        });

        store.complaints[index] = ticket;
        return {
          complaint: ticket,
          activities: store.activities.filter((a) => a.ticketId === ticket.id),
          notes: ticketNotes,
        };
      }, storePath);

      if (!result) {
        res.status(404).json({ error: 'Complaint ticket not found.', code: 'NOT_FOUND' });
        return;
      }

      res.json(result);
    } catch (err) {
      if (err instanceof AIServiceError) {
        res.status(safeApiErrorStatus(err.statusCode)).json({ error: err.message, code: err.code });
        return;
      }
      console.error('Resolution verify error:', err instanceof Error ? err.message : err);
      res.status(500).json({ error: 'Unable to process resolution verification.' });
    }
  });

  // Build / refresh structured Human Handoff Report
  app.post('/api/complaints/:id/handoff', async (req, res, next) => {
    try {
      const actor = cleanStr(req.body?.actor, 80) || getAuthUser(req)?.name || 'Support Operator';
      const result = await updateStore((store) => {
        const index = store.complaints.findIndex((c) => c.id === req.params.id);
        if (index === -1) return null;

        const ticket = store.complaints[index];
        const ticketNotes = store.notes.filter((n) => n.ticketId === ticket.id);
        const now = new Date().toISOString();

        ticket.resolutionPlan.handoffReport = buildHumanHandoffReport(ticket, ticketNotes);
        ticket.updatedAt = now;
        store.complaints[index] = ticket;
        store.activities.unshift({
          id: generateId('act'),
          ticketId: ticket.id,
          action: 'Human Handoff Report Generated',
          previousValue: null,
          newValue: `Prepared for ${ticket.assignedDepartment}`,
          actor,
          timestamp: now,
        });

        return {
          complaint: ticket,
          activities: store.activities.filter((a) => a.ticketId === ticket.id),
          notes: ticketNotes,
        };
      }, storePath);

      if (!result) {
        res.status(404).json({ error: 'Complaint ticket not found.', code: 'NOT_FOUND' });
        return;
      }
      res.json(result);
    } catch (err) {
      next(err);
    }
  });

  // Get single complaint details + activities + notes
  app.get('/api/complaints/:id', (req, res) => {
    const store = loadStore(storePath);
    const complaint = store.complaints.find((c) => c.id === req.params.id);
    if (!complaint) {
      res.status(404).json({ error: 'Complaint ticket not found.', code: 'NOT_FOUND' });
      return;
    }
    const activities = store.activities.filter((a) => a.ticketId === complaint.id);
    const notes = store.notes.filter((n) => n.ticketId === complaint.id);
    res.json({ complaint, activities, notes });
  });

  // Delete / archive ticket with cascading cleanup of ticket activities, notes, notifications
  app.delete('/api/complaints/:id', async (req, res, next) => {
    try {
      const ticketId = cleanStr(req.params.id, 60);
      const result = await updateStore((store) => {
        const before = store.complaints.length;
        store.complaints = store.complaints.filter((c) => c.id !== ticketId);
        if (store.complaints.length === before) return null;
        store.activities = store.activities.filter((a) => a.ticketId !== ticketId);
        store.notes = store.notes.filter((n) => n.ticketId !== ticketId);
        store.notifications = store.notifications.filter((n) => n.ticketId !== ticketId);
        return { deletedId: ticketId };
      }, storePath);

      if (!result) {
        res.status(404).json({ error: 'Complaint ticket not found.', code: 'NOT_FOUND' });
        return;
      }
      res.json(result);
    } catch (err) {
      next(err);
    }
  });

  // Update ticket fields (lifecycle status, SEPARATE escalation status, assignment, priority, draft)
  app.patch('/api/complaints/:id', async (req, res, next) => {
    try {
      const ticketId = cleanStr(req.params.id, 60);
      const actor = cleanStr(req.body?.actor, 80) || getAuthUser(req)?.name || 'Support Operator';

      if (req.body?.status !== undefined) {
        const nextStatus = cleanStr(req.body.status, 40) as TicketStatus;
        if (!TICKET_STATUSES.includes(nextStatus)) {
          res.status(400).json({ error: 'Invalid ticket lifecycle status.', code: 'VALIDATION_ERROR' });
          return;
        }
      }
      if (
        req.body?.escalationStatus !== undefined &&
        !ESCALATION_STATUSES.includes(cleanStr(req.body.escalationStatus, 40) as EscalationStatus)
      ) {
        res.status(400).json({ error: 'Invalid escalation status.', code: 'VALIDATION_ERROR' });
        return;
      }
      if (
        req.body?.finalUrgency !== undefined &&
        !URGENCY_LEVELS.includes(cleanStr(req.body.finalUrgency, 20) as UrgencyLevel)
      ) {
        res.status(400).json({ error: 'Invalid urgency level.', code: 'VALIDATION_ERROR' });
        return;
      }
      if (
        req.body?.escalationRequired !== undefined &&
        typeof req.body.escalationRequired !== 'boolean'
      ) {
        res.status(400).json({ error: 'Invalid escalation flag.', code: 'VALIDATION_ERROR' });
        return;
      }
      if (req.body?.assignedDepartment !== undefined && !cleanStr(req.body.assignedDepartment, 100)) {
        res.status(400).json({ error: 'Department cannot be empty.', code: 'VALIDATION_ERROR' });
        return;
      }

      const result = await updateStore((store) => {
        const index = store.complaints.findIndex((c) => c.id === ticketId);
        if (index === -1) return null;

        const ticket = store.complaints[index];
        const requestedUrgency =
          req.body?.finalUrgency === undefined
            ? undefined
            : (cleanStr(req.body.finalUrgency, 20) as UrgencyLevel);
        const priorityChangeReason = cleanStr(req.body?.priorityChangeReason, 300);
        if (
          requestedUrgency !== undefined &&
          requestedUrgency !== ticket.finalUrgency &&
          priorityChangeReason.length < 3
        ) {
          return {
            validationError: 'Priority override requires an audit reason (min 3 characters).',
          };
        }

        const requestedDepartment =
          req.body?.assignedDepartment === undefined
            ? undefined
            : cleanStr(req.body.assignedDepartment, 100);
        if (
          requestedDepartment !== undefined &&
          !store.settings.departments.includes(requestedDepartment)
        ) {
          return { validationError: 'Department does not exist in workspace settings.' };
        }

        const requestedAgent =
          req.body?.assignedAgent === undefined
            ? undefined
            : cleanStr(req.body.assignedAgent, 100) || 'Unassigned';
        if (
          requestedAgent !== undefined &&
          requestedAgent !== 'Unassigned' &&
          !store.settings.agents.some((agent) => agent.name === requestedAgent)
        ) {
          return { validationError: 'Agent does not exist in the team roster.' };
        }

        const now = new Date().toISOString();
        const newActivities: ActivityEntry[] = [];

        if (req.body?.status !== undefined) {
          const nextStatus = cleanStr(req.body.status, 40) as TicketStatus;
          if (nextStatus !== ticket.status) {
            const prevStatus = ticket.status;
            ticket.status = nextStatus;

            if (nextStatus === 'Resolved') {
              ticket.resolvedAt = now;
              if (!ticket.firstRespondedAt) ticket.firstRespondedAt = now;
              if (!ticket.resolutionPlan.resolutionType) {
                ticket.resolutionPlan.resolutionType = 'Human-Assisted';
              }
              ticket.resolutionPlan.verificationStatus = 'Resolved';
            } else if (prevStatus === 'Resolved' || nextStatus === 'Reopened') {
              ticket.resolvedAt = null;
              ticket.reopenedCount = (ticket.reopenedCount ?? 0) + 1;
            }

            newActivities.push({
              id: generateId('act'),
              ticketId: ticket.id,
              action:
                prevStatus === 'Resolved' || nextStatus === 'Reopened'
                  ? 'Ticket Reopened'
                  : 'Status Changed',
              previousValue: prevStatus,
              newValue: nextStatus,
              actor,
              timestamp: now,
            });
          }
        }

        if (
          req.body?.escalationStatus !== undefined ||
          req.body?.escalationRequired !== undefined
        ) {
          const prevEscStatus = ticket.escalationStatus;
          const requestedEscStatus =
            req.body?.escalationStatus !== undefined
              ? (cleanStr(req.body.escalationStatus, 40) as EscalationStatus)
              : req.body.escalationRequired
                ? 'Escalated'
                : 'None';

          const reason =
            cleanStr(req.body?.escalationReason, 300) ||
            ticket.escalationReason ||
            'Escalation workflow updated by support team.';

          if (requestedEscStatus === 'None') {
            ticket.escalationRequired = false;
            ticket.escalationStatus = 'None';
            ticket.escalationReason = null;
            ticket.escalationSource = 'None';
          } else {
            ticket.escalationRequired = true;
            ticket.escalationStatus = requestedEscStatus;
            // Preserve the original escalation reason when acknowledging, reviewing, or clearing
            if (requestedEscStatus === 'Escalated' || !ticket.escalationReason) {
              ticket.escalationReason = reason;
            }
            if (ticket.escalationSource === 'None') {
              ticket.escalationSource = 'Manual';
            }
            if (requestedEscStatus === 'Escalated' && !ticket.resolutionPlan.handoffReport) {
              ticket.resolutionPlan.handoffReport = buildHumanHandoffReport(
                ticket,
                store.notes.filter((n) => n.ticketId === ticket.id)
              );
            }
          }

          if (requestedEscStatus !== prevEscStatus) {
            ticket.escalationHistory.push({
              id: generateId('esc'),
              status: requestedEscStatus,
              reason,
              actor,
              timestamp: now,
            });
            const actionLabel =
              requestedEscStatus === 'Resolved'
                ? 'Escalation Cleared'
                : requestedEscStatus === 'Acknowledged'
                  ? 'Escalation Acknowledged'
                  : requestedEscStatus === 'In Review'
                    ? 'Escalation Marked Under Review'
                    : 'Escalation Status Changed';
            const displayPrev =
              prevEscStatus === 'None'
                ? 'Not Escalated'
                : prevEscStatus === 'In Review'
                  ? 'Under Review'
                  : prevEscStatus === 'Resolved'
                    ? 'Escalation Cleared'
                    : prevEscStatus;
            const displayNext =
              requestedEscStatus === 'None'
                ? 'Not Escalated'
                : requestedEscStatus === 'In Review'
                  ? 'Under Review'
                  : requestedEscStatus === 'Resolved'
                    ? 'Escalation Cleared'
                    : requestedEscStatus;
            newActivities.push({
              id: generateId('act'),
              ticketId: ticket.id,
              action: actionLabel,
              previousValue: displayPrev,
              newValue: `${displayNext} (${reason})`,
              actor,
              timestamp: now,
            });
            if (requestedEscStatus === 'Escalated') {
              createNotification(store, {
                type: 'escalation',
                ticketId: ticket.id,
                title: `Ticket Escalated · ${ticket.id}`,
                message: `${ticket.title} escalated by ${actor}.`,
              });
            }
          }
        }

        if (req.body?.finalUrgency !== undefined) {
          const nextUrgency = cleanStr(req.body.finalUrgency, 20) as UrgencyLevel;
          if (nextUrgency !== ticket.finalUrgency) {
            const prevUrgency = ticket.finalUrgency;
            const reason = priorityChangeReason;
            ticket.finalUrgency = nextUrgency;
            ticket.priorityReason = `Manual override by ${actor}: ${reason}`;
            ticket.priorityHistory.push({
              id: generateId('pch'),
              fromUrgency: prevUrgency,
              toUrgency: nextUrgency,
              source: 'Manual',
              reason,
              actor,
              timestamp: now,
            });

            if (nextUrgency === 'Critical') {
              createNotification(store, {
                type: 'critical_complaint',
                ticketId: ticket.id,
                title: `Priority Raised to Critical · ${ticket.id}`,
                message: `${ticket.title} updated by ${actor}.`,
              });
            }

            newActivities.push({
              id: generateId('act'),
              ticketId: ticket.id,
              action: 'Priority Changed',
              previousValue: prevUrgency,
              newValue: `${nextUrgency} (${reason})`,
              actor,
              timestamp: now,
            });
          }
        }

        if (req.body?.assignedDepartment !== undefined) {
          const nextDept = cleanStr(req.body.assignedDepartment, 100);
          if (nextDept && nextDept !== ticket.assignedDepartment) {
            const prevDept = ticket.assignedDepartment;
            ticket.assignedDepartment = nextDept;
            ticket.suggestedAgent = suggestAgentForDepartment(
              nextDept,
              store.complaints,
              store.settings.agents
            );
            newActivities.push({
              id: generateId('act'),
              ticketId: ticket.id,
              action: 'Department Assigned',
              previousValue: prevDept,
              newValue: nextDept,
              actor,
              timestamp: now,
            });
            createNotification(store, {
              type: 'assignment',
              ticketId: ticket.id,
              title: `Department Updated · ${ticket.id}`,
              message: `Routed to ${nextDept} by ${actor}.`,
            });
          }
        }

        if (req.body?.assignedAgent !== undefined) {
          const nextAgent = cleanStr(req.body.assignedAgent, 100) || 'Unassigned';
          if (nextAgent !== ticket.assignedAgent) {
            const prevAgent = ticket.assignedAgent;
            ticket.assignedAgent = nextAgent;
            if (ticket.status === 'New' && nextAgent !== 'Unassigned') {
              ticket.status = 'Open';
            }
            newActivities.push({
              id: generateId('act'),
              ticketId: ticket.id,
              action: 'Agent Assigned',
              previousValue: prevAgent,
              newValue: nextAgent,
              actor,
              timestamp: now,
            });
            createNotification(store, {
              type: 'assignment',
              ticketId: ticket.id,
              title: `Agent Assigned · ${ticket.id}`,
              message: `${ticket.id} assigned to ${nextAgent}.`,
            });
          }
        }

        if (req.body?.customerReplyDraft !== undefined) {
          const nextDraft = cleanStr(req.body.customerReplyDraft, 3000);
          if (nextDraft !== ticket.customerReplyDraft) {
            ticket.customerReplyDraft = nextDraft;
            newActivities.push({
              id: generateId('act'),
              ticketId: ticket.id,
              action: 'Reply Draft Updated',
              previousValue: null,
              newValue: 'Customer response draft saved for review',
              actor,
              timestamp: now,
            });
          }
        }

        if (
          req.body?.replyDraftStatus === 'Reviewed' ||
          req.body?.replyDraftStatus === 'Unreviewed'
        ) {
          if (req.body.replyDraftStatus !== ticket.replyDraftStatus) {
            ticket.replyDraftStatus = req.body.replyDraftStatus;
            if (req.body.replyDraftStatus === 'Reviewed' && !ticket.firstRespondedAt) {
              ticket.firstRespondedAt = now;
            }
            newActivities.push({
              id: generateId('act'),
              ticketId: ticket.id,
              action: 'Reply Draft Review Status',
              previousValue: null,
              newValue: req.body.replyDraftStatus,
              actor,
              timestamp: now,
            });
          }
        }

        if (req.body?.lastCustomerResponseAt !== undefined) {
          ticket.lastCustomerResponseAt = parseIsoOrFallback(req.body.lastCustomerResponseAt, now);
        }

        ticket.updatedAt = now;
        store.complaints[index] = ticket;
        if (newActivities.length > 0) {
          store.activities.unshift(...newActivities);
        }

        return {
          complaint: ticket,
          activities: store.activities.filter((a) => a.ticketId === ticket.id),
          notes: store.notes.filter((n) => n.ticketId === ticket.id),
        };
      }, storePath);

      if (!result) {
        res.status(404).json({ error: 'Complaint ticket not found.', code: 'NOT_FOUND' });
        return;
      }
      if ('validationError' in result && result.validationError) {
        res.status(400).json({ error: result.validationError, code: 'VALIDATION_ERROR' });
        return;
      }

      res.json(result);
    } catch (err) {
      next(err);
    }
  });

  // Add internal note
  app.post('/api/complaints/:id/notes', async (req, res, next) => {
    try {
      const content = cleanStr(req.body?.content, 2000);
      const author = cleanStr(req.body?.author, 80) || getAuthUser(req)?.name || 'Support Operator';
      if (!content) {
        res.status(400).json({ error: 'Internal note content cannot be empty.', code: 'VALIDATION_ERROR' });
        return;
      }

      const result = await updateStore((store) => {
        const ticket = store.complaints.find((c) => c.id === req.params.id);
        if (!ticket) return null;

        const now = new Date().toISOString();
        const note: InternalNote = {
          id: generateId('note'),
          ticketId: ticket.id,
          content,
          author,
          timestamp: now,
        };
        store.notes.unshift(note);

        store.activities.unshift({
          id: generateId('act'),
          ticketId: ticket.id,
          action: 'Internal Note Added',
          previousValue: null,
          newValue: content.slice(0, 120) + (content.length > 120 ? '...' : ''),
          actor: author,
          timestamp: now,
        });
        ticket.updatedAt = now;

        return {
          note,
          notes: store.notes.filter((n) => n.ticketId === ticket.id),
          activities: store.activities.filter((a) => a.ticketId === ticket.id),
        };
      }, storePath);

      if (!result) {
        res.status(404).json({ error: 'Complaint ticket not found.', code: 'NOT_FOUND' });
        return;
      }
      res.status(201).json(result);
    } catch (err) {
      next(err);
    }
  });

  // Customer Response Copilot
  app.post('/api/copilot/reply', aiRateLimit, async (req, res) => {
    req.setTimeout(90_000);
    res.setTimeout(90_000);
    try {
      const ticketId = cleanStr(req.body?.ticketId, 40);
      const modeRaw = cleanStr(req.body?.mode, 30);
      const targetLanguage = cleanStr(req.body?.targetLanguage, 40);
      const currentDraft = cleanStr(req.body?.currentDraft, 3000);

      const allowedModes: CopilotMode[] = [
        'professional',
        'empathetic',
        'shorter',
        'simplify',
        'translate',
      ];
      if (!allowedModes.includes(modeRaw as CopilotMode)) {
        res.status(400).json({ error: 'Unsupported copilot reply mode.', code: 'VALIDATION_ERROR' });
        return;
      }

      const store = loadStore(storePath);
      const complaint = store.complaints.find((c) => c.id === ticketId);
      if (!complaint) {
        res.status(404).json({ error: 'Complaint ticket not found.', code: 'NOT_FOUND' });
        return;
      }

      const draft = await generateCopilotReplyWithAI(
        {
          complaint,
          mode: modeRaw as CopilotMode,
          targetLanguage,
          currentDraft,
        },
        fetchImpl
      );

      res.json({ draft });
    } catch (err) {
      if (err instanceof AIServiceError) {
        res.status(safeApiErrorStatus(err.statusCode)).json({ error: err.message, code: err.code });
        return;
      }
      console.error('Copilot reply error:', err instanceof Error ? err.message : err);
      res.status(500).json({ error: 'Unable to generate reply draft.' });
    }
  });

  // Explain potential duplicate similarity via OpenRouter AI
  app.post('/api/complaints/:id/similarity', aiRateLimit, async (req, res) => {
    req.setTimeout(90_000);
    res.setTimeout(90_000);
    try {
      const candidateId = cleanStr(req.body?.candidateId, 40);
      const store = loadStore(storePath);
      const source = store.complaints.find((c) => c.id === req.params.id);
      const candidate = store.complaints.find((c) => c.id === candidateId);

      if (!source || !candidate) {
        res.status(404).json({ error: 'Ticket not found for comparison.', code: 'NOT_FOUND' });
        return;
      }

      const explanation = await explainSimilarityWithAI({ source, candidate }, fetchImpl);
      res.json({ explanation });
    } catch (err) {
      if (err instanceof AIServiceError) {
        res.status(safeApiErrorStatus(err.statusCode)).json({ error: err.message, code: err.code });
        return;
      }
      res.status(500).json({ error: 'Unable to explain similarity.' });
    }
  });

  // Knowledge Base CRUD
  app.get('/api/knowledge', (_req, res) => {
    const store = loadStore(storePath);
    res.json({ knowledgeBase: store.knowledgeBase });
  });

  app.post('/api/knowledge', async (req, res, next) => {
    try {
      const title = cleanStr(req.body?.title, 160);
      const content = cleanStr(req.body?.content, 12000);
      const categoryRaw = cleanStr(req.body?.category, 60);
      const fileName = cleanStr(req.body?.fileName, 140) || undefined;
      const tagsRaw = Array.isArray(req.body?.tags)
        ? req.body.tags
        : typeof req.body?.tags === 'string'
          ? req.body.tags.split(',')
          : [];

      if (title.length < 3 || content.length < 15) {
        res.status(400).json({
          error: 'Document title (>=3 chars) and content (>=15 chars) are required.',
          code: 'VALIDATION_ERROR',
        });
        return;
      }

      const category: KnowledgeCategory = KNOWLEDGE_CATEGORIES.includes(
        categoryRaw as KnowledgeCategory
      )
        ? (categoryRaw as KnowledgeCategory)
        : 'FAQ';

      const tags = tagsRaw
        .map((t: unknown) => cleanStr(t, 40).toLowerCase())
        .filter(Boolean)
        .slice(0, 10);

      const now = new Date().toISOString();
      const doc: KnowledgeDoc = {
        id: generateId('kb'),
        title,
        category,
        content,
        tags,
        fileName,
        createdAt: now,
        updatedAt: now,
      };

      const knowledgeBase = await updateStore((store) => {
        store.knowledgeBase.unshift(doc);
        return store.knowledgeBase;
      }, storePath);

      res.status(201).json({ doc, knowledgeBase });
    } catch (err) {
      next(err);
    }
  });

  app.put('/api/knowledge/:id', async (req, res, next) => {
    try {
      const title = cleanStr(req.body?.title, 160);
      const content = cleanStr(req.body?.content, 12000);
      const categoryRaw = cleanStr(req.body?.category, 60);
      const tagsRaw = Array.isArray(req.body?.tags)
        ? req.body.tags
        : typeof req.body?.tags === 'string'
          ? req.body.tags.split(',')
          : null;

      if (title.length < 3 || content.length < 15) {
        res.status(400).json({
          error: 'Document title (>=3 chars) and content (>=15 chars) are required.',
          code: 'VALIDATION_ERROR',
        });
        return;
      }

      const result = await updateStore((store) => {
        const index = store.knowledgeBase.findIndex((d) => d.id === req.params.id);
        if (index === -1) return null;
        const existing = store.knowledgeBase[index];
        const updated: KnowledgeDoc = {
          ...existing,
          title,
          content,
          category: KNOWLEDGE_CATEGORIES.includes(categoryRaw as KnowledgeCategory)
            ? (categoryRaw as KnowledgeCategory)
            : existing.category,
          tags: tagsRaw
            ? tagsRaw
                .map((t: unknown) => cleanStr(t, 40).toLowerCase())
                .filter(Boolean)
                .slice(0, 10)
            : existing.tags,
          updatedAt: new Date().toISOString(),
        };
        store.knowledgeBase[index] = updated;
        return { doc: updated, knowledgeBase: store.knowledgeBase };
      }, storePath);

      if (!result) {
        res.status(404).json({ error: 'Knowledge document not found.', code: 'NOT_FOUND' });
        return;
      }
      res.json(result);
    } catch (err) {
      next(err);
    }
  });

  app.delete('/api/knowledge/:id', async (req, res, next) => {
    try {
      const knowledgeBase = await updateStore((store) => {
        const before = store.knowledgeBase.length;
        store.knowledgeBase = store.knowledgeBase.filter((d) => d.id !== req.params.id);
        if (store.knowledgeBase.length === before) return null;
        return store.knowledgeBase;
      }, storePath);

      if (!knowledgeBase) {
        res.status(404).json({ error: 'Knowledge document not found.', code: 'NOT_FOUND' });
        return;
      }
      res.json({ knowledgeBase });
    } catch (err) {
      next(err);
    }
  });

  // Customers directory
  app.get('/api/customers', (_req, res) => {
    const store = loadStore(storePath);
    res.json({ customers: buildCustomerDirectory(store.complaints) });
  });

  // Team roster & agent CRUD
  app.get('/api/team', (_req, res) => {
    const store = loadStore(storePath);
    const analytics = computeAnalytics(store.complaints, store.settings, { includeDemo: true });
    res.json({
      agents: store.settings.agents,
      workload: analytics.byAgent,
      departments: analytics.byDepartment,
    });
  });

  app.post('/api/team/agents', async (req, res, next) => {
    try {
      const name = cleanStr(req.body?.name, 80);
      const department = cleanStr(req.body?.department, 80) || 'General Support';
      const roleRaw = cleanStr(req.body?.role, 20);
      if (roleRaw && !['Admin', 'Manager', 'Agent'].includes(roleRaw)) {
        res.status(400).json({ error: 'Invalid agent role.', code: 'VALIDATION_ERROR' });
        return;
      }
      const role: AgentOption['role'] = roleRaw
        ? (roleRaw as AgentOption['role'])
        : 'Agent';
      const availabilityRaw = cleanStr(req.body?.availability, 20) as AgentAvailability;
      if (
        req.body?.availability !== undefined &&
        !AGENT_AVAILABILITIES.includes(availabilityRaw)
      ) {
        res.status(400).json({ error: 'Invalid agent availability status.', code: 'VALIDATION_ERROR' });
        return;
      }
      const availability: AgentAvailability = req.body?.availability
        ? availabilityRaw
        : 'Available';

      if (name.length < 2) {
        res.status(400).json({ error: 'Agent name must be at least 2 characters.', code: 'VALIDATION_ERROR' });
        return;
      }

      const result = await updateStore((store) => {
        if (!store.settings.departments.includes(department)) {
          return { validationError: 'Department does not exist in workspace settings.' };
        }
        if (store.settings.agents.some((a) => a.name.toLowerCase() === name.toLowerCase())) {
          return { duplicate: true };
        }
        const agent: AgentOption = {
          id: generateId('agent'),
          name,
          role,
          department,
          availability,
        };
        store.settings.agents.push(agent);
        return { agent, agents: store.settings.agents, settings: store.settings };
      }, storePath);

      if ('duplicate' in result && result.duplicate) {
        res.status(409).json({ error: 'An agent with this name already exists.', code: 'DUPLICATE_AGENT' });
        return;
      }
      if ('validationError' in result && result.validationError) {
        res.status(400).json({ error: result.validationError, code: 'VALIDATION_ERROR' });
        return;
      }
      res.status(201).json(result);
    } catch (err) {
      next(err);
    }
  });

  app.patch('/api/team/agents/:id', async (req, res, next) => {
    try {
      const availabilityRaw = cleanStr(req.body?.availability, 20) as AgentAvailability;
      if (req.body?.availability !== undefined && !AGENT_AVAILABILITIES.includes(availabilityRaw)) {
        res.status(400).json({ error: 'Invalid agent availability status.', code: 'VALIDATION_ERROR' });
        return;
      }
      const name = cleanStr(req.body?.name, 80);
      if (req.body?.name !== undefined && name.length < 2) {
        res.status(400).json({ error: 'Agent name must be at least 2 characters.', code: 'VALIDATION_ERROR' });
        return;
      }
      const roleRaw = cleanStr(req.body?.role, 20);
      if (req.body?.role !== undefined && !['Admin', 'Manager', 'Agent'].includes(roleRaw)) {
        res.status(400).json({ error: 'Invalid agent role.', code: 'VALIDATION_ERROR' });
        return;
      }
      const department = cleanStr(req.body?.department, 80);
      if (req.body?.department !== undefined && !department) {
        res.status(400).json({ error: 'Department cannot be empty.', code: 'VALIDATION_ERROR' });
        return;
      }

      const result = await updateStore((store) => {
        const idx = store.settings.agents.findIndex((a) => a.id === req.params.id);
        if (idx === -1) return null;

        const current = store.settings.agents[idx];
        if (
          name &&
          store.settings.agents.some(
            (agent) => agent.id !== current.id && agent.name.toLowerCase() === name.toLowerCase()
          )
        ) {
          return { validationError: 'An agent with this name already exists.' };
        }
        if (department && !store.settings.departments.includes(department)) {
          return { validationError: 'Department does not exist in workspace settings.' };
        }

        const updatedAgent: AgentOption = {
          ...current,
          name: name || current.name,
          role: roleRaw ? (roleRaw as AgentOption['role']) : current.role,
          availability: req.body?.availability ? availabilityRaw : current.availability,
          department: department || current.department,
        };
        store.settings.agents[idx] = updatedAgent;

        if (updatedAgent.name !== current.name) {
          const now = new Date().toISOString();
          for (const ticket of store.complaints) {
            if (ticket.assignedAgent === current.name) {
              ticket.assignedAgent = updatedAgent.name;
              ticket.updatedAt = now;
              store.activities.unshift({
                id: generateId('act'),
                ticketId: ticket.id,
                action: 'Agent Renamed',
                previousValue: current.name,
                newValue: updatedAgent.name,
                actor: 'Team Management',
                timestamp: now,
              });
            }
            if (ticket.suggestedAgent === current.name) {
              ticket.suggestedAgent = updatedAgent.name;
            }
          }
        }

        return { agents: store.settings.agents, settings: store.settings };
      }, storePath);

      if (!result) {
        res.status(404).json({ error: 'Agent profile not found.', code: 'NOT_FOUND' });
        return;
      }
      if ('validationError' in result && result.validationError) {
        res.status(400).json({ error: result.validationError, code: 'VALIDATION_ERROR' });
        return;
      }
      res.json(result);
    } catch (err) {
      next(err);
    }
  });

  app.delete('/api/team/agents/:id', async (req, res, next) => {
    try {
      const result = await updateStore((store) => {
        if (store.settings.agents.length <= 1) {
          return { error: 'At least one operator must remain in the workspace.' };
        }
        const idx = store.settings.agents.findIndex((a) => a.id === req.params.id);
        if (idx === -1) return null;
        const removed = store.settings.agents[idx];
        store.settings.agents.splice(idx, 1);
        const now = new Date().toISOString();
        for (const ticket of store.complaints) {
          if (ticket.assignedAgent === removed.name) {
            ticket.assignedAgent = 'Unassigned';
            ticket.updatedAt = now;
            store.activities.unshift({
              id: generateId('act'),
              ticketId: ticket.id,
              action: 'Agent Assignment Cleared',
              previousValue: removed.name,
              newValue: 'Unassigned',
              actor: 'Team Management',
              timestamp: now,
            });
          }
          if (ticket.suggestedAgent === removed.name) {
            ticket.suggestedAgent = suggestAgentForDepartment(
              ticket.assignedDepartment,
              store.complaints,
              store.settings.agents
            );
          }
        }
        return { agents: store.settings.agents, settings: store.settings };
      }, storePath);

      if (!result) {
        res.status(404).json({ error: 'Agent profile not found.', code: 'NOT_FOUND' });
        return;
      }
      if ('error' in result && result.error) {
        res.status(400).json({ error: result.error, code: 'VALIDATION_ERROR' });
        return;
      }
      res.json(result);
    } catch (err) {
      next(err);
    }
  });

  // Analytics endpoint
  app.get('/api/analytics', (req, res) => {
    const store = loadStore(storePath);
    const includeDemo = req.query.includeDemo !== 'false';
    const category = cleanStr(req.query.category, 60) || 'All';
    const dateFrom = cleanStr(req.query.dateFrom, 20);
    const dateTo = cleanStr(req.query.dateTo, 20);

    const analytics = computeAnalytics(store.complaints, store.settings, {
      includeDemo,
      category,
      dateFrom,
      dateTo,
    });
    res.json({ analytics });
  });

  // CSV Export endpoint (honors all active table/analytics filters)
  app.get('/api/export/csv', (req, res) => {
    const store = loadStore(storePath);
    const includeDemo = req.query.includeDemo !== 'false';
    const category = cleanStr(req.query.category, 60) || 'All';
    const urgency = cleanStr(req.query.urgency, 30) || 'All';
    const status = cleanStr(req.query.status, 40) || 'All';
    const escalationStatus = cleanStr(req.query.escalationStatus, 40) || 'All';
    const department = cleanStr(req.query.department, 80) || 'All';
    const q = cleanStr(req.query.q, 200);
    const dateFrom = cleanStr(req.query.dateFrom, 20);
    const dateTo = cleanStr(req.query.dateTo, 20);

    const filtered = filterComplaintsForAnalytics(store.complaints, {
      includeDemo,
      category,
      urgency,
      status,
      escalationStatus,
      department,
      q,
      dateFrom,
      dateTo,
    });

    const csv = buildComplaintsCsv(filtered, store.settings);
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename="resolveai-complaints.csv"');
    res.send(csv);
  });

  // Notifications
  app.get('/api/notifications', async (_req, res, next) => {
    try {
      const store = await syncSlaIfNeeded();
      res.json({ notifications: store.notifications });
    } catch (err) {
      next(err);
    }
  });

  app.patch('/api/notifications/read', async (req, res, next) => {
    try {
      const id = cleanStr(req.body?.id, 60);
      const notifications = await updateStore((store) => {
        if (id === 'all') {
          store.notifications = store.notifications.map((n) => ({ ...n, read: true }));
        } else if (id) {
          store.notifications = store.notifications.map((n) =>
            n.id === id ? { ...n, read: true } : n
          );
        }
        return store.notifications;
      }, storePath);

      res.json({ notifications });
    } catch (err) {
      next(err);
    }
  });

  // Settings
  app.get('/api/settings', (_req, res) => {
    const store = loadStore(storePath);
    res.json({ settings: store.settings });
  });

  app.put('/api/settings', async (req, res, next) => {
    try {
      const body = req.body as Partial<WorkspaceSettings>;
      const settings = await updateStore((store) => {
        const nextSettings: WorkspaceSettings = {
          workspaceName: cleanStr(body.workspaceName, 80) || store.settings.workspaceName,
          categories:
            Array.isArray(body.categories) && body.categories.length > 0
              ? body.categories
                  .map((c) => cleanStr(c, 40))
                  .filter(Boolean)
                  .slice(0, 20)
              : store.settings.categories,
          departments:
            Array.isArray(body.departments) && body.departments.length > 0
              ? body.departments
                  .map((d) => cleanStr(d, 60))
                  .filter(Boolean)
                  .slice(0, 20)
              : store.settings.departments,
          agents:
            Array.isArray(body.agents) && body.agents.length > 0
              ? body.agents.slice(0, 30).map((ag, i) => ({
                  id: ag.id || `agent-${i + 1}`,
                  name: cleanStr(ag.name, 80) || `Operator ${i + 1}`,
                  role: ag.role || 'Agent',
                  department: cleanStr(ag.department, 80) || 'General Support',
                  availability: AGENT_AVAILABILITIES.includes(ag.availability)
                    ? ag.availability
                    : 'Available',
                }))
              : store.settings.agents,
          slaPoliciesMinutes: {
            Critical: Math.max(
              5,
              Number(body.slaPoliciesMinutes?.Critical ?? store.settings.slaPoliciesMinutes.Critical)
            ),
            High: Math.max(
              10,
              Number(body.slaPoliciesMinutes?.High ?? store.settings.slaPoliciesMinutes.High)
            ),
            Medium: Math.max(
              15,
              Number(body.slaPoliciesMinutes?.Medium ?? store.settings.slaPoliciesMinutes.Medium)
            ),
            Low: Math.max(
              30,
              Number(body.slaPoliciesMinutes?.Low ?? store.settings.slaPoliciesMinutes.Low)
            ),
          },
          theme: body.theme === 'light' ? 'light' : 'dark',
        };
        store.settings = nextSettings;
        return store.settings;
      }, storePath);

      res.json({ settings });
    } catch (err) {
      next(err);
    }
  });

  // Sample Demo Data Seed & Reset
  app.post('/api/demo/seed', async (_req, res, next) => {
    try {
      const payload = await updateStore((store) => {
        const existingDemoIds = new Set(
          store.complaints.filter((c) => c.isDemo).map((c) => c.id)
        );
        if (existingDemoIds.size > 0) {
          return {
            status: 200,
            body: {
              seededCount: 0,
              message: 'Sample complaints are already loaded.',
              complaints: store.complaints,
              activities: store.activities,
              notes: store.notes,
              notifications: store.notifications,
            },
          };
        }

        const seeded = buildSampleSeedData(() => allocateTicketId(store));
        store.complaints.push(...seeded.complaints);
        store.activities.push(...seeded.activities);
        store.notes.push(...seeded.notes);

        for (const c of seeded.complaints) {
          if (c.finalUrgency === 'Critical') {
            createNotification(store, {
              type: 'critical_complaint',
              ticketId: c.id,
              title: `Demo Critical Ticket · ${c.id}`,
              message: c.title,
            });
          }
        }
        syncSlaBreachNotifications(store);

        return {
          status: 201,
          body: {
            seededCount: seeded.complaints.length,
            complaints: store.complaints,
            activities: store.activities,
            notes: store.notes,
            notifications: store.notifications,
          },
        };
      }, storePath);

      res.status(payload.status).json(payload.body);
    } catch (err) {
      next(err);
    }
  });

  app.post('/api/demo/reset', async (_req, res, next) => {
    try {
      const payload = await updateStore((store) => {
        const demoIds = new Set(store.complaints.filter((c) => c.isDemo).map((c) => c.id));
        store.complaints = store.complaints.filter((c) => !c.isDemo);
        store.activities = store.activities.filter((a) => !demoIds.has(a.ticketId));
        store.notes = store.notes.filter((n) => !demoIds.has(n.ticketId));
        store.notifications = store.notifications.filter((n) => !demoIds.has(n.ticketId));
        return {
          removedCount: demoIds.size,
          complaints: store.complaints,
          activities: store.activities,
          notes: store.notes,
          notifications: store.notifications,
        };
      }, storePath);

      res.json(payload);
    } catch (err) {
      next(err);
    }
  });

  // Guarantee unmatched /api/* routes return JSON 404
  app.use('/api', (req, res) => {
    res.status(404).json({
      error: `API endpoint not found: ${req.method} ${req.originalUrl}`,
      code: 'NOT_FOUND',
    });
  });

  // Global Express JSON error handler
  app.use((err: unknown, req: Request, res: Response, next: NextFunction) => {
    if (res.headersSent) {
      next(err);
      return;
    }

    const errObj = err as { status?: number; type?: string; message?: string };
    if (err instanceof SyntaxError && errObj?.status === 400 && 'body' in errObj) {
      res.status(400).json({
        error: 'Malformed JSON in request body.',
        code: 'INVALID_JSON_BODY',
      });
      return;
    }

    if (errObj?.type === 'entity.too.large' || errObj?.status === 413) {
      res.status(413).json({
        error: 'Request payload exceeds the 1MB limit.',
        code: 'PAYLOAD_TOO_LARGE',
      });
      return;
    }

    if (req.originalUrl.startsWith('/api')) {
      console.error('Unhandled API error:', err instanceof Error ? err.message : err);
      const rawStatus = errObj?.status && errObj.status >= 400 ? errObj.status : 500;
      res.status(safeApiErrorStatus(rawStatus)).json({
        error: 'Unexpected server error while processing API request.',
        code: 'INTERNAL_ERROR',
      });
      return;
    }

    next(err);
  });

  // Vite dev middleware or static dist serving
  if (!options.skipVite) {
    if (process.env.NODE_ENV !== 'production') {
      const vite = await createViteServer({
        server: { middlewareMode: true },
        appType: 'spa',
      });
      app.use(vite.middlewares);
    } else {
      const distPath = path.resolve(process.cwd(), 'dist');
      app.use(express.static(distPath));
      app.get('*', (_req, res) => {
        res.sendFile(path.join(distPath, 'index.html'));
      });
    }
  }

  return app;
}

async function startServer(): Promise<void> {
  const app = await createResolveApp();
  const server = app.listen(PORT, '0.0.0.0', () => {
    console.log(
      `ResolveAI server listening on http://0.0.0.0:${PORT} (AI provider: openrouter, model: ${getActiveModel()})`
    );
  });
  server.requestTimeout = 120_000;
  server.headersTimeout = 65_000;
  server.keepAliveTimeout = 65_000;

  const shutdown = (signal: string) => {
    console.log(`Received ${signal}, shutting down ResolveAI server...`);
    server.close(() => process.exit(0));
    setTimeout(() => process.exit(0), 5_000).unref();
  };
  process.on('SIGINT', () => shutdown('SIGINT'));
  process.on('SIGTERM', () => shutdown('SIGTERM'));
}

if (!process.env.VITEST) {
  startServer().catch((err) => {
    console.error('Fatal server startup error:', err);
    process.exit(1);
  });
}
