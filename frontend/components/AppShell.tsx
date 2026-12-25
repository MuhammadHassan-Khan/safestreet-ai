"use client";

import {
  Activity,
  BarChart3,
  Bell,
  ChevronRight,
  Clock,
  FilePlus2,
  LayoutDashboard,
  ListChecks,
  LogIn,
  LogOut,
  Map as MapIcon,
  MapPin,
  Menu,
  Search,
  Settings,
  ShieldCheck,
  Sparkles,
  Wifi,
  WifiOff,
  X,
} from "lucide-react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState } from "react";

import { Badge, Button, LiveIndicator, Spinner } from "@/components/ui";
import { api } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { cn, formatClock, initials } from "@/lib/format";
import { useApi, useNow, useWs } from "@/lib/hooks";

const NAV_ITEMS = [
  { href: "/", label: "Dashboard", icon: LayoutDashboard },
  { href: "/report", label: "Report Incident", icon: FilePlus2 },
  { href: "/map", label: "Live Map", icon: MapIcon },
  { href: "/incidents", label: "Incidents", icon: ListChecks },
  { href: "/analytics", label: "Safety Analytics", icon: BarChart3 },
  { href: "/analytics#insights", label: "AI Insights", icon: Sparkles },
  { href: "/agents", label: "Agent Activity", icon: Activity },
  { href: "/alerts", label: "Alerts", icon: Bell },
  { href: "/admin", label: "Admin Review", icon: ShieldCheck },
  { href: "/settings", label: "Settings", icon: Settings },
];

function isActive(pathname: string, href: string): boolean {
  if (href === "/") return pathname === "/";
  const base = href.split("#")[0];
  return pathname === base || pathname.startsWith(`${base}/`);
}

function Brand() {
  return (
    <Link href="/" className="flex items-center gap-3">
      <span className="relative grid h-10 w-10 place-items-center rounded-lg bg-blue-600">
        <ShieldCheck className="h-5 w-5 text-white" strokeWidth={2.2} />
        <span className="absolute -right-0.5 -top-0.5 h-2.5 w-2.5 rounded-full bg-emerald-400 ring-2 ring-[#050a15]" />
      </span>
      <span className="leading-tight">
        <span className="block font-display text-[17px] font-semibold tracking-tight text-white">
          SafeStreets <span className="text-sky-300">AI</span>
        </span>
        <span className="block text-[10px] font-medium uppercase tracking-[0.2em] text-slate-500">Karachi Command Center</span>
      </span>
    </Link>
  );
}

function SidebarContent({ onNavigate, pendingAlerts }: { onNavigate?: () => void; pendingAlerts: number }) {
  return (
    <div className="flex h-full flex-col">
      <div className="px-5 pb-5 pt-6">
        <Brand />
      </div>
      <div className="px-5 pb-2 text-[10px] font-semibold uppercase tracking-[0.18em] text-slate-600">Operations</div>
      <nav className="flex-1 space-y-1 overflow-y-auto px-5 pb-4">
        {NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          const active = false; // active styling is applied in the client wrapper via usePathname
          return (
            <SidebarLink key={item.href} item={item} onNavigate={onNavigate} pendingAlerts={pendingAlerts} forceActive={active} />
          );
        })}
      </nav>
      <div className="px-5 pb-5">
        <div className="relative overflow-hidden rounded-xl border border-sky-400/20 bg-navy-800 p-4">
          <div className="flex items-center justify-between">
            <span className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-sky-200/90">
              <MapPin className="h-3.5 w-3.5" /> Pilot City
            </span>
            <Badge color="#fbbf24" className="text-[10px]">
              Demo
            </Badge>
          </div>
          <p className="mt-2 font-display text-lg font-semibold text-white">Karachi, Pakistan</p>
          <p className="mt-0.5 text-xs leading-relaxed text-slate-400">
            24.86° N, 67.01° E · 15 demo zones · community reports &amp; synthetic demo data
          </p>
          <div className="mt-3 flex items-center gap-1.5 text-[11px] text-emerald-300">
            <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" /> Report. Alert. Protect.
          </div>
        </div>
        <p className="mt-3 text-center text-[10px] text-slate-600">SafeStreets AI · v0.1.0 · hackathon prototype</p>
      </div>
    </div>
  );
}

