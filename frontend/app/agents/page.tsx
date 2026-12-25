"use client";

import { Activity, Bot, ChevronDown, ChevronRight, Clock, Cpu, GitBranch, Layers, ListTree, Radio, ShieldCheck, Sparkles, Workflow } from "lucide-react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Suspense, useEffect, useMemo, useState } from "react";

import { AppShell } from "@/components/AppShell";
import { AgentMonitor } from "@/components/AgentMonitor";
import { AgentStatePill, Badge, Button, EmptyState, ErrorState, LiveIndicator, Panel, PanelHeader, Skeleton } from "@/components/ui";
import { api } from "@/lib/api";
import { AGENT_STATE_META } from "@/lib/constants";
import { cn, formatDateTime, prettyEventType, relativeTime } from "@/lib/format";
import { useApi, useWs } from "@/lib/hooks";
import type { AgentExecution, AgentStatus, WorkflowDetail } from "@/types";

const TIER_LABELS: Record<string, string> = {
  orchestrator: "Orchestration",
  core: "Core triage",
  support: "Support & response",
  optional: "Optional",
};

function AgentCard({ agent }: { agent: AgentStatus }) {
  const meta = AGENT_STATE_META[agent.state] ?? AGENT_STATE_META.idle;
  return (
    <div className="rounded-2xl border border-white/[0.07] bg-white/[0.02] p-4 transition hover:border-sky-400/25 hover:bg-white/[0.035]">
      <div className="flex items-start justify-between gap-2">
        <div className="flex items-center gap-2.5">
          <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl border border-sky-400/15 bg-sky-400/10 text-sky-300">
            {agent.id === "orchestrator" ? <Workflow className="h-4 w-4" /> : agent.id === "safety_compliance" ? <ShieldCheck className="h-4 w-4" /> : <Bot className="h-4 w-4" />}
          </span>
          <div className="min-w-0">
            <p className="truncate text-[13px] font-semibold text-slate-100">{agent.name}</p>
            <p className="font-mono text-[10px] uppercase tracking-wide text-slate-500">{agent.id}</p>
          </div>
        </div>
        <AgentStatePill state={agent.state} />
      </div>
      <p className="mt-3 text-xs leading-relaxed text-slate-400">{agent.role}</p>
      {agent.last_message && (
        <p className="mt-2.5 line-clamp-2 rounded-lg border border-white/[0.05] bg-black/20 px-2.5 py-2 text-[11px] leading-relaxed text-slate-400" title={agent.last_message}>
          {agent.last_message}
        </p>
      )}
      <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1 text-[10px] text-slate-500">
        <span className="rounded-full bg-white/[0.05] px-1.5 py-0.5 font-medium text-slate-400">{TIER_LABELS[agent.tier] ?? agent.tier}</span>
        <span>{agent.total_runs} run{agent.total_runs === 1 ? "" : "s"}</span>
        {agent.failed_runs > 0 && <span className="text-red-300">{agent.failed_runs} failed</span>}
        {agent.last_run_at && <span title={formatDateTime(agent.last_run_at)}>last {relativeTime(agent.last_run_at)}</span>}
        {agent.optional && <span className="text-slate-600">optional</span>}
      </div>
    </div>
  );
}

function ExecutionRow({ exec }: { exec: AgentExecution }) {
  const [open, setOpen] = useState(false);
  const color = exec.status === "completed" ? "#34d399" : exec.status === "failed" ? "#f87171" : exec.status === "skipped" ? "#94a3b8" : "#38bdf8";
  const summary = String(exec.result?.summary ?? exec.error_summary ?? "No summary recorded.");
  const hasDetail = Object.keys(exec.result ?? {}).length > 0;
  return (
    <div className="rounded-xl border border-white/[0.06] bg-white/[0.02]">
      <button type="button" onClick={() => setOpen((o) => !o)} className="flex w-full items-start gap-3 px-3.5 py-3 text-left" aria-expanded={open}>
        <span className="mt-1 h-2 w-2 shrink-0 rounded-full" style={{ backgroundColor: color }} />
        <span className="min-w-0 flex-1">
          <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
            <span className="text-[13px] font-medium text-slate-100">{exec.agent_name}</span>
            <Badge color={color} className="!py-0 !text-[10px]">
              {exec.status.replace(/_/g, " ")}
            </Badge>
            {exec.attempt > 1 && <Badge color="#fbbf24" className="!py-0 !text-[10px]">attempt {exec.attempt}</Badge>}
          </span>
          <span className="mt-1 block text-xs leading-relaxed text-slate-400">{summary}</span>
        </span>
        <span className="flex shrink-0 items-center gap-2 text-[10px] text-slate-500">
          <span className="font-mono">{exec.duration_ms != null ? `${exec.duration_ms} ms` : "—"}</span>
          {hasDetail && (open ? <ChevronDown className="h-3.5 w-3.5" /> : <ChevronRight className="h-3.5 w-3.5" />)}
        </span>
      </button>
      {open && hasDetail && (
        <div className="border-t border-white/[0.06] px-3.5 py-3">
          <p className="mb-1.5 text-[10px] font-semibold uppercase tracking-wider text-slate-500">Structured result</p>
          <pre className="max-h-64 overflow-auto rounded-lg bg-black/35 p-3 font-mono text-[10px] leading-relaxed text-slate-300">{JSON.stringify(exec.result, null, 2)}</pre>
          <p className="mt-2 text-[10px] text-slate-500">
            Started {formatDateTime(exec.started_at)} · ended {exec.ended_at ? formatDateTime(exec.ended_at) : "—"} · execution {exec.id.slice(0, 8)}…
          </p>
        </div>
      )}
    </div>
  );
}

