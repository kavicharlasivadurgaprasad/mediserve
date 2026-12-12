"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { signIn } from "next-auth/react";
import { motion, useReducedMotion } from "motion/react";
import { AlertCircle, Eye, EyeOff, Loader2, Lock, Mail } from "lucide-react";
import { toast } from "sonner";
import { AuthShell } from "@/components/auth/auth-shell";
import { loginSchema } from "@/lib/validators/auth";

export function LoginForm({
  callbackUrl,
  hasExplicitCallback = false,
}: {
  callbackUrl: string;
  hasExplicitCallback?: boolean;
}) {
  const router = useRouter();
  const prefersReduced = useReducedMotion();
  const [email, setEmail] = React.useState("");
  const [password, setPassword] = React.useState("");
  const [showPassword, setShowPassword] = React.useState(false);
  const [focusedField, setFocusedField] = React.useState<"email" | "password" | null>(null);
  const [errors, setErrors] = React.useState<{ email?: string; password?: string }>({});
  const [formError, setFormError] = React.useState<string | null>(null);
  const [submitting, setSubmitting] = React.useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);

    const parsed = loginSchema.safeParse({ email, password });
    if (!parsed.success) {
      const nextErrors: { email?: string; password?: string } = {};
      for (const issue of parsed.error.issues) {
        if (issue.path[0] === "email") nextErrors.email = issue.message;
        if (issue.path[0] === "password") nextErrors.password = issue.message;
      }
      setErrors(nextErrors);
      return;
    }

    setErrors({});
    setSubmitting(true);

    try {
      const result = await signIn("credentials", {
        email: parsed.data.email,
        password: parsed.data.password,
        redirect: false,
      });

      if (!result || result.error || !result.ok) {
        setFormError("Invalid email or password. Please check your credentials and try again.");
        toast.error("Sign in failed", {
          description: "Invalid email or password.",
        });
        setSubmitting(false);
        return;
      }

      toast.success("Signed in to MediServe");
      let destination = callbackUrl;
      if (!hasExplicitCallback) {
        try {
          const meRes = await fetch("/api/auth/me", { cache: "no-store" });
          if (meRes.ok) {
            const meData = (await meRes.json()) as {
              user?: { defaultRedirect?: string };
            };
            if (meData.user?.defaultRedirect) {
              destination = meData.user.defaultRedirect;
            }
          }
        } catch {
          // Fall back safely to server-enforced default
        }
      }
      router.replace(destination);
      router.refresh();
    } catch {
      setFormError("Unable to reach the authentication service. Please try again.");
      setSubmitting(false);
    }
  };

  return (
    <AuthShell
      modeLabel="Patient Account"
      title="Welcome back to MediServe."
      subtitle="Sign in to view saved prescriptions, manage delivery addresses, and track medicine orders."
    >
      <div className="flex items-center justify-between">
        <div>
          <h2 className="font-display text-2xl font-bold text-[#F8FAFC]">Sign in</h2>
          <p className="mt-1 text-xs text-slate-300">
            New to MediServe?{" "}
            <Link
              href="/register"
              className="font-semibold text-[#7DD3FC] transition-colors hover:text-white hover:underline"
            >
              Create an account
            </Link>
          </p>
        </div>
      </div>

      {formError && (
        <div
          role="alert"
          className="mt-5 flex items-start gap-2.5 rounded-2xl border border-rose-400/35 bg-rose-950/50 p-3.5 text-xs text-rose-200"
        >
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-300" />
          <span>{formError}</span>
        </div>
      )}

      <form onSubmit={handleSubmit} noValidate className="mt-6 space-y-4">
        <motion.div
          animate={prefersReduced ? undefined : { scale: focusedField === "email" ? 1.01 : 1 }}
          transition={{ duration: 0.18 }}
        >
          <label htmlFor="login-email" className="block text-xs font-semibold text-[#E2E8F0]">
            Email address
          </label>
          <div className="relative mt-1.5">
            <Mail
              className={`pointer-events-none absolute top-3.5 left-3.5 h-4 w-4 transition-colors ${
                focusedField === "email" ? "text-[#7DD3FC]" : "text-slate-400"
              }`}
            />
            <input
              id="login-email"
              type="email"
              autoComplete="email"
              value={email}
              onFocus={() => setFocusedField("email")}
              onBlur={() => setFocusedField((prev) => (prev === "email" ? null : prev))}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="name@example.com"
              className="h-11 w-full rounded-xl border border-[#7DD3FC]/20 bg-[#080D19]/75 pr-4 pl-10 text-sm text-[#F8FAFC] transition-all placeholder:text-slate-500 focus:border-[#7DD3FC] focus:ring-2 focus:ring-[#2563EB]/40 focus:outline-none"
            />
          </div>
          {errors.email && (
            <p role="alert" className="mt-1.5 text-xs text-amber-300">
              {errors.email}
            </p>
          )}
        </motion.div>

        <motion.div
          animate={prefersReduced ? undefined : { scale: focusedField === "password" ? 1.01 : 1 }}
          transition={{ duration: 0.18 }}
        >
          <label htmlFor="login-password" className="block text-xs font-semibold text-[#E2E8F0]">
            Password
          </label>
          <div className="relative mt-1.5">
            <Lock
              className={`pointer-events-none absolute top-3.5 left-3.5 h-4 w-4 transition-colors ${
                focusedField === "password" ? "text-[#7DD3FC]" : "text-slate-400"
              }`}
            />
            <input
              id="login-password"
              type={showPassword ? "text" : "password"}
              autoComplete="current-password"
              value={password}
              onFocus={() => setFocusedField("password")}
              onBlur={() => setFocusedField((prev) => (prev === "password" ? null : prev))}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Minimum 8 characters"
              className="h-11 w-full rounded-xl border border-[#7DD3FC]/20 bg-[#080D19]/75 pr-11 pl-10 text-sm text-[#F8FAFC] transition-all placeholder:text-slate-500 focus:border-[#7DD3FC] focus:ring-2 focus:ring-[#2563EB]/40 focus:outline-none"
            />
            <button
              type="button"
              onClick={() => setShowPassword((s) => !s)}
              aria-label={showPassword ? "Hide password" : "Show password"}
              className="absolute top-1.5 right-1.5 inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-lg text-slate-400 transition-colors hover:bg-white/10 hover:text-white focus-visible:ring-2 focus-visible:ring-[#7DD3FC] focus-visible:outline-none"
            >
              {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
            </button>
          </div>
          {errors.password && (
            <p role="alert" className="mt-1.5 text-xs text-amber-300">
              {errors.password}
            </p>
          )}
        </motion.div>

        <button
          type="submit"
          disabled={submitting}
          className="inline-flex h-11 w-full cursor-pointer items-center justify-center gap-2 rounded-xl bg-[#2563EB] text-sm font-semibold text-white shadow-[0_8px_24px_rgba(37,99,235,0.4)] transition-colors hover:bg-[#1D4ED8] focus-visible:ring-2 focus-visible:ring-[#7DD3FC] focus-visible:outline-none disabled:opacity-60"
        >
          {submitting && <Loader2 className="h-4 w-4 animate-spin" />}
          <span>{submitting ? "Signing in..." : "Sign in"}</span>
        </button>
      </form>
    </AuthShell>
  );
}