function SidebarLink({
  item,
  onNavigate,
  pendingAlerts,
}: {
  item: (typeof NAV_ITEMS)[number];
  onNavigate?: () => void;
  pendingAlerts: number;
  forceActive?: boolean;
}) {
  const pathname = usePathname();
  const Icon = item.icon;
  const active = item.href.includes("#") ? false : isActive(pathname, item.href);
  return (
    <Link href={item.href} onClick={onNavigate} className={cn("nav-item group", active && "nav-item-active")}>
      <Icon className={cn("h-[18px] w-[18px] shrink-0", active ? "text-sky-300" : "text-slate-500 group-hover:text-sky-300")} />
      <span className="flex-1">{item.label}</span>
      {item.href === "/alerts" && pendingAlerts > 0 && (
        <span className="rounded-full bg-amber-400/15 px-1.5 py-0.5 text-[10px] font-semibold text-amber-300">{pendingAlerts}</span>
      )}
      {active && <ChevronRight className="h-3.5 w-3.5 text-sky-400/70" />}
    </Link>
  );
}

function Topbar({ onOpenMenu, pendingAlerts }: { onOpenMenu: () => void; pendingAlerts: number }) {
  const router = useRouter();
  const { user, ready, logout, isStaff } = useAuth();
  const [query, setQuery] = useState("");
  const now = useNow(30000);
  const clock = formatClock(now);
  const wsStatus = useWs("agents");
  const health = useApi(() => api.health(), []);
  const connected = wsStatus === "connected";

  const submitSearch = (event: React.FormEvent) => {
    event.preventDefault();
    const q = query.trim();
    router.push(q ? `/incidents?search=${encodeURIComponent(q)}` : "/incidents");
  };

  return (
    <header className="sticky top-0 z-30 flex h-16 items-center gap-3 border-b border-white/[0.08] bg-navy-950 px-4 lg:px-7">
      <button
        type="button"
        onClick={onOpenMenu}
        className="grid h-9 w-9 shrink-0 place-items-center rounded-lg border border-white/10 text-slate-300 hover:bg-white/5 lg:hidden"
        aria-label="Open navigation"
      >
        <Menu className="h-4.5 w-4.5" />
      </button>

      <form onSubmit={submitSearch} className="relative hidden min-w-0 flex-1 sm:block sm:max-w-md">
        <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-500" />
        <input
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder="Search tracking ID, category or description…"
          className="input-base h-10 !rounded-xl !pl-9 text-[13px]"
          aria-label="Search incidents"
        />
      </form>

      <div className="ml-auto flex items-center gap-2 sm:gap-3">
        {health.data?.demo_mode && (
          <span className="hidden items-center gap-1.5 rounded-full border border-amber-400/25 bg-amber-400/10 px-2.5 py-1 text-[11px] font-medium text-amber-300 md:inline-flex">
            <span className="h-1.5 w-1.5 rounded-full bg-amber-400" /> Demo Mode · synthetic data
          </span>
        )}
        <span
          className={cn(
            "hidden items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-medium lg:inline-flex",
            connected ? "border-emerald-400/20 bg-emerald-400/[0.08] text-emerald-300" : "border-white/10 bg-white/[0.04] text-slate-400"
          )}
          title={connected ? "Real-time agent events streaming via WebSocket" : "Reconnecting to the live event stream"}
        >
          {connected ? <Wifi className="h-3.5 w-3.5" /> : <WifiOff className="h-3.5 w-3.5" />}
          {connected ? "Live stream" : wsStatus === "connecting" ? "Connecting…" : "Offline"}
        </span>
        <span className="hidden items-center gap-1.5 text-xs text-slate-400 xl:flex">
          <Clock className="h-3.5 w-3.5 text-slate-500" />
          <span className="text-slate-300">{clock.time}</span>
          <span className="text-slate-600">·</span>
          <span>{clock.date}</span>
        </span>

        <Link
          href="/alerts"
          className="relative grid h-9 w-9 place-items-center rounded-xl border border-white/10 text-slate-300 transition hover:bg-white/5 hover:text-white"
          aria-label="Alerts and notifications"
        >
          <Bell className="h-4 w-4" />
          {pendingAlerts > 0 && (
            <span className="absolute -right-1 -top-1 grid h-4 min-w-4 place-items-center rounded-full bg-amber-400 px-1 text-[9px] font-bold text-navy-950">
              {pendingAlerts > 9 ? "9+" : pendingAlerts}
            </span>
          )}
        </Link>

        {!ready ? (
          <Spinner />
        ) : user ? (
          <div className="flex items-center gap-2">
            <Link href="/settings" className="flex items-center gap-2 rounded-xl border border-white/10 bg-white/[0.03] py-1.5 pl-1.5 pr-3 transition hover:bg-white/[0.06]">
              <span className="grid h-7 w-7 place-items-center rounded-lg bg-blue-600 text-[11px] font-semibold text-white">
                {initials(user.name)}
              </span>
              <span className="hidden leading-tight sm:block">
                <span className="block max-w-[120px] truncate text-xs font-medium text-slate-100">{user.name}</span>
                <span className="block text-[10px] capitalize text-sky-300/80">{user.role.name}</span>
              </span>
            </Link>
            <Button variant="ghost" size="icon" onClick={logout} title="Sign out" aria-label="Sign out">
              <LogOut className="h-4 w-4" />
            </Button>
          </div>
        ) : (
          <Link href="/login">
            <Button variant="secondary" size="sm">
              <LogIn className="h-3.5 w-3.5" /> <span className="hidden sm:inline">Sign in</span>
            </Button>
          </Link>
        )}
      </div>
      {!ready && isStaff && <span className="sr-only">Loading session</span>}
    </header>
  );
}

