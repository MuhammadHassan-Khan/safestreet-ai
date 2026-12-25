"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  Crosshair,
  FileImage,
  ImagePlus,
  Info,
  Loader2,
  MapPin,
  PhoneCall,
  RotateCcw,
  Send,
  ShieldCheck,
  Trash2,
  X,
} from "lucide-react";
import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import { useForm } from "react-hook-form";
import { z } from "zod";

import { AppShell } from "@/components/AppShell";
import { CategoryGlyph } from "@/components/CategoryIcon";
import MapPanel from "@/components/MapPanel";
import { Badge, Button, KeyValue, Panel, PanelHeader, RiskBadge, StatusBadge, VerificationBadge } from "@/components/ui";
import { api, getToken } from "@/lib/api";
import { CATEGORIES, KARACHI_CENTER, KARACHI_PLACES, MAX_UPLOAD_BYTES } from "@/lib/constants";
import { cn, formatDateTime, relativeTime, statusLabel, verificationLabel } from "@/lib/format";
import { useApi } from "@/lib/hooks";
import type { IncidentDetail } from "@/types";

const schema = z.object({
  category: z.string().min(1, "Choose the closest category"),
  description: z
    .string()
    .trim()
    .min(10, "Please describe the incident with at least 10 characters")
    .max(2000, "Description must be 2000 characters or fewer"),
  area: z.string().trim().max(120, "Area name is too long").optional(),
  reporter_contact: z.string().trim().max(160, "Contact is too long").optional(),
  latitude: z.number().min(-90, "Latitude must be between -90 and 90").max(90, "Latitude must be between -90 and 90"),
  longitude: z.number().min(-180, "Longitude must be between -180 and 180").max(180, "Longitude must be between -180 and 180"),
  consent: z.literal(true, { errorMap: () => ({ message: "Please confirm you understand how this report is handled" }) }),
});

type FormValues = z.infer<typeof schema>;

const ACCEPTED = ["image/jpeg", "image/png", "image/webp"];

function validateFile(file: File): string | null {
  if (!ACCEPTED.includes(file.type)) return "Only JPEG, PNG or WebP images are accepted.";
  if (file.size > MAX_UPLOAD_BYTES) return "Image is larger than 5 MB. Please choose a smaller photo.";
  return null;
}

