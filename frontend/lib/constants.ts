import type { RiskLevel } from "@/types";

export interface CategoryMeta {
  value: string;
  label: string;
  short: string;
  hint: string;
  color: string;
}

export const CATEGORIES: CategoryMeta[] = [
  { value: "road_hazard", label: "Road Hazard", short: "Road", hint: "Potholes, debris, open manholes", color: "#f59e0b" },
  { value: "street_lighting", label: "Street Lighting", short: "Lighting", hint: "Broken or dark street lights", color: "#facc15" },
  { value: "infrastructure", label: "Infrastructure Damage", short: "Infra", hint: "Broken footpaths, wires, fallen trees", color: "#a78bfa" },
  { value: "traffic_violation", label: "Traffic Violation", short: "Traffic", hint: "Wrong-way driving, racing, illegal parking", color: "#fb923c" },
  { value: "public_safety", label: "Public Safety", short: "Safety", hint: "Harassment, suspicious activity, fights", color: "#f472b6" },
  { value: "fire_smoke", label: "Fire / Smoke", short: "Fire", hint: "Fire, smoke, gas leaks", color: "#f87171" },
  { value: "medical_emergency", label: "Medical Emergency", short: "Medical", hint: "Injuries, accidents, collapse", color: "#fb7185" },
  { value: "flooding", label: "Flooding / Waterlogging", short: "Flood", hint: "Standing water, blocked drains", color: "#38bdf8" },
  { value: "other", label: "Other", short: "Other", hint: "Anything else worth reporting", color: "#94a3b8" },
];

export const CATEGORY_MAP: Record<string, CategoryMeta> = Object.fromEntries(CATEGORIES.map((c) => [c.value, c]));

export const STATUSES = [
  "submitted",
  "under_review",
  "needs_info",
  "approved",
  "in_progress",
  "resolved",
  "rejected",
  "closed",
] as const;

export const STATUS_LABELS: Record<string, string> = {
  submitted: "Submitted",
  under_review: "Under Review",
  needs_info: "Needs Info",
  approved: "Approved",
  in_progress: "In Progress",
  resolved: "Resolved",
  rejected: "Rejected",
  closed: "Closed",
};

export const STATUS_COLORS: Record<string, string> = {
  submitted: "#38bdf8",
  under_review: "#fbbf24",
  needs_info: "#facc15",
  approved: "#34d399",
  in_progress: "#60a5fa",
  resolved: "#22c55e",
  rejected: "#fb7185",
  closed: "#94a3b8",
};

/** Mirrors backend STATUS_TRANSITIONS so the UI only offers valid actions. */
export const STATUS_TRANSITIONS: Record<string, string[]> = {
  submitted: ["under_review", "needs_info", "rejected", "closed"],
  under_review: ["approved", "rejected", "needs_info", "in_progress", "closed"],
  needs_info: ["under_review", "rejected", "closed"],
  approved: ["in_progress", "resolved", "closed"],
  in_progress: ["resolved", "closed"],
  resolved: ["closed", "under_review"],
  rejected: ["closed", "under_review"],
  closed: ["under_review"],
};

export const RISK_LEVELS: RiskLevel[] = ["low", "medium", "high", "critical"];

export const RISK_META: Record<string, { label: string; color: string; bg: string; text: string }> = {
  critical: { label: "Critical", color: "#f87171", bg: "bg-red-500/12", text: "text-red-300" },
  high: { label: "High", color: "#fb923c", bg: "bg-orange-500/12", text: "text-orange-300" },
  medium: { label: "Medium", color: "#fbbf24", bg: "bg-amber-500/12", text: "text-amber-300" },
  low: { label: "Low", color: "#34d399", bg: "bg-emerald-500/12", text: "text-emerald-300" },
  unassessed: { label: "Unassessed", color: "#94a3b8", bg: "bg-slate-500/12", text: "text-slate-300" },
};

export const VERIFICATION_LABELS: Record<string, string> = {
  verified: "Verified",
  partially_verified: "Partially verified",
  unverified: "Unverified · claim only",
  needs_human_review: "Needs human review",
};

export const AGENT_STATE_META: Record<string, { label: string; color: string; dot: string }> = {
  idle: { label: "Idle", color: "text-slate-400", dot: "bg-slate-500" },
  running: { label: "Running", color: "text-sky-300", dot: "bg-sky-400 animate-pulse" },
  completed: { label: "Completed", color: "text-emerald-300", dot: "bg-emerald-400" },
  failed: { label: "Failed", color: "text-red-300", dot: "bg-red-400" },
  waiting_approval: { label: "Waiting for Approval", color: "text-amber-300", dot: "bg-amber-400 animate-pulse" },
};

/** Karachi preset locations matching backend demo zones (for manual selection without geocoding). */
export const KARACHI_PLACES = [
  { name: "Saddar", lat: 24.8607, lng: 67.0011 },
  { name: "Clifton", lat: 24.8138, lng: 67.03 },
  { name: "DHA", lat: 24.8, lng: 67.06 },
  { name: "Gulshan-e-Iqbal", lat: 24.92, lng: 67.0822 },
  { name: "North Nazimabad", lat: 24.935, lng: 67.035 },
  { name: "Nazimabad", lat: 24.91, lng: 67.03 },
  { name: "Korangi", lat: 24.83, lng: 67.14 },
  { name: "Landhi", lat: 24.85, lng: 67.18 },
  { name: "Malir", lat: 24.89, lng: 67.2 },
  { name: "Lyari", lat: 24.87, lng: 66.99 },
  { name: "Gulistan-e-Johar", lat: 24.92, lng: 67.13 },
  { name: "Orangi", lat: 24.95, lng: 66.98 },
  { name: "Baldia", lat: 24.91, lng: 66.97 },
  { name: "University Road", lat: 24.94, lng: 67.12 },
  { name: "Keamari", lat: 24.84, lng: 66.99 },
];

export const KARACHI_CENTER: [number, number] = [24.89, 67.06];
export const MAX_UPLOAD_BYTES = 5 * 1024 * 1024;
