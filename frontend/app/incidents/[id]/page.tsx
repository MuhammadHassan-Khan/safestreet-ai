"use client";

import {
  Activity,
  AlertTriangle,
  ArrowLeft,
  ArrowRightCircle,
  Bell,
  CheckCircle2,
  ClipboardCheck,
  Clock,
  Cpu,
  FileImage,
  FlaskConical,
  Gauge,
  ImageOff,
  Info,
  Lock,
  MapPin,
  MessageSquareText,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  UserCheck,
  XCircle,
} from "lucide-react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { useCallback, useEffect, useMemo, useState } from "react";

import { AppShell } from "@/components/AppShell";
import { CategoryGlyph } from "@/components/CategoryIcon";
import { Badge, Button, EmptyState, ErrorState, KeyValue, RiskBadge, Skeleton, StatusBadge, VerificationBadge } from "@/components/ui";
import { api, fetchEvidenceObjectUrl } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { RISK_META, STATUS_COLORS, STATUS_LABELS, STATUS_TRANSITIONS, VERIFICATION_LABELS } from "@/lib/constants";
import { categoryLabel, cn, formatDateTime, relativeTime, riskColor, truncate } from "@/lib/format";
import { useApi, useWs } from "@/lib/hooks";
import type { IncidentDetail, NotificationOut, RiskAssessmentOut } from "@/types";

const VERIFY_OPTIONS = ["verified", "partially_verified", "unverified", "needs_human_review"] as const;

function Panel({ children, className }: { children: React.ReactNode; className?: string }) {
  return (
    <section className={cn("panel", className)}>
      <span className="panel-topline" aria-hidden />
      {children}
    </section>
  );
}

function SectionTitle({ icon, title, subtitle, action }: { icon: React.ReactNode; title: string; subtitle?: string; action?: React.ReactNode }) {
  return (
    <div className="flex items-start justify-between gap-3 px-5 pb-3 pt-5">
      <div className="flex min-w-0 items-start gap-3">
        <span className="mt-0.5 grid h-9 w-9 shrink-0 place-items-center rounded-xl border border-sky-400/15 bg-sky-400/10 text-sky-300">{icon}</span>
        <div className="min-w-0">
          <h2 className="font-display text-[15px] font-semibold tracking-tight text-slate-50">{title}</h2>
          {subtitle && <p className="mt-0.5 text-xs leading-relaxed text-slate-400">{subtitle}</p>}
        </div>
      </div>
      {action}
    </div>
  );
}

function TimelineIcon({ kind }: { kind: string }) {
  if (kind === "created") return <MessageSquareText className="h-3.5 w-3.5" />;
  if (kind === "verification" || kind === "incident.verified") return <ClipboardCheck className="h-3.5 w-3.5" />;
  if (kind === "agent") return <Cpu className="h-3.5 w-3.5" />;
  if (kind === "incident.status_changed") return <ArrowRightCircle className="h-3.5 w-3.5" />;
  if (kind === "incident.assigned") return <UserCheck className="h-3.5 w-3.5" />;
  return <Clock className="h-3.5 w-3.5" />;
}

