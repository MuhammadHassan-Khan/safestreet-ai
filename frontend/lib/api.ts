import type {
  AgentExecution,
  AgentLog,
  AgentsResponse,
  AnalyticsOverview,
  AuditLogOut,
  DashboardData,
  DemoAccount,
  HealthInfo,
  HistoryEvent,
  IncidentDetail,
  IncidentSummary,
  MapFeed,
  NotificationOut,
  Paginated,
  TokenResponse,
  TrendPoint,
  UserOut,
  WorkflowDetail,
  WorkflowListItem,
} from "@/types";

export const API_BASE = (process.env.NEXT_PUBLIC_API_BASE_URL || "http://localhost:8000").replace(/\/$/, "");
export const WS_BASE = (
  process.env.NEXT_PUBLIC_WS_BASE_URL || API_BASE.replace(/^http/, "ws")
).replace(/\/$/, "");

const TOKEN_KEY = "ss_token";
const USER_KEY = "ss_user";

export class ApiError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.name = "ApiError";
    this.status = status;
  }
}

export function getToken(): string | null {
  if (typeof window === "undefined") return null;
  return window.localStorage.getItem(TOKEN_KEY);
}

export function getStoredUser(): UserOut | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(USER_KEY);
    return raw ? (JSON.parse(raw) as UserOut) : null;
  } catch {
    return null;
  }
}

export function storeAuth(token: string, user: UserOut): void {
  window.localStorage.setItem(TOKEN_KEY, token);
  window.localStorage.setItem(USER_KEY, JSON.stringify(user));
}

export function clearStoredAuth(): void {
  window.localStorage.removeItem(TOKEN_KEY);
  window.localStorage.removeItem(USER_KEY);
}

function errorMessage(payload: unknown, fallback: string): string {
  if (!payload || typeof payload !== "object") return fallback;
  const detail = (payload as { detail?: unknown }).detail;
  if (typeof detail === "string") return detail;
  if (Array.isArray(detail)) {
    return detail
      .map((item) => {
        if (typeof item === "string") return item;
        if (item && typeof item === "object") {
          const rec = item as { msg?: string; loc?: (string | number)[] };
          const loc = Array.isArray(rec.loc) ? rec.loc.filter((l) => l !== "body").join(".") : "";
          return loc ? `${loc}: ${rec.msg}` : rec.msg || "Invalid value";
        }
        return String(item);
      })
      .join("; ");
  }
  return fallback;
}

interface RequestOptions {
  method?: string;
  body?: unknown;
  auth?: boolean;
  headers?: Record<string, string>;
}

export async function apiFetch<T>(path: string, options: RequestOptions = {}): Promise<T> {
  const { method = "GET", body, auth = true, headers = {} } = options;
  const finalHeaders: Record<string, string> = { ...headers };
  if (auth) {
    const token = getToken();
    if (token) finalHeaders.Authorization = `Bearer ${token}`;
  }
  let payload: BodyInit | undefined;
  if (body instanceof FormData) {
    payload = body;
  } else if (body !== undefined) {
    finalHeaders["Content-Type"] = "application/json";
    payload = JSON.stringify(body);
  }
  let response: Response;
  try {
    response = await fetch(`${API_BASE}${path}`, { method, headers: finalHeaders, body: payload, cache: "no-store" });
  } catch {
    throw new ApiError("Cannot reach the SafeStreets API. Is the backend running on port 8000?", 0);
  }
  if (!response.ok) {
    let data: unknown = null;
    try {
      data = await response.json();
    } catch {
      /* non-JSON error */
    }
    throw new ApiError(errorMessage(data, `Request failed (HTTP ${response.status})`), response.status);
  }
  if (response.status === 204) return undefined as T;
  return (await response.json()) as T;
}

function qs(params: Record<string, string | number | boolean | null | undefined>): string {
  const search = new URLSearchParams();
  Object.entries(params).forEach(([key, value]) => {
    if (value !== null && value !== undefined && value !== "") search.set(key, String(value));
  });
  const s = search.toString();
  return s ? `?${s}` : "";
}