function AgentsInner() {
  const searchParams = useSearchParams();
  const initialWorkflow = searchParams.get("workflow");
  const [selected, setSelected] = useState<string | null>(initialWorkflow);

  const agents = useApi(() => api.agents(), []);
  const workflows = useApi(() => api.workflows({ limit: 20 }), []);
  const workflow = useApi(() => (selected ? api.workflow(selected) : Promise.resolve(null)), [selected]);

  useEffect(() => {
    if (initialWorkflow) setSelected(initialWorkflow);
  }, [initialWorkflow]);

  const wsStatus = useWs("agents", (event) => {
    if (event.type === "workflow.completed" || event.type === "workflow.started" || event.type === "agent.failed" || event.type === "agent.retrying") {
      agents.reload();
      workflows.reload();
      if (event.workflow_id && event.workflow_id === selected) workflow.reload();
    }
  });

  const roster = agents.data?.agents ?? [];
  const runningCount = roster.filter((a) => a.state === "running").length;
  const waitingCount = roster.filter((a) => a.state === "waiting_approval").length;
  const selectedSummary = workflow.data?.summary;

  const counts = useMemo(() => {
    const totalRuns = roster.reduce((sum, a) => sum + a.total_runs, 0);
    const failedRuns = roster.reduce((sum, a) => sum + a.failed_runs, 0);
    return { totalRuns, failedRuns };
  }, [roster]);

  return (
    <AppShell>
      <div className="mb-6 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="mb-1 text-[11px] font-semibold uppercase tracking-[0.18em] text-sky-300/80">Explainable automation</p>
          <h1 className="font-display text-2xl font-semibold tracking-tight text-white sm:text-[28px]">Agent Activity</h1>
          <p className="mt-1.5 max-w-2xl text-sm leading-relaxed text-slate-400">
            Nine specialised agents run a deterministic workflow for each report: an orchestrator plus classification, image analysis, geospatial, verification, risk, safety compliance, emergency escalation and notification agents. Every step is timed, validated and logged.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Badge color={wsStatus === "connected" ? "#34d399" : "#94a3b8"} dot>
            <Radio className="h-3 w-3" /> /ws/agents {wsStatus === "connected" ? "live" : wsStatus}
          </Badge>
          <Badge color="#38bdf8">{roster.length || 9} agents</Badge>
          <Badge color="#fbbf24">{waitingCount} awaiting human approval</Badge>
        </div>
      </div>

      {/* Roster */}
      <div className="mb-5 grid grid-cols-1 gap-4 sm:grid-cols-3">
        <Panel className="p-4">
          <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">Recorded agent executions</p>
          <p className="mt-1.5 font-display text-2xl font-semibold text-white">{agents.loading && !agents.data ? "…" : counts.totalRuns}</p>
          <p className="mt-1 text-[11px] text-slate-500">{runningCount} running now · {counts.failedRuns} failed in total</p>
        </Panel>
        <Panel className="p-4">
          <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">Workflow runs</p>
          <p className="mt-1.5 font-display text-2xl font-semibold text-white">{workflows.data ? workflows.data.length : "…"}</p>
          <p className="mt-1 text-[11px] text-slate-500">Most recent {workflows.data?.length ?? 0} runs shown · newest first</p>
        </Panel>
        <Panel className="p-4">
          <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">Human-in-the-loop gate</p>
          <p className="mt-1.5 font-display text-2xl font-semibold text-amber-300">{agents.data?.pending_approvals ?? "…"}</p>
          <p className="mt-1 text-[11px] text-slate-500">
            public alert drafts pending ·{" "}
            <Link href="/alerts" className="text-sky-300 hover:text-sky-200">
              review alerts →
            </Link>
          </p>
        </Panel>
      </div>

      <Panel className="mb-5">
        <PanelHeader
          title="Agent roster"
          subtitle="Live state derived from the most recent persisted execution of each agent"
          icon={<Layers className="h-4 w-4" />}
          action={
            <Button variant="ghost" size="sm" onClick={() => { agents.reload(); workflows.reload(); }}>
              Refresh
            </Button>
          }
        />
        <div className="px-5 pb-5">
          {agents.error && !agents.data ? (
            <ErrorState message={agents.error} onRetry={agents.reload} />
          ) : agents.loading && !agents.data ? (
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3">
              {Array.from({ length: 9 }).map((_, i) => (
                <Skeleton key={i} className="h-40" />
              ))}
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3">
              {roster.map((agent) => (
                <AgentCard key={agent.id} agent={agent} />
              ))}
            </div>
          )}
        </div>
      </Panel>

      <div className="grid grid-cols-1 gap-5 xl:grid-cols-12">
        {/* Workflows */}
        <div className="flex flex-col gap-5 xl:col-span-7">
          <Panel>
            <PanelHeader title="Workflow runs" subtitle="Click a run to inspect every agent execution and its structured output" icon={<ListTree className="h-4 w-4" />} />
            <div className="max-h-[360px] space-y-2 overflow-y-auto px-4 pb-5 sm:px-5">
              {workflows.error && !workflows.data ? (
                <ErrorState message={workflows.error} onRetry={workflows.reload} />
              ) : workflows.loading && !workflows.data ? (
                <div className="space-y-2">
                  {[0, 1, 2, 3, 4].map((i) => (
                    <Skeleton key={i} className="h-16" />
                  ))}
                </div>
              ) : (workflows.data?.length ?? 0) === 0 ? (
                <EmptyState icon={<GitBranch className="h-5 w-5" />} title="No workflow runs yet" message="Submit a report to trigger the multi-agent workflow." />
              ) : (
                workflows.data!.map((wf) => {
                  const active = wf.id === selected;
                  const statusColor = wf.status === "completed" ? "#34d399" : wf.status === "completed_with_errors" ? "#fbbf24" : wf.status === "failed" ? "#f87171" : "#38bdf8";
                  return (
                    <button
                      key={wf.id}
                      type="button"
                      onClick={() => setSelected(wf.id)}
                      className={cn(
                        "flex w-full flex-wrap items-center justify-between gap-2 rounded-xl border px-3.5 py-3 text-left transition",
                        active ? "border-sky-400/45 bg-sky-400/[0.08]" : "border-white/[0.06] bg-white/[0.02] hover:border-sky-400/25 hover:bg-white/[0.04]"
                      )}
                    >
                      <span className="min-w-0">
                        <span className="flex flex-wrap items-center gap-2">
                          <span className="font-mono text-[11px] text-sky-300">{wf.id.slice(0, 8)}…</span>
                          <Badge color={statusColor} dot>
                            {wf.status.replace(/_/g, " ")}
                          </Badge>
                          {wf.summary?.risk_level && <Badge>{String(wf.summary.risk_level)} risk</Badge>}
                          {wf.summary?.public_alert_draft_created && <Badge color="#fbbf24">alert draft</Badge>}
                        </span>
                        <span className="mt-1 block text-[11px] text-slate-500">
                          Started {formatDateTime(wf.started_at)} · {relativeTime(wf.started_at)} · {(wf.finished_at && wf.started_at ? Math.max(0, new Date(wf.finished_at).getTime() - new Date(wf.started_at).getTime()) : null) ?? "…"} ms total
                        </span>
                      </span>
                      <ChevronRight className={cn("h-4 w-4 shrink-0 text-slate-500 transition", active && "rotate-90 text-sky-300")} />
                    </button>
                  );
                })
              )}
            </div>
          </Panel>

          {selected && (
            <Panel>
              <PanelHeader
                title="Workflow detail"
                subtitle={selected ? `Correlation ID ${selected}` : undefined}
                icon={<Cpu className="h-4 w-4" />}
                action={
                  workflow.data?.incident_id ? (
                    <Link href={`/incidents/${workflow.data.incident_id}`} className="text-[11px] font-medium text-sky-300 hover:text-sky-200">
                      Open incident →
                    </Link>
                  ) : undefined
                }
              />
              <div className="px-5 pb-5">
                {workflow.error ? (
                  <ErrorState message={workflow.error} onRetry={workflow.reload} className="!py-6" />
                ) : workflow.loading && !workflow.data ? (
                  <div className="space-y-2">
                    {[0, 1, 2, 3].map((i) => (
                      <Skeleton key={i} className="h-14" />
                    ))}
                  </div>
                ) : workflow.data ? (
                  <WorkflowDetailView detail={workflow.data} />
                ) : null}
              </div>
            </Panel>
          )}

          {!selected && (
            <Panel className="p-5">
              <p className="flex items-center gap-2 text-sm text-slate-300">
                <Activity className="h-4 w-4 text-sky-300" /> Select a workflow run above to inspect each agent&apos;s timing, status and structured output.
              </p>
            </Panel>
          )}
        </div>

        {/* Live feed */}
        <div className="xl:col-span-5">
          <Panel className="xl:sticky xl:top-20">
            <PanelHeader
              title="Live event stream"
              subtitle="Every agent start, completion, retry, failure and the final workflow outcome — streamed over /ws/agents"
              icon={<Radio className="h-4 w-4" />}
              action={<LiveIndicator connected={wsStatus === "connected"} label={wsStatus === "connected" ? "Connected" : wsStatus === "connecting" ? "Connecting…" : "Reconnecting…"} />}
            />
            <div className="border-t border-white/[0.06]">
              <AgentMonitor showRoster={false} maxFeed={60} />
            </div>
          </Panel>
        </div>
      </div>
    </AppShell>
  );
}

