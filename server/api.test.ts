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

async function registerTestAdmin(baseUrl: string) {
  const res = await fetch(`${baseUrl}/api/auth/register`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      name: 'Test Admin',
      email: 'admin@resolveai.test',
      password: 'StrongPassword123!',
    }),
  });
  expect(res.status).toBe(201);
  const body = (await res.json()) as {
    token: string;
    user: { id: string; name: string; email: string; role: string };
  };
  expect(body.user.role).toBe('Admin');
  expect(body.user).not.toHaveProperty('passwordHash');
  return body;
}

describe('authentication & workspace API', () => {
  it('enforces real authentication, hashes passwords, prevents duplicate emails, and invalidates logout tokens', async () => {
    const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'resolveai-auth-test-'));
    const storePath = path.join(directory, 'store.json');
    const app = await createResolveApp({ storePath, skipVite: true });
    const server = app.listen(0, '127.0.0.1');

    try {
      await new Promise<void>((resolve, reject) => {
        server.once('listening', resolve);
        server.once('error', reject);
      });
      const { port } = server.address() as AddressInfo;
      const baseUrl = `http://127.0.0.1:${port}`;

      // Public routes succeed without auth
      const statsRes = await fetch(`${baseUrl}/api/public/stats`);
      expect(statsRes.status).toBe(200);
      const statusBefore = (await (await fetch(`${baseUrl}/api/auth/status`)).json()) as {
        hasUsers: boolean;
      };
      expect(statusBefore.hasUsers).toBe(false);

      // Protected route rejects unauthenticated access
      const unauthBootstrap = await fetch(`${baseUrl}/api/bootstrap`);
      expect(unauthBootstrap.status).toBe(401);

      // Register first user (gets Admin role)
      const registered = await registerTestAdmin(baseUrl);
      const stored = loadStore(storePath);
      expect(stored.users[0].passwordHash.startsWith('scrypt$')).toBe(true);
      expect(stored.users[0].passwordHash).not.toContain('StrongPassword123!');

      // Duplicate registration returns 409
      const dupRes = await fetch(`${baseUrl}/api/auth/register`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: 'Second Attempt',
          email: 'admin@resolveai.test',
          password: 'AnotherPassword123!',
        }),
      });
      expect(dupRes.status).toBe(409);

      // Second distinct user gets Agent role
      const agentRes = await fetch(`${baseUrl}/api/auth/register`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: 'Support Agent',
          email: 'agent@resolveai.test',
          password: 'AgentPassword123!',
        }),
      });
      expect(agentRes.status).toBe(201);
      const agentBody = (await agentRes.json()) as { user: { role: string } };
      expect(agentBody.user.role).toBe('Agent');

      // Wrong password rejected
      const badLogin = await fetch(`${baseUrl}/api/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: 'admin@resolveai.test', password: 'WrongPassword!' }),
      });
      expect(badLogin.status).toBe(401);

      // Valid login returns working session token
      const goodLogin = await fetch(`${baseUrl}/api/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: 'admin@resolveai.test', password: 'StrongPassword123!' }),
      });
      expect(goodLogin.status).toBe(200);
      const loginBody = (await goodLogin.json()) as { token: string };

      const authBootstrap = await fetch(`${baseUrl}/api/bootstrap`, {
        headers: { Authorization: `Bearer ${loginBody.token}` },
      });
      expect(authBootstrap.status).toBe(200);

      // Logout invalidates the session token
      const logoutRes = await fetch(`${baseUrl}/api/auth/logout`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${loginBody.token}` },
      });
      expect(logoutRes.status).toBe(200);

      const postLogoutMe = await fetch(`${baseUrl}/api/auth/me`, {
        headers: { Authorization: `Bearer ${loginBody.token}` },
      });
      expect(postLogoutMe.status).toBe(401);

      // First token still works until logged out
      const firstMe = await fetch(`${baseUrl}/api/auth/me`, {
        headers: { Authorization: `Bearer ${registered.token}` },
      });
      expect(firstMe.status).toBe(200);
    } finally {
      await new Promise<void>((resolve, reject) => {
        server.close((error) => (error ? reject(error) : resolve()));
      });
      fs.rmSync(directory, { recursive: true, force: true });
    }
  });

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
      const baseUrl = `http://127.0.0.1:${port}`;
      const { token } = await registerTestAdmin(baseUrl);
      const authHeaders = {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      };

      const healthResponse = await fetch(`${baseUrl}/api/health`);
      const health = (await healthResponse.json()) as Record<string, unknown>;
      expect(health).toMatchObject({
        status: 'ok',
        aiProvider: 'openrouter',
        persistenceMode: 'local_file_store',
      });
      expect(health).toHaveProperty('model');
      expect(health).toHaveProperty('fallbackModel');
      expect(health).not.toHaveProperty('apiKey');

      const failedDiagnosisResponse = await fetch(`${baseUrl}/api/complaints/analyze`, {
        method: 'POST',
        headers: authHeaders,
        body: JSON.stringify({
          title: 'Unable to access account',
          description: 'Customer reports a sign-in failure after resetting their password.',
          channel: 'Email',
          actor: 'Test Operator',
        }),
      });
      expect(failedDiagnosisResponse.status).toBe(401);
      const metricsResponse = await fetch(`${baseUrl}/api/health`);
      const metricsHealth = (await metricsResponse.json()) as {
        aiDiagnoses: { total: number; successful: number; failed: number };
      };
      expect(metricsHealth.aiDiagnoses).toEqual({
        total: 1,
        successful: 0,
        failed: 1,
        scope: 'server_process',
      });

      const seedResponse = await fetch(`${baseUrl}/api/demo/seed`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
      });
      expect(seedResponse.status).toBe(201);

      const invalidAgentResponse = await fetch(`${baseUrl}/api/team/agents`, {
        method: 'POST',
        headers: authHeaders,
        body: JSON.stringify({
          name: 'Unsupported Department Agent',
          department: 'No Such Department',
        }),
      });
      expect(invalidAgentResponse.status).toBe(400);

      const createAgentResponse = await fetch(`${baseUrl}/api/team/agents`, {
        method: 'POST',
        headers: authHeaders,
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
        `${baseUrl}/api/team/agents/${createdAgent.agent.id}`,
        { method: 'DELETE', headers: { Authorization: `Bearer ${token}` } }
      );
      expect(deleteAgentResponse.status).toBe(200);

      const original = loadStore(storePath).complaints[0];

      const response = await fetch(`${baseUrl}/api/complaints/${original.id}`, {
        method: 'PATCH',
        headers: authHeaders,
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
      const { token } = await registerTestAdmin(baseUrl);
      const authHeaders = {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      };

      const seedResponse = await fetch(`${baseUrl}/api/demo/seed`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
      });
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
          headers: authHeaders,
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
