import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  AIServiceError,
  analyzeComplaintWithAI,
  callOpenRouterWithFallback,
  explainSimilarityWithAI,
  generateCopilotReplyWithAI,
  sanitizeLogText,
  verifyResolutionStepWithAI,
} from './openrouter';
import { buildSampleSeedData } from './sampleData';
import { DEFAULT_KNOWLEDGE_BASE } from './storage';

const analysisPayload = {
  summary: 'Customer reports a duplicate payment.',
  category: 'Payment',
  urgency: 'High',
  sentiment: 'Negative',
  key_issues: ['Duplicate payment'],
  detected_entities: ['order #NS-84920'],
  possible_root_cause: 'A payment retry may have created a duplicate authorization.',
  missing_information: ['Bank transaction reference'],
  recommended_action: 'Verify the payment gateway ledger.',
  recommended_department: 'Billing & Payments',
  escalation_required: false,
  escalation_reason: null,
  customer_reply_draft: 'Your refund has been processed.',
  confidence: 0.82,
  problem_statement: 'Two payment deductions are reported.',
  customer_intent: 'Resolve a duplicate payment concern.',
  affected_functionality: 'Checkout payment flow',
  confirmed_facts: ['The customer reports two deductions.'],
  possible_causes: ['A payment retry may have occurred.'],
  supporting_evidence: ['The customer reports two deductions.'],
  diagnostic_questions: ['Are both entries pending or settled?'],
  recommended_investigation_steps: ['Check gateway authorization records.'],
  confidence_limitations: 'No payment processor records were queried.',
  contradictions: [],
  customer_friendly_explanation: 'The billing team will verify the two entries.',
  troubleshooting_steps: [
    {
      stepNumber: 1,
      title: 'Verify payment records',
      instruction: 'Check the payment gateway ledger for the order.',
      expectedOutcome: 'Confirm whether both entries are pending or settled.',
    },
  ],
  solution_classification: 'Requires Technical Investigation',
  policy_clarification_needed: false,
  cited_knowledge_ids: ['kb-payment-duplicate'],
};

const verificationPayload = {
  aiResponseSummary: 'The customer reports the issue is still unresolved.',
  updatedRootCauseHypothesis: 'The original hypothesis remains unverified.',
  nextSteps: [
    {
      stepNumber: 1,
      title: 'Review gateway records',
      instruction: 'Inspect the authorization and settlement state.',
      expectedOutcome: 'Confirm whether a duplicate capture occurred.',
    },
  ],
  nextAction: 'Escalate the transaction for billing review.',
  recommendEscalation: true,
  escalationReason: 'The customer still reports duplicate deductions.',
  customerReplyDraft: 'We are reviewing the payment records with our billing team.',
};

function openRouterResponse(
  content: string,
  status = 200,
  model = 'google/gemini-2.5-flash'
): Response {
  return new Response(
    JSON.stringify(
      status >= 400
        ? { error: { message: content, code: status } }
        : { model, choices: [{ message: { content } }] }
    ),
    { status, headers: { 'Content-Type': 'application/json', 'Retry-After': '0' } }
  );
}

function responseFetch(response: Response): typeof fetch {
  return async () => response.clone();
}

const sampleComplaint = buildSampleSeedData(() => 'CMP-TEST').complaints[0];

beforeEach(() => {
  vi.stubEnv('OPENROUTER_API_KEY', 'sk-or-v1-test-key-that-is-never-sent-live');
  vi.stubEnv('OPENROUTER_MODEL', 'google/gemini-2.5-flash');
  vi.stubEnv('OPENROUTER_FALLBACK_MODEL', 'openai/gpt-4o-mini');
});

afterEach(() => {
  vi.unstubAllEnvs();
});

