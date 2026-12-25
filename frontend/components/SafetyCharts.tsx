"use client";

import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Line,
  LineChart,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";

import { RISK_META, STATUS_COLORS } from "@/lib/constants";
import { categoryColor } from "@/lib/format";
import type { TrendPoint } from "@/types";

const AXIS_TICK = { fill: "#94a3b8", fontSize: 11 };
const GRID_STROKE = "rgba(148,163,184,0.09)";

function shortDate(value: string): string {
  const date = new Date(`${value}T00:00:00`);
  if (Number.isNaN(date.getTime())) return value;
  return date.toLocaleDateString(undefined, { month: "short", day: "numeric" });
}

export function ReportsAreaChart({ data, height = 220 }: { data: { date: string; count: number }[]; height?: number }) {
  const chartData = data.map((d) => ({ ...d, label: shortDate(d.date) }));
  return (
    <div style={{ width: "100%", height }}>
      <ResponsiveContainer width="100%" height="100%">
        <AreaChart data={chartData} margin={{ top: 8, right: 12, left: -22, bottom: 0 }}>
          <defs>
            <linearGradient id="reportsFill" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#38bdf8" stopOpacity={0.42} />
              <stop offset="100%" stopColor="#38bdf8" stopOpacity={0.02} />
            </linearGradient>
          </defs>
          <CartesianGrid strokeDasharray="3 3" stroke={GRID_STROKE} vertical={false} />
          <XAxis dataKey="label" tick={AXIS_TICK} tickLine={false} axisLine={false} interval="preserveStartEnd" />
          <YAxis allowDecimals={false} tick={AXIS_TICK} tickLine={false} axisLine={false} width={44} />
          <Tooltip cursor={{ stroke: "rgba(56,189,248,0.3)" }} labelFormatter={(label) => `Reports · ${label}`} formatter={(value) => [value, "Reports"]} />
          <Area type="monotone" dataKey="count" stroke="#38bdf8" strokeWidth={2.4} fill="url(#reportsFill)" activeDot={{ r: 5, fill: "#7dd3fc", stroke: "#04070f", strokeWidth: 2 }} />
        </AreaChart>
      </ResponsiveContainer>
    </div>
  );
}