function WorkflowDetailView({ detail }: { detail: WorkflowDetail }) {
  const summary = detail.summary;
  const failed = summary?.failed_agents ?? [];
  return (
    <div className="space-y-4">
      <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
        <div className="rounded-xl border border-white/[0.06] bg-white/[0.02] px-3.5 py-3">
          <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">Safety compliance decision</p>
          <p className="mt-1 text-xs leading-relaxed text-slate-200">{summary?.safety_decision ?? "Not recorded"}</p>
        </div>
        <div className="rounded-xl border border-white/[0.06] bg-white/[0.02] px-3.5 py-3">
          <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">Outcome summary</p>
          <p className="mt-1 text-xs leading-relaxed text-slate-200">
            Risk <span className="font-medium">{summary?.risk_level ?? "unassessed"}</span>
            {summary?.risk_score != null ? ` (${Number(summary.risk_score).toFixed(0)}/100)` : ""} · verification{" "}
            <span className="font-medium">{String(summary?.verification_status ?? "unknown").replace(/_/g, " ")}</span> · public alert draft{" "}
            <span className="font-medium">{summary?.public_alert_draft_created ? "created (pending human approval)" : "not created"}</span>
          </p>
        </div>
      </div>

      {failed.length > 0 ? (
        <div className="rounded-xl border border-red-400/20 bg-red-400/[0.06] px-3.5 py-2.5 text-xs text-red-200">
          Failed agents: {failed.join(", ")}. The orchestrator continued with graceful degradation; missing outputs are not fabricated.
        </div>
      ) : (
        <div className="rounded-xl border border-emerald-400/20 bg-emerald-400/[0.05] px-3.5 py-2.5 text-xs text-emerald-200">
          All required agents completed without failure.
        </div>
      )}

      <div>
        <p className="mb-2 flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-wider text-slate-500">
          <Clock className="h-3.5 w-3.5" /> Executions ({detail.executions.length}) — click to expand structured output
        </p>
        <div className="space-y-2">
          {detail.executions.map((exec) => (
            <ExecutionRow key={exec.id} exec={exec} />
          ))}
        </div>
      </div>

      <div>
        <p className="mb-2 flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-wider text-slate-500">
          <Sparkles className="h-3.5 w-3.5" /> Persisted event log ({detail.logs.length})
        </p>
        <div className="max-h-64 space-y-1 overflow-y-auto rounded-xl border border-white/[0.06] bg-black/20 p-2.5">
          {detail.logs.length === 0 ? (
            <p className="px-1 py-2 text-xs text-slate-500">No logs persisted for this workflow.</p>
          ) : (
            detail.logs.map((log) => (
              <div key={log.id} className="flex items-start gap-2.5 rounded-lg px-2 py-1.5 text-[11px] hover:bg-white/[0.03]">
                <span className="mt-0.5 shrink-0 font-mono text-[10px] text-slate-600">{new Date(log.created_at).toLocaleTimeString(undefined, { hour12: false })}</span>
                <span className="shrink-0 rounded bg-white/[0.05] px-1.5 py-px font-mono text-[9px] uppercase tracking-wide text-slate-400">{prettyEventType(log.event_type)}</span>
                <span className="min-w-0 flex-1 leading-relaxed text-slate-400">{log.message}</span>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
}

export default function AgentsPage() {
  return (
    <Suspense
      fallback={
        <AppShell>
          <div className="space-y-3">
            <Skeleton className="h-10 w-64" />
            <Skeleton className="h-96 w-full" />
          </div>
        </AppShell>
      }
    >
      <AgentsInner />
    </Suspense>
  );
}
