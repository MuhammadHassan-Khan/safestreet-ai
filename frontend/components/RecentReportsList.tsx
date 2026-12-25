"use client";

import { ArrowUpRight, FlaskConical, MessageSquareText } from "lucide-react";
import Link from "next/link";

import { CategoryGlyph } from "@/components/CategoryIcon";
import { Badge, EmptyState, RiskBadge, Skeleton, StatusBadge } from "@/components/ui";
import { categoryLabel, relativeTime, truncate } from "@/lib/format";
import type { IncidentSummary } from "@/types";

export function RecentReportsList({
  incidents,
  loading = false,
  limit,
  dense = false,
  showDescription = true,
}: {
  incidents: IncidentSummary[];
  loading?: boolean;
  limit?: number;
  dense?: boolean;
  showDescription?: boolean;
}) {
  if (loading) {
    return (
      <div className="space-y-2.5 px-5 pb-5">
        {[0, 1, 2, 3].map((i) => (
          <div key={i} className="flex items-center gap-3 rounded-xl border border-white/[0.05] bg-white/[0.02] p-3">
            <Skeleton className="h-9 w-9 !rounded-xl" />
            <div className="flex-1">
              <Skeleton className="h-3.5 w-1/2" />
              <Skeleton className="mt-2 h-3 w-3/4" />
            </div>
          </div>
        ))}
      </div>
    );
  }
  const rows = limit ? incidents.slice(0, limit) : incidents;
  if (rows.length === 0) {
    return (
      <EmptyState
        icon={<MessageSquareText className="h-5 w-5" />}
        title="No reports match yet"
        message="Submitted incidents will appear here with their risk and verification state."
        className="pb-8"
      />
    );
  }
  return (
    <div className="space-y-2 px-4 pb-5 sm:px-5">
      {rows.map((incident) => (
        <Link
          key={incident.id}
          href={`/incidents/${incident.id}`}
          className="group flex items-start gap-3 rounded-xl border border-white/[0.05] bg-white/[0.02] p-3 transition hover:border-sky-400/25 hover:bg-white/[0.04]"
        >
          <CategoryGlyph category={incident.category} size={dense ? "sm" : "md"} />
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
              <span className="text-[13px] font-medium text-slate-100 group-hover:text-sky-200">{categoryLabel(incident.category)}</span>
              <span className="font-mono text-[10px] text-slate-500">{incident.tracking_id}</span>
              {incident.is_synthetic && (
                <span className="inline-flex items-center gap-1 rounded-full border border-amber-400/25 bg-amber-400/10 px-1.5 py-0.5 text-[9px] font-semibold uppercase tracking-wide text-amber-300">
                  <FlaskConical className="h-2.5 w-2.5" /> Demo
                </span>
              )}
            </div>
            {showDescription && (
              <p className="mt-1 text-xs leading-relaxed text-slate-400">{truncate(incident.description, dense ? 92 : 130)}</p>
            )}
            <div className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-[11px] text-slate-500">
              <span>{incident.location?.area || incident.location?.zone_name || "Karachi"}</span>
              <span className="text-slate-700">•</span>
              <span>{relativeTime(incident.created_at)}</span>
            </div>
          </div>
          <div className="flex shrink-0 flex-col items-end gap-1.5">
            <StatusBadge status={incident.status} />
            {incident.risk_level && <RiskBadge level={incident.risk_level} />}
            <ArrowUpRight className="hidden h-3.5 w-3.5 text-slate-600 transition group-hover:block group-hover:text-sky-300" />
          </div>
        </Link>
      ))}
    </div>
  );
}

export function IncidentMetaBadges({ incident }: { incident: IncidentSummary }) {
  return (
    <div className="flex flex-wrap items-center gap-1.5">
      <StatusBadge status={incident.status} />
      {incident.risk_level && <RiskBadge level={incident.risk_level} />}
      {incident.verification_status && (
        <Badge color="#38bdf8">{incident.verification_status.replace(/_/g, " ")}</Badge>
      )}
    </div>
  );
}
