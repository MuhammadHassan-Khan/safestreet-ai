"use client";

import {
  AlertTriangle,
  Bell,
  BellRing,
  CheckCircle2,
  Clock,
  Inbox,
  Info,
  Lock,
  Megaphone,
  Plus,
  Send,
  ShieldAlert,
  ShieldCheck,
  X,
  XCircle,
} from "lucide-react";
import Link from "next/link";
import { useMemo, useState } from "react";

import { AppShell } from "@/components/AppShell";
import { Badge, Button, EmptyState, ErrorState, Panel, PanelHeader, Skeleton } from "@/components/ui";
import { api } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { cn, formatDateTime, relativeTime } from "@/lib/format";
import { useApi, useWs } from "@/lib/hooks";
import type { NotificationOut } from "@/types";

type Tab = "pending" | "decided" | "internal";

function approvalColor(state: string): string {
  if (state === "approved") return "#34d399";
  if (state === "rejected") return "#fb7185";
  if (state === "pending") return "#fbbf24";
  return "#94a3b8";
}

function deliveryLabel(state: string): string {
  return state.replace(/_/g, " ");
}

function AlertCard({
  alert,
  busyKey,
  onApprove,
  onReject,
}: {
  alert: NotificationOut;
  busyKey: string | null;
  onApprove: (alert: NotificationOut, note: string) => Promise<void>;
  onReject: (alert: NotificationOut, reason: string) => Promise<void>;
}) {
  const [note, setNote] = useState("");
  const [rejecting, setRejecting] = useState(false);
  const [rejectReason, setRejectReason] = useState("");
  const [localError, setLocalError] = useState<string | null>(null);
  const pending = alert.kind === "public_alert" && alert.approval_state === "pending";
  const color = approvalColor(alert.approval_state);

  const submitReject = async () => {
    setLocalError(null);
    if (rejectReason.trim().length < 3) {
      setLocalError("Please give a reason of at least 3 characters so the decision is auditable.");
      return;
    }
    await onReject(alert, rejectReason.trim());
  };

  return (
    <div
      className={cn(
        "rounded-2xl border p-4 transition sm:p-5",
        pending ? "border-amber-400/25 bg-amber-400/[0.035] shadow-[0_0_0_1px_rgba(251,191,36,0.08)]" : "border-white/[0.07] bg-white/[0.02]"
      )}
    >
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div className="flex items-start gap-3">
          <span
            className={cn(
              "grid h-10 w-10 shrink-0 place-items-center rounded-xl border",
              alert.kind === "public_alert" ? "border-amber-400/25 bg-amber-400/10 text-amber-300" : "border-sky-400/20 bg-sky-400/10 text-sky-300"
            )}
          >
            {alert.kind === "public_alert" ? <Megaphone className="h-4.5 w-4.5" /> : <Bell className="h-4 w-4" />}
          </span>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-1.5">
              <Badge color={alert.kind === "public_alert" ? "#fbbf24" : "#38bdf8"}>{alert.kind === "public_alert" ? "Public alert" : "Internal notification"}</Badge>
              <Badge color={color} dot>
                {alert.approval_state === "not_required" ? "No approval required" : alert.approval_state}
              </Badge>
              <span className="text-[10px] text-slate-500">channel: {alert.channel}</span>
            </div>
            <h3 className="mt-2 text-[15px] font-semibold leading-snug text-slate-50">{alert.title}</h3>
            <p className="mt-1.5 whitespace-pre-wrap text-[13px] leading-relaxed text-slate-300">{alert.message}</p>
            <div className="mt-2.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-slate-500">
              <span className="inline-flex items-center gap-1">
                <Clock className="h-3 w-3" /> Created {relativeTime(alert.created_at)} · {formatDateTime(alert.created_at)}
              </span>
              <span>By {alert.created_by.replace(/^agent:/, "Agent ").replace(/^user:/, "User ").replace(/^system$/, "System")}</span>
              {alert.incident_id && (
                <Link href={`/incidents/${alert.incident_id}`} className="font-medium text-sky-300 hover:text-sky-200">
                  View linked incident →
                </Link>
              )}
            </div>
          </div>
        </div>
        <div className="shrink-0 sm:text-right">
          <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">Delivery</p>
          <p className="mt-0.5 text-xs text-slate-300">{deliveryLabel(alert.delivery_state)}</p>
          {alert.approved_by && (
            <p className="mt-1 text-[10px] leading-relaxed text-slate-500">
              {alert.approval_state === "rejected" ? "Rejected" : "Approved"} by {alert.approved_by}
              <br />
              {formatDateTime(alert.approved_at)}
            </p>
          )}
        </div>
      </div>

      {alert.recipient_role === "public" && alert.kind === "public_alert" && (
        <p className="mt-3 rounded-xl border border-white/[0.06] bg-black/20 px-3 py-2 text-[11px] leading-relaxed text-slate-400">
          {pending
            ? "This draft is private until approval. It was generated by the Notification agent after safety checks passed; approving it publishes the alert in-app to the public alerts feed."
            : alert.approval_state === "approved"
              ? "Approved public alert. SafeStreets AI never auto-contacts emergency services; these alerts are in-app publications only."
              : "Rejected draft. It was never shown publicly."}
        </p>
      )}

      {pending && (
        <div className="mt-4 space-y-3 border-t border-white/[0.07] pt-4">
          {rejecting ? (
            <div className="space-y-2">
              <label className="block">
                <span className="mb-1 block text-[10px] font-semibold uppercase tracking-wider text-slate-500">Rejection reason (required, recorded in audit log)</span>
                <textarea
                  value={rejectReason}
                  onChange={(e) => setRejectReason(e.target.value)}
                  rows={2}
                  maxLength={1000}
                  placeholder="e.g. Wording too alarming or location too specific; needs verification first."
                  className="input-base resize-none text-xs"
                />
              </label>
              {localError && <p className="text-xs text-red-300">{localError}</p>}
              <div className="flex flex-wrap gap-2">
                <Button variant="danger" size="sm" onClick={submitReject} loading={busyKey === `reject-${alert.id}`}>
                  <XCircle className="h-3.5 w-3.5" /> Confirm rejection
                </Button>
                <Button variant="ghost" size="sm" onClick={() => { setRejecting(false); setRejectReason(""); setLocalError(null); }}>
                  Cancel
                </Button>
              </div>
            </div>
          ) : (
            <>
              <label className="block">
                <span className="mb-1 block text-[10px] font-semibold uppercase tracking-wider text-slate-500">Approval note (optional, kept in the audit trail)</span>
                <input
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                  maxLength={1000}
                  placeholder="e.g. Reviewed wording and risk rationale; no personal details included."
                  className="input-base text-xs"
                />
              </label>
              <div className="flex flex-wrap items-center gap-2">
                <Button variant="success" size="sm" onClick={() => onApprove(alert, note.trim())} loading={busyKey === `approve-${alert.id}`}>
                  <CheckCircle2 className="h-3.5 w-3.5" /> Approve public alert
                </Button>
                <Button variant="danger" size="sm" onClick={() => setRejecting(true)}>
                  <XCircle className="h-3.5 w-3.5" /> Reject…
                </Button>
                <span className="text-[10px] leading-relaxed text-slate-500">Requires an authorised reviewer or administrator. Decisions are final for this draft.</span>
              </div>
            </>
          )}
        </div>
      )}
    </div>
  );
}

