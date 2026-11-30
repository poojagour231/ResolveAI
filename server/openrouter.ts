import {
  COMPLAINT_CATEGORIES,
  ComplaintChannel,
  ComplaintRecord,
  AIAnalysisResult,
  KnowledgeDoc,
  ResolutionStep,
  SENTIMENTS,
  SOLUTION_CLASSIFICATIONS,
  URGENCY_LEVELS,
  SolutionClassification,
} from '../src/types';
import { buildKnowledgePromptContext, matchKnowledgeDocs } from './knowledgeEngine';

export const DEFAULT_OPENROUTER_MODEL = 'google/gemini-2.5-flash';
export const DEFAULT_OPENROUTER_FALLBACK_MODEL = 'openai/gpt-4o-mini';
const OPENROUTER_API_URL = 'https://openrouter.ai/api/v1/chat/completions';
const REQUEST_TIMEOUT_MS = 45_000;
const TOTAL_RETRY_DEADLINE_MS = 75_000;

export function getActiveModel(): string {
  return process.env.OPENROUTER_MODEL?.trim() || DEFAULT_OPENROUTER_MODEL;
}

export function getFallbackModel(): string {
  return process.env.OPENROUTER_FALLBACK_MODEL?.trim() || DEFAULT_OPENROUTER_FALLBACK_MODEL;
}

export function isOpenRouterKeyConfigured(): boolean {
  const apiKey = process.env.OPENROUTER_API_KEY?.trim();
  return Boolean(
    apiKey &&
      apiKey !== 'MY_OPENROUTER_API_KEY' &&
      apiKey !== 'YOUR_OPENROUTER_API_KEY' &&
      !apiKey.startsWith('MY_')
  );
}

export class AIServiceError extends Error {
  statusCode: number;
  code: string;

  constructor(message: string, statusCode = 502, code = 'AI_SERVICE_ERROR') {
    super(message);
    this.name = 'AIServiceError';
    this.statusCode = statusCode;
    this.code = code;
  }
}

export const GenAIServiceError = AIServiceError;

export function sanitizeLogText(text: string): string {
  return text
    .replace(/sk-or-v1-[A-Za-z0-9_-]{10,}/gi, '[REDACTED_OPENROUTER_KEY]')
    .replace(/sk-or-[A-Za-z0-9_-]{10,}/gi, '[REDACTED_OPENROUTER_KEY]')
    .replace(/AIza[0-9A-Za-z_-]{16,}/g, '[REDACTED_API_KEY]')
    .replace(/Bearer\s+[A-Za-z0-9._-]+/gi, 'Bearer [REDACTED]')
    .slice(0, 400);
}

function getApiKeyOrThrow(): string {
  const apiKey = process.env.OPENROUTER_API_KEY?.trim();
  if (!isOpenRouterKeyConfigured() || !apiKey) {
    throw new AIServiceError(
      'OpenRouter API key is not configured on the server. Set OPENROUTER_API_KEY in the server .env file.',
      500,
      'API_KEY_MISSING'
    );
  }
  return apiKey;
}

function isRetryableStatus(status: number): boolean {
  return status === 429 || status === 500 || status === 502 || status === 503 || status === 504;
}

function shouldFallbackStatus(status: number): boolean {
  return (
    status === 404 ||
    status === 429 ||
    status === 500 ||
    status === 502 ||
    status === 503 ||
    status === 504
  );
}

function mapHttpError(status: number, rawMessage: string, model: string): AIServiceError {
  const safeMsg = sanitizeLogText(rawMessage);
  const lower = rawMessage.toLowerCase();

  if (status === 401 || lower.includes('invalid api key') || lower.includes('no auth credentials')) {
    return new AIServiceError(
      'OpenRouter authentication failed (401). Verify OPENROUTER_API_KEY in the server .env file.',
      401,
      'API_KEY_INVALID'
    );
  }

  if (
    status === 402 ||
    lower.includes('insufficient credits') ||
    lower.includes('credits') ||
    lower.includes('afford')
  ) {
    return new AIServiceError(
      'OpenRouter account has insufficient credits or hit its spending limit (402). Add credits in OpenRouter to continue.',
      402,
      'INSUFFICIENT_CREDITS'
    );
  }

  if (status === 403 || lower.includes('moderation') || lower.includes('flagged')) {
    return new AIServiceError(
      `OpenRouter blocked the request due to moderation or provider policy restrictions (403): ${safeMsg}`,
      403,
      'MODERATION_BLOCKED'
    );
  }

  if (
    status === 429 ||
    lower.includes('rate limit') ||
    lower.includes('too many requests') ||
    lower.includes('quota')
  ) {
    return new AIServiceError(
      'OpenRouter rate limit reached (429). Please wait a few seconds and retry.',
      429,
      'RATE_LIMITED'
    );
  }

  if (status === 404 || lower.includes('no endpoints found') || lower.includes('model not found')) {
    return new AIServiceError(
      `Configured OpenRouter model (${model}) is unavailable or unsupported (404).`,
      424,
      'MODEL_UNAVAILABLE'
    );
  }

  if (status === 400 || lower.includes('invalid_argument')) {
    return new AIServiceError(
      `OpenRouter rejected the request payload (400): ${safeMsg}`,
      400,
      'INVALID_REQUEST'
    );
  }

  if (status === 504 || lower.includes('timed out') || lower.includes('timeout')) {
    return new AIServiceError(
      'OpenRouter upstream model timed out. Please retry shortly.',
      504,
      'TIMEOUT'
    );
  }

  if (status === 502) {
    return new AIServiceError(
      'OpenRouter gateway could not reach the selected model provider. Please retry shortly.',
      502,
      'BAD_GATEWAY'
    );
  }

  if (status === 503) {
    return new AIServiceError(
      'OpenRouter model provider is temporarily unavailable. Please retry shortly.',
      503,
      'SERVICE_UNAVAILABLE'
    );
  }

  if (status >= 500 || lower.includes('unavailable') || lower.includes('overloaded')) {
    return new AIServiceError(
      `OpenRouter upstream model provider is temporarily unavailable (${status}). Please retry in a moment.`,
      503,
      'SERVICE_UNAVAILABLE'
    );
  }

  return new AIServiceError(
    `Unable to complete OpenRouter AI request (${status}): ${safeMsg}`,
    502,
    'UPSTREAM_ERROR'
  );
}