describe('OpenRouter integration', () => {
  it('uses the chat completions endpoint and falls back when the configured model is unavailable', async () => {
    const requestModels: string[] = [];
    let requestUrl = '';
    let authorization = '';
    const fetchImpl: typeof fetch = async (input, init) => {
      requestUrl = String(input);
      authorization = new Headers(init?.headers).get('authorization') ?? '';
      const payload = JSON.parse(String(init?.body)) as { model: string };
      requestModels.push(payload.model);
      return requestModels.length === 1
        ? openRouterResponse('model not found', 404)
        : openRouterResponse('A safe response', 200, payload.model);
    };

    const result = await callOpenRouterWithFallback({
      messages: [{ role: 'user', content: 'Test request' }],
      fetchImpl,
    });

    expect(requestModels).toEqual(['google/gemini-2.5-flash', 'openai/gpt-4o-mini']);
    expect(requestUrl).toBe('https://openrouter.ai/api/v1/chat/completions');
    expect(authorization).toBe('Bearer sk-or-v1-test-key-that-is-never-sent-live');
    expect(result).toEqual({ text: 'A safe response', modelUsed: 'openai/gpt-4o-mini' });
  });

  it.each([
    [401, 401, 'API_KEY_INVALID'],
    [402, 402, 'INSUFFICIENT_CREDITS'],
    [403, 403, 'MODERATION_BLOCKED'],
    [429, 429, 'RATE_LIMITED'],
    [502, 502, 'BAD_GATEWAY'],
    [503, 503, 'SERVICE_UNAVAILABLE'],
    [504, 504, 'TIMEOUT'],
  ])('maps OpenRouter HTTP %i to the expected API error', async (upstream, expected, code) => {
    vi.stubEnv('OPENROUTER_FALLBACK_MODEL', 'google/gemini-2.5-flash');
    const errorResponse = openRouterResponse('upstream failure', upstream);
    let calls = 0;

    const request = callOpenRouterWithFallback({
      messages: [{ role: 'user', content: 'Test request' }],
      fetchImpl: async () => {
        calls += 1;
        return errorResponse.clone();
      },
    });
    const error = await request.catch((value: unknown) => value);

    expect(error).toBeInstanceOf(AIServiceError);
    expect(error).toMatchObject({ statusCode: expected, code });
    expect(calls).toBeLessThanOrEqual(2);
  });

  it('keeps API keys out of log text', () => {
    expect(sanitizeLogText('Request failed with sk-or-v1-super-secret-token-value')).not.toContain(
      'super-secret-token-value'
    );
  });

  it('supports all four AI capabilities using mocked completions', async () => {
    const analysis = await analyzeComplaintWithAI(
      {
        title: sampleComplaint.title,
        description: sampleComplaint.description,
        channel: sampleComplaint.channel,
        customerName: sampleComplaint.customer.name,
        orderId: sampleComplaint.customer.orderId,
        hasOrderId: true,
        hasEmail: true,
        hasName: true,
        hasAttachmentRef: false,
        availableDepartments: ['Billing & Payments'],
        knowledgeDocs: [DEFAULT_KNOWLEDGE_BASE[0]],
      },
      responseFetch(openRouterResponse(JSON.stringify(analysisPayload)))
    );

    expect(analysis.category).toBe('Payment');
    expect(analysis.troubleshooting_steps).toHaveLength(1);
    expect(analysis.cited_knowledge_ids).toEqual(['kb-payment-duplicate']);
    expect(analysis.customer_reply_draft).toContain('reviewing your refund eligibility');

    const verification = await verifyResolutionStepWithAI(
      {
        complaint: sampleComplaint,
        outcome: 'Unresolved',
        customerFeedback: 'I still see two deductions.',
        knowledgeDocs: [],
      },
      responseFetch(openRouterResponse(JSON.stringify(verificationPayload)))
    );
    expect(verification.recommendEscalation).toBe(true);

    const reply = await generateCopilotReplyWithAI(
      { complaint: sampleComplaint, mode: 'professional' },
      responseFetch(openRouterResponse('We are reviewing the payment records.'))
    );
    expect(reply).toContain('reviewing the payment records');

    const explanation = await explainSimilarityWithAI(
      { source: sampleComplaint, candidate: { ...sampleComplaint, id: 'CMP-OTHER' } },
      responseFetch(openRouterResponse('The reports share a payment issue. Review manually.'))
    );
    expect(explanation).toContain('Review manually');
  });

  it('rejects incomplete complaint diagnosis instead of returning a fabricated result', async () => {
    const incompletePayload = { ...analysisPayload, confirmed_facts: undefined };
    await expect(
      analyzeComplaintWithAI(
        {
          title: sampleComplaint.title,
          description: sampleComplaint.description,
          channel: sampleComplaint.channel,
          hasOrderId: true,
          hasEmail: true,
          hasName: true,
          hasAttachmentRef: false,
          availableDepartments: ['Billing & Payments'],
          knowledgeDocs: [],
        },
        responseFetch(openRouterResponse(JSON.stringify(incompletePayload)))
      )
    ).rejects.toMatchObject({ code: 'INVALID_OUTPUT' });
  });

  it('rejects incomplete resolution verification output', async () => {
    const incompletePayload = { ...verificationPayload, nextAction: '' };
    await expect(
      verifyResolutionStepWithAI(
        {
          complaint: sampleComplaint,
          outcome: 'Unresolved',
          customerFeedback: '',
          knowledgeDocs: [],
        },
        responseFetch(openRouterResponse(JSON.stringify(incompletePayload)))
      )
    ).rejects.toMatchObject({ code: 'INVALID_OUTPUT' });
  });
});