function CreateNotificationForm({ onCreated }: { onCreated: () => void }) {
  const [kind, setKind] = useState<"internal" | "public_alert">("internal");
  const [title, setTitle] = useState("");
  const [message, setMessage] = useState("");
  const [incidentId, setIncidentId] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    setError(null);
    setSuccess(null);
    if (title.trim().length < 3) {
      setError("Title must be at least 3 characters.");
      return;
    }
    if (message.trim().length < 5) {
      setError("Message must be at least 5 characters.");
      return;
    }
    setBusy(true);
    try {
      const created = await api.createNotification({
        kind,
        channel: "in_app",
        title: title.trim(),
        message: message.trim(),
        incident_id: incidentId.trim() || null,
      });
      setSuccess(
        created.approval_state === "pending"
          ? "Public alert draft created. It is pending human approval and is not visible publicly yet."
          : "Internal notification created and delivered to staff."
      );
      setTitle("");
      setMessage("");
      setIncidentId("");
      onCreated();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not create notification");
    } finally {
      setBusy(false);
    }
  };

  return (
    <form onSubmit={submit} className="space-y-3 px-5 pb-5">
      <div className="grid grid-cols-2 gap-2">
        {(["internal", "public_alert"] as const).map((k) => (
          <button
            key={k}
            type="button"
            onClick={() => setKind(k)}
            className={cn(
              "rounded-xl border px-3 py-2.5 text-left text-xs transition",
              kind === k ? "border-sky-400/45 bg-sky-400/[0.09] text-sky-100" : "border-white/[0.07] bg-white/[0.02] text-slate-400 hover:border-white/20"
            )}
          >
            <span className="flex items-center gap-1.5 font-medium">
              {k === "internal" ? <Bell className="h-3.5 w-3.5" /> : <Megaphone className="h-3.5 w-3.5" />}
              {k === "internal" ? "Internal note" : "Public alert draft"}
            </span>
            <span className="mt-1 block text-[10px] leading-relaxed text-slate-500">{k === "internal" ? "Staff only, no approval needed" : "Always starts as pending approval"}</span>
          </button>
        ))}
      </div>
      <label className="block">
        <span className="mb-1 block text-[10px] font-semibold uppercase tracking-wider text-slate-500">Title</span>
        <input value={title} onChange={(e) => setTitle(e.target.value)} maxLength={200} placeholder="Short headline" className="input-base text-xs" />
      </label>
      <label className="block">
        <span className="mb-1 block text-[10px] font-semibold uppercase tracking-wider text-slate-500">Message</span>
        <textarea value={message} onChange={(e) => setMessage(e.target.value)} rows={3} maxLength={4000} placeholder="Plain-language message. Never include reporter names, phone numbers or exact coordinates." className="input-base resize-none text-xs" />
      </label>
      <label className="block">
        <span className="mb-1 block text-[10px] font-semibold uppercase tracking-wider text-slate-500">Linked incident ID (optional)</span>
        <input value={incidentId} onChange={(e) => setIncidentId(e.target.value)} placeholder="Paste an incident UUID" className="input-base font-mono text-xs" />
      </label>
      {error && <p className="rounded-lg border border-red-400/25 bg-red-400/10 px-3 py-2 text-xs text-red-200" role="alert">{error}</p>}
      {success && <p className="rounded-lg border border-emerald-400/25 bg-emerald-400/10 px-3 py-2 text-xs text-emerald-200" role="status">{success}</p>}
      <Button type="submit" size="sm" loading={busy} className="w-full">
        {!busy && <Plus className="h-3.5 w-3.5" />} Create {kind === "public_alert" ? "public alert draft" : "internal notification"}
      </Button>
      <p className="text-[10px] leading-relaxed text-slate-500">Administrators only. Public alerts always require approval — even when created by an admin — before they are delivered.</p>
    </form>
  );
}