export interface OpenRouterCompletionOptions {
  messages: Array<{ role: 'system' | 'user' | 'assistant'; content: string }>;
  responseFormat?:
    | {
        type: 'json_schema';
        json_schema: {
          name: string;
          strict: boolean;
          schema: Record<string, unknown>;
        };
      }
    | { type: 'json_object' };
  temperature?: number;
  maxTokens?: number;
  fetchImpl?: typeof fetch;
}

interface OpenRouterResponseBody {
  model?: string;
  choices?: Array<{
    message?: {
      content?: string | Array<{ type?: string; text?: string }>;
    };
  }>;
  error?: {
    message?: string;
    code?: number | string;
    metadata?: Record<string, unknown>;
  };
}

function extractMessageText(body: OpenRouterResponseBody): string {
  const content = body.choices?.[0]?.message?.content;
  if (typeof content === 'string') return content.trim();
  if (Array.isArray(content)) {
    return content
      .map((part) => (typeof part?.text === 'string' ? part.text : ''))
      .join('')
      .trim();
  }
  return '';
}

function parseRetryAfterMs(headerVal: string | null): number {
  if (!headerVal) return 900;
  const seconds = Number(headerVal);
  if (Number.isFinite(seconds) && seconds >= 0) {
    return Math.min(3_000, Math.max(400, Math.round(seconds * 1000)));
  }
  return 900;
}

