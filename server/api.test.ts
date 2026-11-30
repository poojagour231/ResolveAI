import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { AddressInfo } from 'node:net';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createResolveApp } from '../server';
import { loadStore } from './storage';

afterEach(() => {
  vi.unstubAllEnvs();
});

describe('ticket update API', () => {
  it('does not partially persist changes when a priority override fails validation', async () => {
    const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'resolveai-api-test-'));
    const storePath = path.join(directory, 'store.json');
    vi.stubEnv('OPENROUTER_API_KEY', 'sk-or-v1-api-test-key');
    const app = await createResolveApp({
      storePath,
      skipVite: true,
      fetchImpl: async () =>
        new Response(JSON.stringify({ error: { message: 'invalid api key', code: 401 } }), {
          status: 401,
          headers: { 'Content-Type': 'application/json' },
        }),
    });
    const server = app.listen(0, '127.0.0.1');

    try {
      await new Promise<void>((resolve, reject) => {
        server.once('listening', resolve);
        server.once('error', reject);
      });
      const { port } = server.address() as AddressInfo;
      const healthResponse = await fetch(`http://127.0.0.1:${port}/api/health`);
      const health = (await healthResponse.json()) as Record<string, unknown>;
      expect(health).toMatchObject({
        status: 'ok',
        aiProvider: 'openrouter',
        persistenceMode: 'local_file_store',
      });
      expect(health).toHaveProperty('model');
      expect(health).toHaveProperty('fallbackModel');
      expect(health).not.toHaveProperty('apiKey');

      const failedDiagnosisResponse = await fetch(
        `http://127.0.0.1:${port}/api/complaints/analyze`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            title: 'Unable to access account',
            description: 'Customer reports a sign-in failure after resetting their password.',
            channel: 'Email',
            actor: 'Test Operator',
          }),
        }
      );
      expect(failedDiagnosisResponse.status).toBe(401);
      const metricsResponse = await fetch(`http://127.0.0.1:${port}/api/health`);
      const metricsHealth = (await metricsResponse.json()) as {
        aiDiagnoses: { total: number; successful: number; failed: number };
      };
      expect(metricsHealth.aiDiagnoses).toEqual({ total: 1, successful: 0, failed: 1, scope: 'server_process' });

      const seedResponse = await fetch(`http://127.0.0.1:${port}/api/demo/seed`, {
        method: 'POST',
      });
      expect(seedResponse.status).toBe(201);

      const invalidAgentResponse = await fetch(`http://127.0.0.1:${port}/api/team/agents`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: 'Unsupported Department Agent',
          department: 'No Such Department',
        }),
      });
      expect(invalidAgentResponse.status).toBe(400);

      const createAgentResponse = await fetch(`http://127.0.0.1:${port}/api/team/agents`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: 'Temporary Test Agent',
          department: 'General Support',
          role: 'Agent',
          availability: 'Available',
        }),
      });
      expect(createAgentResponse.status).toBe(201);
      const createdAgent = (await createAgentResponse.json()) as {
        agent: { id: string };
      };
      const deleteAgentResponse = await fetch(
        `http://127.0.0.1:${port}/api/team/agents/${createdAgent.agent.id}`,
        { method: 'DELETE' }
      );
      expect(deleteAgentResponse.status).toBe(200);

      const original = loadStore(storePath).complaints[0];

      const response = await fetch(`http://127.0.0.1:${port}/api/complaints/${original.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          status: 'Resolved',
          finalUrgency: original.finalUrgency === 'Low' ? 'High' : 'Low',
          actor: 'Test Operator',
        }),
      });

      expect(response.status).toBe(400);
      const unchanged = loadStore(storePath).complaints.find((ticket) => ticket.id === original.id);
      expect(unchanged?.status).toBe(original.status);
      expect(unchanged?.finalUrgency).toBe(original.finalUrgency);
    } finally {
      await new Promise<void>((resolve, reject) => {
        server.close((error) => (error ? reject(error) : resolve()));
      });
      fs.rmSync(directory, { recursive: true, force: true });
    }
  });

  it('returns structured provider errors from every AI route without crashing', async () => {
    const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'resolveai-ai-api-test-'));
    const storePath = path.join(directory, 'store.json');
    vi.stubEnv('OPENROUTER_API_KEY', 'sk-or-v1-api-test-key');
    const app = await createResolveApp({
      storePath,
      skipVite: true,
      fetchImpl: async () =>
        new Response(JSON.stringify({ error: { message: 'invalid api key', code: 401 } }), {
          status: 401,
          headers: { 'Content-Type': 'application/json' },
        }),
    });
    const server = app.listen(0, '127.0.0.1');

    try {
      await new Promise<void>((resolve, reject) => {
        server.once('listening', resolve);
        server.once('error', reject);
      });
      const { port } = server.address() as AddressInfo;
      const baseUrl = `http://127.0.0.1:${port}`;
      const seedResponse = await fetch(`${baseUrl}/api/demo/seed`, { method: 'POST' });
      expect(seedResponse.status).toBe(201);
      const seeded = (await seedResponse.json()) as {
        complaints: Array<{ id: string }>;
      };
      const [ticket, candidate] = seeded.complaints;
      const aiRequests = [
        {
          path: '/api/complaints/analyze',
          body: {
            title: 'Unable to access account',
            description: 'Customer reports a sign-in failure after resetting their password.',
            channel: 'Email',
            actor: 'Test Operator',
          },
        },
        {
          path: `/api/complaints/${ticket.id}/resolution-verify`,
          body: { outcome: 'Unresolved' },
        },
        {
          path: '/api/copilot/reply',
          body: { ticketId: ticket.id, mode: 'professional' },
        },
        {
          path: `/api/complaints/${ticket.id}/similarity`,
          body: { candidateId: candidate.id },
        },
      ];

      for (const request of aiRequests) {
        const response = await fetch(`${baseUrl}${request.path}`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(request.body),
        });
        expect(response.status).toBe(401);
        expect(await response.json()).toMatchObject({ code: 'API_KEY_INVALID' });
      }

      const healthResponse = await fetch(`${baseUrl}/api/health`);
      expect(healthResponse.status).toBe(200);
      expect(await healthResponse.json()).toMatchObject({
        status: 'ok',
        aiProvider: 'openrouter',
      });
    } finally {
      await new Promise<void>((resolve, reject) => {
        server.close((error) => (error ? reject(error) : resolve()));
      });
      fs.rmSync(directory, { recursive: true, force: true });
    }
  });
});
