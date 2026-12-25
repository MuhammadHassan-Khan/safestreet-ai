"use client";

import { AlertTriangle, FlaskConical, Inbox, Loader2, RefreshCw } from "lucide-react";
import type { ButtonHTMLAttributes, HTMLAttributes, ReactNode } from "react";

import { AGENT_STATE_META, RISK_META, STATUS_COLORS, STATUS_LABELS, VERIFICATION_LABELS } from "@/lib/constants";
import { cn, statusLabel } from "@/lib/format";

/* ---------------------------------------------------------------------------- Button */
type ButtonVariant = "primary" | "secondary" | "ghost" | "danger" | "success" | "outline";
type ButtonSize = "sm" | "md" | "lg" | "icon";

const BUTTON_VARIANTS: Record<ButtonVariant, string> = {
  primary:
    "bg-blue-600 text-white shadow-sm hover:bg-blue-700",
  secondary: "bg-white/[0.06] text-slate-100 border border-white/10 hover:bg-white/[0.1]",
  ghost: "text-slate-300 hover:bg-white/[0.06] hover:text-white",
  danger: "bg-red-500/15 text-red-200 border border-red-400/30 hover:bg-red-500/25",
  success: "bg-emerald-500/15 text-emerald-200 border border-emerald-400/30 hover:bg-emerald-500/25",
  outline: "border border-amber-400/35 text-amber-200 hover:bg-amber-400/10",
};

const BUTTON_SIZES: Record<ButtonSize, string> = {
  sm: "h-8 px-3 text-xs gap-1.5 rounded-lg",
  md: "h-10 px-4 text-sm gap-2 rounded-xl",
  lg: "h-12 px-5 text-sm gap-2 rounded-xl",
  icon: "h-9 w-9 rounded-lg",
};

export function Button({
  variant = "primary",
  size = "md",
  className,
  loading = false,
  children,
  disabled,
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: ButtonVariant; size?: ButtonSize; loading?: boolean }) {
  return (
    <button
      type="button"
      className={cn(
        "inline-flex items-center justify-center font-medium transition-all duration-150 disabled:cursor-not-allowed disabled:opacity-45",
        BUTTON_VARIANTS[variant],
        BUTTON_SIZES[size],
        className
      )}
      disabled={disabled || loading}
      {...props}
    >
      {loading && <Loader2 className="h-4 w-4 animate-spin" />}
      {children}
    </button>
  );
}

/* ----------------------------------------------------------------------------- Panel */
export function Panel({ className, children, ...props }: HTMLAttributes<HTMLElement>) {
  return (
    <section className={cn("panel", className)} {...props}>
      <span className="panel-topline" aria-hidden />
      {children}
    </section>
  );
}

export function PanelHeader({
  title,
  subtitle,
  icon,
  action,
  className,
}: {
  title: string;
  subtitle?: string;
  icon?: ReactNode;
  action?: ReactNode;
  className?: string;
}) {
  return (
    <div className={cn("flex items-start justify-between gap-3 px-5 pb-3 pt-5", className)}>
      <div className="flex min-w-0 items-start gap-3">
        {icon && (
          <span className="mt-0.5 grid h-9 w-9 shrink-0 place-items-center rounded-xl border border-sky-400/15 bg-sky-400/10 text-sky-300">
            {icon}
          </span>
        )}
        <div className="min-w-0">
          <h2 className="font-display text-[15px] font-semibold tracking-tight text-slate-50">{title}</h2>
          {subtitle && <p className="mt-0.5 text-xs leading-relaxed text-slate-400">{subtitle}</p>}
        </div>
      </div>
      {action && <div className="shrink-0">{action}</div>}
    </div>
  );
}

/* ----------------------------------------------------------------------------- Badges */
export function Badge({
  children,
  className,
  color,
  dot = false,
}: {
  children: ReactNode;
  className?: string;
  color?: string;
  dot?: boolean;
}) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 whitespace-nowrap rounded-full border px-2 py-0.5 text-[11px] font-medium leading-5",
        color ? "" : "border-white/10 bg-white/[0.06] text-slate-200",
        className
      )}
      style={color ? { color, backgroundColor: `${color}1a`, borderColor: `${color}33` } : undefined}
    >
      {dot && <span className="h-1.5 w-1.5 rounded-full" style={{ backgroundColor: color ?? "#94a3b8" }} />}
      {children}
    </span>
  );
}

export function StatusBadge({ status, className }: { status: string; className?: string }) {
  return (
    <Badge color={STATUS_COLORS[status] ?? "#94a3b8"} dot className={className}>
      {statusLabel(status)}
    </Badge>
  );
}

export function RiskBadge({ level, className }: { level: string | null | undefined; className?: string }) {
  const meta = RISK_META[level ?? "unassessed"] ?? RISK_META.unassessed;
  return (
    <Badge color={meta.color} dot className={className}>
      {meta.label} risk
    </Badge>
  );
}

export function VerificationBadge({ status, className }: { status: string | null | undefined; className?: string }) {
  const colors: Record<string, string> = {
    verified: "#34d399",
    partially_verified: "#38bdf8",
    unverified: "#fbbf24",
    needs_human_review: "#fb7185",
  };
  const label = status ? VERIFICATION_LABELS[status] ?? status.replace(/_/g, " ") : VERIFICATION_LABELS.unverified;
  return (
    <Badge color={colors[status ?? "unverified"] ?? "#94a3b8"} className={className}>
      {label}
    </Badge>
  );
}