async function singleOpenRouterCall(
  model: string,
  apiKey: string,
  options: OpenRouterCompletionOptions,
  useResponseFormat: boolean
): Promise<{ text: string; modelUsed: string }> {
  const fetchFn = options.fetchImpl ?? fetch;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);

  const payload: Record<string, unknown> = {
    model,
    messages: options.messages,
    temperature: options.temperature ?? 0.2,
    max_tokens: options.maxTokens ?? 2600,
  };

  if (useResponseFormat && options.responseFormat) {
    payload.response_format = options.responseFormat;
  }

  try {
    const res = await fetchFn(OPENROUTER_API_URL, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${apiKey}`,
        'HTTP-Referer': process.env.APP_URL?.trim() || 'http://localhost:3000',
        'X-Title': 'ResolveAI Enterprise Support Platform',
      },
      body: JSON.stringify(payload),
      signal: controller.signal,
    });

    const rawText = await res.text();
    let body: OpenRouterResponseBody | null = null;
    if (rawText) {
      try {
        body = JSON.parse(rawText) as OpenRouterResponseBody;
      } catch {
        // handled below
      }
    }

    if (!res.ok) {
      const errMsg =
        body?.error?.message ||
        (rawText ? sanitizeLogText(rawText) : `HTTP ${res.status}`);

      // If a custom model rejects json_schema, transparently retry once with json_object
      if (
        res.status === 400 &&
        useResponseFormat &&
        options.responseFormat?.type === 'json_schema' &&
        /response_format|json_schema|structured/i.test(errMsg)
      ) {
        return await singleOpenRouterCall(
          model,
          apiKey,
          { ...options, responseFormat: { type: 'json_object' } },
          true
        );
      }

      // If json_object is also unsupported, drop response_format and rely on strict JSON prompt
      if (
        res.status === 400 &&
        useResponseFormat &&
        options.responseFormat?.type === 'json_object' &&
        /response_format|json_object/i.test(errMsg)
      ) {
        return await singleOpenRouterCall(model, apiKey, options, false);
      }

      const mapped = mapHttpError(res.status, errMsg, model);
      (mapped as AIServiceError & { retryAfterMs?: number; upstreamStatus?: number }).retryAfterMs =
        parseRetryAfterMs(res.headers.get('retry-after'));
      (mapped as AIServiceError & { upstreamStatus?: number }).upstreamStatus = res.status;
      throw mapped;
    }

    if (!body) {
      throw new AIServiceError('OpenRouter returned a non-JSON API envelope.', 502, 'UPSTREAM_ERROR');
    }

    if (body.error?.message) {
      const codeNum = typeof body.error.code === 'number' ? body.error.code : 502;
      throw mapHttpError(codeNum, body.error.message, model);
    }

    const text = extractMessageText(body);
    if (!text) {
      throw new AIServiceError('OpenRouter model returned an empty completion.', 422, 'EMPTY_OUTPUT');
    }

    return { text, modelUsed: body.model || model };
  } catch (err) {
    if (err instanceof AIServiceError) {
      throw err;
    }
    if (err instanceof Error && err.name === 'AbortError') {
      throw new AIServiceError(
        `AI request to ${model} timed out after ${Math.round(REQUEST_TIMEOUT_MS / 1000)}s. Please retry.`,
        408,
        'TIMEOUT'
      );
    }
    const safeMsg = sanitizeLogText(err instanceof Error ? err.message : String(err));
    throw new AIServiceError(
      `Network error communicating with OpenRouter: ${safeMsg}`,
      503,
      'SERVICE_UNAVAILABLE'
    );
  } finally {
    clearTimeout(timer);
  }
}

export async function callOpenRouterWithFallback(
  options: OpenRouterCompletionOptions
): Promise<{ text: string; modelUsed: string }> {
  const apiKey = getApiKeyOrThrow();
  const primary = getActiveModel();
  const fallback = getFallbackModel();
  const modelsToTry = fallback && fallback !== primary ? [primary, fallback] : [primary];

  const deadlineAt = Date.now() + TOTAL_RETRY_DEADLINE_MS;
  let lastError: AIServiceError | null = null;

  for (let mIdx = 0; mIdx < modelsToTry.length; mIdx += 1) {
    const model = modelsToTry[mIdx];
    const maxAttemptsForModel = mIdx === 0 ? 2 : 1;

    for (let attempt = 0; attempt < maxAttemptsForModel; attempt += 1) {
      try {
        return await singleOpenRouterCall(model, apiKey, options, true);
      } catch (err) {
        const aiErr =
          err instanceof AIServiceError
            ? err
            : new AIServiceError(sanitizeLogText(String(err)), 502, 'UPSTREAM_ERROR');
        lastError = aiErr;

        const upstreamStatus =
          (aiErr as AIServiceError & { upstreamStatus?: number }).upstreamStatus ?? aiErr.statusCode;

        // Auth, billing, moderation, and malformed request payloads are fatal — never retry or fail over
        if (
          aiErr.code === 'API_KEY_INVALID' ||
          aiErr.code === 'API_KEY_MISSING' ||
          aiErr.code === 'INSUFFICIENT_CREDITS' ||
          aiErr.code === 'MODERATION_BLOCKED' ||
          aiErr.code === 'INVALID_REQUEST'
        ) {
          throw aiErr;
        }

        const remainingMs = deadlineAt - Date.now();
        const retryAfterMs =
          (aiErr as AIServiceError & { retryAfterMs?: number }).retryAfterMs ?? 800;

        // If primary hits retryable error and we have a second attempt + time budget, wait briefly and retry once
        if (
          attempt + 1 < maxAttemptsForModel &&
          isRetryableStatus(upstreamStatus) &&
          remainingMs > 15_000
        ) {
          console.warn(
            `OpenRouter transient error (${upstreamStatus}) on ${model}; retrying in ${retryAfterMs}ms.`
          );
          await new Promise((resolve) => setTimeout(resolve, retryAfterMs));
          continue;
        }

        // Otherwise break inner loop to try fallback model if eligible
        if (
          mIdx + 1 < modelsToTry.length &&
          (shouldFallbackStatus(upstreamStatus) || aiErr.code === 'TIMEOUT') &&
          remainingMs > 10_000
        ) {
          console.warn(
            `OpenRouter primary model ${model} failed (${aiErr.code}); falling back to ${modelsToTry[mIdx + 1]}.`
          );
          break;
        }

        throw aiErr;
      }
    }
  }

  throw lastError ?? new AIServiceError('OpenRouter AI request failed.', 502, 'UPSTREAM_ERROR');
}

function validateStringArray(val: unknown, maxItems = 8): string[] {
  if (!Array.isArray(val)) return [];
  return val
    .filter((item): item is string => typeof item === 'string' && item.trim().length > 0)
    .map((item) => item.trim().slice(0, 260))
    .slice(0, maxItems);
}

export function stripJsonCodeFences(raw: string): string {
  const trimmed = raw.trim();
  if (trimmed.startsWith('```')) {
    return trimmed
      .replace(/^```(?:json)?\s*/i, '')
      .replace(/\s*```$/, '')
      .trim();
  }
  const firstBrace = trimmed.indexOf('{');
  const lastBrace = trimmed.lastIndexOf('}');
  if (firstBrace !== -1 && lastBrace > firstBrace) {
    return trimmed.slice(firstBrace, lastBrace + 1).trim();
  }
  return trimmed;
}

function stripTextCodeFences(raw: string): string {
  const trimmed = raw.trim();
  if (trimmed.startsWith('```') && trimmed.endsWith('```')) {
    return trimmed
      .replace(/^```[a-zA-Z]*\s*/, '')
      .replace(/\s*```$/, '')
      .trim();
  }
  return trimmed;
}

