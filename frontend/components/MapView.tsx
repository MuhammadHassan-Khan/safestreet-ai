"use client";

import L from "leaflet";
import { Crosshair, ExternalLink, ShieldAlert } from "lucide-react";
import Link from "next/link";
import { useEffect, useMemo } from "react";
import { MapContainer, Marker, Popup, TileLayer, Tooltip, useMap, useMapEvents } from "react-leaflet";

import { KARACHI_CENTER, RISK_META } from "@/lib/constants";
import { categoryLabel, relativeTime, riskColor, statusLabel } from "@/lib/format";

export interface MapPoint {
  id: string;
  tracking_id: string;
  latitude: number;
  longitude: number;
  category: string;
  status: string;
  risk_level: string | null;
  risk_score?: number | null;
  area?: string | null;
  zone_name?: string | null;
  description?: string;
  is_synthetic?: boolean;
  created_at?: string;
}

export interface MapViewProps {
  markers?: MapPoint[];
  height?: string;
  selectedId?: string | null;
  onSelect?: (id: string) => void;
  onMapClick?: (lat: number, lng: number) => void;
  pickPosition?: [number, number] | null;
  center?: [number, number];
  zoom?: number;
  interactive?: boolean;
  showLegend?: boolean;
  linkToDetail?: boolean;
  className?: string;
}

function createPinIcon(color: string, critical: boolean, selected: boolean, isPick = false) {
  const svg = isPick
    ? '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="7"/><path d="M12 2v4M12 18v4M2 12h4M18 12h4"/></svg>'
    : '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/><path d="M12 8v4M12 16h.01"/></svg>';
  return L.divIcon({
    className: "ss-marker",
    html: `<div class="ss-marker-pin ${critical ? "ss-marker-critical" : ""} ${selected ? "ss-marker-selected" : ""}" style="--pin:${color}">${svg}</div>`,
    iconSize: [30, 30],
    iconAnchor: [15, 15],
    popupAnchor: [0, -16],
    tooltipAnchor: [0, -14],
  });
}

function ClickHandler({ onMapClick }: { onMapClick?: (lat: number, lng: number) => void }) {
  useMapEvents({
    click(event) {
      onMapClick?.(event.latlng.lat, event.latlng.lng);
    },
  });
  return null;
}

