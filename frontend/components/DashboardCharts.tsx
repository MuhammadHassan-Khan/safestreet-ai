"use client";

import { BarChart3, TrendingUp } from "lucide-react";
import Link from "next/link";

import { CategoryBarChart, ReportsAreaChart } from "@/components/SafetyCharts";
import { Panel, PanelHeader, Skeleton } from "@/components/ui";
import type { DashboardData } from "@/types";

export function DashboardSafetyAnalytics({ dashboard, loading }: { dashboard: DashboardData | null; loading: boolean }) {
  return (
    <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
      <Panel>
        <PanelHeader
          title="Safety Analytics"
          subtitle="Reports submitted over the last 7 days"
          icon={<TrendingUp className="h-4 w-4" />}
          action={
            <Link href="/analytics" className="text-[11px] font-medium text-sky-300 hover:text-sky-200">
              Full analytics
            </Link>
          }
        />
        <div className="px-3 pb-4">
          {loading || !dashboard ? (
            <Skeleton className="h-[220px] w-full" />
          ) : (
            <ReportsAreaChart data={dashboard.trend} height={220} />
          )}
        </div>
      </Panel>
      <Panel>
        <PanelHeader
          title="Reports by Category"
          subtitle="All persisted reports grouped by incident type"
          icon={<BarChart3 className="h-4 w-4" />}
        />
        <div className="px-3 pb-4">
          {loading || !dashboard ? (
            <Skeleton className="h-[280px] w-full" />
          ) : (
            <CategoryBarChart data={dashboard.category_breakdown} height={280} />
          )}
        </div>
      </Panel>
    </div>
  );
}