export function filterSuppliedMissingInfo(
  items: string[],
  supplied: {
    hasOrderId: boolean;
    hasEmail: boolean;
    hasName: boolean;
    hasAttachmentRef: boolean;
    hasOriginalContactAt: boolean;
  }
): string[] {
  return items.filter((item) => {
    const lower = item.toLowerCase();
    if (
      supplied.hasOrderId &&
      /\b(order\s*(id|number|#|ref|reference)|booking\s*(id|ref)|invoice\s*(id|number))\b/i.test(
        lower
      ) &&
      !/\b(transaction|tracking|payment|bank|carrier)\b/i.test(lower)
    ) {
      return false;
    }
    if (
      supplied.hasEmail &&
      /\b(email|e-mail|contact email|customer email)\b/i.test(lower) &&
      !/\b(confirmation|screenshot|forward|receipt)\b/i.test(lower)
    ) {
      return false;
    }
    if (
      supplied.hasName &&
      /\b(customer name|full name|your name|account holder name)\b/i.test(lower)
    ) {
      return false;
    }
    if (
      supplied.hasAttachmentRef &&
      /\b(attachment|screenshot|photo|image|upload|evidence file|photo evidence)\b/i.test(lower) &&
      !/\b(bank statement|transaction receipt|carrier|packing slip)\b/i.test(lower)
    ) {
      return false;
    }
    if (
      supplied.hasOriginalContactAt &&
      /\b(date of initial contact|original contact date|when they first contacted)\b/i.test(lower)
    ) {
      return false;
    }
    return true;
  });
}

export function sanitizeNoUnverifiedRefundPromise(text: string): string {
  return text
    .replace(
      /\b(your refund has been (processed|issued|approved|completed)|we have (processed|issued|approved) your refund)\b/gi,
      'our team is reviewing your refund eligibility according to our policy'
    )
    .replace(
      /\b(you are guaranteed a refund|refund is guaranteed within)\b/gi,
      'we will review eligibility for next steps based on verification'
    );
}

function validateSteps(val: unknown): ResolutionStep[] {
  if (!Array.isArray(val)) return [];
  const steps: ResolutionStep[] = [];
  for (let i = 0; i < val.length && steps.length < 7; i += 1) {
    const item = val[i];
    if (!item || typeof item !== 'object') continue;
    const obj = item as Record<string, unknown>;
    const title = typeof obj.title === 'string' ? obj.title.trim().slice(0, 140) : '';
    const instruction =
      typeof obj.instruction === 'string' ? obj.instruction.trim().slice(0, 420) : '';
    const expectedOutcome =
      typeof obj.expectedOutcome === 'string' ? obj.expectedOutcome.trim().slice(0, 240) : '';
    if (Number.isInteger(obj.stepNumber) && title && instruction && expectedOutcome) {
      steps.push({
        stepNumber: steps.length + 1,
        title,
        instruction: sanitizeNoUnverifiedRefundPromise(instruction),
        expectedOutcome,
      });
    }
  }
  return steps;
}

export function validateAnalysisPayload(
  raw: unknown,
  supplied: {
    hasOrderId: boolean;
    hasEmail: boolean;
    hasName: boolean;
    hasAttachmentRef: boolean;
    hasOriginalContactAt: boolean;
    allowedKnowledgeIds: Set<string>;
  }
): AIAnalysisResult {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    throw new AIServiceError('AI returned a non-object analysis payload.', 422, 'INVALID_OUTPUT');
  }

  const obj = raw as Record<string, unknown>;
  const requiredStringFields = [
    'summary',
    'possible_root_cause',
    'recommended_action',
    'recommended_department',
    'customer_reply_draft',
    'problem_statement',
    'customer_intent',
    'affected_functionality',
    'confidence_limitations',
    'customer_friendly_explanation',
  ];
  if (
    requiredStringFields.some(
      (field) => typeof obj[field] !== 'string' || !(obj[field] as string).trim()
    )
  ) {
    throw new AIServiceError(
      'AI returned incomplete structured analysis fields.',
      422,
      'INVALID_OUTPUT'
    );
  }

  const requiredStringArrayFields = [
    'key_issues',
    'detected_entities',
    'missing_information',
    'confirmed_facts',
    'possible_causes',
    'supporting_evidence',
    'diagnostic_questions',
    'recommended_investigation_steps',
    'contradictions',
    'cited_knowledge_ids',
  ];
  const rawTroubleshootingSteps = obj.troubleshooting_steps;
  if (
    requiredStringArrayFields.some((field) => !Array.isArray(obj[field])) ||
    !Array.isArray(rawTroubleshootingSteps)
  ) {
    throw new AIServiceError(
      'AI returned incomplete structured analysis fields.',
      422,
      'INVALID_OUTPUT'
    );
  }
  if (
    requiredStringArrayFields.some(
      (field) => !(obj[field] as unknown[]).every((item) => typeof item === 'string')
    )
  ) {
    throw new AIServiceError(
      'AI returned invalid structured analysis arrays.',
      422,
      'INVALID_OUTPUT'
    );
  }

  const summary = typeof obj.summary === 'string' ? obj.summary.trim() : '';
  const recommendedAction =
    typeof obj.recommended_action === 'string' ? obj.recommended_action.trim() : '';
  const recommendedDepartment =
    typeof obj.recommended_department === 'string' ? obj.recommended_department.trim() : '';
  const customerReplyDraft =
    typeof obj.customer_reply_draft === 'string' ? obj.customer_reply_draft.trim() : '';
  const possibleRootCause =
    typeof obj.possible_root_cause === 'string' ? obj.possible_root_cause.trim() : '';

  if (!summary || !recommendedAction || !customerReplyDraft) {
    throw new AIServiceError(
      'AI returned incomplete structured analysis fields.',
      422,
      'INVALID_OUTPUT'
    );
  }

  const matchEnum = <T extends string>(val: unknown, allowed: readonly T[]): T | null => {
    if (typeof val !== 'string') return null;
    const trimmed = val.trim();
    const exact = allowed.find((item) => item === trimmed);
    if (exact) return exact;
    return allowed.find((item) => item.toLowerCase() === trimmed.toLowerCase()) ?? null;
  };

  const category = matchEnum(obj.category, COMPLAINT_CATEGORIES);
  if (!category) {
    throw new AIServiceError('AI returned an unsupported complaint category.', 422, 'INVALID_OUTPUT');
  }
  const urgency = matchEnum(obj.urgency, URGENCY_LEVELS);
  if (!urgency) {
    throw new AIServiceError('AI returned an unsupported urgency level.', 422, 'INVALID_OUTPUT');
  }
  const sentiment = matchEnum(obj.sentiment, SENTIMENTS);
  if (!sentiment) {
    throw new AIServiceError('AI returned an unsupported sentiment value.', 422, 'INVALID_OUTPUT');
  }
  const escalationRequired =
    typeof obj.escalation_required === 'boolean' ? obj.escalation_required : null;
  if (escalationRequired === null) {
    throw new AIServiceError('AI returned an invalid escalation flag.', 422, 'INVALID_OUTPUT');
  }

  const confidenceRaw = obj.confidence;
  if (typeof confidenceRaw !== 'number' || !Number.isFinite(confidenceRaw)) {
    throw new AIServiceError('AI returned an invalid confidence score.', 422, 'INVALID_OUTPUT');
  }
  const confidence = Number(Math.min(1, Math.max(0, confidenceRaw)).toFixed(2));

  const escalationReason =
    typeof obj.escalation_reason === 'string' && obj.escalation_reason.trim().length > 0
      ? obj.escalation_reason.trim().slice(0, 400)
      : null;
  if (obj.escalation_reason !== null && typeof obj.escalation_reason !== 'string') {
    throw new AIServiceError('AI returned an invalid escalation reason.', 422, 'INVALID_OUTPUT');
  }
  if (typeof obj.policy_clarification_needed !== 'boolean') {
    throw new AIServiceError(
      'AI returned an invalid policy clarification flag.',
      422,
      'INVALID_OUTPUT'
    );
  }
  if (escalationRequired && !escalationReason) {
    throw new AIServiceError(
      'AI returned an incomplete escalation reason.',
      422,
      'INVALID_OUTPUT'
    );
  }

  const missingInfo = filterSuppliedMissingInfo(
    validateStringArray(obj.missing_information),
    supplied
  );
  const diagnosticQuestions = filterSuppliedMissingInfo(
    validateStringArray(obj.diagnostic_questions),
    supplied
  );

  const rawClassification =
    typeof obj.solution_classification === 'string' ? obj.solution_classification.trim() : '';
  const solutionClassification = matchEnum(rawClassification, SOLUTION_CLASSIFICATIONS);
  if (!solutionClassification) {
    throw new AIServiceError(
      'AI returned an unsupported solution classification.',
      422,
      'INVALID_OUTPUT'
    );
  }

  const allCitedKnowledgeIds = obj.cited_knowledge_ids as string[];
  if (allCitedKnowledgeIds.some((id) => !supplied.allowedKnowledgeIds.has(id))) {
    throw new AIServiceError(
      'AI cited a Knowledge Base document that was not provided.',
      422,
      'INVALID_OUTPUT'
    );
  }
  const citedKnowledgeIds = validateStringArray(allCitedKnowledgeIds, 6);

  const steps = validateSteps(rawTroubleshootingSteps);
  if (steps.length !== rawTroubleshootingSteps.length || steps.length === 0) {
    throw new AIServiceError(
      'AI returned invalid troubleshooting steps.',
      422,
      'INVALID_OUTPUT'
    );
  }

  return {
    summary: summary.slice(0, 500),
    category,
    urgency,
    sentiment,
    key_issues: validateStringArray(obj.key_issues),
    detected_entities: validateStringArray(obj.detected_entities),
    possible_root_cause:
      possibleRootCause || 'Insufficient technical evidence to confirm root cause yet.',
    missing_information: missingInfo,
    recommended_action: sanitizeNoUnverifiedRefundPromise(recommendedAction).slice(0, 600),
    recommended_department: recommendedDepartment || 'General Support',
    escalation_required: escalationRequired,
    escalation_reason: escalationRequired ? escalationReason : null,
    customer_reply_draft: sanitizeNoUnverifiedRefundPromise(customerReplyDraft).slice(0, 1800),
    confidence,
    problem_statement: (obj.problem_statement as string).trim().slice(0, 350),
    customer_intent: (obj.customer_intent as string).trim().slice(0, 350),
    affected_functionality: (obj.affected_functionality as string).trim().slice(0, 250),
    confirmed_facts: validateStringArray(obj.confirmed_facts),
    possible_causes: validateStringArray(obj.possible_causes),
    supporting_evidence: validateStringArray(obj.supporting_evidence),
    diagnostic_questions: diagnosticQuestions,
    recommended_investigation_steps: validateStringArray(obj.recommended_investigation_steps),
    confidence_limitations: (obj.confidence_limitations as string).trim().slice(0, 500),
    contradictions: validateStringArray(obj.contradictions, 4),
    customer_friendly_explanation: sanitizeNoUnverifiedRefundPromise(
      (obj.customer_friendly_explanation as string).trim()
    ).slice(0, 1200),
    troubleshooting_steps: steps,
    solution_classification: solutionClassification,
    policy_clarification_needed: obj.policy_clarification_needed,
    cited_knowledge_ids: citedKnowledgeIds,
  };
}

