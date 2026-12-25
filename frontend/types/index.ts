export type RoleName = "citizen" | "reviewer" | "admin";

export interface RoleOut {
  id: number;
  name: RoleName;
  permissions: string[];
}

export interface UserOut {
  id: string;
  name: string;
  email: string;
  role: RoleOut;
  created_at: string;
}

export interface TokenResponse {
  access_token: string;
  token_type: string;
  user: UserOut;
}

export interface DemoAccount {
  name: string;
  email: string;
  password: string;
  role: RoleName;
}

export interface PublicLocation {
  public_latitude: number;
  public_longitude: number;
  area: string | null;
  zone_name: string | null;
}

export interface IncidentLocation extends PublicLocation {
  latitude?: number;
  longitude?: number;
  is_within_city?: boolean;
}

export interface VerificationOut {
  id: string;
  status: string;
  rationale: string;
  actor: string;
  created_at: string;
}

export interface RiskAssessmentOut {
  id: string;
  level: RiskLevel;
  score: number;
  confidence: number;
  rationale: string[];
  evidence: Record<string, unknown>;
  rule_version: string;
  next_action: string;
  created_at: string;
}

export interface IncidentImageOut {
  id: string;
  mime_type: string;
  size_bytes: number;
  original_name: string | null;
  created_at: string;
}

export type RiskLevel = "low" | "medium" | "high" | "critical";

export interface IncidentSummary {
  id: string;
  tracking_id: string;
  category: string;
  description: string;
  status: string;
  source: string;
  is_synthetic: boolean;
  risk_level: RiskLevel | null;
  risk_score: number | null;
  verification_status: string | null;
  location: PublicLocation | null;
  created_at: string;
  updated_at: string;
  has_image: boolean;
  is_public: boolean;
}

export interface IncidentAdminSummary extends IncidentSummary {
  assigned_to: string | null;
  assigned_to_name: string | null;
  reporter_contact: string | null;
}

export interface IncidentDetail extends IncidentAdminSummary {
  location: IncidentLocation | null;
  images: IncidentImageOut[];
  verifications: VerificationOut[];
  risk_assessment: RiskAssessmentOut | null;
  workflow_id: string | null;
}

export interface Paginated<T> {
  items: T[];
  total: number;
  page: number;
  page_size: number;
  pages: number;
}

export interface AgentStatus {
  id: string;
  name: string;
  role: string;
  tier: string;
  optional: boolean;
  state: "idle" | "running" | "completed" | "failed" | "waiting_approval";
  last_run_at: string | null;
  last_incident_id: string | null;
  last_message: string | null;
  total_runs: number;
  failed_runs: number;
}

export interface AgentsResponse {
  agents: AgentStatus[];
  pending_approvals: number;
  activity_channels: { agents: string; incidents: string };
}

export interface AgentLog {
  id: string;
  execution_id: string | null;
  workflow_id: string | null;
  incident_id: string | null;
  agent_id: string | null;
  event_type: string;
  message: string;
  details: Record<string, unknown>;
  created_at: string;
}

export interface AgentExecution {
  id: string;
  workflow_id: string;
  incident_id: string;
  agent_id: string;
  agent_name: string;
  status: string;
  started_at: string;
  ended_at: string | null;
  duration_ms: number | null;
  error_summary: string | null;
  attempt: number;
  result: Record<string, unknown>;
}

export interface WorkflowSummary {
  workflow_id: string;
  tracking_id: string;
  risk_level: string;
  risk_score: number | null;
  verification_status: string;
  safety_decision: string;
  public_alert_draft_created: boolean;
  failed_agents: string[];
  agent_summaries: Record<string, string>;
  agent_statuses: Record<string, string>;
}

export interface WorkflowListItem {
  id: string;
  incident_id: string;
  correlation_id: string;
  status: string;
  started_at: string;
  finished_at: string | null;
  summary: Partial<WorkflowSummary>;
}

export interface WorkflowDetail extends WorkflowListItem {
  executions: AgentExecution[];
  logs: AgentLog[];
}

export interface NotificationOut {
  id: string;
  incident_id: string | null;
  recipient_role: string;
  channel: string;
  kind: string;
  title: string;
  message: string;
  approval_state: "pending" | "approved" | "rejected" | "not_required";
  delivery_state: string;
  created_by: string;
  approved_by: string | null;
  approved_at: string | null;
  delivered_at: string | null;
  created_at: string;
  details: Record<string, unknown>;
}

export interface AuditLogOut {
  id: string;
  actor_name: string;
  action: string;
  target_type: string;
  target_id: string | null;
  reason: string | null;
  details: Record<string, unknown>;
  created_at: string;
}

export interface Kpis {
  total_reports: number;
  critical_incidents: number;
  resolved_reports: number;
  community_safety_index: number;
  open_reports: number;
  pending_alerts: number;
  synthetic_reports: number;
  real_reports: number;
}

export interface SafetyIndex {
  index: number;
  band: string;
  active_incidents: number;
  penalty: number;
  formula: string;
  validated_model: boolean;
}

export interface DashboardData {
  demo_mode: boolean;
  data_label: string;
  generated_at: string;
  kpis: Kpis;
  safety_index: SafetyIndex;
  category_breakdown: { category: string; label: string; count: number }[];
  status_breakdown: { status: string; label: string; count: number }[];
  risk_breakdown: { level: string; count: number }[];
  trend: { date: string; count: number }[];
  recent_incidents: IncidentSummary[];
}

export interface MapMarker {
  id: string;
  tracking_id: string;
  category: string;
  status: string;
  risk_level: RiskLevel | null;
  risk_score: number | null;
  latitude: number;
  longitude: number;
  area: string | null;
  zone_name: string | null;
  description: string;
  is_synthetic: boolean;
  created_at: string;
  has_image: boolean;
}

export interface MapFeed {
  count: number;
  location_precision: string;
  markers: MapMarker[];
}

export interface AnalyticsOverview {
  total_reports: number;
  synthetic_reports: number;
  real_reports: number;
  community_safety_index: SafetyIndex;
  average_resolution_hours: number | null;
  by_category: { category: string; label: string; count: number }[];
  by_status: { status: string; label: string; count: number }[];
  by_zone: { zone: string; count: number }[];
  by_risk: { level: string; count: number }[];
  by_verification: { status: string; count: number }[];
}

export interface TrendPoint {
  date: string;
  total: number;
  critical: number;
  high: number;
  resolved: number;
}

export interface HistoryEvent {
  timestamp: string;
  kind: string;
  title: string;
  description: string;
}

export interface HealthInfo {
  status: string;
  app: string;
  demo_mode: boolean;
  database: string;
  llm_enabled: boolean;
  version: string;
}

export interface WsEvent {
  event_id: string;
  type: string;
  message: string;
  timestamp: string;
  workflow_id: string | null;
  correlation_id: string | null;
  incident_id: string | null;
  agent_id: string | null;
  execution_id: string | null;
  details: Record<string, unknown>;
}
