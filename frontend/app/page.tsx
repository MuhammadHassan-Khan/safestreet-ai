"use client";

import {
  Activity,
  ArrowRight,
  BarChart3,
  CheckCircle2,
  FileText,
  Flame,
  Gauge,
  Map as MapIcon,
  MapPin,
  Plus,
  ShieldAlert,
  Sparkles,
} from "lucide-react";
import Link from "next/link";
import { useCallback } from "react";

import { AppShell } from "@/components/AppShell";
import { AgentMonitorPanel } from "@/components/AgentMonitor";
import { DashboardSafetyAnalytics } from "@/components/DashboardCharts";
import { KpiCard } from "@/components/KpiCard";
import MapPanel from "@/components/MapPanel";
import { QuickReportForm } from "@/components/QuickReportForm";
import { RecentReportsList } from "@/components/RecentReportsList";
import { SafetyInsights } from "@/components/SafetyInsights";
import { Badge, Button, ErrorState, Panel, PanelHeader } from "@/components/ui";
import { api } from "@/lib/api";
import { useApi, useWs } from "@/lib/hooks";

export default function DashboardPage() {
  const dashboard = useApi(() => api.dashboard(), []);
  const mapData = useApi(() => api.mapIncidents(), []);
  const overview = useApi(() => api.analyticsOverview(), []);

  const refreshAll = useCallback(() => {
    dashboard.reload();
    mapData.reload();
    overview.reload();
  }, [dashboard, mapData, overview]);

  // Refresh dashboard panels when real incident/alert events arrive.
  const liveStatus = useWs("incidents", (event) => {
    if (event.type.startsWith("incident.") || event.type.startsWith("alert.") || event.type === "notification.draft_created") {
      refreshAll();
    }
  });

  const kpis = dashboard.data?.kpis;
  const safety = dashboard.data?.safety_index;
  const markers = mapData.data?.markers ?? [];

  return (
    <AppShell>
      <div className="mb-6 flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
        <div>
          <p className="mb-1.5 flex flex-wrap items-center gap-2 text-[11px] font-semibold uppercase tracking-[0.18em] text-sky-300/80">
            <Sparkles className="h-3.5 w-3.5" /> AI-Powered Street Safety · Karachi Pilot
          </p>
          <h1 className="font-display text-[26px] font-semibold leading-tight tracking-tight sm:text-[32px]">
            <span className="text-solid">Karachi Safety Command Center</span>
          </h1>
          <p className="mt-2 max-w-2xl text-sm leading-relaxed text-slate-400">
            Report. Alert. Protect. Build Safer Streets. Watch resident reports flow through the multi-agent workflow, review findings and approve public warnings — all from one dashboard.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Link href="/report">
            <Button>
              <Plus className="h-4 w-4" /> Report Incident
            </Button>
          </Link>
          <Link href="/map">
            <Button variant="secondary">
              <MapIcon className="h-4 w-4" /> Live Map
            </Button>
          </Link>
        </div>
      </div>

      {dashboard.error && !dashboard.data ? (
        <Panel>
          <ErrorState message={dashboard.error} onRetry={dashboard.reload} />
        </Panel>
      ) : (
        <>
          {/* KPI cards */}
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <KpiCard
              label="Total Reports"
              value={kpis?.total_reports ?? "—"}
              sub={kpis ? `${kpis.open_reports} open · ${kpis.synthetic_reports} labelled demo data` : undefined}
              icon={FileText}
              tone="cyan"
              loading={dashboard.loading && !dashboard.data}
              hint="All incidents persisted in the database (real submissions + labelled synthetic demo records)."
            />
            <KpiCard
              label="Critical Incidents"
              value={kpis?.critical_incidents ?? "—"}
              sub={kpis ? `${kpis.pending_alerts} public alert draft${kpis.pending_alerts === 1 ? "" : "s"} awaiting approval` : undefined}
              icon={ShieldAlert}
              tone="red"
              loading={dashboard.loading && !dashboard.data}
              hint="Active (unresolved) incidents assessed as high or critical risk by transparent rules."
            />
            <KpiCard
              label="Resolved Reports"
              value={kpis?.resolved_reports ?? "—"}
              sub={kpis ? `${kpis.real_reports} community-submitted · ${kpis.synthetic_reports} demo` : undefined}
              icon={CheckCircle2}
              tone="green"
              loading={dashboard.loading && !dashboard.data}
              hint="Reports marked resolved by an authorised reviewer."
            />
            <KpiCard
              label="Community Safety Index"
              value={safety ? `${safety.index}/100` : "—"}
              sub={safety ? `Band: ${safety.band} · rule-based estimate` : undefined}
              icon={Gauge}
              tone="violet"
              loading={dashboard.loading && !dashboard.data}
              progress={safety?.index}
              hint={safety?.formula}
            />
          </div>

          <div className="mt-5 grid grid-cols-1 gap-5 xl:grid-cols-12">
            {/* Left / main column */}
            <div className="flex flex-col gap-5 xl:col-span-8">
              <Panel>
                <PanelHeader
                  title="Live Incident Map"
                  subtitle="Karachi · public coarsened coordinates only · synthetic demo records are clearly labelled"
                  icon={<MapIcon className="h-4 w-4" />}
                  action={
                    <Link href="/map">
                      <Button variant="ghost" size="sm">
                        Open full map <ArrowRight className="h-3.5 w-3.5" />
                      </Button>
                    </Link>
                  }
                />
                <div className="px-5 pb-3">
                  <div className="flex flex-wrap items-center gap-2 text-xs text-slate-400">
                    <Badge color="#38bdf8" dot>
                      {mapData.data ? `${mapData.data.count} mapped reports` : "Loading markers…"}
                    </Badge>
                    <Badge color="#fbbf24" dot>
                      Demo data included
                    </Badge>
                    <span className="inline-flex items-center gap-1">
                      <MapPin className="h-3 w-3" /> Click a marker for a quick summary
                    </span>
                  </div>
                </div>
                <div className="overflow-hidden rounded-b-2xl border-t border-white/[0.05]">
                  <MapPanel markers={markers} height="410px" zoom={11.1} interactive={false} />
                </div>
              </Panel>

              <DashboardSafetyAnalytics dashboard={dashboard.data} loading={dashboard.loading && !dashboard.data} />
            </div>

            {/* Right column */}
            <div className="flex flex-col gap-5 xl:col-span-4">
              <Panel>
                <PanelHeader
                  title="AI Safety Insights"
                  subtitle="Rule-based insights derived from live incident data"
                  icon={<Sparkles className="h-4 w-4" />}
                  action={
                    <Link href="/analytics#insights" className="text-[11px] font-medium text-sky-300 hover:text-sky-200">
                      Details
                    </Link>
                  }
                />
                <SafetyInsights dashboard={dashboard.data} overview={overview.data} loading={dashboard.loading && !dashboard.data} />
              </Panel>

              <Panel>
                <PanelHeader
                  title="Recent Reports"
                  subtitle="Latest resident submissions and labelled demo reports"
                  icon={<Flame className="h-4 w-4" />}
                  action={
                    <Link href="/incidents" className="text-[11px] font-medium text-sky-300 hover:text-sky-200">
                      View all
                    </Link>
                  }
                />
                <RecentReportsList
                  incidents={dashboard.data?.recent_incidents ?? []}
                  loading={dashboard.loading && !dashboard.data}
                  dense
                />
              </Panel>

              <Panel>
                <span className="panel-topline" aria-hidden />
                <PanelHeader
                  title="Report an Incident"
                  subtitle="Quick submission — agents classify, verify and assess risk automatically"
                  icon={<Plus className="h-4 w-4" />}
                />
                <QuickReportForm onSubmitted={refreshAll} />
              </Panel>
            </div>
          </div>

          {/* Full-width agent monitor */}
          <div className="mt-5">
            <AgentMonitorPanel compact />
          </div>
        </>
      )}
    </AppShell>
  );
}