const ANALYSIS_JSON_SCHEMA: Record<string, unknown> = {
  type: 'object',
  additionalProperties: false,
  properties: {
    summary: { type: 'string' },
    category: { type: 'string', enum: [...COMPLAINT_CATEGORIES] },
    urgency: { type: 'string', enum: [...URGENCY_LEVELS] },
    sentiment: { type: 'string', enum: [...SENTIMENTS] },
    key_issues: { type: 'array', items: { type: 'string' } },
    detected_entities: { type: 'array', items: { type: 'string' } },
    possible_root_cause: { type: 'string' },
    missing_information: { type: 'array', items: { type: 'string' } },
    recommended_action: { type: 'string' },
    recommended_department: { type: 'string' },
    escalation_required: { type: 'boolean' },
    escalation_reason: { type: ['string', 'null'] },
    customer_reply_draft: { type: 'string' },
    confidence: { type: 'number' },
    problem_statement: { type: 'string' },
    customer_intent: { type: 'string' },
    affected_functionality: { type: 'string' },
    confirmed_facts: { type: 'array', items: { type: 'string' } },
    possible_causes: { type: 'array', items: { type: 'string' } },
    supporting_evidence: { type: 'array', items: { type: 'string' } },
    diagnostic_questions: { type: 'array', items: { type: 'string' } },
    recommended_investigation_steps: { type: 'array', items: { type: 'string' } },
    confidence_limitations: { type: 'string' },
    contradictions: { type: 'array', items: { type: 'string' } },
    customer_friendly_explanation: { type: 'string' },
    troubleshooting_steps: {
      type: 'array',
      items: {
        type: 'object',
        additionalProperties: false,
        properties: {
          stepNumber: { type: 'integer' },
          title: { type: 'string' },
          instruction: { type: 'string' },
          expectedOutcome: { type: 'string' },
        },
        required: ['stepNumber', 'title', 'instruction', 'expectedOutcome'],
      },
    },
    solution_classification: { type: 'string', enum: [...SOLUTION_CLASSIFICATIONS] },
    policy_clarification_needed: { type: 'boolean' },
    cited_knowledge_ids: { type: 'array', items: { type: 'string' } },
  },
  required: [
    'summary',
    'category',
    'urgency',
    'sentiment',
    'key_issues',
    'detected_entities',
    'possible_root_cause',
    'missing_information',
    'recommended_action',
    'recommended_department',
    'escalation_required',
    'escalation_reason',
    'customer_reply_draft',
    'confidence',
    'problem_statement',
    'customer_intent',
    'affected_functionality',
    'confirmed_facts',
    'possible_causes',
    'supporting_evidence',
    'diagnostic_questions',
    'recommended_investigation_steps',
    'confidence_limitations',
    'contradictions',
    'customer_friendly_explanation',
    'troubleshooting_steps',
    'solution_classification',
    'policy_clarification_needed',
    'cited_knowledge_ids',
  ],
};

