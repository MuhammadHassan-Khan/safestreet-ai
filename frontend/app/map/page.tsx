"use client";

import { Crosshair, ExternalLink, Filter, List, Map as MapIcon, Plus, RotateCcw, Search, ShieldAlert, X } from "lucide-react";
import Link from "next/link";
import { useCallback, useMemo, useRef, useState } from "react";

import { AppShell } from "@/components/AppShell";
import { CategoryGlyph } from "@/components/CategoryIcon";
import MapPanel from "@/components/MapPanel";
import { Badge, Button, EmptyState, ErrorState, LiveIndicator, Panel, PanelHeader, RiskBadge, Skeleton, StatusBadge } from "@/components/ui";
import { api } from "@/lib/api";
import { CATEGORIES, KARACHI_CENTER, RISK_LEVELS, RISK_META, STATUSES, STATUS_LABELS } from "@/lib/constants";
import { categoryLabel, cn, relativeTime, riskColor, truncate } from "@/lib/format";
import { useApi, useWs } from "@/lib/hooks";
import type { MapMarker } from "@/types";

export default function MapPage() {
  const [category, setCategory] = useState("");
  const [status, setStatus] = useState("");
  const [riskLevel, setRiskLevel] = useState("");
  const [days, setDays] = useState("");
  const [includeSynthetic, setIncludeSynthetic] = useState(true);
  const [query, setQuery] = useState("");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [viewCenter, setViewCenter] = useState<[number, number] | undefined>(undefined);
  const [viewZoom, setViewZoom] = useState(11.2);
  const [showFilters, setShowFilters] = useState(false);
  const refreshTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const params = useMemo(
    () => ({
      category: category || undefined,
      status: status || undefined,
      risk_level: riskLevel || undefined,
      days: days ? Number(days) : undefined,
      include_synthetic: includeSynthetic,
    }),
    [category, status, riskLevel, days, includeSynthetic]
  );

  const feed = useApi(() => api.mapIncidents(params), [params.category, params.status, params.risk_level, params.days, params.include_synthetic]);

  const debouncedReload = useCallback(() => {
    if (refreshTimer.current) clearTimeout(refreshTimer.current);
    refreshTimer.current = setTimeout(() => feed.reload(), 700);
  }, [feed]);

  const wsStatus = useWs("incidents", (event) => {
    if (event.type.startsWith("incident.")) debouncedReload();
  });

  const markers = feed.data?.markers ?? [];
  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return markers;
    return markers.filter((m) =>
      [m.tracking_id, m.category, m.description, m.area ?? "", m.zone_name ?? "", m.status].some((field) => field.toLowerCase().includes(q))
    );
  }, [markers, query]);

  const riskCounts = useMemo(() => {
    const counts: Record<string, number> = { critical: 0, high: 0, medium: 0, low: 0, unassessed: 0 };
    markers.forEach((m) => {
      counts[m.risk_level ?? "unassessed"] = (counts[m.risk_level ?? "unassessed"] ?? 0) + 1;
    });
    return counts;
  }, [markers]);

  const selected: MapMarker | null = markers.find((m) => m.id === selectedId) ?? null;

  const focusMarker = (marker: MapMarker) => {
    setSelectedId(marker.id);
    setViewCenter([marker.latitude, marker.longitude]);
    setViewZoom(14.2);
    if (typeof window !== "undefined" && window.innerWidth < 1280) {
      document.getElementById("map-canvas")?.scrollIntoView({ behavior: "smooth", block: "start" });
    }
  };

  const resetView = () => {
    setSelectedId(null);
    setViewCenter(KARACHI_CENTER);
    setViewZoom(11.2);
  };

  const clearFilters = () => {
    setCategory("");
    setStatus("");
    setRiskLevel("");
    setDays("");
    setIncludeSynthetic(true);
    setQuery("");
  };

  const activeFilterCount = [category, status, riskLevel, days, !includeSynthetic ? "no-synthetic" : ""].filter(Boolean).length;

  return (
    <AppShell>
      <div className="mb-6 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="mb-1 text-[11px] font-semibold uppercase tracking-[0.18em] text-sky-300/80">Geospatial situational awareness</p>
          <h1 className="font-display text-2xl font-semibold tracking-tight text-white sm:text-[28px]">Live Incident Map</h1>
          <p className="mt-1.5 max-w-2xl text-sm leading-relaxed text-slate-400">
            Karachi pilot · all markers use <span className="text-slate-200">coarsened public grid coordinates</span> so reporters cannot be re-identified. Reports outside the service area are hidden from this map.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Badge color={wsStatus === "connected" ? "#34d399" : "#94a3b8"} dot>
            {wsStatus === "connected" ? "Live updates on" : wsStatus === "connecting" ? "Connecting…" : "Live updates offline"}
          </Badge>
          <Link href="/report">
            <Button size="sm">
              <Plus className="h-3.5 w-3.5" /> Report incident
            </Button>
          </Link>
        </div>
      </div>

      {/* Risk summary chips */}
      <div className="mb-4 grid grid-cols-2 gap-3 sm:grid-cols-5">
        <button
          type="button"
          onClick={() => setRiskLevel("")}
          className={cn(
            "rounded-2xl border px-4 py-3 text-left transition",
            riskLevel === "" ? "border-sky-400/40 bg-sky-400/[0.08]" : "border-white/[0.07] bg-white/[0.02] hover:border-white/15"
          )}
        >
          <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">All mapped</p>
          <p className="mt-1 font-display text-2xl font-semibold text-white">{feed.loading && !feed.data ? "…" : markers.length}</p>
        </button>
        {RISK_LEVELS.map((level) => (
          <button
            key={level}
            type="button"
            onClick={() => setRiskLevel(riskLevel === level ? "" : level)}
            className={cn(
              "rounded-2xl border px-4 py-3 text-left transition",
              riskLevel === level ? "border-sky-400/40 bg-sky-400/[0.08]" : "border-white/[0.07] bg-white/[0.02] hover:border-white/15"
            )}
          >
            <p className="flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-wider text-slate-500">
              <span className="h-1.5 w-1.5 rounded-full" style={{ backgroundColor: RISK_META[level].color }} /> {RISK_META[level].label}
            </p>
            <p className="mt-1 font-display text-2xl font-semibold" style={{ color: RISK_META[level].color }}>
              {feed.loading && !feed.data ? "…" : riskCounts[level] ?? 0}
            </p>
          </button>
        ))}
      </div>

      <div className="grid grid-cols-1 gap-5 xl:grid-cols-12">
        {/* Map */}
        <div className="xl:col-span-8" id="map-canvas">
          <Panel className="overflow-hidden">
            <div className="flex flex-wrap items-center justify-between gap-2 px-5 pb-3 pt-5">
              <div className="flex items-center gap-2">
                <span className="grid h-9 w-9 place-items-center rounded-xl border border-sky-400/15 bg-sky-400/10 text-sky-300">
                  <MapIcon className="h-4 w-4" />
                </span>
                <div>
                  <h2 className="font-display text-[15px] font-semibold tracking-tight text-slate-50">Karachi incident map</h2>
                  <p className="text-xs text-slate-400">
                    {feed.data ? `${filtered.length} of ${markers.length} markers shown` : "Loading…"} · precision: {feed.data?.location_precision?.replace(/_/g, " ") ?? "coarsened public grid"}
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-2">
                <Button variant="secondary" size="sm" onClick={() => setShowFilters((s) => !s)} className="lg:hidden">
                  <Filter className="h-3.5 w-3.5" /> Filters {activeFilterCount > 0 && `(${activeFilterCount})`}
                </Button>
                <Button variant="ghost" size="sm" onClick={resetView}>
                  <RotateCcw className="h-3.5 w-3.5" /> Reset view
                </Button>
              </div>
            </div>

            <div className={cn("grid grid-cols-1 gap-2.5 border-y border-white/[0.05] px-5 py-3.5", showFilters || true ? "lg:grid lg:grid-cols-12" : "hidden")}>
              <label className={cn("lg:col-span-3", showFilters ? "block" : "hidden lg:block")}>
                <span className="mb-1 block text-[10px] font-semibold uppercase tracking-wider text-slate-500">Category</span>
                <select value={category} onChange={(e) => setCategory(e.target.value)} className="input-base !py-2 text-xs">
                  <option value="">All categories</option>
                  {CATEGORIES.map((c) => (
                    <option key={c.value} value={c.value}>
                      {c.label}
                    </option>
                  ))}
                </select>
              </label>
              <label className={cn("lg:col-span-3", showFilters ? "block" : "hidden lg:block")}>
                <span className="mb-1 block text-[10px] font-semibold uppercase tracking-wider text-slate-500">Status</span>
                <select value={status} onChange={(e) => setStatus(e.target.value)} className="input-base !py-2 text-xs">
                  <option value="">Any status</option>
                  {STATUSES.map((s) => (
                    <option key={s} value={s}>
                      {STATUS_LABELS[s]}
                    </option>
                  ))}
                </select>
              </label>
              <label className={cn("lg:col-span-2", showFilters ? "block" : "hidden lg:block")}>
                <span className="mb-1 block text-[10px] font-semibold uppercase tracking-wider text-slate-500">Time window</span>
                <select value={days} onChange={(e) => setDays(e.target.value)} className="input-base !py-2 text-xs">
                  <option value="">All time</option>
                  <option value="1">Last 24 hours</option>
                  <option value="7">Last 7 days</option>
                  <option value="30">Last 30 days</option>
                </select>
              </label>
              <label className={cn("lg:col-span-2", showFilters ? "block" : "hidden lg:block")}>
                <span className="mb-1 block text-[10px] font-semibold uppercase tracking-wider text-slate-500">Data source</span>
                <select
                  value={includeSynthetic ? "all" : "real"}
                  onChange={(e) => setIncludeSynthetic(e.target.value === "all")}
                  className="input-base !py-2 text-xs"
                >
                  <option value="all">Include demo data</option>
                  <option value="real">Community reports only</option>
                </select>
              </label>
              <label className={cn("lg:col-span-2", showFilters ? "block" : "hidden lg:block")}>
                <span className="mb-1 block text-[10px] font-semibold uppercase tracking-wider text-slate-500">Find marker</span>
                <span className="relative block">
                  <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-500" />
                  <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="KHI-… or area" className="input-base !py-2 !pl-8 text-xs" />
                </span>
              </label>
            </div>

            {feed.error && !feed.data ? (
              <ErrorState message={feed.error} onRetry={feed.reload} />
            ) : (
              <div className="relative">
                <MapPanel
                  markers={filtered}
                  selectedId={selectedId}
                  onSelect={(id) => {
                    const marker = markers.find((m) => m.id === id);
                    if (marker) focusMarker(marker);
                  }}
                  height="560px"
                  center={viewCenter}
                  zoom={viewZoom}
                  interactive
                />
                {feed.loading && !feed.data && (
                  <div className="pointer-events-none absolute inset-0 grid place-items-center bg-navy-950/90">
                    <div className="flex items-center gap-2 rounded-xl border border-sky-400/20 bg-[#04070f]/85 px-4 py-2.5 text-xs text-sky-200">
                      Loading map markers…
                    </div>
                  </div>
                )}
                {selected && (
                  <div className="pointer-events-auto absolute left-3 right-3 top-3 z-[450] sm:left-auto sm:w-[320px]">
                    <div className="rounded-xl border border-sky-400/25 bg-navy-950 p-4 shadow-xl">
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex items-center gap-2.5">
                          <CategoryGlyph category={selected.category} size="sm" />
                          <div>
                            <p className="text-sm font-medium text-slate-100">{categoryLabel(selected.category)}</p>
                            <p className="font-mono text-[10px] text-sky-300">{selected.tracking_id}</p>
                          </div>
                        </div>
                        <button type="button" onClick={() => setSelectedId(null)} className="grid h-7 w-7 place-items-center rounded-lg text-slate-400 hover:bg-white/10 hover:text-white" aria-label="Close marker details">
                          <X className="h-3.5 w-3.5" />
                        </button>
                      </div>
                      <p className="mt-2.5 text-xs leading-relaxed text-slate-400">{truncate(selected.description, 180)}</p>
                      <div className="mt-2.5 flex flex-wrap gap-1.5">
                        <StatusBadge status={selected.status} />
                        <RiskBadge level={selected.risk_level} />
                        {selected.is_synthetic && <Badge color="#fbbf24">Demo data</Badge>}
                      </div>
                      <p className="mt-2.5 text-[10px] leading-relaxed text-slate-500">
                        {selected.zone_name || selected.area || "Karachi"} · approximate grid location ({selected.latitude.toFixed(3)}, {selected.longitude.toFixed(3)}) · {relativeTime(selected.created_at)}
                      </p>
                      <Link href={`/incidents/${selected.id}`} className="mt-3 inline-flex items-center gap-1.5 text-xs font-medium text-sky-300 hover:text-sky-200">
                        Open full incident <ExternalLink className="h-3.5 w-3.5" />
                      </Link>
                    </div>
                  </div>
                )}
              </div>
            )}
          </Panel>

          <div className="mt-3 flex items-start gap-2 px-1 text-[11px] leading-relaxed text-slate-500">
            <ShieldAlert className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-300/80" />
            <span>
              Map tiles © OpenStreetMap contributors © CARTO, loaded directly by your browser when online. If tiles cannot load, markers and map controls still work on the dark canvas. Demo Mode records are synthetic and do not describe real incidents.
            </span>
          </div>
        </div>

        {/* List */}
        <div className="xl:col-span-4">
          <Panel className="flex max-h-[760px] flex-col overflow-hidden">
            <PanelHeader
              title="Mapped reports"
              subtitle="Sorted by newest first · click to fly to the marker"
              icon={<List className="h-4 w-4" />}
              action={<LiveIndicator connected={wsStatus === "connected"} label={wsStatus === "connected" ? "Live" : "Offline"} />}
            />
            <div className="flex-1 overflow-y-auto px-4 pb-4 sm:px-5">
              {feed.loading && !feed.data ? (
                <div className="space-y-2.5">
                  {[0, 1, 2, 3, 4].map((i) => (
                    <Skeleton key={i} className="h-20" />
                  ))}
                </div>
              ) : filtered.length === 0 ? (
                <EmptyState
                  icon={<Crosshair className="h-5 w-5" />}
                  title="No mapped reports match"
                  message="Try clearing filters or widening the time window. Reports outside the Karachi service area are not shown on the public map."
                  action={
                    activeFilterCount > 0 ? (
                      <Button size="sm" variant="secondary" onClick={clearFilters}>
                        Clear filters
                      </Button>
                    ) : undefined
                  }
                />
              ) : (
                <div className="space-y-2">
                  {filtered.map((marker) => (
                    <button
                      key={marker.id}
                      type="button"
                      onClick={() => focusMarker(marker)}
                      className={cn(
                        "flex w-full items-start gap-3 rounded-xl border px-3 py-3 text-left transition",
                        marker.id === selectedId
                          ? "border-sky-400/45 bg-sky-400/[0.08]"
                          : "border-white/[0.06] bg-white/[0.02] hover:border-sky-400/25 hover:bg-white/[0.04]"
                      )}
                    >
                      <span className="mt-1 h-8 w-1 shrink-0 rounded-full" style={{ backgroundColor: riskColor(marker.risk_level) }} />
                      <span className="min-w-0 flex-1">
                        <span className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                          <span className="text-[13px] font-medium text-slate-100">{categoryLabel(marker.category)}</span>
                          <span className="font-mono text-[10px] text-slate-500">{marker.tracking_id}</span>
                          {marker.is_synthetic && (
                            <span className="rounded-full border border-amber-400/25 bg-amber-400/10 px-1.5 py-px text-[9px] font-semibold uppercase tracking-wide text-amber-300">
                              Demo
                            </span>
                          )}
                        </span>
                        <span className="mt-0.5 block text-[11px] leading-relaxed text-slate-400">{truncate(marker.description, 96)}</span>
                        <span className="mt-1.5 flex flex-wrap items-center gap-1.5">
                          <StatusBadge status={marker.status} />
                          <RiskBadge level={marker.risk_level} />
                          <span className="text-[10px] text-slate-500">
                            {marker.zone_name || marker.area || "Karachi"} · {relativeTime(marker.created_at)}
                          </span>
                        </span>
                      </span>
                    </button>
                  ))}
                </div>
              )}
            </div>
          </Panel>
        </div>
      </div>
    </AppShell>
  );
}
