"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import {
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  Eye,
  EyeOff,
  FlaskConical,
  Lock,
  Mail,
  ShieldCheck,
  Sparkles,
  User as UserIcon,
} from "lucide-react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useEffect, useState } from "react";
import { useForm } from "react-hook-form";
import { z } from "zod";

import { Badge, Button, Panel, Spinner } from "@/components/ui";
import { api } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { cn } from "@/lib/format";
import type { DemoAccount } from "@/types";

const loginSchema = z.object({
  email: z.string().min(1, "Email is required").email("Enter a valid email address"),
  password: z.string().min(1, "Password is required"),
});

const registerSchema = z.object({
  name: z.string().min(2, "Name must be at least 2 characters").max(120),
  email: z.string().min(1, "Email is required").email("Enter a valid email address"),
  password: z
    .string()
    .min(8, "Password must be at least 8 characters")
    .max(128, "Password is too long"),
});

type Mode = "login" | "register";

const ROLE_META: Record<string, { label: string; blurb: string; color: string }> = {
  admin: { label: "Administrator", blurb: "Full access: review, approve alerts, manage users & audit logs", color: "#f87171" },
  reviewer: { label: "Reviewer", blurb: "Verify reports, change status, approve or reject public alert drafts", color: "#38bdf8" },
  citizen: { label: "Citizen", blurb: "Submit reports, track their status and see approved public alerts", color: "#34d399" },
};