const VERIFY_JSON_SCHEMA: Record<string, unknown> = {
  type: 'object',
  additionalProperties: false,
  properties: {
    aiResponseSummary: { type: 'string' },
    updatedRootCauseHypothesis: { type: 'string' },
    nextSteps: {
      type: 'array',
      items: {
        type: 'object',
        additionalProperties: false,
        properties: {
          stepNumber: { type: 'integer' },
          title: { type: 'string' },
          instruction: { type: 'string' },
          expectedOutcome: { type: 'string' },
        },
        required: ['stepNumber', 'title', 'instruction', 'expectedOutcome'],
      },
    },
    nextAction: { type: 'string' },
    recommendEscalation: { type: 'boolean' },
    escalationReason: { type: ['string', 'null'] },
    customerReplyDraft: { type: 'string' },
  },
  required: [
    'aiResponseSummary',
    'updatedRootCauseHypothesis',
    'nextSteps',
    'nextAction',
    'recommendEscalation',
    'escalationReason',
    'customerReplyDraft',
  ],
};

export async function analyzeComplaintWithAI(
  input: {
    title: string;
    description: string;
    channel: ComplaintChannel;
    customerName?: string;
    orderId?: string;
    hasOrderId: boolean;
    hasEmail: boolean;
    hasName: boolean;
    hasAttachmentRef: boolean;
    attachmentRef?: string;
    originalContactAt?: string;
    availableDepartments: string[];
    knowledgeDocs: KnowledgeDoc[];
  },
  fetchImpl?: typeof fetch
): Promise<AIAnalysisResult & { _modelUsed?: string }> {
  const kbMatches = matchKnowledgeDocs(
    { title: input.title, description: input.description },
    input.knowledgeDocs,
    4
  );
  const kbContext = buildKnowledgePromptContext(kbMatches);
  const allowedKnowledgeIds = new Set(kbMatches.map((m) => m.doc.id));

  const systemInstruction = `You are a senior customer problem diagnosis and resolution engineer for ResolveAI.
Analyze the complaint strictly from the provided intake details and verified Knowledge Base documents, returning ONLY valid JSON matching the schema.

STRICT GROUNDING & HONESTY RULES:
1. NEVER invent customer details, order IDs, tracking numbers, amounts, dates, or system logs not present in the input.
2. NEVER promise refunds, replacements, compensation, or claim a refund has already been processed or approved unless explicitly verified. Always state that eligibility/status is subject to verification or company approval.
3. SEPARATE CONFIRMED FACTS from HYPOTHESES:
   - "confirmed_facts": only explicit statements directly present in the intake form/description.
   - "possible_causes" and "possible_root_cause": plausible technical/operational hypotheses (clearly labeled as possibilities, never facts).
   - "supporting_evidence": quotes or signals from the complaint supporting the hypothesis.
   - "contradictions": any conflicting dates, amounts, or statements inside the submission (or empty array if none).
4. SUPPLIED METADATA CHECK (CRITICAL): Check the Supplied Intake Metadata below. If Order ID, Attachment reference, Customer Name, Email, or Contact Timestamp are marked Provided=Yes, DO NOT list them in "missing_information" or ask for them again in "diagnostic_questions". Only list genuinely missing details (e.g., bank transaction reference, carrier scan ID, error code, browser version).
5. KNOWLEDGE BASE GROUNDING: Ground troubleshooting steps and policies ONLY in the provided Knowledge Base documents. Cite matching doc IDs in "cited_knowledge_ids". If no doc covers a policy/refund/approval rule, set "policy_clarification_needed": true and classify solution appropriately (e.g. "Requires Company Approval" or "Requires Technical Investigation").
6. CONFIDENCE ESTIMATE: Set "confidence" conservatively (0.0 to 1.0) and explicitly explain uncertainty in "confidence_limitations" (because AI has not checked live databases or carrier APIs).
7. SOLUTION CLASSIFICATION: Must be one of: ${SOLUTION_CLASSIFICATIONS.join(' | ')}.
8. CATEGORY/URGENCY/SENTIMENT ENUMS:
   - category: ${COMPLAINT_CATEGORIES.join(' | ')}
   - urgency: ${URGENCY_LEVELS.join(' | ')}
   - sentiment: ${SENTIMENTS.join(' | ')}
   - recommended_department from: ${input.availableDepartments.join(', ')}`;

  const prompt = `COMPLAINT INTAKE DATA:
Channel: ${input.channel}
Supplied Intake Metadata:
- Customer Name Provided: ${input.hasName ? `Yes (${input.customerName})` : 'No'}
- Customer Email Provided: ${input.hasEmail ? 'Yes' : 'No'}
- Order/Reference ID Provided: ${input.hasOrderId ? `Yes (${input.orderId})` : 'No'}
- Attachment Provided: ${input.hasAttachmentRef ? `Yes (${input.attachmentRef})` : 'No'}
- Original Contact Date Provided: ${input.originalContactAt ? `Yes (${input.originalContactAt})` : 'No'}

Title: ${input.title}
Description: ${input.description}

VERIFIED COMPANY KNOWLEDGE BASE CONTEXT:
${kbContext}`;

  const { text, modelUsed } = await callOpenRouterWithFallback({
    messages: [
      { role: 'system', content: systemInstruction },
      { role: 'user', content: prompt },
    ],
    responseFormat: {
      type: 'json_schema',
      json_schema: {
        name: 'complaint_analysis',
        strict: true,
        schema: ANALYSIS_JSON_SCHEMA,
      },
    },
    temperature: 0.15,
    maxTokens: 2800,
    fetchImpl,
  });

  let parsed: unknown;
  try {
    parsed = JSON.parse(stripJsonCodeFences(text));
  } catch {
    throw new AIServiceError('AI returned malformed JSON during complaint analysis.', 422, 'MALFORMED_JSON');
  }

  const validated = validateAnalysisPayload(parsed, {
    hasOrderId: input.hasOrderId,
    hasEmail: input.hasEmail,
    hasName: input.hasName,
    hasAttachmentRef: input.hasAttachmentRef,
    hasOriginalContactAt: Boolean(input.originalContactAt),
    allowedKnowledgeIds,
  });

  return { ...validated, _modelUsed: modelUsed };
}

