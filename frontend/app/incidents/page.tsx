"use client";

import { ChevronLeft, ChevronRight, Database, Filter, FlaskConical, ListChecks, Plus, Search, SlidersHorizontal, X } from "lucide-react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useCallback, useEffect, useMemo, useState } from "react";

import { AppShell } from "@/components/AppShell";
import { CategoryGlyph } from "@/components/CategoryIcon";
import { Badge, Button, EmptyState, ErrorState, LiveIndicator, Panel, RiskBadge, Skeleton, StatusBadge, VerificationBadge } from "@/components/ui";
import { api } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { CATEGORIES, RISK_LEVELS, RISK_META, STATUSES, STATUS_LABELS } from "@/lib/constants";
import { categoryLabel, cn, formatDateTime, relativeTime, truncate } from "@/lib/format";
import { useApi, useWs } from "@/lib/hooks";
import type { IncidentAdminSummary, IncidentSummary } from "@/types";

const PAGE_SIZE = 12;

function IncidentsInner() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { isStaff, ready } = useAuth();

  const [search, setSearch] = useState(searchParams.get("search") ?? "");
  const [debouncedSearch, setDebouncedSearch] = useState(search);
  const [status, setStatus] = useState(searchParams.get("status") ?? "");
  const [category, setCategory] = useState(searchParams.get("category") ?? "");
  const [riskLevel, setRiskLevel] = useState(searchParams.get("risk") ?? "");
  const [source, setSource] = useState("");
  const [page, setPage] = useState(1);
  const [showFilters, setShowFilters] = useState(false);

  // Keep in sync when the topbar search (or a link) changes the URL query.
  useEffect(() => {
    const q = searchParams.get("search") ?? "";
    const s = searchParams.get("status") ?? "";
    const c = searchParams.get("category") ?? "";
    const r = searchParams.get("risk") ?? "";
    setSearch(q);
    setDebouncedSearch(q);
    setStatus((prev) => (s !== prev ? s : prev));
    setCategory((prev) => (c !== prev ? c : prev));
    setRiskLevel((prev) => (r !== prev ? r : prev));
    setPage(1);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchParams]);

  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedSearch(search);
      setPage(1);
    }, 350);
    return () => clearTimeout(timer);
  }, [search]);

  const params = useMemo(
    () => ({
      search: debouncedSearch.trim() || undefined,
      status: status || undefined,
      category: category || undefined,
      risk_level: riskLevel || undefined,
      source: source || undefined,
      page,
      page_size: PAGE_SIZE,
    }),
    [debouncedSearch, status, category, riskLevel, source, page]
  );

  const list = useApi(() => api.incidents(params), [params.search, params.status, params.category, params.risk_level, params.source, params.page]);

  const wsStatus = useWs("incidents", (event) => {
    if (event.type.startsWith("incident.")) list.reload();
  });

  const updateParam = useCallback(
    (key: string, value: string) => {
      const next = new URLSearchParams(searchParams.toString());
      if (value) next.set(key, value);
      else next.delete(key);
      const qs = next.toString();
      router.replace(qs ? `/incidents?${qs}` : "/incidents", { scroll: false });
    },
    [router, searchParams]
  );

  const resetFilters = () => {
    setSearch("");
    setDebouncedSearch("");
    setStatus("");
    setCategory("");
    setRiskLevel("");
    setSource("");
    setPage(1);
    router.replace("/incidents", { scroll: false });
  };

  const activeFilters = [debouncedSearch.trim(), status, category, riskLevel, source].filter(Boolean).length;
  const items = (list.data?.items ?? []) as (IncidentSummary & Partial<IncidentAdminSummary>)[];
  const total = list.data?.total ?? 0;
  const pages = list.data?.pages ?? 1;

  return (
    <AppShell>
      <div className="mb-6 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="mb-1 text-[11px] font-semibold uppercase tracking-[0.18em] text-sky-300/80">Report register</p>
          <h1 className="font-display text-2xl font-semibold tracking-tight text-white sm:text-[28px]">Incidents</h1>
          <p className="mt-1.5 max-w-2xl text-sm leading-relaxed text-slate-400">
            Browse resident reports and clearly-labelled synthetic demo records. {ready && isStaff ? "You are signed in as staff, so reviewer fields (assignee, private contact) are included." : "Sign in as a reviewer or admin to see private reviewer fields and act on reports."}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Badge color={wsStatus === "connected" ? "#34d399" : "#94a3b8"} dot>
            {wsStatus === "connected" ? "Live updates" : "Offline"}
          </Badge>
          <Link href="/report">
            <Button size="sm">
              <Plus className="h-3.5 w-3.5" /> Report incident
            </Button>
          </Link>
        </div>
      </div>

      <Panel>
        <div className="flex flex-col gap-3 p-4 sm:p-5">
          <div className="flex flex-col gap-2.5 sm:flex-row">
            <div className="relative flex-1">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-500" />
              <input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search tracking ID (KHI-…), category or description…"
                className="input-base !pl-9"
                aria-label="Search incidents"
              />
              {search && (
                <button type="button" onClick={() => setSearch("")} className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-500 hover:text-slate-300" aria-label="Clear search">
                  <X className="h-4 w-4" />
                </button>
              )}
            </div>
            <Button variant="secondary" onClick={() => setShowFilters((s) => !s)} className="sm:hidden">
              <SlidersHorizontal className="h-4 w-4" /> Filters {activeFilters > 0 && `(${activeFilters})`}
            </Button>
            <div className="hidden flex-wrap items-center gap-2 sm:flex">
              <select value={status} onChange={(e) => { setStatus(e.target.value); setPage(1); updateParam("status", e.target.value); }} className="input-base !w-auto !py-2 text-xs" aria-label="Filter by status">
                <option value="">All statuses</option>
                {STATUSES.map((s) => (
                  <option key={s} value={s}>
                    {STATUS_LABELS[s]}
                  </option>
                ))}
              </select>
              <select value={category} onChange={(e) => { setCategory(e.target.value); setPage(1); updateParam("category", e.target.value); }} className="input-base !w-auto !py-2 text-xs" aria-label="Filter by category">
                <option value="">All categories</option>
                {CATEGORIES.map((c) => (
                  <option key={c.value} value={c.value}>
                    {c.label}
                  </option>
                ))}
              </select>
              <select value={riskLevel} onChange={(e) => { setRiskLevel(e.target.value); setPage(1); updateParam("risk", e.target.value); }} className="input-base !w-auto !py-2 text-xs" aria-label="Filter by risk">
                <option value="">Any risk</option>
                {RISK_LEVELS.map((r) => (
                  <option key={r} value={r}>
                    {RISK_META[r].label} risk
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className={cn("flex flex-wrap items-center gap-2", showFilters ? "flex" : "hidden sm:flex")}>
            <select value={source} onChange={(e) => { setSource(e.target.value); setPage(1); }} className="input-base !w-auto !py-2 text-xs" aria-label="Filter by source">
              <option value="">All sources</option>
              <option value="demo">Demo data (synthetic)</option>
              <option value="citizen">Community reports</option>
            </select>
            {activeFilters > 0 && (
              <Button variant="ghost" size="sm" onClick={resetFilters}>
                <X className="h-3.5 w-3.5" /> Clear {activeFilters} filter{activeFilters === 1 ? "" : "s"}
              </Button>
            )}
            <span className="ml-auto inline-flex items-center gap-1.5 text-[11px] text-slate-500">
              <Filter className="h-3 w-3" /> {list.data ? `${total} report${total === 1 ? "" : "s"} match` : "Loading…"}
            </span>
          </div>
        </div>

        <div className="border-t border-white/[0.06]">
          {list.error && !list.data ? (
            <ErrorState message={list.error} onRetry={list.reload} />
          ) : list.loading && !list.data ? (
            <div className="space-y-2 p-5">
              {Array.from({ length: 6 }).map((_, i) => (
                <Skeleton key={i} className="h-16" />
              ))}
            </div>
          ) : items.length === 0 ? (
            <EmptyState
              icon={<ListChecks className="h-5 w-5" />}
              title="No incidents match these filters"
              message="Try a different search term, clear the filters, or submit a new report."
              action={
                activeFilters > 0 ? (
                  <Button variant="secondary" size="sm" onClick={resetFilters}>
                    Clear filters
                  </Button>
                ) : (
                  <Link href="/report">
                    <Button size="sm">
                      <Plus className="h-3.5 w-3.5" /> Report incident
                    </Button>
                  </Link>
                )
              }
            />
          ) : (
            <>
              {/* Desktop table */}
              <div className="hidden overflow-x-auto lg:block">
                <table className="w-full min-w-[980px] text-left text-sm">
                  <thead>
                    <tr className="border-b border-white/[0.06] text-[10px] font-semibold uppercase tracking-wider text-slate-500">
                      <th className="px-5 py-3 font-semibold">Incident</th>
                      <th className="px-3 py-3 font-semibold">Location</th>
                      <th className="px-3 py-3 font-semibold">Status</th>
                      <th className="px-3 py-3 font-semibold">Risk</th>
                      <th className="px-3 py-3 font-semibold">Verification</th>
                      <th className="px-3 py-3 font-semibold">Submitted</th>
                      <th className="px-5 py-3" />
                    </tr>
                  </thead>
                  <tbody className={cn("divide-y divide-white/[0.045]", list.loading && "opacity-60")}>
                    {items.map((incident) => (
                      <tr key={incident.id} className="group transition hover:bg-white/[0.025]">
                        <td className="max-w-[360px] px-5 py-3.5">
                          <Link href={`/incidents/${incident.id}`} className="flex items-start gap-3">
                            <CategoryGlyph category={incident.category} size="sm" />
                            <span className="min-w-0">
                              <span className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                                <span className="text-[13px] font-medium text-slate-100 group-hover:text-sky-200">{categoryLabel(incident.category)}</span>
                                <span className="font-mono text-[10px] text-sky-300/80">{incident.tracking_id}</span>
                                {incident.is_synthetic && (
                                  <span className="inline-flex items-center gap-1 rounded-full border border-amber-400/25 bg-amber-400/10 px-1.5 py-px text-[9px] font-semibold uppercase tracking-wide text-amber-300">
                                    <FlaskConical className="h-2.5 w-2.5" /> Demo data
                                  </span>
                                )}
                                {incident.has_image && <span className="rounded-full bg-white/[0.06] px-1.5 py-px text-[9px] uppercase tracking-wide text-slate-400">Photo</span>}
                              </span>
                              <span className="mt-1 block text-xs leading-relaxed text-slate-400">{truncate(incident.description, 110)}</span>
                            </span>
                          </Link>
                        </td>
                        <td className="px-3 py-3.5 text-xs text-slate-300">
                          {incident.location?.area || incident.location?.zone_name || <span className="text-slate-600">—</span>}
                          {incident.location?.zone_name && incident.location?.area && incident.location.zone_name !== incident.location.area && (
                            <span className="mt-0.5 block text-[10px] text-slate-500">Zone: {incident.location.zone_name}</span>
                          )}
                        </td>
                        <td className="px-3 py-3.5">
                          <StatusBadge status={incident.status} />
                        </td>
                        <td className="px-3 py-3.5">
                          <RiskBadge level={incident.risk_level} />
                        </td>
                        <td className="px-3 py-3.5">
                          <VerificationBadge status={incident.verification_status} />
                        </td>
                        <td className="whitespace-nowrap px-3 py-3.5 text-xs text-slate-400">
                          <span className="block text-slate-300">{relativeTime(incident.created_at)}</span>
                          <span className="block text-[10px] text-slate-500">{formatDateTime(incident.created_at)}</span>
                        </td>
                        <td className="px-5 py-3.5 text-right">
                          <Link href={`/incidents/${incident.id}`} className="text-xs font-medium text-sky-300 hover:text-sky-200">
                            Open →
                          </Link>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              {/* Mobile cards */}
              <div className={cn("space-y-2 p-4 lg:hidden", list.loading && "opacity-60")}>
                {items.map((incident) => (
                  <Link
                    key={incident.id}
                    href={`/incidents/${incident.id}`}
                    className="flex items-start gap-3 rounded-xl border border-white/[0.06] bg-white/[0.02] p-3 transition hover:border-sky-400/25"
                  >
                    <CategoryGlyph category={incident.category} size="sm" />
                    <span className="min-w-0 flex-1">
                      <span className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                        <span className="text-[13px] font-medium text-slate-100">{categoryLabel(incident.category)}</span>
                        <span className="font-mono text-[10px] text-sky-300/80">{incident.tracking_id}</span>
                        {incident.is_synthetic && (
                          <span className="rounded-full border border-amber-400/25 bg-amber-400/10 px-1.5 py-px text-[9px] font-semibold uppercase tracking-wide text-amber-300">Demo data</span>
                        )}
                      </span>
                      <span className="mt-1 block text-xs leading-relaxed text-slate-400">{truncate(incident.description, 110)}</span>
                      <span className="mt-2 flex flex-wrap items-center gap-1.5">
                        <StatusBadge status={incident.status} />
                        <RiskBadge level={incident.risk_level} />
                        <span className="text-[10px] text-slate-500">{relativeTime(incident.created_at)}</span>
                      </span>
                    </span>
                  </Link>
                ))}
              </div>
            </>
          )}
        </div>

        {list.data && total > 0 && (
          <div className="flex flex-col items-center justify-between gap-3 border-t border-white/[0.06] px-5 py-3.5 sm:flex-row">
            <p className="text-xs text-slate-500">
              Showing <span className="text-slate-300">{(page - 1) * PAGE_SIZE + 1}</span>–<span className="text-slate-300">{Math.min(page * PAGE_SIZE, total)}</span> of{" "}
              <span className="text-slate-300">{total}</span> reports
            </p>
            <div className="flex items-center gap-2">
              <Button variant="secondary" size="sm" disabled={page <= 1} onClick={() => setPage((p) => Math.max(1, p - 1))}>
                <ChevronLeft className="h-3.5 w-3.5" /> Previous
              </Button>
              <span className="px-2 text-xs text-slate-400">
                Page {page} of {pages}
              </span>
              <Button variant="secondary" size="sm" disabled={page >= pages} onClick={() => setPage((p) => Math.min(pages, p + 1))}>
                Next <ChevronRight className="h-3.5 w-3.5" />
              </Button>
            </div>
          </div>
        )}
      </Panel>

      <p className="mt-4 flex items-start gap-2 px-1 text-[11px] leading-relaxed text-slate-500">
        <Database className="mt-0.5 h-3.5 w-3.5 shrink-0" />
        Records marked <span className="mx-1 inline-flex items-center gap-1 text-amber-300"><FlaskConical className="h-3 w-3" /> Demo data</span> are synthetic examples created by the seed script so the prototype is explorable without real reports. They are never presented as real incidents.
      </p>
    </AppShell>
  );
}

export default function IncidentsPage() {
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
      <IncidentsInner />
    </Suspense>
  );
}
