"use client";

import {
  AlertTriangle,
  Building2,
  Car,
  Flame,
  HeartPulse,
  Lightbulb,
  MoreHorizontal,
  ShieldAlert,
  Waves,
  type LucideIcon,
} from "lucide-react";

import { CATEGORY_MAP } from "@/lib/constants";
import { cn } from "@/lib/format";

const ICONS: Record<string, LucideIcon> = {
  road_hazard: AlertTriangle,
  street_lighting: Lightbulb,
  infrastructure: Building2,
  traffic_violation: Car,
  public_safety: ShieldAlert,
  fire_smoke: Flame,
  medical_emergency: HeartPulse,
  flooding: Waves,
  other: MoreHorizontal,
};

export function categoryIcon(category: string): LucideIcon {
  return ICONS[category] ?? MoreHorizontal;
}

export function CategoryGlyph({ category, className, size = "md" }: { category: string; className?: string; size?: "sm" | "md" | "lg" }) {
  const Icon = categoryIcon(category);
  const color = CATEGORY_MAP[category]?.color ?? "#94a3b8";
  const dims = size === "sm" ? "h-7 w-7 rounded-lg" : size === "lg" ? "h-11 w-11 rounded-2xl" : "h-9 w-9 rounded-xl";
  const iconDims = size === "sm" ? "h-3.5 w-3.5" : size === "lg" ? "h-5 w-5" : "h-4 w-4";
  return (
    <span
      className={cn("grid shrink-0 place-items-center border", dims, className)}
      style={{ color, backgroundColor: `${color}18`, borderColor: `${color}30` }}
    >
      <Icon className={iconDims} strokeWidth={2} />
    </span>
  );
}