export interface ResolutionVerifyResult {
  aiResponseSummary: string;
  updatedRootCauseHypothesis: string;
  nextSteps: ResolutionStep[];
  nextAction: string;
  recommendEscalation: boolean;
  escalationReason: string | null;
  customerReplyDraft: string;
  modelUsed?: string;
}

export async function verifyResolutionStepWithAI(
  input: {
    complaint: ComplaintRecord;
    outcome: 'Partially Resolved' | 'Unresolved';
    customerFeedback: string;
    knowledgeDocs: KnowledgeDoc[];
  },
  fetchImpl?: typeof fetch
): Promise<ResolutionVerifyResult> {
  const kbMatches = matchKnowledgeDocs(
    {
      title: input.complaint.title,
      description: `${input.complaint.description}\n${input.customerFeedback}`,
      categoryHint: input.complaint.category,
    },
    input.knowledgeDocs,
    3
  );
  const kbContext = buildKnowledgePromptContext(kbMatches);

  const systemInstruction = `You are a senior customer resolution specialist for ResolveAI handling post-troubleshooting feedback.
The customer attempted the initial resolution steps and reported the issue is "${input.outcome}".
Return ONLY a single valid JSON object matching the required schema.

Rules:
1. Never promise refunds, automatic replacements, or guarantee outcomes without verification.
2. Acknowledge what the customer tried and provide concrete, non-redundant next troubleshooting or investigation steps.
3. If the issue remains completely unresolved after self-service steps or involves billing/security/carrier confirmation, set recommendEscalation=true and provide a clear escalationReason.`;

  const prompt = `Ticket ID: ${input.complaint.id}
Category: ${input.complaint.category}
Current Diagnosis: ${input.complaint.diagnosis.problemStatement}
Current Root Cause Hypothesis: ${input.complaint.diagnosis.rootCauseHypothesis}
Attempted Troubleshooting Steps:
${input.complaint.resolutionPlan.troubleshootingSteps
  .map((s) => `${s.stepNumber}. ${s.title}: ${s.instruction}`)
  .join('\n')}

Customer Verification Outcome: ${input.outcome}
Customer Feedback: ${input.customerFeedback || '(No extra details supplied)'}

Knowledge Base Context:
${kbContext}`;

  const { text, modelUsed } = await callOpenRouterWithFallback({
    messages: [
      { role: 'system', content: systemInstruction },
      { role: 'user', content: prompt },
    ],
    responseFormat: {
      type: 'json_schema',
      json_schema: {
        name: 'resolution_verification',
        strict: true,
        schema: VERIFY_JSON_SCHEMA,
      },
    },
    temperature: 0.2,
    maxTokens: 1800,
    fetchImpl,
  });

  let parsed: unknown;
  try {
    parsed = JSON.parse(stripJsonCodeFences(text));
  } catch {
    throw new AIServiceError('AI returned malformed verification JSON.', 422, 'MALFORMED_JSON');
  }

  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new AIServiceError('AI returned a non-object verification payload.', 422, 'INVALID_OUTPUT');
  }
  const obj = parsed as Record<string, unknown>;

  const requiredTextFields = [
    'aiResponseSummary',
    'updatedRootCauseHypothesis',
    'nextAction',
    'customerReplyDraft',
  ];
  if (
    requiredTextFields.some(
      (field) => typeof obj[field] !== 'string' || !(obj[field] as string).trim()
    ) ||
    !Array.isArray(obj.nextSteps) ||
    typeof obj.recommendEscalation !== 'boolean' ||
    (obj.escalationReason !== null && typeof obj.escalationReason !== 'string') ||
    (obj.recommendEscalation &&
      (typeof obj.escalationReason !== 'string' || !obj.escalationReason.trim()))
  ) {
    throw new AIServiceError(
      'AI returned incomplete structured verification fields.',
      422,
      'INVALID_OUTPUT'
    );
  }

  const nextSteps = validateSteps(obj.nextSteps);
  if (nextSteps.length !== obj.nextSteps.length) {
    throw new AIServiceError('AI returned invalid resolution steps.', 422, 'INVALID_OUTPUT');
  }
  const aiResponseSummary = sanitizeNoUnverifiedRefundPromise(
    (obj.aiResponseSummary as string).trim()
  ).slice(0, 600);
  const updatedRootCauseHypothesis = (obj.updatedRootCauseHypothesis as string)
    .trim()
    .slice(0, 400);
  const nextAction = sanitizeNoUnverifiedRefundPromise((obj.nextAction as string).trim()).slice(
    0,
    500
  );
  const recommendEscalation = obj.recommendEscalation;
  const escalationReason =
    recommendEscalation && typeof obj.escalationReason === 'string' && obj.escalationReason.trim()
      ? obj.escalationReason.trim().slice(0, 350)
      : recommendEscalation
        ? `Customer reported issue ${input.outcome.toLowerCase()} after initial troubleshooting.`
        : null;
  const customerReplyDraft = sanitizeNoUnverifiedRefundPromise(
    (obj.customerReplyDraft as string).trim()
  ).slice(0, 1800);

  return {
    aiResponseSummary,
    updatedRootCauseHypothesis,
    nextSteps,
    nextAction,
    recommendEscalation,
    escalationReason,
    customerReplyDraft,
    modelUsed,
  };
}

