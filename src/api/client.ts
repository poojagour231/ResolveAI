import {
  ActivityEntry,
  AgentAvailability,
  AgentOption,
  AnalyticsSummary,
  AuthUser,
  ComplaintChannel,
  ComplaintRecord,
  CustomerProfileSummary,
  DuplicateCandidate,
  EscalationStatus,
  AIAnalysisResult,
  InternalNote,
  KnowledgeCategory,
  KnowledgeDoc,
  NotificationItem,
  PublicStats,
  TicketStatus,
  UrgencyLevel,
  WorkspaceSettings,
} from '../types';

export class ApiError extends Error {
  status: number;
  code?: string;
  data?: Record<string, unknown>;

  constructor(message: string, status: number, code?: string, data?: Record<string, unknown>) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
    this.data = data;
  }
}

const AUTH_TOKEN_STORAGE_KEY = 'resolveai-session-token';

function readStoredToken(): string | null {
  try {
    const val = window.sessionStorage.getItem(AUTH_TOKEN_STORAGE_KEY);
    return val && val.trim() ? val.trim() : null;
  } catch {
    return null;
  }
}

let inMemoryAuthToken: string | null = typeof window !== 'undefined' ? readStoredToken() : null;
let unauthorizedHandler: (() => void) | null = null;

export function setAuthToken(token: string | null): void {
  inMemoryAuthToken = token;
  try {
    if (token) {
      window.sessionStorage.setItem(AUTH_TOKEN_STORAGE_KEY, token);
    } else {
      window.sessionStorage.removeItem(AUTH_TOKEN_STORAGE_KEY);
    }
  } catch {
    // ignore storage errors
  }
}

export function getAuthToken(): string | null {
  return inMemoryAuthToken;
}

export function setUnauthorizedHandler(handler: (() => void) | null): void {
  unauthorizedHandler = handler;
}

function buildHeaders(extra?: HeadersInit, includeJsonContentType: boolean = true): Headers {
  const headers = new Headers(extra);
  if (includeJsonContentType && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }
  if (!headers.has('Accept')) {
    headers.set('Accept', 'application/json');
  }
  if (inMemoryAuthToken && !headers.has('Authorization')) {
    headers.set('Authorization', `Bearer ${inMemoryAuthToken}`);
  }
  return headers;
}

async function requestJson<T>(url: string, init?: RequestInit): Promise<T> {
  const controller = new AbortController();
  const isAiRoute =
    url.includes('/analyze') ||
    url.includes('/copilot') ||
    url.includes('/similarity') ||
    url.includes('/resolution-verify');
  const timeoutMs = isAiRoute ? 95_000 : 15_000;
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  let res: Response;
  try {
    res = await fetch(url, {
      ...init,
      headers: buildHeaders(init?.headers, true),
      signal: init?.signal ?? controller.signal,
    });
  } catch (err) {
    clearTimeout(timer);
    if (err instanceof Error && err.name === 'AbortError') {
      throw new ApiError('Server request timed out. Please retry.', 504, 'TIMEOUT');
    }
    throw new ApiError('Unable to reach the ResolveAI server. Please retry.', 0, 'NETWORK_ERROR');
  } finally {
    clearTimeout(timer);
  }

  const contentType = (res.headers.get('content-type') || '').toLowerCase();
  const text = await res.text();
  let data: Record<string, unknown> | null = null;
  if (text) {
    try {
      const parsed = JSON.parse(text);
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        data = parsed as Record<string, unknown>;
      }
    } catch {
      // handled below
    }
  }

  const looksLikeHtml =
    contentType.includes('text/html') || text.trimStart().toLowerCase().startsWith('<');

  if (!res.ok) {
    const message =
      data && typeof data.error === 'string' && data.error
        ? data.error
        : looksLikeHtml
          ? `Server returned an HTML error response (HTTP ${res.status}) instead of JSON.`
          : `Request failed with status ${res.status}`;
    const code = data && typeof data.code === 'string' ? data.code : undefined;
    if (res.status === 401 && code === 'UNAUTHORIZED' && !url.includes('/api/auth/')) {
      setAuthToken(null);
      unauthorizedHandler?.();
    }
    throw new ApiError(message, res.status, code, data ?? undefined);
  }

  if (!data) {
    const detail = !text.trim()
      ? `Server returned an empty response (HTTP ${res.status}).`
      : looksLikeHtml
        ? `Server returned an HTML page (HTTP ${res.status}) instead of JSON.`
        : `Received an unexpected non-JSON response from the server (HTTP ${res.status}).`;
    throw new ApiError(detail, res.status, 'INVALID_RESPONSE');
  }

  return data as T;
}

