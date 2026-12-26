import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { AddressInfo } from 'node:net';
import { describe, expect, it, vi } from 'vitest';
import { createResolveApp } from '../server';
import { findDuplicateCandidates } from './duplicateEngine';
import { evaluateSla } from '../src/utils/sla';
import {
  analyzeDuplicateRelationships,
  getClearedEscalationInfo,
  getEscalationStatusLabel,
  getOriginalEscalationReason,
  isFinancialOrSecurityRisk,
} from '../src/utils/escalation';
import { loadStore } from './storage';
import { ComplaintRecord } from '../src/types';

function makeTicket(overrides: Partial<ComplaintRecord> & { id: string }): ComplaintRecord {
  const baseCreated = '2026-12-26T05:49:50.678Z';
  return {
    title: 'Glass carafe arrived cracked inside order #NS-90884',
    description:
      'Received order #NS-90884 today. Outer box had no visible dent, but inside the glass carafe had no protective foam and arrived shattered into pieces.',
    customer: {
      name: 'Claire Moreau',
      email: 'c.moreau@example.com',
      orderId: 'NS-90884',
      attachmentRef: 'shattered_carafe.jpg',
    },
    channel: 'Website',
    category: 'Product Quality',
    aiUrgency: 'High',
    finalUrgency: 'High',
    priorityReason: 'Test ticket',
    priorityHistory: [],
    sentiment: 'Negative',
    summary: 'Cracked carafe in order.',
    keyIssues: ['damaged product'],
    detectedEntities: ['NS-90884'],
    possibleRootCause: 'Insufficient protective foam.',
    missingInformation: [],
    recommendedAction: 'Quality Assurance review.',
    assignedDepartment: 'Quality Assurance',
    assignedAgent: 'Unassigned',
    suggestedAgent: 'Alex Rivera',
    status: 'New',
    escalationRequired: true,
    escalationStatus: 'Escalated',
    escalationReason: 'Damage to product during shipping requires Quality Assurance review.',
    escalationSource: 'AI',
    escalationHistory: [
      {
        id: `esc-${overrides.id}`,
        status: 'Escalated',
        reason: 'Damage to product during shipping requires Quality Assurance review.',
        actor: 'AI',
        timestamp: baseCreated,
      },
    ],
    customerReplyDraft: 'We are sorry about the damaged carafe.',
    replyDraftStatus: 'Unreviewed',
    confidence: 0.9,
    duplicateSuggestions: [],
    diagnosis: {
      problemStatement: 'Cracked glass carafe.',
      customerIntent: 'Replacement',
      affectedFunctionality: 'Product usability',
      confirmedFacts: [],
      possibleCauses: [],
      rootCauseHypothesis: 'Insufficient packaging.',
      supportingEvidence: [],
      missingInformation: [],
      diagnosticQuestions: [],
      recommendedInvestigationSteps: [],
      confidenceEstimate: 0.9,
      confidenceLimitations: '',
      contradictions: [],
    },
    resolutionPlan: {
      customerFriendlyExplanation: 'We will replace the item.',
      troubleshootingSteps: [],
      solutionClassification: 'Employee-Assisted Solution',
      policyClarificationNeeded: false,
      citedKnowledgeIds: [],
      citedKnowledgeTitles: [],
      verificationPrompt: 'Resolved?',
      verificationStatus: 'Pending',
      resolutionType: null,
      feedbackHistory: [],
      handoffReport: null,
    },
    reopenedCount: 0,
    isDemo: false,
    originalContactAt: baseCreated,
    lastCustomerResponseAt: baseCreated,
    slaStartAt: baseCreated,
    firstRespondedAt: null,
    createdAt: baseCreated,
    updatedAt: baseCreated,
    resolvedAt: null,
    ...overrides,
  };
}