export function SyntheticBadge({ className }: { className?: string }) {
  return (
    <Badge color="#fbbf24" className={cn("uppercase tracking-wide", className)}>
      <FlaskConical className="h-3 w-3" /> Demo data
    </Badge>
  );
}

export function AgentStatePill({ state, className }: { state: string; className?: string }) {
  const meta = AGENT_STATE_META[state] ?? AGENT_STATE_META.idle;
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 whitespace-nowrap rounded-full border border-white/10 bg-white/[0.04] px-2 py-0.5 text-[11px] font-medium",
        meta.color,
        className
      )}
    >
      <span className={cn("h-1.5 w-1.5 rounded-full", meta.dot)} />
      {meta.label}
    </span>
  );
}

export function LiveIndicator({ connected, label }: { connected: boolean; label?: string }) {
  return (
    <span className="inline-flex items-center gap-1.5 text-[11px] font-medium">
      <span className="relative flex h-2 w-2">
        <span className={cn("relative inline-flex h-2 w-2 rounded-full", connected ? "bg-emerald-400" : "bg-slate-500")} />
      </span>
      <span className={connected ? "text-emerald-300" : "text-slate-400"}>{label ?? (connected ? "Live" : "Disconnected")}</span>
    </span>
  );
}

/* -------------------------------------------------------------------- Loading & states */
export function Spinner({ className }: { className?: string }) {
  return <Loader2 className={cn("h-4 w-4 animate-spin text-sky-300", className)} />;
}

export function Skeleton({ className }: { className?: string }) {
  return <div className={cn("skeleton", className)} />;
}

export function LoadingBlock({ label = "Loading…", className }: { label?: string; className?: string }) {
  return (
    <div className={cn("flex items-center justify-center gap-2 py-10 text-sm text-slate-400", className)}>
      <Spinner /> {label}
    </div>
  );
}

export function ErrorState({ message, onRetry, className }: { message: string; onRetry?: () => void; className?: string }) {
  return (
    <div className={cn("flex flex-col items-center justify-center gap-3 px-4 py-10 text-center", className)}>
      <span className="grid h-11 w-11 place-items-center rounded-2xl border border-red-400/25 bg-red-500/10 text-red-300">
        <AlertTriangle className="h-5 w-5" />
      </span>
      <div>
        <p className="text-sm font-medium text-slate-200">Could not load this data</p>
        <p className="mt-1 max-w-sm text-xs leading-relaxed text-slate-400">{message}</p>
      </div>
      {onRetry && (
        <Button variant="secondary" size="sm" onClick={onRetry}>
          <RefreshCw className="h-3.5 w-3.5" /> Retry
        </Button>
      )}
    </div>
  );
}

export function EmptyState({
  title,
  message,
  action,
  icon,
  className,
}: {
  title: string;
  message?: string;
  action?: ReactNode;
  icon?: ReactNode;
  className?: string;
}) {
  return (
    <div className={cn("flex flex-col items-center justify-center gap-3 px-4 py-10 text-center", className)}>
      <span className="grid h-11 w-11 place-items-center rounded-2xl border border-sky-400/15 bg-sky-400/5 text-sky-300">
        {icon ?? <Inbox className="h-5 w-5" />}
      </span>
      <div>
        <p className="text-sm font-medium text-slate-200">{title}</p>
        {message && <p className="mx-auto mt-1 max-w-sm text-xs leading-relaxed text-slate-400">{message}</p>}
      </div>
      {action}
    </div>
  );
}

/* ----------------------------------------------------------------------------- misc */
export function PageHeader({
  title,
  subtitle,
  eyebrow,
  actions,
  children,
}: {
  title: string;
  subtitle?: string;
  eyebrow?: string;
  actions?: ReactNode;
  children?: ReactNode;
}) {
  return (
    <div className="mb-6 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
      <div>
        {eyebrow && <p className="mb-1 text-[11px] font-semibold uppercase tracking-[0.18em] text-sky-300/80">{eyebrow}</p>}
        <h1 className="font-display text-2xl font-semibold tracking-tight text-white sm:text-[28px]">{title}</h1>
        {subtitle && <p className="mt-1.5 max-w-2xl text-sm leading-relaxed text-slate-400">{subtitle}</p>}
        {children}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  );
}

export function KeyValue({ label, value, mono = false }: { label: string; value: ReactNode; mono?: boolean }) {
  return (
    <div className="rounded-xl border border-white/[0.06] bg-white/[0.02] px-3 py-2.5">
      <p className="text-[10px] font-medium uppercase tracking-wider text-slate-500">{label}</p>
      <p className={cn("mt-1 break-words text-sm text-slate-200", mono && "font-mono text-xs")}>{value}</p>
    </div>
  );
}

export function StatusLegend() {
  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-[11px] text-slate-400">
      {Object.entries(STATUS_COLORS)
        .slice(0, 6)
        .map(([status, color]) => (
          <span key={status} className="inline-flex items-center gap-1.5">
            <span className="h-1.5 w-1.5 rounded-full" style={{ backgroundColor: color }} />
            {STATUS_LABELS[status]}
          </span>
        ))}
    </div>
  );
}
