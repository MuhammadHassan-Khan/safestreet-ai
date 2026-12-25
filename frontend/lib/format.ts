import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";

import { CATEGORY_MAP, RISK_META, STATUS_LABELS, VERIFICATION_LABELS } from "@/lib/constants";

export function cn(...inputs: ClassValue[]): string {
  return twMerge(clsx(inputs));
}

export function relativeTime(iso: string | null | undefined): string {
  if (!iso) return "—";
  const then = new Date(iso).getTime();
  if (Number.isNaN(then)) return "—";
  const diff = Math.max(0, Date.now() - then);
  const minutes = Math.floor(diff / 60000);
  if (minutes < 1) return "just now";
  if (minutes < 60) return `${minutes}m ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.floor(hours / 24);
  if (days < 7) return `${days}d ago`;
  return new Date(iso).toLocaleDateString(undefined, { month: "short", day: "numeric" });
}

export function formatDateTime(iso: string | null | undefined): string {
  if (!iso) return "—";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "—";
  return date.toLocaleString(undefined, { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" });
}

export function formatClock(date: Date | null): { date: string; time: string } {
  if (!date) return { date: "—", time: "—" };
  return {
    date: date.toLocaleDateString(undefined, { weekday: "short", month: "short", day: "numeric" }),
    time: date.toLocaleTimeString(undefined, { hour: "2-digit", minute: "2-digit" }),
  };
}

export function categoryLabel(value: string): string {
  return CATEGORY_MAP[value]?.label ?? value.replace(/_/g, " ");
}

export function categoryColor(value: string): string {
  return CATEGORY_MAP[value]?.color ?? "#94a3b8";
}

export function statusLabel(value: string): string {
  return STATUS_LABELS[value] ?? value;
}

export function riskLabel(value: string | null | undefined): string {
  if (!value) return "Unassessed";
  return RISK_META[value]?.label ?? value;
}

export function riskColor(value: string | null | undefined): string {
  if (!value) return "#94a3b8";
  return RISK_META[value]?.color ?? "#94a3b8";
}

export function verificationLabel(value: string | null | undefined): string {
  if (!value) return "Unverified · claim only";
  return VERIFICATION_LABELS[value] ?? value;
}

export function initials(name: string): string {
  return name
    .split(" ")
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase())
    .join("");
}

export function humanizeAction(action: string): string {
  return action
    .replace(/[._]/g, " ")
    .replace(/\b\w/g, (c) => c.toUpperCase());
}

export function prettyEventType(type: string): string {
  return type
    .replace(/[._]/g, " ")
    .replace(/\b\w/g, (c) => c.toUpperCase());
}

export function truncate(text: string, max = 140): string {
  return text.length > max ? `${text.slice(0, max).trimEnd()}…` : text;
}