export interface BootstrapResponse {
  complaints: ComplaintRecord[];
  activities: ActivityEntry[];
  notes: InternalNote[];
  notifications: NotificationItem[];
  knowledgeBase: KnowledgeDoc[];
  customers: CustomerProfileSummary[];
  settings: WorkspaceSettings;
  analytics: AnalyticsSummary;
}

export interface HealthResponse {
  status: string;
  aiProvider?: string;
  model?: string;
  fallbackModel?: string;
  aiConfigured?: boolean;
  aiDiagnoses?: {
    total: number;
    successful: number;
    failed: number;
    scope: string;
  };
  persistenceMode: string;
  persistenceStatus?: string;
  timestamp: string;
}

export interface AnalyzeComplaintInput {
  title: string;
  description: string;
  customerName?: string;
  customerEmail?: string;
  orderId?: string;
  attachmentRef?: string;
  originalContactAt?: string;
  channel: ComplaintChannel;
  actor: string;
  allowDuplicate?: boolean;
}

export interface AnalyzeComplaintResponse {
  complaint: ComplaintRecord;
  analysis: AIAnalysisResult;
  duplicateSuggestions: DuplicateCandidate[];
}

export interface UpdateComplaintInput {
  status?: TicketStatus;
  escalationRequired?: boolean;
  escalationStatus?: EscalationStatus;
  escalationReason?: string;
  finalUrgency?: UrgencyLevel;
  priorityChangeReason?: string;
  assignedDepartment?: string;
  assignedAgent?: string;
  customerReplyDraft?: string;
  replyDraftStatus?: 'Unreviewed' | 'Reviewed';
  lastCustomerResponseAt?: string;
  actor: string;
}

export interface AuthStatusResponse {
  hasUsers: boolean;
  userCount: number;
  passwordResetEmailConfigured: boolean;
}

export interface AuthSessionResponse {
  token: string;
  user: AuthUser;
}

