"use client";

import {
  Activity,
  AlertTriangle,
  ArrowRight,
  BellRing,
  CheckCircle2,
  ClipboardList,
  History,
  Inbox,
  Lock,
  RefreshCw,
  ShieldCheck,
  UserCheck,
  Users,
} from "lucide-react";
import Link from "next/link";
import { useMemo, useState } from "react";

import { AppShell } from "@/components/AppShell";
import { CategoryGlyph } from "@/components/CategoryIcon";
import { Badge, Button, EmptyState, ErrorState, Panel, PanelHeader, RiskBadge, Skeleton, StatusBadge } from "@/components/ui";
import { api } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { RISK_META } from "@/lib/constants";
import { cn, formatDateTime, humanizeAction, relativeTime, truncate } from "@/lib/format";
import { useApi, useWs } from "@/lib/hooks";
import type { IncidentAdminSummary, NotificationOut } from "@/types";

const RISK_ORDER: Record<string, number> = { critical: 0, high: 1, medium: 2, low: 3 };

function quickActionFor(status: string): { target: string; label: string } | null {
  if (status === "submitted" || status === "needs_info") return { target: "under_review", label: "Move to review" };
  if (status === "under_review") return { target: "approved", label: "Approve" };
  if (status === "approved") return { target: "in_progress", label: "Start work" };
  if (status === "in_progress") return { target: "resolved", label: "Mark resolved" };
  return null;
}

function actionColor(action: string): string {
  if (action.startsWith("alert.approved") || action === "incident.verified") return "#34d399";
  if (action.startsWith("alert.rejected") || action.includes("rejected")) return "#fb7185";
  if (action.startsWith("alert.")) return "#fbbf24";
  if (action === "incident.created") return "#38bdf8";
  if (action === "incident.status_changed") return "#a78bfa";
  if (action.startsWith("auth.")) return "#94a3b8";
  return "#38bdf8";
}

