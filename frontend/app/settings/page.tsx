"use client";

import {
  Activity,
  AlertTriangle,
  CheckCircle2,
  Cpu,
  Database,
  Eye,
  EyeOff,
  FlaskConical,
  Globe,
  Info,
  KeyRound,
  Lock,
  LogIn,
  LogOut,
  RefreshCw,
  Server,
  ShieldCheck,
  User as UserIcon,
  Wifi,
} from "lucide-react";
import Link from "next/link";
import { useEffect, useState } from "react";

import { AppShell } from "@/components/AppShell";
import { Badge, Button, ErrorState, Panel, PanelHeader, Skeleton } from "@/components/ui";
import { API_BASE, WS_BASE, api } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { formatDateTime, initials } from "@/lib/format";
import { useApi, useWs } from "@/lib/hooks";
import type { DemoAccount, HealthInfo } from "@/types";

const ROLE_COLORS: Record<string, string> = { admin: "#f87171", reviewer: "#38bdf8", citizen: "#34d399" };

function PolicyRow({ icon, title, children }: { icon: React.ReactNode; title: string; children: React.ReactNode }) {
  return (
    <div className="flex gap-3 rounded-xl border border-white/[0.06] bg-white/[0.02] p-3.5">
      <span className="mt-0.5 grid h-8 w-8 shrink-0 place-items-center rounded-lg border border-sky-400/15 bg-sky-400/10 text-sky-300">{icon}</span>
      <div>
        <p className="text-[13px] font-medium text-slate-100">{title}</p>
        <p className="mt-1 text-xs leading-relaxed text-slate-400">{children}</p>
      </div>
    </div>
  );
}