export default function AlertsPage() {
  const { user, ready, isStaff, isAdmin } = useAuth();
  const [tab, setTab] = useState<Tab>("pending");
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  const enabled = ready && !!user;
  const list = useApi(() => api.notifications({ limit: 150 }), [user?.id ?? "anon", ready], enabled);

  useWs("incidents", (event) => {
    if (enabled && (event.type.startsWith("alert.") || event.type === "notification.draft_created")) list.reload();
  }, enabled);

  const { pending, decided, internal } = useMemo(() => {
    const all = list.data ?? [];
    const publicAlerts = all.filter((n) => n.kind === "public_alert");
    return {
      pending: publicAlerts.filter((n) => n.approval_state === "pending"),
      decided: publicAlerts.filter((n) => n.approval_state !== "pending"),
      internal: all.filter((n) => n.kind !== "public_alert"),
    };
  }, [list.data]);

  const approve = async (alert: NotificationOut, note: string) => {
    setBusyKey(`approve-${alert.id}`);
    setError(null);
    setSuccess(null);
    try {
      await api.approveNotification(alert.id, note || undefined);
      setSuccess(`“${alert.title}” approved and delivered in-app. The decision is recorded in the audit log.`);
      list.reload();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Approval failed");
      list.reload();
    } finally {
      setBusyKey(null);
    }
  };

  const reject = async (alert: NotificationOut, reason: string) => {
    setBusyKey(`reject-${alert.id}`);
    setError(null);
    setSuccess(null);
    try {
      await api.rejectNotification(alert.id, reason);
      setSuccess(`“${alert.title}” was rejected and will not be published.`);
      list.reload();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Rejection failed");
      list.reload();
    } finally {
      setBusyKey(null);
    }
  };

  const tabs: { key: Tab; label: string; count: number; icon: typeof Inbox }[] = [
    { key: "pending", label: "Pending approval", count: pending.length, icon: Clock },
    { key: "decided", label: "Decision history", count: decided.length, icon: ShieldCheck },
    { key: "internal", label: "Internal notifications", count: internal.length, icon: Bell },
  ];

  const activeItems = tab === "pending" ? pending : tab === "decided" ? decided : internal;
  const activeStaff = isStaff;

  return (
    <AppShell>
      <div className="mb-6 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="mb-1 text-[11px] font-semibold uppercase tracking-[0.18em] text-sky-300/80">Human-in-the-loop alerting</p>
          <h1 className="font-display text-2xl font-semibold tracking-tight text-white sm:text-[28px]">Alerts &amp; Approvals</h1>
          <p className="mt-1.5 max-w-2xl text-sm leading-relaxed text-slate-400">
            Public alerts are drafted by the Notification agent only after deterministic safety checks pass — and they are <span className="text-slate-200">never published until a human reviewer approves them</span>. Every approval and rejection is written to the audit log.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Badge color="#fbbf24" dot>
            {pending.length} pending
          </Badge>
          <Badge color="#34d399">{decided.filter((n) => n.approval_state === "approved").length} approved</Badge>
          <Badge color="#fb7185">{decided.filter((n) => n.approval_state === "rejected").length} rejected</Badge>
        </div>
      </div>

      <div className="mb-5 flex items-start gap-3 rounded-2xl border border-sky-400/20 bg-sky-400/[0.05] px-4 py-3.5 text-xs leading-relaxed text-slate-300">
        <ShieldAlert className="mt-0.5 h-4.5 w-4.5 shrink-0 text-sky-300" />
        <div>
          <span className="font-semibold text-slate-100">How the approval gate works.</span> The Safety Compliance agent validates every public alert draft outside any LLM control: category agreement, confidence threshold, Karachi bounds, no duplicate pending alert, no personal data. Drafts that fail are dropped and the reason is logged. Even a passing draft is stored as <span className="font-mono text-amber-200">pending</span> and remains private until approved here. SafeStreets AI never contacts emergency services or publishes to external channels automatically.
        </div>
      </div>

      {!ready ? (
        <Panel>
          <div className="space-y-3 p-5">
            <Skeleton className="h-8 w-56" />
            <Skeleton className="h-32 w-full" />
          </div>
        </Panel>
      ) : !user ? (
        <Panel>
          <EmptyState
            icon={<Lock className="h-5 w-5" />}
            title="Sign in to review alerts"
            message="The alerts queue is restricted to authenticated staff. Sign in with a reviewer or administrator account to approve or reject public alert drafts. Demo accounts are available on the sign-in page when Demo Mode is on."
            action={
              <Link href="/login?next=/alerts">
                <Button size="sm">Sign in</Button>
              </Link>
            }
          />
        </Panel>
      ) : (
        <>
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

          {!activeStaff && (
            <div className="mb-4 flex items-start gap-2 rounded-2xl border border-white/[0.08] bg-white/[0.02] px-4 py-3 text-xs leading-relaxed text-slate-400">
              <Info className="mt-0.5 h-4 w-4 shrink-0 text-sky-300" />
              You are signed in as <span className="font-medium text-slate-200">{user.name}</span> (citizen). You only see notifications addressed directly to you. Public alert drafts and the approval queue are visible to reviewers and administrators.
            </div>
          )}

          <div className="grid grid-cols-1 gap-5 xl:grid-cols-12">
            <div className={cn("flex flex-col gap-4", activeStaff && isAdmin ? "xl:col-span-8" : "xl:col-span-12")}>
              {/* Tabs */}
              <div className="flex flex-wrap gap-1.5 rounded-2xl border border-white/[0.06] bg-white/[0.02] p-1.5">
                {tabs
                  .filter((t) => activeStaff || t.key !== "pending" || true)
                  .map((t) => {
                    const Icon = t.icon;
                    return (
                      <button
                        key={t.key}
                        type="button"
                        onClick={() => setTab(t.key)}
                        className={cn(
                          "inline-flex flex-1 items-center justify-center gap-2 whitespace-nowrap rounded-xl px-3 py-2 text-xs font-medium transition",
                          tab === t.key ? "bg-blue-600 text-white" : "text-slate-400 hover:bg-white/[0.04] hover:text-slate-200"
                        )}
                      >
                        <Icon className="h-3.5 w-3.5" /> {t.label}
                        <span className={cn("rounded-full px-1.5 py-px text-[10px] font-semibold", tab === t.key ? "bg-sky-400/20 text-sky-100" : "bg-white/[0.06] text-slate-400")}>{t.count}</span>
                      </button>
                    );
                  })}
              </div>

              {list.error && !list.data ? (
                <Panel>
                  <ErrorState message={list.error} onRetry={list.reload} />
                </Panel>
              ) : list.loading && !list.data ? (
                <div className="space-y-3">
                  <Skeleton className="h-40 w-full" />
                  <Skeleton className="h-40 w-full" />
                </div>
              ) : activeItems.length === 0 ? (
                <Panel>
                  <EmptyState
                    icon={tab === "pending" ? <CheckCircle2 className="h-5 w-5" /> : <Inbox className="h-5 w-5" />}
                    title={
                      tab === "pending"
                        ? "No public alerts are waiting for approval"
                        : tab === "decided"
                          ? "No decisions recorded yet"
                          : "No internal notifications"
                    }
                    message={
                      tab === "pending"
                        ? "When the agent workflow assesses a high-risk report and deterministic safety checks pass, a draft appears here for a human decision. Nothing is ever published automatically."
                        : tab === "decided"
                          ? "Approved and rejected public alert drafts will be listed here with who decided and when."
                          : "Internal notifications are staff-only messages and workflow summaries (for example, escalation briefs for critical reports)."
                    }
                  />
                </Panel>
              ) : (
                <div className="space-y-3">
                  {activeItems.map((alert) => (
                    <AlertCard key={alert.id} alert={alert} busyKey={busyKey} onApprove={approve} onReject={reject} />
                  ))}
                </div>
              )}
            </div>

            {/* Admin create panel */}
            {activeStaff && isAdmin && (
              <div className="xl:col-span-4">
                <Panel className="xl:sticky xl:top-20">
                  <PanelHeader title="Create notification" subtitle="Administrators can post internal notes or draft a public alert" icon={<Send className="h-4 w-4" />} />
                  <CreateNotificationForm onCreated={list.reload} />
                </Panel>
              </div>
            )}
          </div>

          {activeStaff && !isAdmin && (
            <p className="mt-4 px-1 text-[11px] leading-relaxed text-slate-500">
              Reviewers can approve or reject public alert drafts. Creating manual notifications (and viewing audit logs or user lists) is restricted to administrators.
            </p>
          )}
        </>
      )}
    </AppShell>
  );
}