export function AppShell({ children }: { children: React.ReactNode }) {
  const [mobileOpen, setMobileOpen] = useState(false);
  const pathname = usePathname();
  const { token, isStaff, ready } = useAuth();
  const alerts = useApi(
    () => api.notifications({ kind: "public_alert", approval_state: "pending" }),
    [],
    ready && !!token && isStaff
  );

  // Keep the pending-alert counter fresh when approvals/rejections happen anywhere.
  useWs("incidents", (event) => {
    if (event.type.startsWith("alert.") || event.type === "notification.draft_created") alerts.reload();
  }, ready && !!token && isStaff);

  useEffect(() => {
    setMobileOpen(false);
  }, [pathname]);

  useEffect(() => {
    document.body.style.overflow = mobileOpen ? "hidden" : "";
    return () => {
      document.body.style.overflow = "";
    };
  }, [mobileOpen]);

  const pendingAlerts = alerts.data?.length ?? 0;

  return (
    <div className="min-h-screen">
      {/* Desktop sidebar */}
      <aside className="fixed inset-y-0 left-0 z-40 hidden w-[264px] border-r border-white/[0.08] bg-navy-950 lg:block">
        <SidebarContent pendingAlerts={pendingAlerts} />
      </aside>

      {/* Mobile drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden">
          <button
            type="button"
            className="absolute inset-0 bg-black/70"
            onClick={() => setMobileOpen(false)}
            aria-label="Close navigation overlay"
          />
          <aside className="absolute inset-y-0 left-0 w-[280px] border-r border-white/10 bg-navy-950 shadow-2xl">
            <button
              type="button"
              onClick={() => setMobileOpen(false)}
              className="absolute right-3 top-5 z-10 grid h-8 w-8 place-items-center rounded-lg text-slate-400 hover:bg-white/5 hover:text-white"
              aria-label="Close navigation"
            >
              <X className="h-4 w-4" />
            </button>
            <SidebarContent onNavigate={() => setMobileOpen(false)} pendingAlerts={pendingAlerts} />
          </aside>
        </div>
      )}

      <div className="lg:pl-[264px]">
        <Topbar onOpenMenu={() => setMobileOpen(true)} pendingAlerts={pendingAlerts} />
        <main className="mx-auto w-full max-w-[1500px] px-4 py-6 lg:px-7 lg:py-7">{children}</main>
        <footer className="mx-auto flex w-full max-w-[1500px] flex-col gap-1.5 px-4 pb-8 text-[11px] leading-relaxed text-slate-500 lg:px-7 sm:flex-row sm:items-center sm:justify-between">
          <span>
            SafeStreets AI is a hackathon prototype. Citizen reports are <span className="text-slate-400">claims until independently verified</span>; risk scores are rule-based triage estimates.
          </span>
          <span className="inline-flex items-center gap-1.5">
            <LiveIndicator connected={true} label="Demo data is clearly labelled" />
          </span>
        </footer>
      </div>
    </div>
  );
}