export type CopilotMode = 'professional' | 'empathetic' | 'shorter' | 'simplify' | 'translate';

export async function generateCopilotReplyWithAI(
  input: {
    complaint: ComplaintRecord;
    mode: CopilotMode;
    targetLanguage?: string;
    currentDraft?: string;
  },
  fetchImpl?: typeof fetch
): Promise<string> {
  const modeInstructions: Record<CopilotMode, string> = {
    professional: 'Generate a clear, polite, enterprise-grade customer support reply draft.',
    empathetic:
      'Rewrite to acknowledge the customer’s frustration with warm, sincere empathy while staying factual.',
    shorter:
      'Condense the reply into a crisp, respectful 2-3 sentence response without losing key next steps.',
    simplify:
      'Rewrite in plain, jargon-free everyday language that is easy for any customer to follow.',
    translate: `Translate the reply naturally into ${input.targetLanguage || 'Spanish'} while preserving its factual accuracy and tone.`,
  };

  const isResolved = input.complaint.status === 'Resolved';

  const systemInstruction = `You are a Customer Response Copilot assisting a human support agent.
${modeInstructions[input.mode]}

Strict grounding rules:
- Ticket Status is currently "${input.complaint.status}". ${
    isResolved
      ? 'Only refer to resolution based on recorded facts.'
      : 'Do NOT claim the issue is already resolved.'
  }
- Do NOT promise specific refund dates, compensation amounts, or guaranteed delivery dates unless explicitly confirmed in the ticket record.
- Never invent order numbers, tracking IDs, or actions already completed.
- Output ONLY the plain-text editable reply draft (no markdown code fences, no subject line unless already present, no meta commentary).`;

  const prompt = `Ticket ID: ${input.complaint.id}
Category: ${input.complaint.category}
Priority: ${input.complaint.finalUrgency}
Status: ${input.complaint.status}
Escalation Status: ${input.complaint.escalationStatus}
Customer First Name: ${input.complaint.customer.name ? input.complaint.customer.name.split(' ')[0] : 'Customer'}
Order Reference Provided: ${input.complaint.customer.orderId || 'Not provided'}
Complaint Title: ${input.complaint.title}
Complaint Summary: ${input.complaint.summary}
Recommended Team Action: ${input.complaint.recommendedAction}
Missing Information: ${input.complaint.missingInformation.join(', ') || 'None'}
${input.currentDraft ? `Current Draft to Refine:\n${input.currentDraft}` : `Complaint Description:\n${input.complaint.description}`}`;

  const { text } = await callOpenRouterWithFallback({
    messages: [
      { role: 'system', content: systemInstruction },
      { role: 'user', content: prompt },
    ],
    temperature: 0.35,
    maxTokens: 900,
    fetchImpl,
  });

  const cleaned = stripTextCodeFences(text);
  if (!cleaned) {
    throw new AIServiceError('AI returned an empty reply draft.', 422, 'EMPTY_OUTPUT');
  }
  return sanitizeNoUnverifiedRefundPromise(cleaned).slice(0, 2500);
}

export async function explainSimilarityWithAI(
  input: {
    source: ComplaintRecord;
    candidate: ComplaintRecord;
  },
  fetchImpl?: typeof fetch
): Promise<string> {
  const prompt = `Compare these two customer complaints and concisely explain in 2 sentences why they may be related or distinct. State clearly that similarity is a suggestion for agent review, not proof they are identical.

Complaint A (${input.source.id}):
Title: ${input.source.title}
Category: ${input.source.category}
Description: ${input.source.description}

Complaint B (${input.candidate.id}):
Title: ${input.candidate.title}
Category: ${input.candidate.category}
Description: ${input.candidate.description}`;

  const { text } = await callOpenRouterWithFallback({
    messages: [
      {
        role: 'system',
        content:
          'You are a support triage analyst. Output only 2 concise plain-text sentences without markdown.',
      },
      { role: 'user', content: prompt },
    ],
    temperature: 0.2,
    maxTokens: 300,
    fetchImpl,
  });

  const cleaned = stripTextCodeFences(text);
  if (!cleaned) {
    throw new AIServiceError('AI returned an empty similarity explanation.', 422, 'EMPTY_OUTPUT');
  }
  return cleaned.slice(0, 600);
}
