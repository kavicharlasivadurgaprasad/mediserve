"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowRight, Eye, EyeOff, Info, Lock, Mail } from "lucide-react";
import { toast } from "sonner";
import { z } from "zod";
import { AuthShell } from "@/components/auth/auth-shell";

const loginSchema = z.object({
  email: z.string().email("Enter a valid email address"),
  password: z.string().min(8, "Password must be at least 8 characters"),
});

export default function LoginPage() {
  const router = useRouter();
  const [email, setEmail] = React.useState("");
  const [password, setPassword] = React.useState("");
  const [showPassword, setShowPassword] = React.useState(false);
  const [errors, setErrors] = React.useState<{ email?: string; password?: string }>({});
  const [submitting, setSubmitting] = React.useState(false);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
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

    setTimeout(() => {
      setSubmitting(false);
      toast.info("Frontend Preview Mode", {
        description:
          "Validation succeeded. Real Auth.js + PostgreSQL login is deferred to Backend milestones—use the Demo Marketplace button below to preview /shop.",
      });
    }, 350);
  };

  return (
    <AuthShell
      title="Welcome back to MediServe."
      subtitle="Access your prescriptions, pharmacist approvals, and doorstep deliveries inside a secure clinical workspace."
    >
      <div className="flex items-center justify-between">
        <div>
          <h2 className="font-display text-2xl font-bold text-white">Sign in</h2>
          <p className="mt-1 text-xs text-slate-300">
            New to MediServe?{" "}
            <Link href="/register" className="font-semibold text-emerald-300 hover:underline">
              Create an account
            </Link>
          </p>
        </div>
      </div>

      <form onSubmit={handleSubmit} noValidate className="mt-6 space-y-4">
        <div>
          <label htmlFor="login-email" className="block text-xs font-semibold text-emerald-100">
            Email address
          </label>
          <div className="relative mt-1.5">
            <Mail className="pointer-events-none absolute top-3.5 left-3.5 h-4 w-4 text-emerald-300/70" />
            <input
              id="login-email"
              type="email"
              autoComplete="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="patient@mediserve.demo"
              className="h-11 w-full rounded-xl border border-emerald-300/20 bg-[#031410]/80 pr-4 pl-10 text-sm text-white transition-colors placeholder:text-slate-500 focus:border-emerald-400 focus:ring-2 focus:ring-emerald-400/25 focus:outline-none"
            />
          </div>
          {errors.email && (
            <p role="alert" className="mt-1.5 text-xs text-amber-300">
              {errors.email}
            </p>
          )}
        </div>

        <div>
          <label htmlFor="login-password" className="block text-xs font-semibold text-emerald-100">
            Password
          </label>
          <div className="relative mt-1.5">
            <Lock className="pointer-events-none absolute top-3.5 left-3.5 h-4 w-4 text-emerald-300/70" />
            <input
              id="login-password"
              type={showPassword ? "text" : "password"}
              autoComplete="current-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Minimum 8 characters"
              className="h-11 w-full rounded-xl border border-emerald-300/20 bg-[#031410]/80 pr-11 pl-10 text-sm text-white transition-colors placeholder:text-slate-500 focus:border-emerald-400 focus:ring-2 focus:ring-emerald-400/25 focus:outline-none"
            />
            <button
              type="button"
              onClick={() => setShowPassword((s) => !s)}
              aria-label={showPassword ? "Hide password" : "Show password"}
              className="absolute top-1.5 right-1.5 inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-lg text-slate-400 hover:bg-white/10 hover:text-white"
            >
              {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
            </button>
          </div>
          {errors.password && (
            <p role="alert" className="mt-1.5 text-xs text-amber-300">
              {errors.password}
            </p>
          )}
        </div>

        <button
          type="submit"
          disabled={submitting}
          className="inline-flex h-11 w-full cursor-pointer items-center justify-center gap-2 rounded-xl bg-emerald-500 text-sm font-semibold text-[#031410] transition-colors hover:bg-emerald-400 disabled:opacity-60"
        >
          <span>{submitting ? "Validating..." : "Validate Sign-In Form"}</span>
        </button>
      </form>

      {/* Explicitly Labeled Demo Marketplace Preview Card */}
      <div className="mt-6 rounded-2xl border border-emerald-300/25 bg-emerald-950/60 p-4">
        <div className="flex items-start gap-2.5 text-xs text-emerald-100">
          <Info className="mt-0.5 h-4 w-4 shrink-0 text-emerald-300" />
          <p className="leading-relaxed">
            <strong>Frontend Preview Mode:</strong> Real Auth.js authentication is pending backend
            milestones. Use the demo entry below to inspect the post-login marketplace.
          </p>
        </div>
        <button
          type="button"
          onClick={() => {
            toast.success("Entered Demo Marketplace Preview", {
              description: "No real authentication session is active.",
            });
            router.push("/shop");
          }}
          className="mt-3 inline-flex h-11 w-full cursor-pointer items-center justify-center gap-2 rounded-xl border border-emerald-300/40 bg-emerald-500/15 text-xs font-semibold text-emerald-200 transition-colors hover:bg-emerald-500/25"
        >
          <span>Enter Demo Marketplace (/shop)</span>
          <ArrowRight className="h-4 w-4" />
        </button>
      </div>
    </AuthShell>
  );
}