export const api = {
  // ---- system & auth
  health: () => apiFetch<HealthInfo>("/api/health", { auth: false }),
  login: (email: string, password: string) =>
    apiFetch<TokenResponse>("/api/auth/login", { method: "POST", body: { email, password }, auth: false }),
  register: (name: string, email: string, password: string) =>
    apiFetch<TokenResponse>("/api/auth/register", { method: "POST", body: { name, email, password }, auth: false }),
  me: () => apiFetch<UserOut>("/api/auth/me"),
  demoAccounts: () => apiFetch<{ demo_mode: boolean; accounts: DemoAccount[]; warning: string }>("/api/auth/demo-accounts", { auth: false }),

  // ---- dashboard / map / analytics
  dashboard: () => apiFetch<DashboardData>("/api/dashboard", { auth: false }),
  mapIncidents: (params: Record<string, string | number | boolean | null | undefined> = {}) =>
    apiFetch<MapFeed>(`/api/map/incidents${qs(params)}`, { auth: false }),
  analyticsOverview: () => apiFetch<AnalyticsOverview>("/api/analytics/overview", { auth: false }),
  analyticsTrends: (days = 14) => apiFetch<{ days: number; series: TrendPoint[] }>(`/api/analytics/trends?days=${days}`, { auth: false }),

  // ---- incidents
  incidents: (params: Record<string, string | number | boolean | null | undefined> = {}) =>
    apiFetch<Paginated<IncidentSummary>>(`/api/incidents${qs(params)}`),
  incident: (id: string) => apiFetch<IncidentDetail>(`/api/incidents/${encodeURIComponent(id)}`),
  incidentHistory: (id: string) => apiFetch<{ events: HistoryEvent[] }>(`/api/incidents/${encodeURIComponent(id)}/history`),
  submitIncident: (form: FormData) => apiFetch<IncidentDetail>("/api/incidents", { method: "POST", body: form }),
  updateStatus: (id: string, status: string, reason?: string) =>
    apiFetch<IncidentDetail>(`/api/incidents/${id}/status`, { method: "PATCH", body: { status, reason: reason || null } }),
  verifyIncident: (id: string, status: string, rationale: string) =>
    apiFetch<IncidentDetail>(`/api/incidents/${id}/verify`, { method: "POST", body: { status, rationale } }),
  assignIncident: (id: string, assignee_id: string) =>
    apiFetch<IncidentDetail>(`/api/incidents/${id}/assign`, { method: "POST", body: { assignee_id } }),

  // ---- agents
  agents: () => apiFetch<AgentsResponse>("/api/agents", { auth: false }),
  agentActivity: (params: Record<string, string | number | null | undefined> = {}) =>
    apiFetch<AgentLog[]>(`/api/agents/activity${qs(params)}`, { auth: false }),
  executions: (params: Record<string, string | number | null | undefined> = {}) =>
    apiFetch<AgentExecution[]>(`/api/agents/executions${qs(params)}`, { auth: false }),
  workflows: (params: Record<string, string | number | null | undefined> = {}) =>
    apiFetch<WorkflowListItem[]>(`/api/agents/workflows${qs(params)}`, { auth: false }),
  workflow: (id: string) => apiFetch<WorkflowDetail>(`/api/agents/workflows/${id}`, { auth: false }),

  // ---- notifications
  notifications: (params: Record<string, string | number | null | undefined> = {}) =>
    apiFetch<NotificationOut[]>(`/api/notifications${qs(params)}`),
  createNotification: (body: {
    incident_id?: string | null;
    kind: "internal" | "public_alert";
    channel?: string;
    title: string;
    message: string;
    recipient_role?: string;
  }) => apiFetch<NotificationOut>("/api/notifications", { method: "POST", body }),
  approveNotification: (id: string, reason?: string) =>
    apiFetch<NotificationOut>(`/api/notifications/${id}/approve`, { method: "POST", body: { reason: reason || null } }),
  rejectNotification: (id: string, reason: string) =>
    apiFetch<NotificationOut>(`/api/notifications/${id}/reject`, { method: "POST", body: { reason } }),

  // ---- admin
  auditLogs: (params: Record<string, string | number | null | undefined> = {}) =>
    apiFetch<AuditLogOut[]>(`/api/admin/audit-logs${qs(params)}`),
  users: () => apiFetch<{ id: string; name: string; email: string; role: { name: string } }[]>("/api/admin/users"),
};

/** Evidence images require auth; load as a blob so <img> can display it without exposing the token in a URL. */
export async function fetchEvidenceObjectUrl(incidentId: string): Promise<string> {
  const token = getToken();
  const response = await fetch(`${API_BASE}/api/incidents/${incidentId}/image`, {
    headers: token ? { Authorization: `Bearer ${token}` } : {},
  });
  if (!response.ok) {
    let message = `Could not load evidence (HTTP ${response.status})`;
    if (response.status === 401) message = "Sign in to view evidence images.";
    throw new ApiError(message, response.status);
  }
  return URL.createObjectURL(await response.blob());
}