function Recenter({ center, zoom }: { center?: [number, number]; zoom?: number }) {
  const map = useMap();
  useEffect(() => {
    if (center) {
      map.flyTo(center, zoom ?? map.getZoom(), { duration: 0.6 });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [center?.[0], center?.[1], zoom]);
  return null;
}

export default function MapView({
  markers = [],
  height = "360px",
  selectedId = null,
  onSelect,
  onMapClick,
  pickPosition = null,
  center,
  zoom = 11.2,
  interactive = false,
  showLegend = true,
  linkToDetail = true,
  className,
}: MapViewProps) {
  const icons = useMemo(() => {
    const cache = new Map<string, L.DivIcon>();
    return (risk: string | null, selected: boolean) => {
      const key = `${risk ?? "unassessed"}-${selected}`;
      const existing = cache.get(key);
      if (existing) return existing;
      const icon = createPinIcon(riskColor(risk), risk === "critical", selected);
      cache.set(key, icon);
      return icon;
    };
  }, []);

  const pickIcon = useMemo(() => createPinIcon("#22d3ee", false, false, true), []);

  return (
    <div className={className} style={{ position: "relative", isolation: "isolate" }}>
      <MapContainer
        center={center ?? pickPosition ?? KARACHI_CENTER}
        zoom={zoom}
        scrollWheelZoom={interactive}
        dragging={interactive || !!onMapClick}
        style={{ height, width: "100%", borderRadius: "0 0 1rem 1rem", background: "#070c18" }}
        attributionControl={true}
        zoomControl={true}
      >
        <TileLayer
          url="https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}{r}.png"
          attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors &copy; <a href="https://carto.com/attributions">CARTO</a>'
          subdomains="abcd"
          maxZoom={19}
        />
        <ClickHandler onMapClick={onMapClick} />
        <Recenter center={center} zoom={zoom} />

        {markers.map((marker) => (
          <Marker
            key={marker.id}
            position={[marker.latitude, marker.longitude]}
            icon={icons(marker.risk_level, marker.id === selectedId)}
            eventHandlers={{ click: () => onSelect?.(marker.id) }}
          >
            <Tooltip direction="top" offset={[0, -10]} opacity={1}>
              <span className="font-medium">{categoryLabel(marker.category)}</span> · {marker.zone_name || marker.area || "Karachi"}
            </Tooltip>
            <Popup>
              <div className="min-w-[220px] max-w-[260px] space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono text-[11px] text-sky-300">{marker.tracking_id}</span>
                  {marker.is_synthetic && (
                    <span className="rounded-full border border-amber-400/30 bg-amber-400/10 px-1.5 py-0.5 text-[9px] font-semibold uppercase tracking-wide text-amber-300">
                      Demo data
                    </span>
                  )}
                </div>
                <p className="text-[13px] font-semibold text-slate-100">{categoryLabel(marker.category)}</p>
                {marker.description && <p className="text-[11px] leading-relaxed text-slate-400">{marker.description}</p>}
                <div className="flex flex-wrap items-center gap-1.5 pt-1 text-[10px]">
                  <span
                    className="rounded-full px-1.5 py-0.5 font-medium"
                    style={{ color: riskColor(marker.risk_level), backgroundColor: `${riskColor(marker.risk_level)}1f` }}
                  >
                    {RISK_META[marker.risk_level ?? "unassessed"]?.label ?? "Unassessed"} risk
                  </span>
                  <span className="rounded-full bg-white/[0.06] px-1.5 py-0.5 text-slate-300">{statusLabel(marker.status)}</span>
                  {marker.created_at && <span className="text-slate-500">{relativeTime(marker.created_at)}</span>}
                </div>
                <p className="text-[10px] text-slate-500">Approximate location (public grid) · {marker.zone_name || marker.area || "Karachi"}</p>
                {linkToDetail && (
                  <Link
                    href={`/incidents/${marker.id}`}
                    className="mt-1 inline-flex items-center gap-1 text-[11px] font-medium !text-sky-300 hover:!text-sky-200"
                  >
                    Open incident <ExternalLink className="h-3 w-3" />
                  </Link>
                )}
              </div>
            </Popup>
          </Marker>
        ))}

        {pickPosition && (
          <Marker position={pickPosition} icon={pickIcon} zIndexOffset={500}>
            <Tooltip direction="top" permanent offset={[0, -12]} opacity={1}>
              Selected location
            </Tooltip>
          </Marker>
        )}
      </MapContainer>

      {showLegend && (
        <div className="pointer-events-none absolute bottom-5 left-3 z-[400] hidden items-center gap-3 rounded-lg border border-white/10 bg-navy-950 px-3 py-1.5 text-[10px] text-slate-300 sm:flex">
          {(["critical", "high", "medium", "low"] as const).map((level) => (
            <span key={level} className="inline-flex items-center gap-1.5">
              <span className="h-2 w-2 rounded-full" style={{ backgroundColor: riskColor(level) }} />
              {RISK_META[level].label}
            </span>
          ))}
          <span className="ml-1 inline-flex items-center gap-1 border-l border-white/10 pl-2 text-slate-500">
            <ShieldAlert className="h-3 w-3" /> Public coordinates only
          </span>
        </div>
      )}
      {onMapClick && (
        <div className="pointer-events-none absolute right-3 top-3 z-[400] inline-flex items-center gap-1.5 rounded-lg border border-cyan-400/25 bg-navy-950 px-3 py-1.5 text-[11px] text-cyan-200">
          <Crosshair className="h-3.5 w-3.5" /> Click the map to drop a pin
        </div>
      )}
    </div>
  );
}
