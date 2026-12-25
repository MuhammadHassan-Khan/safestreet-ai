"use client";

import { BarChart3, Clock, Database, Gauge, Layers, MapPin, PieChart as PieIcon, ShieldCheck, Sparkles, TrendingUp } from "lucide-react";
import Link from "next/link";
import { useState } from "react";

import { AppShell } from "@/components/AppShell";
import { SafetyInsights } from "@/components/SafetyInsights";
import { CategoryBarChart, RiskDistribution, StatusDonut, TrendsLineChart, ZoneBarChart } from "@/components/SafetyCharts";
import { Badge, Button, ErrorState, Panel, PanelHeader, Skeleton } from "@/components/ui";
import { api } from "@/lib/api";
import { VERIFICATION_LABELS } from "@/lib/constants";
import { cn, riskColor } from "@/lib/format";
import { useApi } from "@/lib/hooks";

const RANGES = [7, 14, 30] as const;

export default function AnalyticsPage() {
  const [days, setDays] = useState<(typeof RANGES)[number]>(14);
  const dashboard = useApi(() => api.dashboard(), []);
  const overview = useApi(() => api.analyticsOverview(), []);
  const trends = useApi(() => api.analyticsTrends(days), [days]);

  const o = overview.data;
  const d = dashboard.data;
  const loading = overview.loading && !overview.data;

  return (
    <AppShell>
      <div className="mb-6 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="mb-1 text-[11px] font-semibold uppercase tracking-[0.18em] text-sky-300/80">Evidence over guesswork</p>
          <h1 className="font-display text-2xl font-semibold tracking-tight text-white sm:text-[28px]">Safety Analytics</h1>
          <p className="mt-1.5 max-w-2xl text-sm leading-relaxed text-slate-400">
            Descriptive statistics over persisted reports. Every figure is computed from current incident data — including clearly-labelled synthetic demo records — and nothing here is a validated prediction.
          </p>
        </div>
        <Button variant="secondary" size="sm" onClick={() => { overview.reload(); dashboard.reload(); trends.reload(); }}>
          Refresh data
        </Button>
      </div>

      {overview.error && !overview.data ? (
        <Panel>
          <ErrorState message={overview.error} onRetry={overview.reload} />
        </Panel>
      ) : (
        <>
          {/* Stat cards */}
          <div className="mb-5 grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <Panel className="p-5">
              <div className="flex items-center justify-between">
                <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-slate-400">Total reports</p>
                <Layers className="h-4 w-4 text-sky-300" />
              </div>
              {loading ? (
                <Skeleton className="mt-3 h-9 w-24" />
              ) : (
                <>
                  <p className="mt-2.5 font-display text-[34px] font-semibold leading-none text-white">{o?.total_reports ?? "—"}</p>
                  <p className="mt-2.5 text-xs text-slate-400">
                    {o?.real_reports ?? 0} community-submitted · {o?.synthetic_reports ?? 0} labelled demo data
                  </p>
                </>
              )}
            </Panel>
            <Panel className="p-5">
              <div className="flex items-center justify-between">
                <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-slate-400">Community Safety Index</p>
                <Gauge className="h-4 w-4 text-violet-300" />
              </div>
              {loading ? (
                <Skeleton className="mt-3 h-9 w-24" />
              ) : (
                <>
                  <p className="mt-2.5 font-display text-[34px] font-semibold leading-none text-white">
                    {o?.community_safety_index.index ?? "—"}
                    <span className="text-base font-normal text-slate-500">/100</span>
                  </p>
                  <p className="mt-2.5 text-xs text-slate-400">
                    Band: <span className="capitalize text-slate-200">{o?.community_safety_index.band ?? "—"}</span> · {o?.community_safety_index.active_incidents ?? 0} active incidents
                  </p>
                </>
              )}
            </Panel>
            <Panel className="p-5">
              <div className="flex items-center justify-between">
                <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-slate-400">Avg. resolution time</p>
                <Clock className="h-4 w-4 text-emerald-300" />
              </div>
              {loading ? (
                <Skeleton className="mt-3 h-9 w-24" />
              ) : (
                <>
                  <p className="mt-2.5 font-display text-[34px] font-semibold leading-none text-white">
                    {o?.average_resolution_hours != null ? `${o.average_resolution_hours}` : "—"}
                    {o?.average_resolution_hours != null && <span className="text-base font-normal text-slate-500"> h</span>}
                  </p>
                  <p className="mt-2.5 text-xs text-slate-400">Across resolved or closed reports with a recorded close time</p>
                </>
              )}
            </Panel>
            <Panel className="p-5">
              <div className="flex items-center justify-between">
                <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-slate-400">Demo data share</p>
                <Database className="h-4 w-4 text-amber-300" />
              </div>
              {loading ? (
                <Skeleton className="mt-3 h-9 w-24" />
              ) : (
                <>
                  <p className="mt-2.5 font-display text-[34px] font-semibold leading-none text-white">
                    {o && o.total_reports > 0 ? Math.round((o.synthetic_reports / o.total_reports) * 100) : 0}
                    <span className="text-base font-normal text-slate-500">%</span>
                  </p>
                  <p className="mt-2.5 text-xs text-slate-400">Synthetic demo records are always labelled on every view</p>
                </>
              )}
            </Panel>
          </div>

          <div className="grid grid-cols-1 gap-5 xl:grid-cols-12">
            {/* Trends */}
            <Panel className="xl:col-span-8">
              <PanelHeader
                title="Reporting trends"
                subtitle="Reports created per day, split by critical / high risk and resolved outcomes"
                icon={<TrendingUp className="h-4 w-4" />}
                action={
                  <div className="flex gap-1 rounded-xl border border-white/[0.07] bg-black/20 p-1">
                    {RANGES.map((r) => (
                      <button
                        key={r}
                        type="button"
                        onClick={() => setDays(r)}
                        className={cn("rounded-lg px-2.5 py-1 text-[11px] font-medium transition", days === r ? "bg-sky-400/20 text-sky-100" : "text-slate-400 hover:text-slate-200")}
                      >
                        {r}d
                      </button>
                    ))}
                  </div>
                }
              />
              <div className="px-3 pb-4">
                {trends.error && !trends.data ? (
                  <ErrorState message={trends.error} onRetry={trends.reload} className="!py-12" />
                ) : trends.loading && !trends.data ? (
                  <Skeleton className="h-[260px] w-full" />
                ) : (
                  <TrendsLineChart data={trends.data?.series ?? []} height={260} />
                )}
              </div>
            </Panel>

            {/* Status donut */}
            <Panel className="xl:col-span-4">
              <PanelHeader title="Status mix" subtitle="Where reports currently sit in the review lifecycle" icon={<PieIcon className="h-4 w-4" />} />
              <div className="px-3 pb-4">
                {loading ? <Skeleton className="h-[240px] w-full" /> : <StatusDonut data={o?.by_status ?? []} height={240} />}
              </div>
            </Panel>

            {/* Category */}
            <Panel className="xl:col-span-6">
              <PanelHeader title="Reports by category" subtitle="Incident categories across all persisted reports" icon={<BarChart3 className="h-4 w-4" />} />
              <div className="px-3 pb-4">
                {loading ? <Skeleton className="h-[280px] w-full" /> : <CategoryBarChart data={o?.by_category ?? []} height={280} />}
              </div>
            </Panel>

            {/* Risk */}
            <Panel className="xl:col-span-6">
              <PanelHeader title="Risk distribution" subtitle="Rule-based risk bands (rules-v1) — triage estimates, not validated predictions" icon={<ShieldCheck className="h-4 w-4" />} />
              <div className="px-3 pb-4">
                {loading ? <Skeleton className="h-[220px] w-full" /> : <RiskDistribution data={o?.by_risk ?? []} height={220} />}
              </div>
              <div className="grid grid-cols-2 gap-2 px-5 pb-5 sm:grid-cols-4">
                {(o?.by_risk ?? []).filter((r) => r.level !== "unassessed").map((r) => (
                  <div key={r.level} className="rounded-xl border border-white/[0.06] bg-white/[0.02] px-3 py-2">
                    <p className="flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-wider text-slate-500">
                      <span className="h-1.5 w-1.5 rounded-full" style={{ backgroundColor: riskColor(r.level) }} /> {r.level}
                    </p>
                    <p className="mt-1 font-display text-xl font-semibold text-white">{r.count}</p>
                  </div>
                ))}
              </div>
            </Panel>

            {/* Zones */}
            <Panel className="xl:col-span-7">
              <PanelHeader title="Reports by zone" subtitle="Top Karachi zones from the coarsened public grid" icon={<MapPin className="h-4 w-4" />} />
              <div className="px-3 pb-4">
                {loading ? <Skeleton className="h-[260px] w-full" /> : <ZoneBarChart data={o?.by_zone ?? []} height={260} />}
              </div>
            </Panel>

            {/* Verification + breakdown */}
            <Panel className="xl:col-span-5">
              <PanelHeader title="Verification status" subtitle="Latest verification record per report" icon={<ShieldCheck className="h-4 w-4" />} />
              <div className="space-y-2.5 px-5 pb-5">
                {loading ? (
                  [0, 1, 2, 3].map((i) => <Skeleton key={i} className="h-10" />)
                ) : (
                  (o?.by_verification ?? []).map((v) => {
                    const total = Math.max(1, o?.total_reports ?? 1);
                    const pct = Math.round((v.count / total) * 100);
                    const color = v.status === "verified" ? "#34d399" : v.status === "partially_verified" ? "#38bdf8" : v.status === "needs_human_review" ? "#fb7185" : "#fbbf24";
                    return (
                      <div key={v.status}>
                        <div className="mb-1 flex items-center justify-between text-xs">
                          <span className="text-slate-300">{VERIFICATION_LABELS[v.status] ?? v.status}</span>
                          <span className="font-mono text-slate-400">
                            {v.count} <span className="text-slate-600">· {pct}%</span>
                          </span>
                        </div>
                        <div className="h-1.5 w-full overflow-hidden rounded-full bg-white/[0.06]">
                          <div className="h-full rounded-full transition-all duration-700" style={{ width: `${pct}%`, backgroundColor: color }} />
                        </div>
                      </div>
                    );
                  })
                )}
                <p className="pt-2 text-[11px] leading-relaxed text-slate-500">
                  “Unverified” means no independent check supports the report yet — it is a claim, not a confirmed fact. Reports flagged “needs human review” may be duplicates or contain classification disagreements.
                </p>
              </div>
            </Panel>

            {/* Insights */}
            <div className="xl:col-span-5" id="insights">
              <Panel>
                <PanelHeader title="AI Safety Insights" subtitle="Rule-based narrative summaries generated from the current data" icon={<Sparkles className="h-4 w-4" />} />
                <SafetyInsights dashboard={d} overview={o} loading={dashboard.loading && !d} />
              </Panel>
            </div>

            {/* Transparency */}
            <Panel className="xl:col-span-7" id="methodology">
              <PanelHeader title="How these numbers are produced" subtitle="Full transparency about formulas, limitations and data provenance" icon={<ShieldCheck className="h-4 w-4" />} />
              <div className="space-y-3 px-5 pb-5 text-xs leading-relaxed text-slate-400">
                <div className="rounded-xl border border-white/[0.06] bg-white/[0.02] px-3.5 py-3">
                  <p className="font-medium text-slate-200">Community Safety Index</p>
                  <p className="mt-1">
                    {o?.community_safety_index.formula ?? "100 minus weighted active incidents (critical 8, high 5, medium 2.5, low 1), clamped 0-100."} Bands: stable (no active incidents), safe (80+), watch (60–79), elevated (40–59), critical (below 40).
                  </p>
                  <p className="mt-1 text-amber-200/80">This is a transparent rule-based indicator, not a validated predictive model. Model validated: {String(o?.community_safety_index.validated_model ?? false)}.</p>
                </div>
                <div className="rounded-xl border border-white/[0.06] bg-white/[0.02] px-3.5 py-3">
                  <p className="font-medium text-slate-200">Risk scores</p>
                  <p className="mt-1">
                    Risk Assessment agent combines category base risk with deterministic keyword, recency, corroboration and geospatial signals. Confidence reflects available evidence. Scores never override the approval gate for public alerts.
                  </p>
                </div>
                <div className="rounded-xl border border-white/[0.06] bg-white/[0.02] px-3.5 py-3">
                  <p className="font-medium text-slate-200">Data provenance</p>
                  <p className="mt-1">
                    {o ? `${o.real_reports} community-submitted report${o.real_reports === 1 ? "" : "s"} and ${o.synthetic_reports} synthetic demo record${o.synthetic_reports === 1 ? "" : "s"}.` : "Loading provenance…"} Synthetic records are generated by the seed script in Demo Mode and labelled “Demo data” wherever they appear; they do not describe real events.
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <Badge color="#fbbf24">Demo Mode data included</Badge>
                  <Link href="/agents" className="text-[11px] font-medium text-sky-300 hover:text-sky-200">
                    See how the agents produced these assessments →
                  </Link>
                </div>
              </div>
            </Panel>
          </div>
        </>
      )}
    </AppShell>
  );
}