export default function ReportPage() {
  const [imageFile, setImageFile] = useState<File | null>(null);
  const [imagePreview, setImagePreview] = useState<string | null>(null);
  const [imageError, setImageError] = useState<string | null>(null);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [geoError, setGeoError] = useState<string | null>(null);
  const [locating, setLocating] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [result, setResult] = useState<IncidentDetail | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const form = useForm<FormValues>({
    resolver: zodResolver(schema),
    defaultValues: {
      category: "road_hazard",
      description: "",
      area: KARACHI_PLACES[0].name,
      reporter_contact: "",
      latitude: KARACHI_PLACES[0].lat,
      longitude: KARACHI_PLACES[0].lng,
      consent: undefined as unknown as true,
    },
  });

  const lat = form.watch("latitude");
  const lng = form.watch("longitude");
  const category = form.watch("category");
  const description = form.watch("description");
  const area = form.watch("area");

  const pickPosition = useMemo<[number, number]>(() => [lat, lng], [lat, lng]);

  useEffect(() => {
    return () => {
      if (imagePreview) URL.revokeObjectURL(imagePreview);
    };
  }, [imagePreview]);

  const setPosition = (newLat: number, newLng: number) => {
    form.setValue("latitude", Number(newLat.toFixed(5)), { shouldValidate: true, shouldDirty: true });
    form.setValue("longitude", Number(newLng.toFixed(5)), { shouldValidate: true, shouldDirty: true });
  };

  const choosePlace = (name: string) => {
    const place = KARACHI_PLACES.find((p) => p.name === name);
    if (place) {
      setPosition(place.lat, place.lng);
      form.setValue("area", place.name, { shouldDirty: true });
    }
  };

  const useMyLocation = () => {
    setGeoError(null);
    if (!("geolocation" in navigator)) {
      setGeoError("Geolocation is not available in this browser. Pick the location on the map instead.");
      return;
    }
    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setLocating(false);
        setPosition(pos.coords.latitude, pos.coords.longitude);
        setGeoError(null);
      },
      () => {
        setLocating(false);
        setGeoError("Could not read your location (permission denied or unavailable). Pick it on the map instead.");
      },
      { enableHighAccuracy: true, timeout: 8000 }
    );
  };

  const acceptFile = (file: File | null) => {
    setImageError(null);
    if (!file) return;
    const problem = validateFile(file);
    if (problem) {
      setImageError(problem);
      return;
    }
    if (imagePreview) URL.revokeObjectURL(imagePreview);
    setImageFile(file);
    setImagePreview(URL.createObjectURL(file));
  };

  const clearImage = () => {
    if (imagePreview) URL.revokeObjectURL(imagePreview);
    setImageFile(null);
    setImagePreview(null);
    setImageError(null);
    if (fileInputRef.current) fileInputRef.current.value = "";
  };

  const resetAll = () => {
    setResult(null);
    setSubmitError(null);
    clearImage();
    form.reset({
      category: "road_hazard",
      description: "",
      area: KARACHI_PLACES[0].name,
      reporter_contact: "",
      latitude: KARACHI_PLACES[0].lat,
      longitude: KARACHI_PLACES[0].lng,
      consent: undefined as unknown as true,
    });
  };

  const onSubmit = form.handleSubmit(async (values) => {
    setSubmitError(null);
    const payload = new FormData();
    payload.append("category", values.category);
    payload.append("description", values.description.trim());
    payload.append("latitude", String(values.latitude));
    payload.append("longitude", String(values.longitude));
    if (values.area?.trim()) payload.append("area", values.area.trim());
    if (values.reporter_contact?.trim()) payload.append("reporter_contact", values.reporter_contact.trim());
    if (imageFile) payload.append("image", imageFile);
    try {
      const created = await api.submitIncident(payload);
      setResult(created);
      window.scrollTo({ top: 0, behavior: "smooth" });
    } catch (err) {
      setSubmitError(err instanceof Error ? err.message : "Submission failed. Please check the form and try again.");
    }
  });

  return (
    <AppShell>
      {result ? (
        <ReportResult incident={result} onReset={resetAll} />
      ) : (
        <>
          <div className="mb-6">
            <p className="mb-1 text-[11px] font-semibold uppercase tracking-[0.18em] text-sky-300/80">Citizen intake</p>
            <h1 className="font-display text-2xl font-semibold tracking-tight text-white sm:text-[28px]">Report an Incident</h1>
            <p className="mt-1.5 max-w-2xl text-sm leading-relaxed text-slate-400">
              Tell us what you saw. Your report is treated as a claim until verified, is triaged by the multi-agent workflow, and is reviewed by a human before any public alert is issued.
            </p>
          </div>

          <div className="mb-5 flex items-start gap-3 rounded-2xl border border-red-400/25 bg-red-500/[0.07] px-4 py-3.5">
            <PhoneCall className="mt-0.5 h-4.5 w-4.5 shrink-0 text-red-300" />
            <div className="text-xs leading-relaxed text-red-100/90">
              <span className="font-semibold text-red-200">In immediate danger? Contact emergency services directly (Rescue 1122, Police 15, Edhi 115).</span>{" "}
              SafeStreets AI is not an emergency dispatch service and never contacts emergency services automatically.
            </div>
          </div>

          <form onSubmit={onSubmit} noValidate className="grid grid-cols-1 gap-5 xl:grid-cols-12">
            <div className="flex flex-col gap-5 xl:col-span-8">
              {/* Step 1: category */}
              <Panel>
                <PanelHeader title="1 · What kind of incident is it?" subtitle="Pick the closest category — the classification agent checks your description against it." />
                <div className="px-5 pb-5">
                  <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
                    {CATEGORIES.map((c) => {
                      const active = category === c.value;
                      return (
                        <button
                          key={c.value}
                          type="button"
                          onClick={() => form.setValue("category", c.value, { shouldValidate: true, shouldDirty: true })}
                          className={cn(
                            "flex items-start gap-3 rounded-xl border px-3.5 py-3 text-left transition",
                            active
                              ? "border-sky-400/50 bg-sky-400/[0.09] shadow-[0_0_0_1px_rgba(56,189,248,0.25)]"
                              : "border-white/[0.07] bg-white/[0.02] hover:border-white/15 hover:bg-white/[0.04]"
                          )}
                          aria-pressed={active}
                        >
                          <CategoryGlyph category={c.value} size="sm" />
                          <span className="min-w-0">
                            <span className={cn("block text-[13px] font-medium", active ? "text-sky-100" : "text-slate-200")}>{c.label}</span>
                            <span className="mt-0.5 block text-[11px] leading-snug text-slate-500">{c.hint}</span>
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              </Panel>

              {/* Step 2: description */}
              <Panel>
                <PanelHeader
                  title="2 · Describe what happened"
                  subtitle="Be specific: what, where, when and who is at risk. This text feeds classification, PII redaction and risk rules."
                  action={<span className="font-mono text-[11px] text-slate-500">{description.length}/2000</span>}
                />
                <div className="px-5 pb-5">
                  <label className="sr-only" htmlFor="description">
                    Description
                  </label>
                  <textarea
                    id="description"
                    {...form.register("description")}
                    rows={6}
                    maxLength={2000}
                    placeholder="Example: A large open manhole without a cover on the service road near the bakery. Two motorcycles nearly fell in last night and the street is unlit."
                    className="input-base resize-y leading-relaxed"
                    aria-invalid={!!form.formState.errors.description}
                  />
                  {form.formState.errors.description && (
                    <p className="mt-1.5 text-xs text-red-300">{form.formState.errors.description.message}</p>
                  )}
                  <div className="mt-3 flex items-start gap-2 rounded-xl border border-sky-400/15 bg-sky-400/[0.05] px-3 py-2.5 text-[11px] leading-relaxed text-slate-400">
                    <ShieldCheck className="mt-0.5 h-3.5 w-3.5 shrink-0 text-sky-300" />
                    <span>
                      <span className="text-slate-300">Privacy first.</span> Avoid writing phone numbers, CNIC numbers or names in the description. If you add contact details in the field below, they are stored privately for authorised reviewers and never shown on the public map or in public alerts.
                    </span>
                  </div>
                </div>
              </Panel>

              {/* Step 3: location */}
              <Panel className="overflow-hidden">
                <PanelHeader
                  title="3 · Pin the location"
                  subtitle="Click the map, choose a preset area, or use your device location. Public views only ever show a coarsened grid position."
                  icon={<MapPin className="h-4 w-4" />}
                  action={
                    <Button variant="secondary" size="sm" onClick={useMyLocation} loading={locating}>
                      {!locating && <Crosshair className="h-3.5 w-3.5" />} Use my location
                    </Button>
                  }
                />
                <div className="px-5 pb-4">
                  <div className="flex flex-wrap gap-1.5">
                    {KARACHI_PLACES.map((place) => (
                      <button
                        key={place.name}
                        type="button"
                        onClick={() => choosePlace(place.name)}
                        className={cn(
                          "rounded-full border px-2.5 py-1 text-[11px] font-medium transition",
                          area === place.name
                            ? "border-sky-400/40 bg-sky-400/15 text-sky-100"
                            : "border-white/[0.08] bg-white/[0.02] text-slate-400 hover:border-white/20 hover:text-slate-200"
                        )}
                      >
                        {place.name}
                      </button>
                    ))}
                  </div>
                  {geoError && (
                    <p className="mt-2.5 flex items-start gap-1.5 text-[11px] text-amber-300">
                      <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" /> {geoError}
                    </p>
                  )}
                </div>
                <div className="border-t border-white/[0.05]">
                  <MapPanel
                    height="360px"
                    markers={[]}
                    pickPosition={pickPosition}
                    onMapClick={(clickLat, clickLng) => setPosition(clickLat, clickLng)}
                    zoom={11.2}
                    interactive
                    showLegend={false}
                    linkToDetail={false}
                  />
                </div>
                <div className="grid grid-cols-1 gap-3 border-t border-white/[0.05] px-5 py-4 sm:grid-cols-3">
                  <label className="block">
                    <span className="mb-1.5 block text-[11px] font-medium uppercase tracking-wider text-slate-400">Area / landmark</span>
                    <input {...form.register("area")} placeholder="e.g. Saddar, near Empress Market" className="input-base" maxLength={120} />
                    {form.formState.errors.area && <span className="mt-1 block text-xs text-red-300">{form.formState.errors.area.message}</span>}
                  </label>
                  <label className="block">
                    <span className="mb-1.5 block text-[11px] font-medium uppercase tracking-wider text-slate-400">Latitude</span>
                    <input
                      type="number"
                      step="0.00001"
                      value={lat}
                      onChange={(e) => form.setValue("latitude", e.target.value === "" ? Number.NaN : Number(e.target.value), { shouldValidate: true })}
                      className="input-base font-mono text-xs"
                    />
                    {form.formState.errors.latitude && <span className="mt-1 block text-xs text-red-300">{form.formState.errors.latitude.message}</span>}
                  </label>
                  <label className="block">
                    <span className="mb-1.5 block text-[11px] font-medium uppercase tracking-wider text-slate-400">Longitude</span>
                    <input
                      type="number"
                      step="0.00001"
                      value={lng}
                      onChange={(e) => form.setValue("longitude", e.target.value === "" ? Number.NaN : Number(e.target.value), { shouldValidate: true })}
                      className="input-base font-mono text-xs"
                    />
                    {form.formState.errors.longitude && <span className="mt-1 block text-xs text-red-300">{form.formState.errors.longitude.message}</span>}
                  </label>
                  <p className="text-[11px] leading-relaxed text-slate-500 sm:col-span-3">
                    Exact coordinates are stored privately for reviewers and used to compute the coarsened public location shown on maps. Reports outside the Karachi service area are accepted but flagged for human review and hidden from the public map.
                  </p>
                </div>
              </Panel>

              {/* Step 4: contact + image */}
              <Panel>
                <PanelHeader title="4 · Photo & contact (optional)" subtitle="A photo is analysed for metadata and privacy signals only — no claim is made about its contents." icon={<FileImage className="h-4 w-4" />} />
                <div className="grid grid-cols-1 gap-5 px-5 pb-5 lg:grid-cols-2">
                  <div>
                    <span className="mb-1.5 block text-[11px] font-medium uppercase tracking-wider text-slate-400">Evidence photo</span>
                    {imagePreview ? (
                      <div className="relative overflow-hidden rounded-xl border border-white/10 bg-black/40">
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img src={imagePreview} alt="Selected evidence preview" className="h-44 w-full object-cover" />
                        <div className="absolute inset-x-0 bottom-0 flex items-center justify-between gap-2 bg-black/70 px-3 py-2.5">
                          <span className="truncate text-[11px] text-slate-200">
                            {imageFile?.name} · {imageFile ? (imageFile.size / 1024).toFixed(0) : 0} KB
                          </span>
                          <button type="button" onClick={clearImage} className="grid h-7 w-7 shrink-0 place-items-center rounded-lg bg-black/60 text-red-300 hover:bg-red-500/30" aria-label="Remove image">
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => fileInputRef.current?.click()}
                        onDragOver={(e) => {
                          e.preventDefault();
                          setDragging(true);
                        }}
                        onDragLeave={() => setDragging(false)}
                        onDrop={(e) => {
                          e.preventDefault();
                          setDragging(false);
                          acceptFile(e.dataTransfer.files?.[0] ?? null);
                        }}
                        className={cn(
                          "flex h-44 w-full flex-col items-center justify-center gap-2 rounded-xl border border-dashed text-center transition",
                          dragging ? "border-sky-400/60 bg-sky-400/[0.08]" : "border-white/15 bg-white/[0.02] hover:border-sky-400/40 hover:bg-white/[0.035]"
                        )}
                      >
                        <ImagePlus className="h-6 w-6 text-sky-300" />
                        <span className="text-xs font-medium text-slate-200">Drop a photo here or click to browse</span>
                        <span className="text-[10px] text-slate-500">JPEG, PNG or WebP · up to 5 MB</span>
                      </button>
                    )}
                    <input
                      ref={fileInputRef}
                      type="file"
                      accept="image/jpeg,image/png,image/webp"
                      className="hidden"
                      onChange={(e) => acceptFile(e.target.files?.[0] ?? null)}
                    />
                    {imageError && <p className="mt-2 text-xs text-red-300">{imageError}</p>}
                    <p className="mt-2 text-[10px] leading-relaxed text-slate-500">
                      The Image Analysis agent inspects file metadata only (format, dimensions, size). Synthetic demo images are generated placeholders, not real evidence. Uploaded images require sign-in to view.
                    </p>
                  </div>
                  <div className="space-y-3">
                    <label className="block">
                      <span className="mb-1.5 block text-[11px] font-medium uppercase tracking-wider text-slate-400">Private contact (optional)</span>
                      <input {...form.register("reporter_contact")} placeholder="Phone or email — only if you want a reviewer to follow up" className="input-base" maxLength={160} />
                      {form.formState.errors.reporter_contact && <span className="mt-1 block text-xs text-red-300">{form.formState.errors.reporter_contact.message}</span>}
                    </label>
                    <div className="rounded-xl border border-amber-400/15 bg-amber-400/[0.04] px-3 py-2.5 text-[11px] leading-relaxed text-amber-100/80">
                      <span className="inline-flex items-center gap-1.5 font-semibold text-amber-200">
                        <Info className="h-3.5 w-3.5" /> How this field is used
                      </span>
                      <p className="mt-1">
                        Contact details are hidden from the public API and map. They are visible only to signed-in reviewers and administrators. You can submit completely anonymously.
                      </p>
                    </div>
                    <div className="rounded-xl border border-white/[0.06] bg-white/[0.02] px-3 py-2.5 text-[11px] leading-relaxed text-slate-400">
                      Submitting as:{" "}
                      <span className="font-medium text-slate-200">{getToken() ? "signed-in account (linked privately)" : "anonymous"}</span>. Sign in before submitting if you want the report linked to your account.
                    </div>
                  </div>
                </div>
              </Panel>
            </div>

            {/* Right column: summary + submit */}
            <div className="xl:col-span-4">
              <div className="sticky top-20 flex flex-col gap-4">
                <Panel>
                  <PanelHeader title="Review & submit" subtitle="A summary of what the agent workflow will do with your report." icon={<Send className="h-4 w-4" />} />
                  <div className="space-y-3 px-5 pb-5">
                    <div className="grid grid-cols-2 gap-2.5">
                      <KeyValue label="Category" value={CATEGORIES.find((c) => c.value === category)?.label ?? category} />
                      <KeyValue label="Area" value={area?.trim() || "Not specified"} />
                      <KeyValue label="Latitude" value={lat?.toFixed(5) ?? "—"} mono />
                      <KeyValue label="Longitude" value={lng?.toFixed(5) ?? "—"} mono />
                    </div>
                    <div className="rounded-xl border border-white/[0.06] bg-white/[0.02] px-3.5 py-3 text-[11px] leading-relaxed text-slate-400">
                      <p className="mb-2 text-[10px] font-semibold uppercase tracking-wider text-slate-500">What happens next</p>
                      <ol className="space-y-1.5">
                        <li><span className="text-slate-200">1.</span> Orchestrator starts a workflow and assigns a tracking ID.</li>
                        <li><span className="text-slate-200">2.</span> Classification, geospatial and image agents run in parallel.</li>
                        <li><span className="text-slate-200">3.</span> Verification, risk assessment, safety checks and notification drafting follow.</li>
                        <li><span className="text-slate-200">4.</span> Any public alert is a <span className="text-amber-200">draft awaiting human approval</span>.</li>
                      </ol>
                    </div>

                    <label className="flex cursor-pointer items-start gap-2.5 rounded-xl border border-white/[0.07] bg-white/[0.02] px-3 py-2.5">
                      <input type="checkbox" {...form.register("consent")} className="mt-0.5 h-4 w-4 shrink-0 accent-sky-500" />
                      <span className="text-[11px] leading-relaxed text-slate-400">
                        I understand this is a <span className="text-slate-200">citizen report (a claim until verified)</span>, that public alerts need human approval, and that in an emergency I must call emergency services myself.
                      </span>
                    </label>
                    {form.formState.errors.consent && <p className="text-xs text-red-300">{form.formState.errors.consent.message}</p>}

                    {submitError && (
                      <p className="rounded-xl border border-red-400/25 bg-red-400/10 px-3 py-2.5 text-xs leading-relaxed text-red-200" role="alert">
                        {submitError}
                      </p>
                    )}

                    <Button type="submit" size="lg" className="w-full" loading={form.formState.isSubmitting}>
                      {form.formState.isSubmitting ? "Agents are analysing your report…" : "Submit report"} {!form.formState.isSubmitting && <ArrowRight className="h-4 w-4" />}
                    </Button>
                    {form.formState.isSubmitting && (
                      <p className="flex items-center justify-center gap-1.5 text-[11px] text-sky-300/90">
                        <Loader2 className="h-3 w-3 animate-spin" /> Running 9-agent workflow — this usually takes a few seconds.
                      </p>
                    )}
                    <p className="text-center text-[10px] leading-relaxed text-slate-500">
                      Demo Mode: synthetic demo incident data is included in this deployment and clearly labelled. Your submission is stored as a real (non-synthetic) report.
                    </p>
                  </div>
                </Panel>
              </div>
            </div>
          </form>
        </>
      )}
    </AppShell>
  );
}

/* ------------------------------------------------------------------------- result view */
function ReportResult({ incident, onReset }: { incident: IncidentDetail; onReset: () => void }) {
  const workflow = useApi(
    () => (incident.workflow_id ? api.workflow(incident.workflow_id) : Promise.resolve(null)),
    [incident.workflow_id]
  );
  const risk = incident.risk_assessment;
  const verification = incident.verifications[0];
  const summary = workflow.data?.summary;

  return (
    <div className="mx-auto max-w-4xl">
      <div className="mb-6 flex flex-col items-start gap-4 rounded-xl border border-emerald-400/20 bg-navy-800 p-6 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-start gap-4">
          <span className="grid h-12 w-12 shrink-0 place-items-center rounded-2xl border border-emerald-400/30 bg-emerald-400/15 text-emerald-300">
            <CheckCircle2 className="h-6 w-6" />
          </span>
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-emerald-300/90">Report received · workflow complete</p>
            <h1 className="mt-1 font-display text-2xl font-semibold tracking-tight text-white">Thank you for helping build safer streets</h1>
            <p className="mt-1 text-sm text-slate-400">
              Tracking ID <span className="font-mono text-slate-200">{incident.tracking_id}</span> · submitted {relativeTime(incident.created_at)}
            </p>
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          <Link href={`/incidents/${incident.id}`}>
            <Button>
              Open incident <ArrowRight className="h-4 w-4" />
            </Button>
          </Link>
          <Button variant="secondary" onClick={onReset}>
            <RotateCcw className="h-3.5 w-3.5" /> New report
          </Button>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <Panel className="p-4">
          <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">Current status</p>
          <div className="mt-2">
            <StatusBadge status={incident.status} />
          </div>
          <p className="mt-2 text-[11px] leading-relaxed text-slate-500">A human reviewer decides the final outcome; status can still change.</p>
        </Panel>
        <Panel className="p-4">
          <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">Risk assessment (rule-based)</p>
          <div className="mt-2 flex flex-wrap items-center gap-2">
            {risk ? <RiskBadge level={risk.level} /> : <Badge>Unassessed</Badge>}
            {risk && <span className="font-mono text-xs text-slate-300">{risk.score.toFixed(0)}/100</span>}
          </div>
          <p className="mt-2 text-[11px] leading-relaxed text-slate-500">Triage estimate from transparent rules ({risk?.rule_version ?? "rules-v1"}), not a validated prediction.</p>
        </Panel>
        <Panel className="p-4">
          <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">Verification</p>
          <div className="mt-2">
            <VerificationBadge status={verification?.status ?? "unverified"} />
          </div>
          <p className="mt-2 text-[11px] leading-relaxed text-slate-500">{verificationLabel(verification?.status)} — your report is a claim until reviewers confirm it.</p>
        </Panel>
      </div>

      <Panel className="mt-5">
        <PanelHeader title="Agent findings" subtitle={incident.workflow_id ? `Workflow ${incident.workflow_id.slice(0, 8)}… · every agent's recorded outcome` : "Workflow summary"} />
        <div className="space-y-2 px-5 pb-5">
          {workflow.loading && !summary ? (
            <div className="space-y-2">
              {[0, 1, 2, 3].map((i) => (
                <div key={i} className="h-12 animate-pulse rounded-xl bg-white/[0.04]" />
              ))}
            </div>
          ) : summary?.agent_summaries ? (
            Object.entries(summary.agent_summaries).map(([agentId, text]) => (
              <div key={agentId} className="flex items-start gap-3 rounded-xl border border-white/[0.06] bg-white/[0.02] px-3.5 py-3">
                <span
                  className={cn(
                    "mt-0.5 rounded-md px-1.5 py-0.5 font-mono text-[10px] font-semibold uppercase tracking-wide",
                    summary.agent_statuses?.[agentId] === "failed"
                      ? "bg-red-400/15 text-red-300"
                      : summary.agent_statuses?.[agentId] === "skipped"
                        ? "bg-slate-500/15 text-slate-400"
                        : "bg-sky-400/10 text-sky-300"
                  )}
                >
                  {agentId.replace(/_/g, " ")}
                </span>
                <p className="text-xs leading-relaxed text-slate-300">{text}</p>
              </div>
            ))
          ) : (
            <p className="text-xs text-slate-500">Workflow details are not available right now. You can still open the incident page.</p>
          )}
        </div>
        {risk && risk.rationale.length > 0 && (
          <div className="border-t border-white/[0.06] px-5 py-4">
            <p className="mb-2 text-[10px] font-semibold uppercase tracking-wider text-slate-500">Risk rationale</p>
            <ul className="space-y-1.5">
              {risk.rationale.map((line, i) => (
                <li key={i} className="flex items-start gap-2 text-xs leading-relaxed text-slate-300">
                  <span className="mt-1.5 h-1 w-1 shrink-0 rounded-full bg-sky-400" /> {line}
                </li>
              ))}
            </ul>
            <p className="mt-3 text-[11px] leading-relaxed text-slate-500">
              Next action: <span className="text-slate-300">{risk.next_action}</span>
            </p>
          </div>
        )}
      </Panel>

      <div className="mt-5 rounded-2xl border border-amber-400/20 bg-amber-400/[0.05] px-4 py-3.5 text-xs leading-relaxed text-amber-100/85">
        <span className="font-semibold text-amber-200">What happens now?</span> A reviewer checks your report, may ask for more information, and updates its status. If the risk warrants a public warning, an alert draft must be approved by a human reviewer before it is shown. SafeStreets AI never contacts emergency services on your behalf.
      </div>
    </div>
  );
}
