"use client";

import dynamic from "next/dynamic";

import type { MapViewProps } from "@/components/MapView";

const MapView = dynamic(() => import("@/components/MapView"), {
  ssr: false,
  loading: () => (
    <div className="grid h-[360px] w-full place-items-center rounded-b-2xl border-t border-white/[0.05] bg-[#070c18] text-xs text-slate-500">
      Loading Karachi map…
    </div>
  ),
});

export default function MapPanel(props: MapViewProps) {
  return <MapView {...props} />;
}