export default function AdminPage() {
  const { user, ready, isStaff, isAdmin } = useAuth();
  const enabled = ready && isStaff;

  const incidents = useApi(() => api.incidents({ page_size: 100 }), [user?.id ?? "anon", ready], enabled);
  const alerts = useApi(() => api.notifications({ kind: "public_alert", limit: 150 }), [user?.id ?? "anon", ready], enabled);
  const audit = useApi(() => api.auditLogs({ limit: 150 }), [user?.id ?? "anon", ready], enabled);
  const users = useApi(() => api.users(), [], ready && isAdmin);

  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [actionFilter, setActionFilter] = useState("");
  const [roleFilter, setRoleFilter] = useState("");

  const refreshAll = () => {
    incidents.reload();
    alerts.reload();
    audit.reload();
    if (isAdmin) users.reload();
  };

  useWs("incidents", (event) => {
    if (enabled && event.type.startsWith("incident.")) {
      incidents.reload();
    }
  }, enabled);
  useWs("agents", (event) => {
    if (enabled && event.type === "workflow.completed") {
      incidents.reload();
      alerts.reload();
    }
  }, enabled);

  const allIncidents = (incidents.data?.items ?? []) as IncidentAdminSummary[];

  const { queue, stats } = useMemo(() => {
    const activeStatuses = new Set(["submitted", "under_review", "needs_info"]);
    const queueItems = allIncidents
      .filter((i) => activeStatuses.has(i.status) || (["critical", "high"].includes(i.risk_level ?? "") && !["resolved", "closed", "rejected"].includes(i.status)))
      .sort((a, b) => {
        const r = (RISK_ORDER[a.risk_level ?? ""] ?? 9) - (RISK_ORDER[b.risk_level ?? ""] ?? 9);
        if (r !== 0) return r;
        return new Date(b.created_at).getTime() - new Date(a.created_at).getTime();
      });
    return {
      queue: queueItems,
      stats: {
        total: incidents.data?.total ?? 0,
        underReview: allIncidents.filter((i) => i.status === "under_review").length,
        needsInfo: allIncidents.filter((i) => i.status === "needs_info").length,
        highActive: allIncidents.filter((i) => ["critical", "high"].includes(i.risk_level ?? "") && !["resolved", "closed", "rejected"].includes(i.status)).length,
        unassigned: queueItems.filter((i) => !i.assigned_to).length,
      },
    };
  }, [allIncidents, incidents.data?.total]);

  const publicAlerts = (alerts.data ?? []) as NotificationOut[];
  const pendingAlerts = publicAlerts.filter((a) => a.approval_state === "pending");

  const auditLogs = audit.data ?? [];
  const actionOptions = useMemo(() => Array.from(new Set(auditLogs.map((l) => l.action))).sort(), [auditLogs]);
  const filteredLogs = actionFilter ? auditLogs.filter((l) => l.action === actionFilter) : auditLogs;
  const staffUsers = (users.data ?? []).filter((u) => !roleFilter || u.role?.name === roleFilter);

  const changeStatus = async (incident: IncidentAdminSummary, target: string) => {
    setBusy(`status-${incident.id}`);
    setError(null);
    setSuccess(null);
    try {
      await api.updateStatus(incident.id, target);
      setSuccess(`${incident.tracking_id} moved to “${target.replace(/_/g, " ")}”. Change recorded in the audit log.`);
      refreshAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Status change failed");
    } finally {
      setBusy(null);
    }
  };

  const approveAlert = async (alert: NotificationOut) => {
    setBusy(`alert-${alert.id}`);
    setError(null);
    setSuccess(null);
    try {
      await api.approveNotification(alert.id);
      setSuccess(`Public alert “${alert.title}” approved and delivered in-app.`);
      refreshAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Alert approval failed");
      refreshAll();
    } finally {
      setBusy(null);
    }
  };

  /* ------------------------------------------------------------------ gates */
  if (!ready) {
    return (
      <AppShell>
        <Skeleton className="h-10 w-64" />
        <Skeleton className="mt-4 h-96 w-full" />
      </AppShell>
    );
  }

  if (!user || !isStaff) {
    return (
      <AppShell>
        <div className="mb-6">
          <p className="mb-1 text-[11px] font-semibold uppercase tracking-[0.18em] text-sky-300/80">Restricted workspace</p>
          <h1 className="font-display text-2xl font-semibold tracking-tight text-white sm:text-[28px]">Admin Review</h1>
        </div>
        <Panel className="mx-auto max-w-xl">
          <EmptyState
            icon={<Lock className="h-5 w-5" />}
            title={user ? "Reviewer or administrator access required" : "Sign in as staff to continue"}
            message={
              user
                ? `You are signed in as ${user.name} (${user.role.name}). The review workspace, audit trail and alert approvals are restricted to reviewers and administrators.`
                : "The review workspace lets authorised staff triage reports, approve public alert drafts, inspect the audit trail and manage users. Sign in with a reviewer or administrator account."
            }
            action={
              user ? (
                <Link href="/incidents">
                  <Button size="sm" variant="secondary">
                    Browse public incidents
                  </Button>
                </Link>
              ) : (
                <Link href="/login?next=/admin">
                  <Button size="sm">Sign in</Button>
                </Link>
              )
            }
          />
          <p className="px-5 pb-6 text-center text-[11px] leading-relaxed text-slate-500">
            Demo Mode provides one-click reviewer and administrator accounts on the sign-in page.
          </p>
        </Panel>
      </AppShell>
    );
  }

  return (
    <AppShell>
      <div className="mb-6 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="mb-1 text-[11px] font-semibold uppercase tracking-[0.18em] text-sky-300/80">Human oversight</p>
          <h1 className="font-display text-2xl font-semibold tracking-tight text-white sm:text-[28px]">Admin Review</h1>
          <p className="mt-1.5 max-w-2xl text-sm leading-relaxed text-slate-400">
            Signed in as <span className="font-medium text-slate-200">{user.name}</span> ({user.role.name}). Triage the review queue, approve or reject public alert drafts, and audit every decision.
          </p>
        </div>
        <Button variant="secondary" size="sm" onClick={refreshAll}>
          <RefreshCw className="h-3.5 w-3.5" /> Refresh
        </Button>
      </div>

      {error && (
        <div className="mb-4 flex items-start gap-2 rounded-2xl border border-red-400/25 bg-red-400/10 px-4 py-3 text-xs text-red-200" role="alert">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" /> <span>{error}</span>
        </div>
      )}
      {success && (
        <div className="mb-4 flex items-start gap-2 rounded-2xl border border-emerald-400/25 bg-emerald-400/10 px-4 py-3 text-xs text-emerald-200" role="status">
          <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" /> <span>{success}</span>
        </div>
      )}

      {/* Stats */}
      <div className="mb-5 grid grid-cols-2 gap-4 lg:grid-cols-5">
        {[
          { label: "Pending alert drafts", value: pendingAlerts.length, tint: "text-amber-300", icon: BellRing },
          { label: "In review queue", value: queue.length, tint: "text-sky-300", icon: ClipboardList },
          { label: "High / critical active", value: stats.highActive, tint: "text-red-300", icon: AlertTriangle },
          { label: "Unassigned in queue", value: stats.unassigned, tint: "text-violet-300", icon: UserCheck },
          { label: "Total reports", value: stats.total, tint: "text-emerald-300", icon: Inbox },
        ].map((s) => {
          const Icon = s.icon;
          return (
            <Panel key={s.label} className="p-4">
              <div className="flex items-center justify-between gap-2">
                <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">{s.label}</p>
                <Icon className={cn("h-4 w-4 shrink-0", s.tint)} />
              </div>
              <p className={cn("mt-2 font-display text-[30px] font-semibold leading-none", s.tint)}>{incidents.loading && !incidents.data ? "…" : s.value}</p>
            </Panel>
          );
        })}
      </div>

      <div className="grid grid-cols-1 gap-5 xl:grid-cols-12">
        {/* Review queue */}
        <Panel className="xl:col-span-8">
          <PanelHeader
            title="Human review queue"
            subtitle="Reports in submitted / under review / needs info, plus any active high or critical risk report. Highest risk first."
            icon={<ClipboardList className="h-4 w-4" />}
            action={<Badge color="#38bdf8">{queue.length} report{queue.length === 1 ? "" : "s"}</Badge>}
          />
          <div className="px-5 pb-5">
            {incidents.error && !incidents.data ? (
              <ErrorState message={incidents.error} onRetry={incidents.reload} />
            ) : incidents.loading && !incidents.data ? (
              <div className="space-y-2.5">
                {[0, 1, 2, 3].map((i) => (
                  <Skeleton key={i} className="h-24" />
                ))}
              </div>
            ) : queue.length === 0 ? (
              <EmptyState icon={<CheckCircle2 className="h-5 w-5" />} title="Review queue is clear" message="No reports are waiting for human triage right now." />
            ) : (
              <div className="space-y-2.5">
                {queue.map((incident) => {
                  const action = quickActionFor(incident.status);
                  return (
                    <div key={incident.id} className="rounded-2xl border border-white/[0.07] bg-white/[0.02] p-3.5 transition hover:border-sky-400/20">
                      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                        <Link href={`/incidents/${incident.id}`} className="flex min-w-0 flex-1 items-start gap-3">
                          <CategoryGlyph category={incident.category} size="md" />
                          <div className="min-w-0">
                            <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                              <span className="text-[13px] font-medium text-slate-100">{incident.category.replace(/_/g, " ")}</span>
                              <span className="font-mono text-[10px] text-sky-300">{incident.tracking_id}</span>
                              {incident.is_synthetic && <Badge color="#fbbf24" className="!py-0 !text-[9px] uppercase">Demo data</Badge>}
                            </div>
                            <p className="mt-1 text-xs leading-relaxed text-slate-400">{truncate(incident.description, 150)}</p>
                            <div className="mt-2 flex flex-wrap items-center gap-1.5">
                              <StatusBadge status={incident.status} />
                              <RiskBadge level={incident.risk_level} />
                              <span className="text-[10px] text-slate-500">
                                {incident.location?.zone_name || incident.location?.area || "Karachi"} · {relativeTime(incident.created_at)} ·{" "}
                                {incident.assigned_to_name ? `assigned to ${incident.assigned_to_name}` : "unassigned"}
                              </span>
                            </div>
                          </div>
                        </Link>
                        <div className="flex shrink-0 flex-wrap items-center gap-2 sm:flex-col sm:items-stretch">
                          {action && (
                            <Button
                              size="sm"
                              variant={action.target === "approved" ? "success" : action.target === "resolved" ? "success" : "primary"}
                              onClick={() => changeStatus(incident, action.target)}
                              loading={busy === `status-${incident.id}`}
                            >
                              {action.label}
                            </Button>
                          )}
                          <Link href={`/incidents/${incident.id}`}>
                            <Button size="sm" variant="secondary" className="w-full">
                              Open <ArrowRight className="h-3.5 w-3.5" />
                            </Button>
                          </Link>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
            <p className="mt-3 text-[11px] leading-relaxed text-slate-500">
              Rejections, “needs info” decisions, verification and assignment are done on the incident page so a reason and rationale are always captured. Every action is written to the audit log below.
            </p>
          </div>
        </Panel>

        {/* Pending alerts */}
        <Panel className="xl:col-span-4">
          <PanelHeader
            title="Pending public alerts"
            subtitle="Drafts produced by the agent workflow — nobody sees them until approved"
            icon={<BellRing className="h-4 w-4" />}
            action={
              <Link href="/alerts" className="text-[11px] font-medium text-sky-300 hover:text-sky-200">
                Open alerts →
              </Link>
            }
          />
          <div className="px-5 pb-5">
            {alerts.error && !alerts.data ? (
              <ErrorState message={alerts.error} onRetry={alerts.reload} className="!py-6" />
            ) : alerts.loading && !alerts.data ? (
              <div className="space-y-2.5">
                <Skeleton className="h-28" />
                <Skeleton className="h-28" />
              </div>
            ) : pendingAlerts.length === 0 ? (
              <EmptyState icon={<ShieldCheck className="h-5 w-5" />} title="No drafts waiting" message="When a high-risk report triggers a public-alert draft that passes safety checks, it will appear here for a human decision." className="!py-8" />
            ) : (
              <div className="space-y-2.5">
                {pendingAlerts.map((alert) => (
                  <div key={alert.id} className="rounded-2xl border border-amber-400/25 bg-amber-400/[0.04] p-3.5">
                    <div className="flex items-center justify-between gap-2">
                      <Badge color="#fbbf24" dot>
                        Pending approval
                      </Badge>
                      <span className="text-[10px] text-slate-500">{relativeTime(alert.created_at)}</span>
                    </div>
                    <p className="mt-2 text-[13px] font-medium leading-snug text-slate-100">{alert.title}</p>
                    <p className="mt-1 line-clamp-3 text-[11px] leading-relaxed text-slate-400">{alert.message}</p>
                    <div className="mt-3 flex flex-wrap items-center gap-2">
                      <Button size="sm" variant="success" onClick={() => approveAlert(alert)} loading={busy === `alert-${alert.id}`}>
                        <CheckCircle2 className="h-3.5 w-3.5" /> Approve
                      </Button>
                      <Link href={`/incidents/${alert.incident_id ?? ""}`}>
                        <Button size="sm" variant="secondary" disabled={!alert.incident_id}>
                          View report
                        </Button>
                      </Link>
                      <Link href="/alerts" className="text-[11px] font-medium text-slate-400 hover:text-sky-300">
                        Reject with reason →
                      </Link>
                    </div>
                  </div>
                ))}
                <p className="text-[10px] leading-relaxed text-slate-500">
                  Approval publishes the alert in-app immediately and records who approved it. Rejections require a written reason on the Alerts page.
                </p>
              </div>
            )}
          </div>
        </Panel>

        {/* Audit log */}
        <Panel className="xl:col-span-7">
          <PanelHeader
            title="Audit trail"
            subtitle="Append-only record of moderation, verification, alert decisions, auth events and agent runs"
            icon={<History className="h-4 w-4" />}
            action={
              <select value={actionFilter} onChange={(e) => setActionFilter(e.target.value)} className="input-base !w-auto !py-1.5 text-[11px]" aria-label="Filter audit actions">
                <option value="">All actions ({auditLogs.length})</option>
                {actionOptions.map((a) => (
                  <option key={a} value={a}>
                    {a}
                  </option>
                ))}
              </select>
            }
          />
          <div className="px-5 pb-5">
            {audit.error && !audit.data ? (
              <ErrorState message={audit.error} onRetry={audit.reload} />
            ) : audit.loading && !audit.data ? (
              <div className="space-y-2">
                {[0, 1, 2, 3, 4, 5].map((i) => (
                  <Skeleton key={i} className="h-10" />
                ))}
              </div>
            ) : filteredLogs.length === 0 ? (
              <EmptyState icon={<History className="h-5 w-5" />} title="No audit entries match" message="Try a different action filter." className="!py-8" />
            ) : (
              <div className="max-h-[520px] overflow-y-auto rounded-xl border border-white/[0.06]">
                <table className="w-full text-left text-xs">
                  <thead className="sticky top-0 z-10 bg-[#0a1120]">
                    <tr className="border-b border-white/[0.06] text-[10px] font-semibold uppercase tracking-wider text-slate-500">
                      <th className="px-3.5 py-2.5 font-semibold">When</th>
                      <th className="px-3 py-2.5 font-semibold">Actor</th>
                      <th className="px-3 py-2.5 font-semibold">Action</th>
                      <th className="px-3 py-2.5 font-semibold">Target / reason</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-white/[0.045]">
                    {filteredLogs.map((log) => (
                      <tr key={log.id} className="align-top hover:bg-white/[0.025]">
                        <td className="whitespace-nowrap px-3.5 py-2.5 text-[11px] text-slate-400">
                          <span className="block">{relativeTime(log.created_at)}</span>
                          <span className="block text-[10px] text-slate-600">{formatDateTime(log.created_at)}</span>
                        </td>
                        <td className="max-w-[140px] truncate px-3 py-2.5 text-[11px] text-slate-300" title={log.actor_name}>
                          {log.actor_name}
                        </td>
                        <td className="px-3 py-2.5">
                          <span className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-full border px-2 py-0.5 text-[10px] font-medium" style={{ color: actionColor(log.action), borderColor: `${actionColor(log.action)}33`, backgroundColor: `${actionColor(log.action)}14` }}>
                            {humanizeAction(log.action)}
                          </span>
                        </td>
                        <td className="max-w-[260px] px-3 py-2.5 text-[11px] leading-relaxed text-slate-400">
                          {log.reason && <span className="block text-slate-300">“{truncate(log.reason, 110)}”</span>}
                          {log.target_type === "incident" && log.target_id ? (
                            <Link href={`/incidents/${log.target_id}`} className="font-mono text-[10px] text-sky-300 hover:text-sky-200">
                              incident {log.target_id.slice(0, 8)}…
                            </Link>
                          ) : log.target_id ? (
                            <span className="font-mono text-[10px] text-slate-500">
                              {log.target_type} {log.target_id.slice(0, 8)}…
                            </span>
                          ) : null}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
            <p className="mt-2.5 text-[10px] leading-relaxed text-slate-500">Showing the {filteredLogs.length} most recent matching entries (API limit 150). Audit entries are written by the backend on every sensitive action and are not editable from the UI.</p>
          </div>
        </Panel>

        {/* Users */}
        <Panel className="xl:col-span-5">
          <PanelHeader
            title="Users & roles"
            subtitle={isAdmin ? "Accounts registered in this deployment" : "Visible to reviewers and administrators"}
            icon={<Users className="h-4 w-4" />}
            action={
              <select value={roleFilter} onChange={(e) => setRoleFilter(e.target.value)} className="input-base !w-auto !py-1.5 text-[11px]" aria-label="Filter users by role">
                <option value="">All roles</option>
                <option value="admin">Admin</option>
                <option value="reviewer">Reviewer</option>
                <option value="citizen">Citizen</option>
              </select>
            }
          />
          <div className="px-5 pb-5">
            {users.error && !users.data ? (
              <ErrorState message={users.error} onRetry={users.reload} />
            ) : users.loading && !users.data ? (
              <div className="space-y-2">
                {[0, 1, 2, 3].map((i) => (
                  <Skeleton key={i} className="h-12" />
                ))}
              </div>
            ) : staffUsers.length === 0 ? (
              <EmptyState icon={<Users className="h-5 w-5" />} title="No users match this role filter" className="!py-8" />
            ) : (
              <div className="space-y-2">
                {staffUsers.map((u) => {
                  const roleColors: Record<string, string> = { admin: "#f87171", reviewer: "#38bdf8", citizen: "#34d399" };
                  return (
                    <div key={u.id} className="flex items-center justify-between gap-3 rounded-xl border border-white/[0.06] bg-white/[0.02] px-3.5 py-2.5">
                      <div className="flex min-w-0 items-center gap-3">
                        <span className="grid h-8 w-8 shrink-0 place-items-center rounded-lg bg-blue-600 text-[11px] font-semibold text-white">
                          {u.name.split(" ").filter(Boolean).slice(0, 2).map((p) => p[0]?.toUpperCase()).join("")}
                        </span>
                        <div className="min-w-0">
                          <p className="truncate text-[13px] font-medium text-slate-100">{u.name}</p>
                          <p className="truncate text-[11px] text-slate-500">{u.email}</p>
                        </div>
                      </div>
                      <Badge color={roleColors[u.role?.name] ?? "#94a3b8"} dot className="capitalize">
                        {u.role?.name ?? "unknown"}
                      </Badge>
                    </div>
                  );
                })}
              </div>
            )}
            <p className="mt-3 flex items-start gap-1.5 text-[10px] leading-relaxed text-slate-500">
              <Activity className="mt-0.5 h-3 w-3 shrink-0" />
              New self-registered accounts always receive the citizen role. Role changes are provisioned in the database seed, not from the UI.
            </p>
          </div>
        </Panel>
      </div>
    </AppShell>
  );
}