function LoginInner() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { login, register, user, ready } = useAuth();
  const [mode, setMode] = useState<Mode>("login");
  const [showPassword, setShowPassword] = useState(false);
  const [serverError, setServerError] = useState<string | null>(null);
  const [demoAccounts, setDemoAccounts] = useState<DemoAccount[]>([]);
  const [demoWarning, setDemoWarning] = useState<string | null>(null);
  const [demoLoading, setDemoLoading] = useState(true);
  const [demoUnavailable, setDemoUnavailable] = useState(false);
  const [busyEmail, setBusyEmail] = useState<string | null>(null);

  const nextPath = searchParams.get("next") || "/";

  const loginForm = useForm<z.infer<typeof loginSchema>>({
    resolver: zodResolver(loginSchema),
    defaultValues: { email: "", password: "" },
  });
  const registerForm = useForm<z.infer<typeof registerSchema>>({
    resolver: zodResolver(registerSchema),
    defaultValues: { name: "", email: "", password: "" },
  });

  useEffect(() => {
    api
      .demoAccounts()
      .then((res) => {
        setDemoAccounts(res.accounts);
        setDemoWarning(res.warning);
      })
      .catch(() => setDemoUnavailable(true))
      .finally(() => setDemoLoading(false));
  }, []);

  useEffect(() => {
    if (ready && user) router.replace(nextPath);
  }, [ready, user, router, nextPath]);

  const onLogin = loginForm.handleSubmit(async (values) => {
    setServerError(null);
    try {
      await login(values.email.trim(), values.password);
      router.replace(nextPath);
    } catch (err) {
      setServerError(err instanceof Error ? err.message : "Sign in failed");
    }
  });

  const onRegister = registerForm.handleSubmit(async (values) => {
    setServerError(null);
    try {
      await register(values.name.trim(), values.email.trim(), values.password);
      router.replace(nextPath);
    } catch (err) {
      setServerError(err instanceof Error ? err.message : "Registration failed");
    }
  });

  const quickLogin = async (account: DemoAccount) => {
    setServerError(null);
    setBusyEmail(account.email);
    try {
      await login(account.email, account.password);
      router.replace(nextPath);
    } catch (err) {
      setServerError(err instanceof Error ? err.message : "Demo sign in failed. Is the backend running?");
    } finally {
      setBusyEmail(null);
    }
  };

  const switchMode = (next: Mode) => {
    setMode(next);
    setServerError(null);
    loginForm.clearErrors();
    registerForm.clearErrors();
  };

  return (
    <div className="relative min-h-screen overflow-hidden">
      <header className="relative z-10 mx-auto flex w-full max-w-6xl items-center justify-between px-5 py-5">
        <Link href="/" className="flex items-center gap-3">
          <span className="relative grid h-10 w-10 place-items-center rounded-lg bg-blue-600">
            <ShieldCheck className="h-5 w-5 text-white" strokeWidth={2.2} />
          </span>
          <span className="leading-tight">
            <span className="block font-display text-[17px] font-semibold tracking-tight text-white">
              SafeStreets <span className="text-sky-300">AI</span>
            </span>
            <span className="block text-[10px] font-medium uppercase tracking-[0.2em] text-slate-500">Karachi Command Center</span>
          </span>
        </Link>
        <Link href="/" className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-400 transition hover:text-sky-300">
          <ArrowLeft className="h-3.5 w-3.5" /> Back to dashboard
        </Link>
      </header>

      <main className="relative z-10 mx-auto grid w-full max-w-6xl grid-cols-1 gap-6 px-5 pb-14 pt-4 lg:grid-cols-12 lg:gap-8">
        {/* Narrative column */}
        <section className="flex flex-col justify-center lg:col-span-5">
          <p className="mb-2 inline-flex items-center gap-2 text-[11px] font-semibold uppercase tracking-[0.18em] text-sky-300/80">
            <Sparkles className="h-3.5 w-3.5" /> Report. Alert. Protect.
          </p>
          <h1 className="font-display text-3xl font-semibold leading-tight tracking-tight sm:text-4xl">
            <span className="text-solid">Build Safer Streets</span>
            <br />
            with community reports &amp; AI triage
          </h1>
          <p className="mt-4 max-w-md text-sm leading-relaxed text-slate-400">
            Sign in to review citizen reports, follow the nine-agent workflow in real time, and approve public safety alerts. Public alerts are never sent without a human decision.
          </p>
          <ul className="mt-6 space-y-3 text-sm text-slate-300">
            {[
              "Structured AI triage: classification, verification, geospatial context and risk",
              "Deterministic safety guardrails run outside any LLM control",
              "Reporter contact details and exact coordinates stay private",
            ].map((line) => (
              <li key={line} className="flex items-start gap-2.5">
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-300" />
                <span className="leading-relaxed">{line}</span>
              </li>
            ))}
          </ul>
        </section>

        {/* Auth card */}
        <section className="lg:col-span-7 xl:col-span-6 xl:col-start-7">
          <Panel className="overflow-hidden">
            <div className="grid grid-cols-2 gap-1.5 border-b border-white/[0.06] p-2">
              {(["login", "register"] as const).map((m) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => switchMode(m)}
                  className={cn(
                    "rounded-xl px-4 py-2.5 text-sm font-medium transition",
                    mode === m ? "bg-blue-600 text-white" : "text-slate-400 hover:bg-white/[0.04] hover:text-slate-200"
                  )}
                >
                  {m === "login" ? "Sign in" : "Create citizen account"}
                </button>
              ))}
            </div>

            <div className="p-5 sm:p-6">
              {serverError && (
                <p className="mb-4 rounded-xl border border-red-400/25 bg-red-400/10 px-3.5 py-2.5 text-xs leading-relaxed text-red-200" role="alert">
                  {serverError}
                </p>
              )}

              {mode === "login" ? (
                <form onSubmit={onLogin} className="space-y-4" noValidate>
                  <label className="block">
                    <span className="mb-1.5 block text-[11px] font-medium uppercase tracking-wider text-slate-400">Email</span>
                    <span className="relative block">
                      <Mail className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-500" />
                      <input
                        {...loginForm.register("email")}
                        type="email"
                        autoComplete="email"
                        placeholder="you@example.com"
                        className="input-base !pl-9"
                        aria-invalid={!!loginForm.formState.errors.email}
                      />
                    </span>
                    {loginForm.formState.errors.email && <span className="mt-1 block text-xs text-red-300">{loginForm.formState.errors.email.message}</span>}
                  </label>
                  <label className="block">
                    <span className="mb-1.5 block text-[11px] font-medium uppercase tracking-wider text-slate-400">Password</span>
                    <span className="relative block">
                      <Lock className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-500" />
                      <input
                        {...loginForm.register("password")}
                        type={showPassword ? "text" : "password"}
                        autoComplete="current-password"
                        placeholder="Your password"
                        className="input-base !pl-9 !pr-10"
                        aria-invalid={!!loginForm.formState.errors.password}
                      />
                      <button
                        type="button"
                        onClick={() => setShowPassword((s) => !s)}
                        className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-500 hover:text-slate-300"
                        aria-label={showPassword ? "Hide password" : "Show password"}
                      >
                        {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                      </button>
                    </span>
                    {loginForm.formState.errors.password && <span className="mt-1 block text-xs text-red-300">{loginForm.formState.errors.password.message}</span>}
                  </label>
                  <Button type="submit" className="w-full" size="lg" loading={loginForm.formState.isSubmitting}>
                    Sign in <ArrowRight className="h-4 w-4" />
                  </Button>
                </form>
              ) : (
                <form onSubmit={onRegister} className="space-y-4" noValidate>
                  <label className="block">
                    <span className="mb-1.5 block text-[11px] font-medium uppercase tracking-wider text-slate-400">Full name</span>
                    <span className="relative block">
                      <UserIcon className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-500" />
                      <input {...registerForm.register("name")} autoComplete="name" placeholder="Ayesha Khan" className="input-base !pl-9" />
                    </span>
                    {registerForm.formState.errors.name && <span className="mt-1 block text-xs text-red-300">{registerForm.formState.errors.name.message}</span>}
                  </label>
                  <label className="block">
                    <span className="mb-1.5 block text-[11px] font-medium uppercase tracking-wider text-slate-400">Email</span>
                    <span className="relative block">
                      <Mail className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-500" />
                      <input {...registerForm.register("email")} type="email" autoComplete="email" placeholder="you@example.com" className="input-base !pl-9" />
                    </span>
                    {registerForm.formState.errors.email && <span className="mt-1 block text-xs text-red-300">{registerForm.formState.errors.email.message}</span>}
                  </label>
                  <label className="block">
                    <span className="mb-1.5 block text-[11px] font-medium uppercase tracking-wider text-slate-400">Password</span>
                    <span className="relative block">
                      <Lock className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-500" />
                      <input
                        {...registerForm.register("password")}
                        type={showPassword ? "text" : "password"}
                        autoComplete="new-password"
                        placeholder="At least 8 characters"
                        className="input-base !pl-9 !pr-10"
                      />
                      <button
                        type="button"
                        onClick={() => setShowPassword((s) => !s)}
                        className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-500 hover:text-slate-300"
                        aria-label={showPassword ? "Hide password" : "Show password"}
                      >
                        {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                      </button>
                    </span>
                    {registerForm.formState.errors.password && <span className="mt-1 block text-xs text-red-300">{registerForm.formState.errors.password.message}</span>}
                  </label>
                  <Button type="submit" className="w-full" size="lg" loading={registerForm.formState.isSubmitting}>
                    Create account <ArrowRight className="h-4 w-4" />
                  </Button>
                  <p className="text-center text-[11px] text-slate-500">New accounts get the Citizen role: submit reports and track their progress.</p>
                </form>
              )}
            </div>

            {/* Demo accounts */}
            <div className="border-t border-white/[0.06] bg-white/[0.015] p-5 sm:p-6">
              <div className="mb-3 flex items-center justify-between gap-2">
                <p className="inline-flex items-center gap-2 text-[11px] font-semibold uppercase tracking-wider text-amber-300/90">
                  <FlaskConical className="h-3.5 w-3.5" /> Demo Mode quick access
                </p>
                <Badge color="#fbbf24">Synthetic data included</Badge>
              </div>
              {demoLoading ? (
                <div className="flex items-center gap-2 py-2 text-xs text-slate-400">
                  <Spinner /> Checking for demo accounts…
                </div>
              ) : demoUnavailable ? (
                <p className="text-xs leading-relaxed text-slate-500">
                  Demo accounts are not available (Demo Mode is disabled or the backend is offline). Sign in with your own account above.
                </p>
              ) : (
                <>
                  <div className="space-y-2">
                    {demoAccounts.map((account) => {
                      const meta = ROLE_META[account.role] ?? ROLE_META.citizen;
                      return (
                        <button
                          key={account.email}
                          type="button"
                          onClick={() => quickLogin(account)}
                          disabled={busyEmail !== null}
                          className="group flex w-full items-center gap-3 rounded-xl border border-white/[0.07] bg-[#070c18]/60 px-3.5 py-3 text-left transition hover:border-sky-400/30 hover:bg-sky-400/[0.05] disabled:opacity-60"
                        >
                          <span className="h-8 w-1 shrink-0 rounded-full" style={{ backgroundColor: meta.color }} />
                          <span className="min-w-0 flex-1">
                            <span className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                              <span className="text-sm font-medium text-slate-100">{meta.label}</span>
                              <span className="font-mono text-[11px] text-slate-400">{account.email}</span>
                            </span>
                            <span className="mt-0.5 block text-[11px] leading-relaxed text-slate-500">{meta.blurb}</span>
                          </span>
                          <span className="grid h-8 w-8 shrink-0 place-items-center rounded-lg border border-sky-400/20 bg-sky-400/10 text-sky-300 transition group-hover:bg-sky-400/20">
                            {busyEmail === account.email ? <Spinner className="h-3.5 w-3.5" /> : <ArrowRight className="h-3.5 w-3.5" />}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                  {demoWarning && <p className="mt-3 text-[10px] leading-relaxed text-slate-500">{demoWarning}</p>}
                </>
              )}
            </div>
          </Panel>
        </section>
      </main>
    </div>
  );
}

export default function LoginPage() {
  return (
    <Suspense
      fallback={
        <div className="grid min-h-screen place-items-center">
          <Spinner className="h-6 w-6" />
        </div>
      }
    >
      <LoginInner />
    </Suspense>
  );
}