export default function SettingsPage() {
  const { user, ready, logout, isStaff } = useAuth();
  const health = useApi(() => api.health(), []);
  const demo = useApi(() => api.demoAccounts(), []);
  const wsStatus = useWs("agents", undefined, ready);
  const [showPasswords, setShowPasswords] = useState(false);
  const [stored, setStored] = useState<HealthInfo | null>(null);
  const [testing, setTesting] = useState(false);
  const [testError, setTestError] = useState<string | null>(null);

  useEffect(() => {
    if (health.data) setStored(health.data);
  }, [health.data]);

  const testConnection = async () => {
    setTesting(true);
    setTestError(null);
    try {
      const fresh = await api.health();
      setStored(fresh);
      health.setData(fresh);
    } catch (err) {
      setTestError(err instanceof Error ? err.message : "Connection test failed");
    } finally {
      setTesting(false);
    }
  };

  const infos: { label: string; value: React.ReactNode; icon: typeof Server; ok?: boolean }[] = stored
    ? [
        { label: "Backend status", value: <span className="capitalize text-emerald-300">{stored.status}</span>, icon: Activity, ok: stored.status === "ok" },
        { label: "Demo Mode", value: stored.demo_mode ? "Enabled · synthetic demo data seeded" : "Disabled · live data only", icon: FlaskConical, ok: !stored.demo_mode },
        { label: "Database", value: <span className="font-mono">{stored.database}</span>, icon: Database, ok: true },
        { label: "LLM provider", value: stored.llm_enabled ? "Configured (OpenAI-compatible, optional)" : "Not configured · deterministic rules mode", icon: Cpu, ok: true },
        { label: "Application version", value: <span className="font-mono">{stored.version}</span>, icon: Server, ok: true },
      ]
    : [];

  return (
    <AppShell>
      <div className="mb-6">
        <p className="mb-1 text-[11px] font-semibold uppercase tracking-[0.18em] text-sky-300/80">Workspace configuration</p>
        <h1 className="font-display text-2xl font-semibold tracking-tight text-white sm:text-[28px]">Settings</h1>
        <p className="mt-1.5 max-w-2xl text-sm leading-relaxed text-slate-400">
          Account details, backend connection status, Demo Mode accounts and the safety &amp; privacy policies that govern this deployment.
        </p>
      </div>

      <div className="grid grid-cols-1 gap-5 xl:grid-cols-12">
        {/* Account */}
        <Panel className="xl:col-span-5">
          <PanelHeader title="Your account" subtitle="Authentication is token-based (JWT bearer); the token is kept in this browser only" icon={<UserIcon className="h-4 w-4" />} />
          <div className="px-5 pb-5">
            {!ready ? (
              <Skeleton className="h-32" />
            ) : user ? (
              <>
                <div className="flex items-center gap-3.5 rounded-2xl border border-white/[0.07] bg-white/[0.02] p-4">
                  <span className="grid h-12 w-12 shrink-0 place-items-center rounded-xl bg-blue-600 font-display text-base font-semibold text-white">
                    {initials(user.name)}
                  </span>
                  <div className="min-w-0">
                    <p className="truncate font-display text-lg font-semibold text-white">{user.name}</p>
                    <p className="truncate text-xs text-slate-400">{user.email}</p>
                    <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                      <Badge color={ROLE_COLORS[user.role.name] ?? "#94a3b8"} dot className="capitalize">
                        {user.role.name}
                      </Badge>
                      <span className="text-[10px] text-slate-500">member since {formatDateTime(user.created_at)}</span>
                    </div>
                  </div>
                </div>
                <div className="mt-4">
                  <p className="mb-2 text-[10px] font-semibold uppercase tracking-wider text-slate-500">Permissions granted to this role</p>
                  <div className="flex flex-wrap gap-1.5">
                    {(user.role.permissions ?? []).map((p) => (
                      <span key={p} className="rounded-lg border border-white/[0.07] bg-black/20 px-2 py-1 font-mono text-[10px] text-slate-300">
                        {p}
                      </span>
                    ))}
                  </div>
                </div>
                <div className="mt-4 flex flex-wrap items-center gap-2">
                  <Button variant="secondary" size="sm" onClick={logout}>
                    <LogOut className="h-3.5 w-3.5" /> Sign out
                  </Button>
                  {isStaff && (
                    <Link href="/admin">
                      <Button variant="ghost" size="sm">
                        <ShieldCheck className="h-3.5 w-3.5" /> Open review workspace
                      </Button>
                    </Link>
                  )}
                </div>
              </>
            ) : (
              <div className="rounded-2xl border border-white/[0.07] bg-white/[0.02] p-4">
                <p className="flex items-center gap-2 text-sm font-medium text-slate-100">
                  <Lock className="h-4 w-4 text-slate-400" /> You are browsing anonymously
                </p>
                <p className="mt-1.5 text-xs leading-relaxed text-slate-400">
                  Public dashboards, the map, incident details and live agent activity are readable without an account. Sign in to submit reports linked to your profile, review incidents as staff, approve alerts or view the audit trail.
                </p>
                <Link href="/login?next=/settings" className="mt-3 inline-block">
                  <Button size="sm">
                    <LogIn className="h-3.5 w-3.5" /> Sign in
                  </Button>
                </Link>
              </div>
            )}
            <p className="mt-3 flex items-start gap-1.5 text-[10px] leading-relaxed text-slate-500">
              <KeyRound className="mt-0.5 h-3 w-3 shrink-0" /> Tokens expire automatically. Signing out clears the token and cached user from this browser. Never use Demo Mode credentials in a production deployment.
            </p>
          </div>
        </Panel>

        {/* System status */}
        <Panel className="xl:col-span-7">
          <PanelHeader
            title="System & connection"
            subtitle="Live status of the backend API and realtime channel"
            icon={<Server className="h-4 w-4" />}
            action={
              <Button variant="secondary" size="sm" onClick={testConnection} loading={testing}>
                {!testing && <RefreshCw className="h-3.5 w-3.5" />} Test connection
              </Button>
            }
          />
          <div className="px-5 pb-5">
            {health.error && !health.data && !stored ? (
              <ErrorState message={health.error} onRetry={health.reload} />
            ) : !stored ? (
              <div className="space-y-2">
                {[0, 1, 2, 3, 4].map((i) => (
                  <Skeleton key={i} className="h-10" />
                ))}
              </div>
            ) : (
              <div className="divide-y divide-white/[0.05] rounded-2xl border border-white/[0.07] bg-white/[0.02]">
                {infos.map((row) => {
                  const Icon = row.icon;
                  return (
                    <div key={row.label} className="flex items-center justify-between gap-3 px-3.5 py-2.5">
                      <span className="flex items-center gap-2.5 text-xs text-slate-400">
                        <Icon className="h-3.5 w-3.5 text-slate-500" /> {row.label}
                      </span>
                      <span className="text-right text-xs font-medium text-slate-200">{row.value}</span>
                    </div>
                  );
                })}
              </div>
            )}
            {testError && (
              <p className="mt-3 rounded-xl border border-red-400/25 bg-red-400/10 px-3 py-2 text-xs text-red-200" role="alert">
                {testError}
              </p>
            )}

            <div className="mt-4 grid grid-cols-1 gap-2.5 sm:grid-cols-2">
              <div className="rounded-xl border border-white/[0.06] bg-white/[0.02] px-3.5 py-3">
                <p className="flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-wider text-slate-500">
                  <Globe className="h-3.5 w-3.5" /> REST API base URL
                </p>
                <p className="mt-1 break-all font-mono text-[11px] text-slate-300">{API_BASE}</p>
              </div>
              <div className="rounded-xl border border-white/[0.06] bg-white/[0.02] px-3.5 py-3">
                <p className="flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-wider text-slate-500">
                  <Wifi className="h-3.5 w-3.5" /> WebSocket base URL
                </p>
                <p className="mt-1 break-all font-mono text-[11px] text-slate-300">{WS_BASE}</p>
                <p className="mt-1.5 inline-flex items-center gap-1.5 text-[10px] text-slate-500">
                  <span className={`h-1.5 w-1.5 rounded-full ${wsStatus === "connected" ? "bg-emerald-400" : wsStatus === "connecting" ? "bg-amber-400" : "bg-slate-500"}`} />
                  /ws/agents: {wsStatus === "connected" ? "connected" : wsStatus}
                </p>
              </div>
            </div>
            <p className="mt-3 text-[10px] leading-relaxed text-slate-500">
              These URLs come from <span className="font-mono">NEXT_PUBLIC_API_BASE_URL</span> and <span className="font-mono">NEXT_PUBLIC_WS_BASE_URL</span> at build time. Provider API keys are configured on the backend only (<span className="font-mono">backend/.env</span>) and are never exposed to the browser.
            </p>
          </div>
        </Panel>

        {/* Demo accounts */}
        <Panel className="xl:col-span-7">
          <PanelHeader
            title="Demo Mode accounts"
            subtitle="Seeded test accounts for exploring the prototype — publicly known passwords"
            icon={<FlaskConical className="h-4 w-4" />}
            action={
              demo.data?.accounts?.length ? (
                <Button variant="ghost" size="sm" onClick={() => setShowPasswords((s) => !s)}>
                  {showPasswords ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />} {showPasswords ? "Hide passwords" : "Show passwords"}
                </Button>
              ) : undefined
            }
          />
          <div className="px-5 pb-5">
            {demo.loading && !demo.data ? (
              <Skeleton className="h-40" />
            ) : demoUnavailable(demo.error) || !demo.data ? (
              <div className="rounded-2xl border border-white/[0.07] bg-white/[0.02] px-4 py-4 text-xs leading-relaxed text-slate-400">
                <p className="flex items-center gap-2 font-medium text-slate-200">
                  <Info className="h-4 w-4 text-slate-400" /> Demo Mode is disabled on this deployment
                </p>
                <p className="mt-1.5">Demo accounts are not exposed (the endpoint returns 404 when Demo Mode is off). Sign in with a real account provisioned in the database.</p>
              </div>
            ) : (
              <>
                <div className="mb-3 flex items-start gap-2.5 rounded-xl border border-amber-400/20 bg-amber-400/[0.05] px-3.5 py-2.5 text-[11px] leading-relaxed text-amber-100/85">
                  <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-300" />
                  <span>{demo.data.warning}</span>
                </div>
                <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
                  {(demo.data.accounts as DemoAccount[]).map((account) => (
                    <div key={account.email} className="rounded-2xl border border-white/[0.07] bg-white/[0.02] p-3.5">
                      <div className="flex items-center justify-between gap-2">
                        <Badge color={ROLE_COLORS[account.role] ?? "#94a3b8"} dot className="capitalize">
                          {account.role}
                        </Badge>
                        <span className="truncate text-[11px] text-slate-400">{account.name}</span>
                      </div>
                      <p className="mt-2.5 break-all font-mono text-[11px] text-slate-200">{account.email}</p>
                      <p className="mt-1 break-all font-mono text-[11px] text-slate-400">
                        {showPasswords ? account.password : "•".repeat(account.password.length)}
                      </p>
                    </div>
                  ))}
                </div>
                <p className="mt-3 text-[10px] leading-relaxed text-slate-500">
                  These accounts exist only so judges and teammates can explore every role quickly. In Demo Mode the API also seeds 16 synthetic incidents (labelled “Demo data”) and runs the real agent workflow on each.
                </p>
              </>
            )}
          </div>
        </Panel>

        {/* Safety policies */}
        <Panel className="xl:col-span-5">
          <PanelHeader title="Safety, privacy & AI policies" subtitle="Deterministic guarantees enforced by the backend — not by prompt instructions" icon={<ShieldCheck className="h-4 w-4" />} />
          <div className="space-y-2.5 px-5 pb-5">
            <PolicyRow icon={<UserIcon className="h-4 w-4" />} title="Human approval before any public alert">
              Draft public alerts are created only after deterministic safety checks pass, stored as <span className="font-mono text-amber-200">pending</span>, and published only when a reviewer or admin approves them. Rejections require a written reason.
            </PolicyRow>
            <PolicyRow icon={<AlertTriangle className="h-4 w-4" />} title="No automatic emergency dispatch">
              SafeStreets AI never contacts police, rescue, ambulance or any emergency service. Reports are triaged for human review; people in danger are always told to call emergency services directly.
            </PolicyRow>
            <PolicyRow icon={<Lock className="h-4 w-4" />} title="Privacy-coarsened public locations">
              Public APIs return coordinates snapped to a coarse grid (finer for general categories, coarser for sensitive ones). Exact coordinates, reporter contact details and evidence file paths are only returned to signed-in staff.
            </PolicyRow>
            <PolicyRow icon={<FlaskConical className="h-4 w-4" />} title="Demo data is never disguised as real">
              Synthetic records carry <span className="font-mono text-amber-200">is_synthetic = true</span> and <span className="font-mono">source = demo</span>, and are labelled “Demo data” on the dashboard, map, lists, incident pages and agent runs.
            </PolicyRow>
            <PolicyRow icon={<Cpu className="h-4 w-4" />} title="AI is assistive, not authoritative">
              Classification uses deterministic keyword rules by default and an optional LLM only when configured. Risk scores are transparent rule-based triage estimates with confidence values. Image analysis inspects metadata only and never invents visual findings.
            </PolicyRow>
            <PolicyRow icon={<CheckCircle2 className="h-4 w-4" />} title="Auditable by design">
              Incidents, verification decisions, status changes, assignments, alert approvals/rejections, auth events and agent executions are persisted and visible in the audit trail.
            </PolicyRow>
          </div>
        </Panel>
      </div>
    </AppShell>
  );
}

function demoUnavailable(error: string | null): boolean {
  return !!error && /not available|404/i.test(error);
}