function RiskPanel({ risk }: { risk: RiskAssessmentOut }) {
  const meta = RISK_META[risk.level] ?? RISK_META.unassessed;
  return (
    <div>
      <div className="grid grid-cols-2 gap-2.5 px-5 sm:grid-cols-4">
        <div className="rounded-xl border px-3 py-2.5" style={{ borderColor: `${meta.color}40`, backgroundColor: `${meta.color}12` }}>
          <p className="text-[10px] font-medium uppercase tracking-wider text-slate-400">Risk level</p>
          <p className="mt-1 font-display text-lg font-semibold" style={{ color: meta.color }}>
            {meta.label}
          </p>
        </div>
        <KeyValue label="Score" value={<span className="font-mono">{risk.score.toFixed(0)}/100</span>} />
        <KeyValue label="Confidence" value={<span className="font-mono">{Math.round(risk.confidence * 100)}%</span>} />
        <KeyValue label="Rule version" value={<span className="font-mono text-xs">{risk.rule_version}</span>} />
      </div>
      <div className="mt-3 px-5">
        <div className="h-2 w-full overflow-hidden rounded-full bg-white/[0.06]">
          <div className="h-full rounded-full transition-all duration-700" style={{ width: `${Math.max(0, Math.min(100, risk.score))}%`, backgroundColor: meta.color }} />
        </div>
        <div className="mt-1 flex justify-between text-[10px] text-slate-500">
          <span>0 · low</span>
          <span>35 · medium</span>
          <span>55 · high</span>
          <span>75+ · critical</span>
        </div>
      </div>
      <div className="mt-4 px-5">
        <p className="mb-2 text-[10px] font-semibold uppercase tracking-wider text-slate-500">Why this score</p>
        {risk.rationale.length > 0 ? (
          <ul className="space-y-1.5">
            {risk.rationale.map((line, i) => (
              <li key={i} className="flex items-start gap-2 text-xs leading-relaxed text-slate-300">
                <span className="mt-1.5 h-1 w-1 shrink-0 rounded-full" style={{ backgroundColor: meta.color }} /> {line}
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-xs text-slate-500">No rationale recorded.</p>
        )}
        <div className="mt-3 rounded-xl border border-white/[0.06] bg-white/[0.02] px-3.5 py-3 text-xs leading-relaxed text-slate-300">
          <span className="font-medium text-slate-100">Recommended next action: </span>
          {risk.next_action}
        </div>
        <p className="mt-3 flex items-start gap-1.5 text-[10px] leading-relaxed text-slate-500">
          <Info className="mt-0.5 h-3 w-3 shrink-0" />
          Rule-based triage estimate from transparent, deterministic rules. It is not a validated prediction and should not be treated as a factual finding.
        </p>
      </div>
    </div>
  );
}

export default function IncidentDetailPage() {
  const params = useParams<{ id: string }>();
  const id = decodeURIComponent(String(params?.id ?? ""));
  const { user, isStaff, isAdmin, ready } = useAuth();

  const detail = useApi(() => api.incident(id), [id, user?.id ?? "anon", ready]);
  const history = useApi(() => api.incidentHistory(id), [id]);
  const workflowId = detail.data?.workflow_id ?? null;
  const workflow = useApi(() => (workflowId ? api.workflow(workflowId) : Promise.resolve(null)), [workflowId]);
  const alerts = useApi(() => api.notifications({ incident_id: id }), [id, user?.id ?? "anon", ready], ready && isStaff);
  const users = useApi(() => api.users(), [], ready && isStaff);

  const [imageUrl, setImageUrl] = useState<string | null>(null);
  const [imageError, setImageError] = useState<string | null>(null);
  const [imageLoading, setImageLoading] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [actionSuccess, setActionSuccess] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);

  const [nextStatus, setNextStatus] = useState("");
  const [statusReason, setStatusReason] = useState("");
  const [verifyStatus, setVerifyStatus] = useState<string>("verified");
  const [verifyRationale, setVerifyRationale] = useState("");
  const [assigneeId, setAssigneeId] = useState("");
  const [rejectingId, setRejectingId] = useState<string | null>(null);
  const [rejectReason, setRejectReason] = useState("");

  const incident: IncidentDetail | null = detail.data;

  const refreshAll = useCallback(() => {
    detail.reload();
    history.reload();
    alerts.reload();
    workflow.reload();
  }, [detail, history, alerts, workflow]);

  // Live refresh when this incident changes (e.g. reviewer updates status in another tab).
  useWs("incidents", (event) => {
    if (event.incident_id === id) refreshAll();
  });

  useEffect(() => {
    if (!incident?.has_image) {
      setImageUrl(null);
      setImageError(null);
      return;
    }
    let alive = true;
    let objectUrl: string | null = null;
    setImageLoading(true);
    setImageError(null);
    fetchEvidenceObjectUrl(id)
      .then((url) => {
        if (!alive) {
          URL.revokeObjectURL(url);
          return;
        }
        objectUrl = url;
        setImageUrl(url);
      })
      .catch((err: unknown) => {
        if (alive) setImageError(err instanceof Error ? err.message : "Could not load evidence image");
      })
      .finally(() => {
        if (alive) setImageLoading(false);
      });
    return () => {
      alive = false;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [id, incident?.has_image]);

  useEffect(() => {
    setActionError(null);
    setActionSuccess(null);
    setNextStatus("");
    setStatusReason("");
    setRejectingId(null);
    setRejectReason("");
  }, [id]);

  const staffUsers = useMemo(() => (users.data ?? []).filter((u) => u.role?.name === "reviewer" || u.role?.name === "admin"), [users.data]);

  const runAction = async (key: string, action: () => Promise<unknown>, successMessage: string) => {
    setBusy(key);
    setActionError(null);
    setActionSuccess(null);
    try {
      await action();
      setActionSuccess(successMessage);
      refreshAll();
      return true;
    } catch (err) {
      setActionError(err instanceof Error ? err.message : "Action failed");
      return false;
    } finally {
      setBusy(null);
    }
  };

  const changeStatus = async () => {
    if (!nextStatus) return;
    if (nextStatus === "rejected" && statusReason.trim().length < 3) {
      setActionError("A rejection reason is required (at least 3 characters).");
      return;
    }
    const ok = await runAction(
      "status",
      () => api.updateStatus(id, nextStatus, statusReason.trim() || undefined),
      `Status updated to “${STATUS_LABELS[nextStatus] ?? nextStatus}”.`
    );
    if (ok) {
      setNextStatus("");
      setStatusReason("");
    }
  };

  const submitVerification = async () => {
    if (verifyRationale.trim().length < 5) {
      setActionError("Please write a verification rationale of at least 5 characters.");
      return;
    }
    const ok = await runAction(
      "verify",
      () => api.verifyIncident(id, verifyStatus, verifyRationale.trim()),
      `Verification recorded as “${VERIFICATION_LABELS[verifyStatus] ?? verifyStatus}”.`
    );
    if (ok) setVerifyRationale("");
  };

  const assign = async () => {
    if (!assigneeId) return;
    const ok = await runAction("assign", () => api.assignIncident(id, assigneeId), "Incident assigned.");
    if (ok) setAssigneeId("");
  };

  const approveAlert = (alert: NotificationOut) =>
    runAction(`approve-${alert.id}`, () => api.approveNotification(alert.id), "Public alert approved and delivered in-app.");

  const rejectAlert = async (alert: NotificationOut) => {
    if (rejectReason.trim().length < 3) {
      setActionError("A rejection reason is required (at least 3 characters).");
      return;
    }
    const ok = await runAction(`reject-${alert.id}`, () => api.rejectNotification(alert.id, rejectReason.trim()), "Public alert rejected. It will not be published.");
    if (ok) {
      setRejectingId(null);
      setRejectReason("");
    }
  };

  /* ---------------------------------------------------------------- loading / error */
  if (detail.loading && !detail.data) {
    return (
      <AppShell>
        <div className="space-y-4">
          <Skeleton className="h-8 w-48" />
          <div className="grid grid-cols-1 gap-5 xl:grid-cols-12">
            <div className="space-y-5 xl:col-span-8">
              <Skeleton className="h-56 w-full" />
              <Skeleton className="h-72 w-full" />
            </div>
            <div className="space-y-5 xl:col-span-4">
              <Skeleton className="h-64 w-full" />
              <Skeleton className="h-48 w-full" />
            </div>
          </div>
        </div>
      </AppShell>
    );
  }

  if (detail.error || !incident) {
    return (
      <AppShell>
        <Panel className="mx-auto max-w-xl">
          <ErrorState
            message={detail.error ?? "This incident could not be found. It may have been removed or the link is incorrect."}
            onRetry={detail.reload}
          />
          <div className="flex justify-center pb-6">
            <Link href="/incidents">
              <Button variant="secondary" size="sm">
                <ArrowLeft className="h-3.5 w-3.5" /> Back to incidents
              </Button>
            </Link>
          </div>
        </Panel>
      </AppShell>
    );
  }

  const transitions = STATUS_TRANSITIONS[incident.status] ?? [];
  const workflowSummary = workflow.data?.summary;
  const isAssignedToMe = incident.assigned_to && user && incident.assigned_to === user.id;

  return (
    <AppShell>
      <Link href="/incidents" className="mb-4 inline-flex items-center gap-1.5 text-xs font-medium text-slate-400 transition hover:text-sky-300">
        <ArrowLeft className="h-3.5 w-3.5" /> Back to incidents
      </Link>

      {/* Header */}
      <div className="mb-6 flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
        <div className="flex items-start gap-4">
          <CategoryGlyph category={incident.category} size="lg" />
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="font-display text-2xl font-semibold tracking-tight text-white">{categoryLabel(incident.category)}</h1>
              <span className="rounded-lg border border-sky-400/20 bg-sky-400/10 px-2 py-0.5 font-mono text-xs text-sky-200">{incident.tracking_id}</span>
              {incident.is_synthetic ? (
                <Badge color="#fbbf24" className="uppercase tracking-wide">
                  <FlaskConical className="h-3 w-3" /> Demo data · synthetic
                </Badge>
              ) : (
                <Badge color="#34d399">Community report</Badge>
              )}
            </div>
            <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
              <StatusBadge status={incident.status} />
              <RiskBadge level={incident.risk_level} />
              <VerificationBadge status={incident.verification_status} />
              {incident.location?.is_within_city === false && <Badge color="#f87171">Outside Karachi service area</Badge>}
            </div>
            <p className="mt-2 text-xs text-slate-500">
              Submitted {formatDateTime(incident.created_at)} ({relativeTime(incident.created_at)}) · last updated {relativeTime(incident.updated_at)}
            </p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2 lg:justify-end">
          <Button variant="secondary" size="sm" onClick={refreshAll}>
            Refresh
          </Button>
          {incident.workflow_id && (
            <Link href={`/agents?workflow=${incident.workflow_id}`}>
              <Button variant="secondary" size="sm">
                <Activity className="h-3.5 w-3.5" /> View agent run
              </Button>
            </Link>
          )}
        </div>
      </div>

      {incident.is_synthetic && (
        <div className="mb-5 flex items-start gap-2.5 rounded-2xl border border-amber-400/20 bg-amber-400/[0.05] px-4 py-3 text-xs leading-relaxed text-amber-100/85">
          <FlaskConical className="mt-0.5 h-4 w-4 shrink-0 text-amber-300" />
          <span>
            <span className="font-semibold text-amber-200">This is synthetic demo data.</span> It was generated by the seed script to make the prototype explorable, describes a fictional event, and is never presented as a real incident.
          </span>
        </div>
      )}

      <div className="grid grid-cols-1 gap-5 xl:grid-cols-12">
        {/* Main column */}
        <div className="flex flex-col gap-5 xl:col-span-8">
          {/* Description + location */}
          <Panel>
            <SectionTitle icon={<MessageSquareText className="h-4 w-4" />} title="Reported details" subtitle="Resident-submitted text is a claim until independently verified" />
            <div className="px-5 pb-5">
              <p className="whitespace-pre-wrap rounded-xl border border-white/[0.06] bg-white/[0.02] px-4 py-3.5 text-sm leading-relaxed text-slate-200">{incident.description}</p>

              <div className="mt-4 grid grid-cols-2 gap-2.5 sm:grid-cols-4">
                <KeyValue label="Area" value={incident.location?.area || "—"} />
                <KeyValue label="Zone" value={incident.location?.zone_name || "Outside mapped zones"} />
                <KeyValue
                  label="Public grid position"
                  value={
                    incident.location ? (
                      <span className="font-mono text-xs">
                        {incident.location.public_latitude.toFixed(3)}, {incident.location.public_longitude.toFixed(3)}
                      </span>
                    ) : (
                      "—"
                    )
                  }
                />
                <KeyValue
                  label={isStaff ? "Exact coordinates (private)" : "Exact coordinates"}
                  value={
                    isStaff && incident.location?.latitude != null && incident.location?.longitude != null ? (
                      <span className="font-mono text-xs">
                        {incident.location.latitude.toFixed(5)}, {incident.location.longitude.toFixed(5)}
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 text-xs text-slate-500">
                        <Lock className="h-3 w-3" /> Visible to authorised staff only
                      </span>
                    )
                  }
                />
              </div>

              {isStaff && (
                <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-white/[0.06] bg-white/[0.02] px-3.5 py-2.5 text-xs">
                  <span className="text-slate-400">
                    Reporter contact (private):{" "}
                    <span className="font-medium text-slate-200">{incident.reporter_contact || "Not provided — anonymous report"}</span>
                  </span>
                  <span className="text-[10px] uppercase tracking-wider text-slate-500">Never shown publicly</span>
                </div>
              )}

              {/* Evidence image */}
              <div className="mt-4">
                <p className="mb-2 flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-wider text-slate-500">
                  <FileImage className="h-3.5 w-3.5" /> Evidence image
                </p>
                {!incident.has_image ? (
                  <div className="flex items-center gap-3 rounded-xl border border-dashed border-white/10 px-4 py-4 text-xs text-slate-500">
                    <ImageOff className="h-4 w-4" /> No image was attached to this report. The Image Analysis agent skipped visual checks and recorded that limitation.
                  </div>
                ) : imageLoading ? (
                  <Skeleton className="h-56 w-full max-w-md" />
                ) : imageError ? (
                  <div className="flex flex-col gap-2 rounded-xl border border-amber-400/20 bg-amber-400/[0.05] px-4 py-3.5 text-xs text-amber-100/85">
                    <span className="inline-flex items-center gap-1.5">
                      <Lock className="h-3.5 w-3.5" /> {imageError}
                    </span>
                    {!user && (
                      <Link href={`/login?next=/incidents/${incident.id}`} className="w-fit font-medium text-sky-300 hover:text-sky-200">
                        Sign in to view evidence →
                      </Link>
                    )}
                  </div>
                ) : imageUrl ? (
                  <div className="overflow-hidden rounded-xl border border-white/10 bg-black/40">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={imageUrl} alt={`Evidence attached to ${incident.tracking_id}`} className="max-h-[420px] w-full max-w-xl object-contain" />
                    <div className="flex flex-wrap items-center justify-between gap-2 border-t border-white/[0.06] px-3.5 py-2.5 text-[11px] text-slate-500">
                      <span>
                        {incident.images[0]?.original_name || "evidence"} · {incident.images[0]?.mime_type} · {incident.images[0] ? `${(incident.images[0].size_bytes / 1024).toFixed(0)} KB` : ""}
                      </span>
                      <span>{incident.is_synthetic ? "Generated placeholder for demo data — not a real photo" : "User-uploaded image · authenticated access only"}</span>
                    </div>
                  </div>
                ) : null}
              </div>
            </div>
          </Panel>

          {/* Risk assessment */}
          <Panel>
            <SectionTitle
              icon={<Gauge className="h-4 w-4" />}
              title="Risk assessment"
              subtitle="Rule-based triage produced by the Risk Assessment agent"
              action={incident.risk_assessment ? <Badge color={riskColor(incident.risk_assessment.level)}>{incident.risk_assessment.level} risk</Badge> : undefined}
            />
            {incident.risk_assessment ? (
              <div className="pb-5">
                <RiskPanel risk={incident.risk_assessment} />
              </div>
            ) : (
              <p className="px-5 pb-5 text-xs text-slate-500">No risk assessment has been recorded for this incident.</p>
            )}
          </Panel>

          {/* Verification */}
          <Panel>
            <SectionTitle
              icon={<ClipboardCheck className="h-4 w-4" />}
              title="Verification trail"
              subtitle="Automated checks and human verification decisions"
              action={
                <Link href={isStaff ? "/admin" : "/login?next=/admin"} className="text-[11px] font-medium text-sky-300 hover:text-sky-200">
                  {isStaff ? "Review queue" : "Staff sign-in"}
                </Link>
              }
            />
            <div className="space-y-2 px-5 pb-5">
              {incident.verifications.length === 0 ? (
                <p className="text-xs text-slate-500">No verification record yet.</p>
              ) : (
                [...incident.verifications].reverse().map((v, idx) => (
                  <div key={v.id} className="rounded-xl border border-white/[0.06] bg-white/[0.02] px-3.5 py-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <VerificationBadge status={v.status} />
                        {idx === 0 && <span className="rounded-full bg-sky-400/10 px-1.5 py-px text-[9px] font-semibold uppercase tracking-wide text-sky-300">Latest</span>}
                      </div>
                      <span className="text-[10px] text-slate-500">
                        {v.actor.startsWith("agent:") ? `Agent · ${v.actor.slice(6)}` : `Human · ${v.actor.replace(/^user:/, "")}`} · {formatDateTime(v.created_at)}
                      </span>
                    </div>
                    <p className="mt-2 text-xs leading-relaxed text-slate-300">{v.rationale}</p>
                  </div>
                ))
              )}
            </div>
          </Panel>

          {/* Agent workflow */}
          <Panel>
            <SectionTitle
              icon={<Sparkles className="h-4 w-4" />}
              title="Multi-agent workflow"
              subtitle={workflowId ? `Workflow ${workflowId.slice(0, 8)}… · ${workflowSummary?.safety_decision ?? "loading outcomes"}` : "No workflow linked to this incident"}
            />
            <div className="px-5 pb-5">
              {!workflowId ? (
                <p className="text-xs text-slate-500">This incident has no linked workflow run.</p>
              ) : workflow.loading && !workflow.data ? (
                <div className="space-y-2">
                  {[0, 1, 2, 3].map((i) => (
                    <Skeleton key={i} className="h-12" />
                  ))}
                </div>
              ) : workflow.error ? (
                <ErrorState message={workflow.error} onRetry={workflow.reload} className="!py-6" />
              ) : workflow.data ? (
                <>
                  {workflow.data.summary?.public_alert_draft_created && (
                    <div className="mb-3 flex items-start gap-2 rounded-xl border border-amber-400/20 bg-amber-400/[0.05] px-3.5 py-2.5 text-xs leading-relaxed text-amber-100/85">
                      <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-amber-300" />
                      A public alert <span className="font-semibold text-amber-200">draft</span> was created by the Notification agent. It is not public until a human reviewer approves it.
                    </div>
                  )}
                  {(workflow.data.summary?.failed_agents?.length ?? 0) > 0 && (
                    <div className="mb-3 flex items-start gap-2 rounded-xl border border-red-400/20 bg-red-400/[0.06] px-3.5 py-2.5 text-xs text-red-200">
                      <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
                      Agent failure(s) recorded: {workflow.data.summary?.failed_agents?.join(", ")}. The workflow degraded gracefully; treat missing outputs with caution.
                    </div>
                  )}
                  <div className="space-y-2">
                    {workflow.data.executions.map((exec) => {
                      const stateColor =
                        exec.status === "completed"
                          ? "#34d399"
                          : exec.status === "failed"
                            ? "#f87171"
                            : exec.status === "skipped"
                              ? "#94a3b8"
                              : "#38bdf8";
                      return (
                        <div key={exec.id} className="rounded-xl border border-white/[0.06] bg-white/[0.02] px-3.5 py-3">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div className="flex items-center gap-2">
                              <span className="h-1.5 w-1.5 rounded-full" style={{ backgroundColor: stateColor }} />
                              <span className="text-[13px] font-medium text-slate-100">{exec.agent_name}</span>
                              <Badge color={stateColor} className="!py-0 !text-[10px]">
                                {exec.status.replace(/_/g, " ")}
                              </Badge>
                            </div>
                            <span className="font-mono text-[10px] text-slate-500">
                              {exec.duration_ms != null ? `${exec.duration_ms} ms` : "—"} · attempt {exec.attempt}
                            </span>
                          </div>
                          <p className="mt-1.5 text-xs leading-relaxed text-slate-400">
                            {String(exec.result?.summary ?? exec.error_summary ?? "No summary recorded.")}
                          </p>
                        </div>
                      );
                    })}
                  </div>
                </>
              ) : null}
            </div>
          </Panel>

          {/* Timeline */}
          <Panel>
            <SectionTitle icon={<Clock className="h-4 w-4" />} title="Incident timeline" subtitle="Status changes, verification decisions, human actions and agent outcomes" />
            <div className="px-5 pb-5">
              {history.loading && !history.data ? (
                <div className="space-y-2">
                  {[0, 1, 2, 3].map((i) => (
                    <Skeleton key={i} className="h-10" />
                  ))}
                </div>
              ) : (history.data?.events?.length ?? 0) === 0 ? (
                <p className="text-xs text-slate-500">No timeline events recorded.</p>
              ) : (
                <ol className="relative ml-1 space-y-4 border-l border-white/[0.08] pl-5">
                  {history.data!.events.map((event, i) => (
                    <li key={`${event.timestamp}-${i}`} className="relative">
                      <span className="absolute -left-[30px] grid h-5 w-5 place-items-center rounded-full border border-sky-400/25 bg-[#0a1424] text-sky-300">
                        <TimelineIcon kind={event.kind} />
                      </span>
                      <div className="flex flex-wrap items-baseline justify-between gap-2">
                        <p className="text-[13px] font-medium text-slate-100">{event.title}</p>
                        <span className="text-[10px] text-slate-500">{formatDateTime(event.timestamp)}</span>
                      </div>
                      {event.description && <p className="mt-0.5 text-xs leading-relaxed text-slate-400">{event.description}</p>}
                    </li>
                  ))}
                </ol>
              )}
            </div>
          </Panel>
        </div>

        {/* Side column */}
        <div className="flex flex-col gap-5 xl:col-span-4">
          {actionError && (
            <div className="rounded-2xl border border-red-400/25 bg-red-400/10 px-4 py-3 text-xs leading-relaxed text-red-200" role="alert">
              <span className="mb-1 flex items-center gap-1.5 font-semibold text-red-100">
                <AlertTriangle className="h-3.5 w-3.5" /> Action could not be completed
              </span>
              {actionError}
            </div>
          )}
          {actionSuccess && (
            <div className="rounded-2xl border border-emerald-400/25 bg-emerald-400/10 px-4 py-3 text-xs leading-relaxed text-emerald-200" role="status">
              <span className="flex items-center gap-1.5 font-semibold text-emerald-100">
                <CheckCircle2 className="h-3.5 w-3.5" /> {actionSuccess}
              </span>
            </div>
          )}

          {/* Reviewer actions */}
          <Panel>
            <SectionTitle
              icon={<ShieldCheck className="h-4 w-4" />}
              title="Reviewer actions"
              subtitle={isStaff ? "Every action is recorded in the audit log and broadcast in real time." : "Human review keeps alerts accountable."}
            />
            <div className="px-5 pb-5">
              {!ready ? (
                <Skeleton className="h-24" />
              ) : !user ? (
                <div className="rounded-xl border border-sky-400/15 bg-sky-400/[0.05] px-3.5 py-3.5 text-xs leading-relaxed text-slate-300">
                  You are viewing the <span className="font-medium text-slate-100">public view</span>. Sign in as a reviewer or administrator to verify this report, assign it, update its status or review public alert drafts.
                  <div className="mt-3 flex flex-wrap gap-2">
                    <Link href={`/login?next=/incidents/${incident.id}`}>
                      <Button size="sm">Sign in as staff</Button>
                    </Link>
                  </div>
                  <p className="mt-2 text-[10px] text-slate-500">Demo accounts are listed on the sign-in page when Demo Mode is enabled.</p>
                </div>
              ) : !isStaff ? (
                <div className="rounded-xl border border-white/[0.07] bg-white/[0.02] px-3.5 py-3.5 text-xs leading-relaxed text-slate-400">
                  Signed in as <span className="font-medium text-slate-200">{user.name}</span> ({user.role.name}). Citizen accounts can submit reports and track their status; status changes, verification, assignment and alert approval are restricted to reviewers and administrators.
                </div>
              ) : (
                <div className="space-y-5">
                  {isAssignedToMe && (
                    <div className="flex items-center gap-2 rounded-xl border border-sky-400/20 bg-sky-400/[0.06] px-3 py-2 text-xs text-sky-200">
                      <UserCheck className="h-3.5 w-3.5" /> Assigned to you
                    </div>
                  )}

                  {/* Status transition */}
                  <div>
                    <p className="mb-2 text-[10px] font-semibold uppercase tracking-wider text-slate-500">Change status</p>
                    {transitions.length === 0 ? (
                      <p className="text-xs text-slate-500">No transitions available from “{STATUS_LABELS[incident.status]}”.</p>
                    ) : (
                      <div className="space-y-2.5">
                        <div className="flex flex-wrap gap-1.5">
                          {transitions.map((t) => (
                            <button
                              key={t}
                              type="button"
                              onClick={() => setNextStatus(t)}
                              className={cn(
                                "rounded-full border px-2.5 py-1 text-[11px] font-medium transition",
                                nextStatus === t ? "border-transparent text-[#04070f]" : "border-white/10 bg-white/[0.03] text-slate-300 hover:border-white/25"
                              )}
                              style={nextStatus === t ? { backgroundColor: STATUS_COLORS[t] ?? "#38bdf8" } : undefined}
                            >
                              {STATUS_LABELS[t] ?? t}
                            </button>
                          ))}
                        </div>
                        {nextStatus && (
                          <>
                            <textarea
                              value={statusReason}
                              onChange={(e) => setStatusReason(e.target.value)}
                              rows={2}
                              maxLength={1000}
                              placeholder={nextStatus === "rejected" ? "Rejection reason (required)…" : "Optional note for the audit trail…"}
                              className="input-base resize-none text-xs"
                            />
                            <div className="flex items-center gap-2">
                              <Button size="sm" onClick={changeStatus} loading={busy === "status"} className="flex-1">
                                Move to {STATUS_LABELS[nextStatus]}
                              </Button>
                              <Button size="sm" variant="ghost" onClick={() => { setNextStatus(""); setStatusReason(""); }}>
                                Cancel
                              </Button>
                            </div>
                            {nextStatus === "rejected" && <p className="text-[10px] leading-relaxed text-amber-300/90">Rejecting requires a reason. Invalid transitions are also blocked by the API.</p>}
                          </>
                        )}
                      </div>
                    )}
                  </div>

                  {/* Verification */}
                  <div className="border-t border-white/[0.06] pt-4">
                    <p className="mb-2 text-[10px] font-semibold uppercase tracking-wider text-slate-500">Record human verification</p>
                    <div className="space-y-2.5">
                      <select value={verifyStatus} onChange={(e) => setVerifyStatus(e.target.value)} className="input-base text-xs" aria-label="Verification status">
                        {VERIFY_OPTIONS.map((opt) => (
                          <option key={opt} value={opt}>
                            {VERIFICATION_LABELS[opt]}
                          </option>
                        ))}
                      </select>
                      <textarea
                        value={verifyRationale}
                        onChange={(e) => setVerifyRationale(e.target.value)}
                        rows={2}
                        maxLength={2000}
                        placeholder="What did you check? e.g. confirmed with a second report or site contact…"
                        className="input-base resize-none text-xs"
                      />
                      <Button size="sm" variant="secondary" onClick={submitVerification} loading={busy === "verify"} className="w-full">
                        <ClipboardCheck className="h-3.5 w-3.5" /> Save verification
                      </Button>
                    </div>
                  </div>

                  {/* Assign */}
                  <div className="border-t border-white/[0.06] pt-4">
                    <p className="mb-2 text-[10px] font-semibold uppercase tracking-wider text-slate-500">Assignment</p>
                    <p className="mb-2 text-xs text-slate-400">
                      Currently: <span className="text-slate-200">{incident.assigned_to_name || (incident.assigned_to ? "Assigned" : "Unassigned")}</span>
                    </p>
                    <div className="flex items-center gap-2">
                      <select value={assigneeId} onChange={(e) => setAssigneeId(e.target.value)} className="input-base text-xs" aria-label="Assign to">
                        <option value="">Choose reviewer or admin…</option>
                        {staffUsers.map((u) => (
                          <option key={u.id} value={u.id}>
                            {u.name} ({u.role.name})
                          </option>
                        ))}
                      </select>
                      <Button size="sm" variant="secondary" onClick={assign} loading={busy === "assign"} disabled={!assigneeId}>
                        Assign
                      </Button>
                    </div>
                  </div>

                  {user && (
                    <p className="text-[10px] leading-relaxed text-slate-500">
                      Acting as {user.email} ({user.role.name}). Escalation guidance: critical or high risk reports should be reviewed first, and incomplete reports may be moved to “Needs Info”.
                    </p>
                  )}
                </div>
              )}
            </div>
          </Panel>

          {/* Alerts for this incident */}
          {isStaff && (
            <Panel>
              <SectionTitle
                icon={<Bell className="h-4 w-4" />}
                title="Alerts & notifications"
                subtitle="Public alert drafts require approval before delivery"
                action={
                  <Link href="/alerts" className="text-[11px] font-medium text-sky-300 hover:text-sky-200">
                    All alerts
                  </Link>
                }
              />
              <div className="px-5 pb-5">
                {alerts.loading && !alerts.data ? (
                  <div className="space-y-2">
                    <Skeleton className="h-24" />
                    <Skeleton className="h-16" />
                  </div>
                ) : alerts.error ? (
                  <ErrorState message={alerts.error} onRetry={alerts.reload} className="!py-6" />
                ) : (alerts.data?.length ?? 0) === 0 ? (
                  <p className="rounded-xl border border-dashed border-white/10 px-3.5 py-4 text-center text-xs text-slate-500">
                    No notifications were drafted for this incident (risk below the public-alert threshold or safety checks declined a draft).
                  </p>
                ) : (
                  <div className="space-y-2.5">
                    {alerts.data!.map((alert) => (
                      <div key={alert.id} className="rounded-xl border border-white/[0.07] bg-white/[0.02] px-3.5 py-3">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <Badge color={alert.kind === "public_alert" ? "#fbbf24" : "#38bdf8"}>{alert.kind === "public_alert" ? "Public alert" : "Internal"}</Badge>
                            <Badge
                              color={
                                alert.approval_state === "approved"
                                  ? "#34d399"
                                  : alert.approval_state === "rejected"
                                    ? "#fb7185"
                                    : alert.approval_state === "pending"
                                      ? "#fbbf24"
                                      : "#94a3b8"
                              }
                              dot
                            >
                              {alert.approval_state === "not_required" ? "No approval needed" : alert.approval_state}
                            </Badge>
                          </div>
                          <span className="text-[10px] text-slate-500">{relativeTime(alert.created_at)}</span>
                        </div>
                        <p className="mt-2 text-[13px] font-medium text-slate-100">{alert.title}</p>
                        <p className="mt-1 whitespace-pre-wrap text-xs leading-relaxed text-slate-400">{alert.message}</p>
                        <p className="mt-2 text-[10px] text-slate-500">
                          Delivery: {alert.delivery_state.replace(/_/g, " ")}
                          {alert.approved_by ? ` · decided by ${alert.approved_by}` : ""}
                        </p>

                        {alert.kind === "public_alert" && alert.approval_state === "pending" && (
                          <div className="mt-3 space-y-2">
                            {rejectingId === alert.id ? (
                              <>
                                <textarea
                                  value={rejectReason}
                                  onChange={(e) => setRejectReason(e.target.value)}
                                  rows={2}
                                  className="input-base resize-none text-xs"
                                  placeholder="Rejection reason (required)…"
                                />
                                <div className="flex gap-2">
                                  <Button size="sm" variant="danger" onClick={() => rejectAlert(alert)} loading={busy === `reject-${alert.id}`} className="flex-1">
                                    <XCircle className="h-3.5 w-3.5" /> Confirm rejection
                                  </Button>
                                  <Button size="sm" variant="ghost" onClick={() => { setRejectingId(null); setRejectReason(""); }}>
                                    Cancel
                                  </Button>
                                </div>
                              </>
                            ) : (
                              <div className="flex flex-wrap gap-2">
                                <Button size="sm" variant="success" onClick={() => approveAlert(alert)} loading={busy === `approve-${alert.id}`}>
                                  <CheckCircle2 className="h-3.5 w-3.5" /> Approve & deliver
                                </Button>
                                <Button size="sm" variant="danger" onClick={() => { setRejectingId(alert.id); setRejectReason(""); }}>
                                  <XCircle className="h-3.5 w-3.5" /> Reject
                                </Button>
                              </div>
                            )}
                          </div>
                        )}
                        {alert.kind === "public_alert" && alert.approval_state === "pending" && (
                          <p className="mt-2 text-[10px] leading-relaxed text-amber-300/80">Approval publishes the alert in-app to the public alerts feed. Check wording for accuracy and ensure no private details are included.</p>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </Panel>
          )}

          {/* Public info / emergency */}
          <Panel className="p-5">
            <p className="flex items-center gap-2 text-[13px] font-semibold text-slate-100">
              <ShieldAlert className="h-4 w-4 text-red-300" /> Emergency? Don&apos;t wait for this dashboard.
            </p>
            <p className="mt-1.5 text-xs leading-relaxed text-slate-400">
              SafeStreets AI never contacts emergency services automatically. In an emergency call Rescue 1122, Police 15 or Edhi 115 directly.
            </p>
            {!isAdmin && (
              <p className="mt-3 flex items-start gap-1.5 text-[11px] leading-relaxed text-slate-500">
                <Lock className="mt-0.5 h-3 w-3 shrink-0" /> Public views show coarsened coordinates and never reveal reporter contact details or evidence file paths.
              </p>
            )}
          </Panel>
        </div>
      </div>
    </AppShell>
  );
}
