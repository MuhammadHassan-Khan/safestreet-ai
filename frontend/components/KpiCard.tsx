"use client";

import type { LucideIcon } from "lucide-react";

import { Panel, Skeleton } from "@/components/ui";
import { cn } from "@/lib/format";

const TONES: Record<string, { icon: string; bar: string }> = {
  cyan: { icon: "border-blue-400/20 bg-blue-400/10 text-blue-300", bar: "bg-blue-500" },
  red: { icon: "border-red-400/20 bg-red-400/10 text-red-300", bar: "bg-red-400" },
  green: { icon: "border-emerald-400/20 bg-emerald-400/10 text-emerald-300", bar: "bg-emerald-400" },
  violet: { icon: "border-sky-400/20 bg-sky-400/10 text-sky-300", bar: "bg-sky-400" },
};

export function KpiCard({
  label,
  value,
  sub,
  icon: Icon,
  tone = "cyan",
  loading = false,
  progress,
  hint,
}: {
  label: string;
  value: string | number;
  sub?: string;
  icon: LucideIcon;
  tone?: keyof typeof TONES;
  loading?: boolean;
  progress?: number; // 0-100
  hint?: string;
}) {
  const t = TONES[tone] ?? TONES.cyan;
  return (
    <Panel className="panel-hover overflow-hidden p-5" title={hint}>
      <div className="relative z-10 flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-slate-400">{label}</p>
          {loading ? (
            <>
              <Skeleton className="mt-3 h-9 w-24" />
              <Skeleton className="mt-2.5 h-3 w-32" />
            </>
          ) : (
            <>
              <p className="mt-2.5 font-display text-[34px] font-semibold leading-none tracking-tight text-white">{value}</p>
              {sub && <p className="mt-2.5 text-xs text-slate-400">{sub}</p>}
            </>
          )}
        </div>
        <span className={cn("grid h-11 w-11 shrink-0 place-items-center rounded-2xl border", t.icon)}>
          <Icon className="h-5 w-5" strokeWidth={1.9} />
        </span>
      </div>
      {typeof progress === "number" && !loading && (
        <div className="relative z-10 mt-4">
          <div className="h-1.5 w-full overflow-hidden rounded-full bg-white/[0.06]">
            <div
              className={cn("h-full rounded-full transition-all duration-700", t.bar)}
              style={{ width: `${Math.max(0, Math.min(100, progress))}%` }}
            />
          </div>
        </div>
      )}
    </Panel>
  );
}