export function CategoryBarChart({ data, height = 280 }: { data: { category: string; label: string; count: number }[]; height?: number }) {
  const chartData = data.filter((d) => d.count > 0 || true);
  return (
    <div style={{ width: "100%", height }}>
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={chartData} layout="vertical" margin={{ top: 4, right: 18, left: 4, bottom: 0 }} barCategoryGap={8}>
          <CartesianGrid strokeDasharray="3 3" stroke={GRID_STROKE} horizontal={false} />
          <XAxis type="number" allowDecimals={false} tick={AXIS_TICK} tickLine={false} axisLine={false} />
          <YAxis type="category" dataKey="label" width={128} tick={{ fill: "#cbd5e1", fontSize: 11 }} tickLine={false} axisLine={false} />
          <Tooltip cursor={{ fill: "rgba(148,163,184,0.06)" }} formatter={(value) => [value, "Reports"]} />
          <Bar dataKey="count" radius={[0, 6, 6, 0]} maxBarSize={16}>
            {chartData.map((entry) => (
              <Cell key={entry.category} fill={categoryColor(entry.category)} fillOpacity={0.85} />
            ))}
          </Bar>
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}

export function StatusDonut({ data, height = 240 }: { data: { status: string; label: string; count: number }[]; height?: number }) {
  const chartData = data.filter((d) => d.count > 0);
  if (chartData.length === 0) {
    return <div className="grid place-items-center text-xs text-slate-500" style={{ height }}>No status data yet</div>;
  }
  return (
    <div style={{ width: "100%", height }}>
      <ResponsiveContainer width="100%" height="100%">
        <PieChart>
          <Pie data={chartData} dataKey="count" nameKey="label" innerRadius="56%" outerRadius="80%" paddingAngle={3} stroke="none">
            {chartData.map((entry) => (
              <Cell key={entry.status} fill={STATUS_COLORS[entry.status] ?? "#94a3b8"} />
            ))}
          </Pie>
          <Tooltip formatter={(value, name) => [value, name]} />
          <Legend verticalAlign="bottom" iconType="circle" iconSize={8} formatter={(value) => <span className="text-[11px] text-slate-300">{value}</span>} />
        </PieChart>
      </ResponsiveContainer>
    </div>
  );
}

export function RiskDistribution({ data, height = 220 }: { data: { level: string; count: number }[]; height?: number }) {
  const chartData = data.map((d) => ({
    ...d,
    label: RISK_META[d.level]?.label ?? d.level,
    color: RISK_META[d.level]?.color ?? "#94a3b8",
  }));
  return (
    <div style={{ width: "100%", height }}>
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={chartData} margin={{ top: 8, right: 8, left: -24, bottom: 0 }}>
          <CartesianGrid strokeDasharray="3 3" stroke={GRID_STROKE} vertical={false} />
          <XAxis dataKey="label" tick={AXIS_TICK} tickLine={false} axisLine={false} />
          <YAxis allowDecimals={false} tick={AXIS_TICK} tickLine={false} axisLine={false} width={40} />
          <Tooltip cursor={{ fill: "rgba(148,163,184,0.06)" }} formatter={(value) => [value, "Reports"]} />
          <Bar dataKey="count" radius={[6, 6, 0, 0]} maxBarSize={38}>
            {chartData.map((entry) => (
              <Cell key={entry.level} fill={entry.color} fillOpacity={0.85} />
            ))}
          </Bar>
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}

export function ZoneBarChart({ data, height = 260 }: { data: { zone: string; count: number }[]; height?: number }) {
  const chartData = data.slice(0, 8);
  if (chartData.length === 0) {
    return <div className="grid place-items-center text-xs text-slate-500" style={{ height }}>No zone data yet</div>;
  }
  return (
    <div style={{ width: "100%", height }}>
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={chartData} margin={{ top: 8, right: 8, left: -24, bottom: 8 }}>
          <defs>
            <linearGradient id="zoneFill" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#a78bfa" stopOpacity={0.95} />
              <stop offset="100%" stopColor="#6366f1" stopOpacity={0.55} />
            </linearGradient>
          </defs>
          <CartesianGrid strokeDasharray="3 3" stroke={GRID_STROKE} vertical={false} />
          <XAxis dataKey="zone" tick={{ fill: "#cbd5e1", fontSize: 10 }} tickLine={false} axisLine={false} interval={0} angle={-22} textAnchor="end" height={48} />
          <YAxis allowDecimals={false} tick={AXIS_TICK} tickLine={false} axisLine={false} width={40} />
          <Tooltip cursor={{ fill: "rgba(148,163,184,0.06)" }} formatter={(value) => [value, "Reports"]} />
          <Bar dataKey="count" fill="url(#zoneFill)" radius={[6, 6, 0, 0]} maxBarSize={34} />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}

export function TrendsLineChart({ data, height = 260 }: { data: TrendPoint[]; height?: number }) {
  const chartData = data.map((d) => ({ ...d, label: shortDate(d.date) }));
  return (
    <div style={{ width: "100%", height }}>
      <ResponsiveContainer width="100%" height="100%">
        <LineChart data={chartData} margin={{ top: 8, right: 14, left: -20, bottom: 0 }}>
          <CartesianGrid strokeDasharray="3 3" stroke={GRID_STROKE} vertical={false} />
          <XAxis dataKey="label" tick={AXIS_TICK} tickLine={false} axisLine={false} interval="preserveStartEnd" />
          <YAxis allowDecimals={false} tick={AXIS_TICK} tickLine={false} axisLine={false} width={40} />
          <Tooltip />
          <Legend verticalAlign="top" height={28} iconType="circle" iconSize={8} formatter={(value) => <span className="text-[11px] text-slate-300">{value}</span>} />
          <Line type="monotone" dataKey="total" name="Reports" stroke="#38bdf8" strokeWidth={2.4} dot={false} activeDot={{ r: 4 }} />
          <Line type="monotone" dataKey="critical" name="Critical" stroke="#f87171" strokeWidth={2} dot={false} />
          <Line type="monotone" dataKey="high" name="High" stroke="#fb923c" strokeWidth={2} dot={false} />
          <Line type="monotone" dataKey="resolved" name="Resolved" stroke="#34d399" strokeWidth={2} dot={false} strokeDasharray="5 4" />
        </LineChart>
      </ResponsiveContainer>
    </div>
  );
}
