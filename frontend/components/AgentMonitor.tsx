"use client";

import { Activity, Radio } from "lucide-react";
import { useMemo, useState } from "react";

import { AgentStatePill, LiveIndicator, Panel, PanelHeader, Skeleton } from "@/components/ui";
import { api } from "@/lib/api";
import { AGENT_STATE_META } from "@/lib/constants";
import { cn, prettyEventType, relativeTime } from "@/lib/format";
import { useApi, useWs } from "@/lib/hooks";
import type { AgentLog, WsEvent } from "@/types";

function eventColor(type: string): string {
  if (type.includes("failed")) return "bg-red-400";
  if (type.includes("retry")) return "bg-amber-400";
  if (type.includes("started")) return "bg-sky-400";
  if (type.includes("completed")) return "bg-emerald-400";
  if (type.includes("skipped")) return "bg-slate-500";
  if (type.includes("approval")) return "bg-amber-300";
  return "bg-violet-400";
}

function agentName(id: string | null | undefined): string {
  if (!id) return "system";
  return id.replace(/_/g, " ");
}

export function AgentMonitor({
  compact = false,
  showRoster = true,
  maxFeed,
}: {
  compact?: boolean;
  showRoster?: boolean;
  maxFeed?: number;
}) {
  const agents = useApi(() => api.agents(), []);
  const history = useApi(() => api.agentActivity({ limit: compact ? 10 : 40 }), []);
  const [live, setLive] = useState<WsEvent[]>([]);

  const status = useWs("agents", (event) => {
    setLive((prev) => [event, ...prev].slice(0, compact ? 24 : 60));
    if (event.type === "workflow.completed" || event.type === "agent.failed" || event.type === "agent.retrying") {
      agents.reload();
      history.reload();
    }
  });

  const feed = useMemo(() => {
    const liveItems = live.map((event) => ({
      key: event.event_id,
      type: event.type,
      message: event.message,
      agentId: event.agent_id,
      timestamp: event.timestamp,
      live: true,
    }));
    const historyItems = (history.data ?? []).map((log: AgentLog) => ({
      key: log.id,
      type: log.event_type,
      message: log.message,
      agentId: log.agent_id,
      timestamp: log.created_at,
      live: false,
    }));
    const seen = new Set<string>();
    const combined = [...liveItems, ...historyItems].filter((item) => {
      if (seen.has(item.key)) return false;
      seen.add(item.key);
      return true;
    });
    combined.sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime());
    return combined.slice(0, maxFeed ?? (compact ? 8 : 40));
  }, [live, history.data, compact, maxFeed]);

  return (
    <div>
      <PanelHeader
        title="Agent Activity Monitor"
        subtitle={compact ? "Real workflow events streamed from the backend" : undefined}
        icon={<Activity className="h-4 w-4" />}
        action={<LiveIndicator connected={status === "connected"} label={status === "connected" ? "Live events" : status === "connecting" ? "Connecting…" : "Reconnecting…"} />}
      />

      {showRoster && (
        <div className="px-5 pb-4">
          {agents.loading && !agents.data ? (
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
              {Array.from({ length: 6 }).map((_, i) => (
                <Skeleton key={i} className="h-16" />
              ))}
            </div>
          ) : (
            <div className={cn("grid gap-2", compact ? "grid-cols-2 sm:grid-cols-3" : "grid-cols-1 sm:grid-cols-2 xl:grid-cols-3")}>
              {(agents.data?.agents ?? []).map((agent) => {
                const meta = AGENT_STATE_META[agent.state] ?? AGENT_STATE_META.idle;
                return (
                  <div key={agent.id} className="rounded-xl border border-white/[0.06] bg-white/[0.02] px-3 py-2.5" title={agent.role}>
                    <div className="flex items-center justify-between gap-2">
                      <p className="truncate text-xs font-medium text-slate-100">{agent.name}</p>
                      <span className={cn("h-1.5 w-1.5 shrink-0 rounded-full", meta.dot)} />
                    </div>
                    <div className="mt-1 flex items-center justify-between gap-2">
                      <span className={cn("truncate text-[10px]", meta.color)}>{meta.label}</span>
                      <span className="shrink-0 text-[10px] text-slate-500">{agent.total_runs} run{agent.total_runs === 1 ? "" : "s"}</span>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      <div className="border-t border-white/[0.06] px-5 py-4">
        <div className="mb-2.5 flex items-center justify-between">
          <p className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
            <Radio className="h-3.5 w-3.5 text-sky-300" /> Event stream
          </p>
          {live.length > 0 && <span className="text-[10px] text-sky-300/80">{live.length} live event{live.length === 1 ? "" : "s"} received</span>}
        </div>
        <div className={cn("space-y-1 overflow-y-auto pr-1", compact ? "max-h-[230px]" : "max-h-[420px]")}>
          {history.loading && !history.data && feed.length === 0 ? (
            <div className="space-y-2">
              {[0, 1, 2, 3].map((i) => (
                <Skeleton key={i} className="h-10" />
              ))}
            </div>
          ) : feed.length === 0 ? (
            <p className="rounded-xl border border-dashed border-white/10 px-4 py-6 text-center text-xs text-slate-500">
              Waiting for workflow events. Submit a report to watch the agents run live.
            </p>
          ) : (
            feed.map((item) => (
              <div
                key={item.key}
                className={cn(
                  "flex items-start gap-2.5 rounded-lg px-2.5 py-2 text-xs transition",
                  item.live ? "animate-fade-up border border-sky-400/15 bg-sky-400/[0.05]" : "hover:bg-white/[0.03]"
                )}
              >
                <span className={cn("mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full", eventColor(item.type))} />
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                    <span className="font-medium text-slate-200">{prettyEventType(item.type)}</span>
                    <span className="rounded bg-white/[0.05] px-1.5 py-px font-mono text-[9px] uppercase tracking-wide text-slate-400">
                      {agentName(item.agentId)}
                    </span>
                    {item.live && <span className="text-[9px] font-semibold uppercase tracking-wider text-sky-300">live</span>}
                  </div>
                  <p className="mt-0.5 line-clamp-2 text-[11px] leading-relaxed text-slate-400">{item.message}</p>
                </div>
                <span className="mt-0.5 shrink-0 text-[10px] text-slate-600">{relativeTime(item.timestamp)}</span>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
}

export function AgentMonitorPanel({ compact = false }: { compact?: boolean }) {
  return (
    <Panel>
      <AgentMonitor compact={compact} />
    </Panel>
  );
}
