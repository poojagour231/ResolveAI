// Runtime validation coverage for deterministic complaint prioritization.
import { describe, expect, it } from 'vitest';
import { AIAnalysisResult } from '../src/types';
import { evaluateDeterministicPriority } from './priorityEngine';

function createAnalysis(
  overrides: Partial<AIAnalysisResult> = {}
): AIAnalysisResult {
  return {
    summary: 'Customer reports a service issue.',
    category: 'Other',
    urgency: 'Low',
    sentiment: 'Negative',
    key_issues: [],
    detected_entities: [],
    possible_root_cause: 'Cause requires investigation.',
    missing_information: [],
    recommended_action: 'Investigate the issue.',
    recommended_department: 'General Support',
    escalation_required: false,
    escalation_reason: null,
    customer_reply_draft: 'We are investigating your issue.',
    confidence: 0.6,
    problem_statement: 'Service issue reported.',
    customer_intent: 'Resolve the issue.',
    affected_functionality: 'Service',
    confirmed_facts: [],
    possible_causes: [],
    supporting_evidence: [],
    diagnostic_questions: [],
    recommended_investigation_steps: [],
    confidence_limitations: 'No system logs were reviewed.',
    contradictions: [],
    customer_friendly_explanation: 'We will investigate.',
    troubleshooting_steps: [],
    solution_classification: 'Requires Technical Investigation',
    policy_clarification_needed: false,
    cited_knowledge_ids: [],
    ...overrides,
  };
}

describe('deterministic complaint prioritization', () => {
  it('forces safety complaints to Critical and requires escalation', () => {
    const result = evaluateDeterministicPriority({
      title: 'Product smoke reported',
      description: 'Customer reports smoke from the product.',
      analysis: createAnalysis(),
      duplicateMatches: [],
    });

    expect(result.finalUrgency).toBe('Critical');
    expect(result.escalationRequired).toBe(true);
    expect(result.escalationSource).toBe('Policy Engine');
  });

  it('raises repeat complaints one urgency tier and flags escalation', () => {
    const result = evaluateDeterministicPriority({
      title: 'Following up again',
      description: 'This is my third time contacting support.',
      analysis: createAnalysis({ urgency: 'Medium' }),
      duplicateMatches: [],
    });

    expect(result.finalUrgency).toBe('High');
    expect(result.escalationRequired).toBe(true);
  });
});
