"use client";

import { ArrowRight, CheckCircle2, FilePlus2, MapPin, Send } from "lucide-react";
import Link from "next/link";
import { useState } from "react";

import { Button, RiskBadge, StatusBadge } from "@/components/ui";
import { api } from "@/lib/api";
import { CATEGORIES, KARACHI_PLACES } from "@/lib/constants";
import type { IncidentDetail } from "@/types";

/** Compact dashboard submission panel. The full form (map picker, image upload) lives at /report. */
export function QuickReportForm({ onSubmitted }: { onSubmitted?: () => void }) {
  const [category, setCategory] = useState("road_hazard");
  const [placeName, setPlaceName] = useState(KARACHI_PLACES[0].name);
  const [description, setDescription] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<IncidentDetail | null>(null);

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    setError(null);
    if (description.trim().length < 10) {
      setError("Please describe the incident with at least 10 characters.");
      return;
    }
    const place = KARACHI_PLACES.find((p) => p.name === placeName) ?? KARACHI_PLACES[0];
    const form = new FormData();
    form.append("category", category);
    form.append("description", description.trim());
    form.append("latitude", String(place.lat));
    form.append("longitude", String(place.lng));
    form.append("area", place.name);
    setSubmitting(true);
    try {
      const created = await api.submitIncident(form);
      setResult(created);
      setDescription("");
      onSubmitted?.();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Submission failed. Please try again.");
    } finally {
      setSubmitting(false);
    }
  };

  if (result) {
    return (
      <div className="px-5 pb-5">
        <div className="rounded-2xl border border-emerald-400/20 bg-emerald-400/[0.06] p-4">
          <div className="flex items-start gap-3">
            <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-emerald-300" />
            <div className="min-w-0">
              <p className="text-sm font-medium text-emerald-100">Report submitted — agent workflow complete</p>
              <p className="mt-1 font-mono text-xs text-emerald-200/90">{result.tracking_id}</p>
              <div className="mt-2.5 flex flex-wrap gap-1.5">
                <StatusBadge status={result.status} />
                {result.risk_assessment && <RiskBadge level={result.risk_assessment.level} />}
              </div>
              <p className="mt-2.5 text-xs leading-relaxed text-slate-300">
                Classification, verification, geospatial and risk checks have been recorded. An authorised reviewer will decide next steps.
              </p>
              <div className="mt-3 flex flex-wrap gap-2">
                <Link href={`/incidents/${result.id}`}>
                  <Button size="sm" variant="secondary">
                    View assessment <ArrowRight className="h-3.5 w-3.5" />
                  </Button>
                </Link>
                <Button size="sm" variant="ghost" onClick={() => setResult(null)}>
                  Report another
                </Button>
              </div>
            </div>
          </div>
        </div>
      </div>
    );
  }

  return (
    <form onSubmit={submit} className="space-y-3 px-5 pb-5">
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <label className="block">
          <span className="mb-1.5 block text-[11px] font-medium uppercase tracking-wider text-slate-400">Category</span>
          <select value={category} onChange={(e) => setCategory(e.target.value)} className="input-base">
            {CATEGORIES.map((c) => (
              <option key={c.value} value={c.value}>
                {c.label}
              </option>
            ))}
          </select>
        </label>
        <label className="block">
          <span className="mb-1.5 block text-[11px] font-medium uppercase tracking-wider text-slate-400">Area (Karachi)</span>
          <select value={placeName} onChange={(e) => setPlaceName(e.target.value)} className="input-base">
            {KARACHI_PLACES.map((p) => (
              <option key={p.name} value={p.name}>
                {p.name}
              </option>
            ))}
          </select>
        </label>
      </div>
      <label className="block">
        <span className="mb-1.5 block text-[11px] font-medium uppercase tracking-wider text-slate-400">What happened?</span>
        <textarea
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          rows={4}
          maxLength={2000}
          placeholder="Describe the hazard or incident, when it started and who is at risk. Do not include personal phone numbers or names."
          className="input-base resize-none leading-relaxed"
        />
        <span className="mt-1 block text-right text-[10px] text-slate-500">{description.length}/2000</span>
      </label>
      {error && (
        <p className="rounded-lg border border-red-400/25 bg-red-400/10 px-3 py-2 text-xs text-red-200" role="alert">
          {error}
        </p>
      )}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Link href="/report" className="inline-flex items-center gap-1.5 text-xs text-slate-400 transition hover:text-sky-300">
          <FilePlus2 className="h-3.5 w-3.5" /> Full form: pick exact spot &amp; upload photo
        </Link>
        <Button type="submit" loading={submitting}>
          {!submitting && <Send className="h-3.5 w-3.5" />} Submit report
        </Button>
      </div>
      <p className="flex items-center gap-1.5 text-[10px] text-slate-500">
        <MapPin className="h-3 w-3" /> Uses the area centre as location. Public views always show coarsened coordinates only.
      </p>
    </form>
  );
}