describe('duplicate detection, SLA labels, and escalation workflow', () => {
  it('identifies same-customer/same-order accidental duplicates and keeps different customers separate', () => {
    const cmp1003 = makeTicket({ id: 'CMP-1003', createdAt: '2026-12-26T05:49:50.678Z' });
    const cmp1004 = makeTicket({ id: 'CMP-1004', createdAt: '2026-12-26T05:59:30.429Z' });
    const cmp1006 = makeTicket({ id: 'CMP-1006', createdAt: '2026-12-26T06:24:12.763Z' });
    const otherCustomer = makeTicket({
      id: 'CMP-2001',
      customer: {
        name: 'Different Person',
        email: 'other@example.com',
        orderId: 'NS-99999',
        attachmentRef: '',
      },
      createdAt: '2026-12-26T06:30:00.000Z',
    });

    // Server engine check
    const matchesSameCustomer = findDuplicateCandidates(
      {
        title: cmp1006.title,
        description: cmp1006.description,
        orderId: cmp1006.customer.orderId,
        customerEmail: cmp1006.customer.email,
        customerName: cmp1006.customer.name,
        createdAt: cmp1006.createdAt,
      },
      [cmp1003, cmp1004]
    );
    expect(matchesSameCustomer[0].relationship).toBe('confirmed_duplicate');
    expect(matchesSameCustomer[0].sameCustomer).toBe(true);
    expect(matchesSameCustomer[0].sameOrderId).toBe(true);

    const matchesOtherCustomer = findDuplicateCandidates(
      {
        title: otherCustomer.title,
        description: otherCustomer.description,
        orderId: otherCustomer.customer.orderId,
        customerEmail: otherCustomer.customer.email,
        customerName: otherCustomer.customer.name,
        createdAt: otherCustomer.createdAt,
      },
      [cmp1003]
    );
    expect(matchesOtherCustomer[0].relationship).toBe('similar_pattern');
    expect(matchesOtherCustomer[0].sameCustomer).toBe(false);

    // Bidirectional UI helper identifies earliest ticket (CMP-1003) as original
    const all = [cmp1003, cmp1004, cmp1006, otherCustomer];
    const analysis1006 = analyzeDuplicateRelationships(cmp1006, all);
    expect(analysis1006.isConfirmedDuplicate).toBe(true);
    expect(analysis1006.originalTicketId).toBe('CMP-1003');
    expect(analysis1006.duplicateTicketIds).toContain('CMP-1003');
    expect(analysis1006.duplicateTicketIds).toContain('CMP-1004');
    expect(analysis1006.similarPatternIds).toContain('CMP-2001');

    const analysis1003 = analyzeDuplicateRelationships(cmp1003, all);
    expect(analysis1003.isConfirmedDuplicate).toBe(false);
    expect(analysis1003.duplicateTicketIds).toEqual(expect.arrayContaining(['CMP-1004', 'CMP-1006']));

    const analysisOther = analyzeDuplicateRelationships(otherCustomer, all);
    expect(analysisOther.isConfirmedDuplicate).toBe(false);
    expect(analysisOther.duplicateTicketIds).toEqual([]);
  });

  it('produces readable SLA labels based on configured policies', () => {
    const policies = { Critical: 15, High: 60, Medium: 240, Low: 1440 };
    const start = new Date('2026-12-26T06:00:00.000Z');

    const remaining = evaluateSla(
      { finalUrgency: 'Critical', status: 'New', createdAt: start.toISOString(), resolvedAt: null },
      policies,
      start.getTime()
    );
    expect(remaining.label).toBe('15 minutes remaining');
    expect(remaining.status).toBe('At Risk');

    const breached = evaluateSla(
      { finalUrgency: 'High', status: 'Open', createdAt: start.toISOString(), resolvedAt: null },
      policies,
      start.getTime() + 5 * 60 * 60_000
    );
    expect(breached.label).toBe('Breached by 4 hours');
    expect(breached.status).toBe('Breached');

    const resolvedWithin = evaluateSla(
      {
        finalUrgency: 'High',
        status: 'Resolved',
        createdAt: start.toISOString(),
        resolvedAt: new Date(start.getTime() + 20 * 60_000).toISOString(),
      },
      policies,
      start.getTime() + 120 * 60_000
    );
    expect(resolvedWithin.label).toBe('Within SLA');
  });

  it('maps escalation labels distinctly and detects financial/security risk accurately', () => {
    expect(getEscalationStatusLabel('None')).toBe('Not Escalated');
    expect(getEscalationStatusLabel('Escalated')).toBe('Escalated');
    expect(getEscalationStatusLabel('Acknowledged')).toBe('Acknowledged');
    expect(getEscalationStatusLabel('In Review')).toBe('Under Review');
    expect(getEscalationStatusLabel('Resolved')).toBe('Escalation Cleared');

    expect(isFinancialOrSecurityRisk(makeTicket({ id: 'T-1', category: 'Payment' }))).toBe(true);
    expect(isFinancialOrSecurityRisk(makeTicket({ id: 'T-2', category: 'Account' }))).toBe(true);
    expect(isFinancialOrSecurityRisk(makeTicket({ id: 'T-3', category: 'Product Quality' }))).toBe(
      false
    );
  });

  it('blocks accidental confirmed duplicates with 409 and persists Acknowledge -> Under Review -> Clear Escalation without resolving ticket', async () => {
    const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'resolveai-esc-test-'));
    const storePath = path.join(directory, 'store.json');
    vi.stubEnv('OPENROUTER_API_KEY', 'sk-or-v1-test-key');
    const fetchSpy = vi.fn(async () =>
      new Response(JSON.stringify({ error: { message: 'should not be called' } }), { status: 500 })
    );

    const app = await createResolveApp({ storePath, skipVite: true, fetchImpl: fetchSpy });
    const server = app.listen(0, '127.0.0.1');

    try {
      await new Promise<void>((resolve, reject) => {
        server.once('listening', resolve);
        server.once('error', reject);
      });
      const { port } = server.address() as AddressInfo;
      const baseUrl = `http://127.0.0.1:${port}`;

      const regRes = await fetch(`${baseUrl}/api/auth/register`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: 'QA Lead',
          email: 'qa@resolveai.test',
          password: 'StrongPassword123!',
        }),
      });
      const { token } = (await regRes.json()) as { token: string };
      const authHeaders = {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      };

      // Seed demo tickets so we have real stored complaints
      const seedRes = await fetch(`${baseUrl}/api/demo/seed`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
      });
      expect(seedRes.status).toBe(201);

      const storeBefore = loadStore(storePath);
      const original = storeBefore.complaints[0];
      const originalEscalationReason =
        original.escalationReason || 'Original escalation for verification.';

      // 1. Submitting exact same complaint from same customer returns 409 WITHOUT calling OpenRouter
      const dupRes = await fetch(`${baseUrl}/api/complaints/analyze`, {
        method: 'POST',
        headers: authHeaders,
        body: JSON.stringify({
          title: original.title,
          description: original.description,
          customerName: original.customer.name,
          customerEmail: original.customer.email,
          orderId: original.customer.orderId,
          channel: original.channel,
          actor: 'QA Lead',
        }),
      });
      expect(dupRes.status).toBe(409);
      const dupBody = (await dupRes.json()) as { code: string; duplicateOf: { ticketId: string } };
      expect(dupBody.code).toBe('CONFIRMED_DUPLICATE');
      expect(dupBody.duplicateOf.ticketId).toBe(original.id);
      expect(fetchSpy).not.toHaveBeenCalled();

      // Ensure original has Escalated status first
      if (original.escalationStatus !== 'Escalated') {
        await fetch(`${baseUrl}/api/complaints/${original.id}`, {
          method: 'PATCH',
          headers: authHeaders,
          body: JSON.stringify({
            escalationStatus: 'Escalated',
            escalationRequired: true,
            escalationReason: originalEscalationReason,
            actor: 'QA Lead',
          }),
        });
      }

      // 2. Acknowledge
      const ackRes = await fetch(`${baseUrl}/api/complaints/${original.id}`, {
        method: 'PATCH',
        headers: authHeaders,
        body: JSON.stringify({
          escalationStatus: 'Acknowledged',
          escalationRequired: true,
          escalationReason: 'Acknowledged by QA Lead.',
          actor: 'QA Lead',
        }),
      });
      expect(ackRes.status).toBe(200);
      const ackData = (await ackRes.json()) as { complaint: ComplaintRecord };
      expect(ackData.complaint.escalationStatus).toBe('Acknowledged');
      expect(getOriginalEscalationReason(ackData.complaint)).toBe(originalEscalationReason);

      // 3. Mark In Review
      const revRes = await fetch(`${baseUrl}/api/complaints/${original.id}`, {
        method: 'PATCH',
        headers: authHeaders,
        body: JSON.stringify({
          escalationStatus: 'In Review',
          escalationRequired: true,
          escalationReason: 'Under investigation by QA Lead.',
          actor: 'QA Lead',
        }),
      });
      expect(revRes.status).toBe(200);
      const revData = (await revRes.json()) as { complaint: ComplaintRecord };
      expect(revData.complaint.escalationStatus).toBe('In Review');

      // 4. Clear Escalation preserves original escalation history AND does NOT mark ticket Resolved
      const clearRes = await fetch(`${baseUrl}/api/complaints/${original.id}`, {
        method: 'PATCH',
        headers: authHeaders,
        body: JSON.stringify({
          escalationStatus: 'Resolved',
          escalationRequired: true,
          escalationReason: 'Supervisor review complete; standard follow-up continues.',
          actor: 'QA Lead',
        }),
      });
      expect(clearRes.status).toBe(200);
      const clearData = (await clearRes.json()) as {
        complaint: ComplaintRecord;
        activities: Array<{ action: string }>;
      };
      expect(clearData.complaint.escalationStatus).toBe('Resolved');
      expect(clearData.complaint.status).not.toBe('Resolved');
      expect(getOriginalEscalationReason(clearData.complaint)).toBe(originalEscalationReason);
      expect(getClearedEscalationInfo(clearData.complaint)?.reason).toBe(
        'Supervisor review complete; standard follow-up continues.'
      );
      expect(clearData.activities.some((a) => a.action === 'Escalation Cleared')).toBe(true);
      expect(clearData.activities.some((a) => a.action === 'Escalation Acknowledged')).toBe(true);
      expect(clearData.activities.some((a) => a.action === 'Escalation Marked Under Review')).toBe(
        true
      );
    } finally {
      vi.unstubAllEnvs();
      await new Promise<void>((resolve, reject) => {
        server.close((error) => (error ? reject(error) : resolve()));
      });
      fs.rmSync(directory, { recursive: true, force: true });
    }
  });
});
