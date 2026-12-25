"use client";

import { Activity, ClipboardCheck, MapPin, ShieldAlert, Sparkles, TrendingUp } from "lucide-react";

import { Skeleton } from "@/components/ui";
import { riskLabel } from "@/lib/format";
import type { AnalyticsOverview, DashboardData } from "@/types";

interface Insight {
  icon: typeof Activity;
  title: string;
  body: string;
  tone: "red" | "amber" | "sky" | "violet" | "emerald";
}

const TONE_CLASSES: Record<Insight["tone"], string> = {
  red: "border-red-400/25 bg-red-400/10 text-red-300",
  amber: "border-amber-400/25 bg-amber-400/10 text-amber-300",
  sky: "border-sky-400/25 bg-sky-400/10 text-sky-300",
  violet: "border-violet-400/25 bg-violet-400/10 text-violet-300",
  emerald: "border-emerald-400/25 bg-emerald-400/10 text-emerald-300",
};

export function buildInsights(dashboard: DashboardData, overview?: AnalyticsOverview | null): Insight[] {
  const insights: Insight[] = [];
  const { kpis, safety_index } = dashboard;

  if (kpis.critical_incidents > 0) {
    insights.push({
      icon: ShieldAlert,
      title: `${kpis.critical_incidents} high-priority incident${kpis.critical_incidents === 1 ? "" : "s"} still active`,
      body: `High or critical rule-based risk and not yet resolved. Community Safety Index is ${safety_index.index}/100 (${safety_index.band}). Prioritise human review and approval-gated alerts.`,
      tone: kpis.critical_incidents >= 4 ? "red" : "amber",
    });
  } else {
    insights.push({
      icon: Activity,
      title: "No high-priority incidents open",
      body: `Community Safety Index is ${safety_index.index}/100 (${safety_index.band}). Keep monitoring new reports and corroborating signals.`,
      tone: "emerald",
    });
  }

  const topCategory = [...dashboard.category_breakdown].sort((a, b) => b.count - a.count)[0];
  if (topCategory && topCategory.count > 0) {
    insights.push({
      icon: TrendingUp,
      title: `${topCategory.label} is the most reported category`,
      body: `${topCategory.count} report${topCategory.count === 1 ? "" : "s"} in the current dataset. Use the analytics view to compare categories and verification status.`,
      tone: "sky",
    });
  }

  const topZone = overview?.by_zone?.[0];
  if (topZone) {
    insights.push({
      icon: MapPin,
      title: `Hotspot watch: ${topZone.zone}`,
      body: `${topZone.count} report${topZone.count === 1 ? "" : "s"} mapped to this zone. Locations on the public map are coarsened to protect reporters.`,
      tone: "violet",
    });
  }

  const verification = overview?.by_verification ?? [];
  const awaiting = verification.find((v) => v.status === "needs_human_review")?.count ?? 0;
  const unverified = verification.find((v) => v.status === "unverified")?.count ?? 0;
  if (awaiting + unverified > 0) {
    insights.push({
      icon: ClipboardCheck,
      title: `${awaiting + unverified} report${awaiting + unverified === 1 ? "" : "s"} need human verification`,
      body: `${awaiting} flagged for human review${awaiting === 1 ? "" : "s"} (possible duplicates or classification disagreement) and ${unverified} incomplete. Treat these as claims until verified.`,
      tone: "amber",
    });
  }

  const highestRisk = [...dashboard.risk_breakdown].sort((a, b) => {
    const order = ["critical", "high", "medium", "low"];
    return order.indexOf(a.level) - order.indexOf(b.level);
  })[0];
  if (highestRisk && highestRisk.count > 0) {
    insights.push({
      icon: Sparkles,
      title: `Highest-risk band: ${riskLabel(highestRisk.level)}`,
      body: `${highestRisk.count} report${highestRisk.count === 1 ? "" : "s"} currently assessed as ${riskLabel(highestRisk.level).toLowerCase()} by transparent rules (rules-v1). Scores are triage estimates, not validated predictions.`,
      tone: "sky",
    });
  }

  return insights.slice(0, 5);
}

export function SafetyInsights({
  dashboard,
  overview,
  loading,
}: {
  dashboard: DashboardData | null;
  overview?: AnalyticsOverview | null;
  loading?: boolean;
}) {
  if (loading || !dashboard) {
    return (
      <div className="space-y-3 px-5 pb-5">
        {[0, 1, 2].map((i) => (
          <div key={i} className="rounded-xl border border-white/[0.06] bg-white/[0.02] p-4">
            <Skeleton className="h-4 w-2/3" />
            <Skeleton className="mt-2 h-3 w-full" />
            <Skeleton className="mt-1.5 h-3 w-4/5" />
          </div>
        ))}
      </div>
    );
  }
  const insights = buildInsights(dashboard, overview);
  return (
    <div className="space-y-2.5 px-5 pb-5">
      {insights.map((insight) => {
        const Icon = insight.icon;
        return (
          <div key={insight.title} className="flex gap-3 rounded-xl border border-white/[0.06] bg-white/[0.02] p-3.5 transition hover:border-sky-400/20 hover:bg-white/[0.035]">
            <span className={`grid h-8 w-8 shrink-0 place-items-center rounded-lg border ${TONE_CLASSES[insight.tone]}`}>
              <Icon className="h-4 w-4" />
            </span>
            <div className="min-w-0">
              <p className="text-[13px] font-medium leading-snug text-slate-100">{insight.title}</p>
              <p className="mt-1 text-xs leading-relaxed text-slate-400">{insight.body}</p>
            </div>
          </div>
        );
      })}
      <p className="pt-1 text-[10px] leading-relaxed text-slate-500">
        Rule-based insights computed from current incident data. Not predictive; no validated accuracy claims.
      </p>
    </div>
  );
}