export const api = {
  health: () => requestJson<HealthResponse>('/api/health'),

  getPublicStats: () => requestJson<PublicStats>('/api/public/stats'),

  authStatus: () => requestJson<AuthStatusResponse>('/api/auth/status'),

  register: (payload: { name: string; email: string; password: string }) =>
    requestJson<AuthSessionResponse>('/api/auth/register', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  login: (payload: { email: string; password: string }) =>
    requestJson<AuthSessionResponse>('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  logout: () =>
    requestJson<{ ok: boolean }>('/api/auth/logout', {
      method: 'POST',
    }),

  me: () => requestJson<{ user: AuthUser }>('/api/auth/me'),

  downloadCsv: async (url: string, filename: string = 'resolveai-complaints.csv') => {
    const res = await fetch(url, {
      method: 'GET',
      headers: buildHeaders({ Accept: 'text/csv' }, false),
    });
    if (!res.ok) {
      if (res.status === 401) {
        setAuthToken(null);
        unauthorizedHandler?.();
      }
      throw new ApiError(`CSV export failed (HTTP ${res.status}).`, res.status);
    }
    const blob = await res.blob();
    const objectUrl = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = objectUrl;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(objectUrl), 1000);
  },

  bootstrap: () => requestJson<BootstrapResponse>('/api/bootstrap'),

  getComplaintDetails: (id: string) =>
    requestJson<{
      complaint: ComplaintRecord;
      activities: ActivityEntry[];
      notes: InternalNote[];
    }>(`/api/complaints/${encodeURIComponent(id)}`),

  analyzeComplaint: (payload: AnalyzeComplaintInput) =>
    requestJson<AnalyzeComplaintResponse>('/api/complaints/analyze', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  verifyResolution: (
    id: string,
    payload: {
      outcome: 'Resolved' | 'Partially Resolved' | 'Unresolved';
      customerFeedback?: string;
      actor?: string;
    }
  ) =>
    requestJson<{
      complaint: ComplaintRecord;
      activities: ActivityEntry[];
      notes: InternalNote[];
    }>(`/api/complaints/${encodeURIComponent(id)}/resolution-verify`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  generateHandoffReport: (id: string, actor: string) =>
    requestJson<{
      complaint: ComplaintRecord;
      activities: ActivityEntry[];
      notes: InternalNote[];
    }>(`/api/complaints/${encodeURIComponent(id)}/handoff`, {
      method: 'POST',
      body: JSON.stringify({ actor }),
    }),

  updateComplaint: (id: string, payload: UpdateComplaintInput) =>
    requestJson<{
      complaint: ComplaintRecord;
      activities: ActivityEntry[];
      notes: InternalNote[];
    }>(`/api/complaints/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),

  addInternalNote: (id: string, payload: { content: string; author: string }) =>
    requestJson<{
      note: InternalNote;
      notes: InternalNote[];
      activities: ActivityEntry[];
    }>(`/api/complaints/${encodeURIComponent(id)}/notes`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  generateCopilotReply: (payload: {
    ticketId: string;
    mode: 'professional' | 'empathetic' | 'shorter' | 'simplify' | 'translate';
    targetLanguage?: string;
    currentDraft?: string;
  }) =>
    requestJson<{ draft: string }>('/api/copilot/reply', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  explainSimilarity: (ticketId: string, candidateId: string) =>
    requestJson<{ explanation: string }>(
      `/api/complaints/${encodeURIComponent(ticketId)}/similarity`,
      {
        method: 'POST',
        body: JSON.stringify({ candidateId }),
      }
    ),

  getKnowledgeBase: () => requestJson<{ knowledgeBase: KnowledgeDoc[] }>('/api/knowledge'),

  createKnowledgeDoc: (payload: {
    title: string;
    category: KnowledgeCategory;
    content: string;
    tags: string[];
    fileName?: string;
  }) =>
    requestJson<{ doc: KnowledgeDoc; knowledgeBase: KnowledgeDoc[] }>('/api/knowledge', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  updateKnowledgeDoc: (
    id: string,
    payload: {
      title: string;
      category: KnowledgeCategory;
      content: string;
      tags: string[];
    }
  ) =>
    requestJson<{ doc: KnowledgeDoc; knowledgeBase: KnowledgeDoc[] }>(
      `/api/knowledge/${encodeURIComponent(id)}`,
      {
        method: 'PUT',
        body: JSON.stringify(payload),
      }
    ),

  deleteKnowledgeDoc: (id: string) =>
    requestJson<{ knowledgeBase: KnowledgeDoc[] }>(
      `/api/knowledge/${encodeURIComponent(id)}`,
      { method: 'DELETE' }
    ),

  updateAgentAvailability: (
    agentId: string,
    payload: { availability?: AgentAvailability; department?: string }
  ) =>
    requestJson<{ agents: AgentOption[]; settings: WorkspaceSettings }>(
      `/api/team/agents/${encodeURIComponent(agentId)}`,
      {
        method: 'PATCH',
        body: JSON.stringify(payload),
      }
    ),

  createAgent: (payload: {
    name: string;
    department: string;
    role: AgentOption['role'];
    availability: AgentAvailability;
  }) =>
    requestJson<{ agent: AgentOption; agents: AgentOption[]; settings: WorkspaceSettings }>(
      '/api/team/agents',
      {
        method: 'POST',
        body: JSON.stringify(payload),
      }
    ),

  deleteAgent: (agentId: string) =>
    requestJson<{ agents: AgentOption[]; settings: WorkspaceSettings }>(
      `/api/team/agents/${encodeURIComponent(agentId)}`,
      { method: 'DELETE' }
    ),

  getAnalytics: (params: {
    includeDemo: boolean;
    category?: string;
    dateFrom?: string;
    dateTo?: string;
  }) => {
    const qs = new URLSearchParams();
    qs.set('includeDemo', String(params.includeDemo));
    if (params.category) qs.set('category', params.category);
    if (params.dateFrom) qs.set('dateFrom', params.dateFrom);
    if (params.dateTo) qs.set('dateTo', params.dateTo);
    return requestJson<{ analytics: AnalyticsSummary }>(`/api/analytics?${qs.toString()}`);
  },

  markNotificationRead: (id: string) =>
    requestJson<{ notifications: NotificationItem[] }>('/api/notifications/read', {
      method: 'PATCH',
      body: JSON.stringify({ id }),
    }),

  updateSettings: (settings: WorkspaceSettings) =>
    requestJson<{ settings: WorkspaceSettings }>('/api/settings', {
      method: 'PUT',
      body: JSON.stringify(settings),
    }),

  seedDemo: () =>
    requestJson<{
      seededCount: number;
      complaints: ComplaintRecord[];
      activities: ActivityEntry[];
      notes: InternalNote[];
      notifications: NotificationItem[];
    }>('/api/demo/seed', { method: 'POST' }),

  resetDemo: () =>
    requestJson<{
      removedCount: number;
      complaints: ComplaintRecord[];
      activities: ActivityEntry[];
      notes: InternalNote[];
      notifications: NotificationItem[];
    }>('/api/demo/reset', { method: 'POST' }),
};
