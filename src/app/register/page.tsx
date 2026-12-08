"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { motion, useReducedMotion } from "motion/react";
import { ArrowRight, Eye, EyeOff, Info, Loader2, Lock, Mail, User } from "lucide-react";
import { toast } from "sonner";
import { z } from "zod";
import { AuthShell } from "@/components/auth/auth-shell";

const registerSchema = z
  .object({
    fullName: z.string().min(2, "Full name must be at least 2 characters"),
    email: z.string().email("Please enter a valid email address"),
    password: z.string().min(8, "Password must be at least 8 characters"),
    confirmPassword: z.string(),
  })
  .refine((d) => d.password === d.confirmPassword, {
    message: "Passwords do not match",
    path: ["confirmPassword"],
  });

export default function RegisterPage() {
  const router = useRouter();
  const prefersReduced = useReducedMotion();
  const [fullName, setFullName] = React.useState("");
  const [email, setEmail] = React.useState("");
  const [password, setPassword] = React.useState("");
  const [confirmPassword, setConfirmPassword] = React.useState("");
  const [showPassword, setShowPassword] = React.useState(false);
  const [focusedField, setFocusedField] = React.useState<string | null>(null);
  const [errors, setErrors] = React.useState<Record<string, string>>({});
  const [submitting, setSubmitting] = React.useState(false);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const parsed = registerSchema.safeParse({ fullName, email, password, confirmPassword });

    if (!parsed.success) {
      const next: Record<string, string> = {};
      for (const issue of parsed.error.issues) {
        const key = String(issue.path[0] ?? "");
        if (key && !next[key]) next[key] = issue.message;
      }
      setErrors(next);
      return;
    }

    setErrors({});
    setSubmitting(true);

    setTimeout(() => {
      setSubmitting(false);
      toast.info("Registration Pending Backend Integration", {
        description:
          "Form validation passed. Account creation will persist once backend authentication is connected.",
      });
    }, 450);
  };

  return (
    <AuthShell
      modeLabel="New Patient Profile"
      title="Create your MediServe profile."
      subtitle="Upload prescriptions privately, review order status in one place, and schedule convenient medicine delivery."
    >
      <div>
        <h2 className="font-display text-2xl font-bold text-[#F8FAFC]">Create account</h2>
        <p className="mt-1 text-xs text-slate-300">
          Already registered?{" "}
          <Link
            href="/login"
            className="font-semibold text-[#7DD3FC] transition-colors hover:text-white hover:underline"
          >
            Sign in instead
          </Link>
        </p>
      </div>

      <form onSubmit={handleSubmit} noValidate className="mt-6 space-y-3.5">
        <motion.div
          animate={prefersReduced ? undefined : { scale: focusedField === "fullName" ? 1.01 : 1 }}
          transition={{ duration: 0.18 }}
        >
          <label htmlFor="reg-name" className="block text-xs font-semibold text-[#E2E8F0]">
            Full name
          </label>
          <div className="relative mt-1">
            <User
              className={`pointer-events-none absolute top-3.5 left-3.5 h-4 w-4 transition-colors ${
                focusedField === "fullName" ? "text-[#7DD3FC]" : "text-slate-400"
              }`}
            />
            <input
              id="reg-name"
              type="text"
              autoComplete="name"
              value={fullName}
              onFocus={() => setFocusedField("fullName")}
              onBlur={() => setFocusedField(null)}
              onChange={(e) => setFullName(e.target.value)}
              placeholder="Your full name"
              className="h-11 w-full rounded-xl border border-[#7DD3FC]/20 bg-[#080D19]/75 pr-4 pl-10 text-sm text-[#F8FAFC] transition-all placeholder:text-slate-500 focus:border-[#7DD3FC] focus:ring-2 focus:ring-[#2563EB]/40 focus:outline-none"
            />
          </div>
          {errors.fullName && (
            <p role="alert" className="mt-1 text-xs text-amber-300">
              {errors.fullName}
            </p>
          )}
        </motion.div>

        <motion.div
          animate={prefersReduced ? undefined : { scale: focusedField === "email" ? 1.01 : 1 }}
          transition={{ duration: 0.18 }}
        >
          <label htmlFor="reg-email" className="block text-xs font-semibold text-[#E2E8F0]">
            Email address
          </label>
          <div className="relative mt-1">
            <Mail
              className={`pointer-events-none absolute top-3.5 left-3.5 h-4 w-4 transition-colors ${
                focusedField === "email" ? "text-[#7DD3FC]" : "text-slate-400"
              }`}
            />
            <input
              id="reg-email"
              type="email"
              autoComplete="email"
              value={email}
              onFocus={() => setFocusedField("email")}
              onBlur={() => setFocusedField(null)}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="name@example.com"
              className="h-11 w-full rounded-xl border border-[#7DD3FC]/20 bg-[#080D19]/75 pr-4 pl-10 text-sm text-[#F8FAFC] transition-all placeholder:text-slate-500 focus:border-[#7DD3FC] focus:ring-2 focus:ring-[#2563EB]/40 focus:outline-none"
            />
          </div>
          {errors.email && (
            <p role="alert" className="mt-1 text-xs text-amber-300">
              {errors.email}
            </p>
          )}
        </motion.div>

        <motion.div
          animate={prefersReduced ? undefined : { scale: focusedField === "password" ? 1.01 : 1 }}
          transition={{ duration: 0.18 }}
        >
          <label htmlFor="reg-password" className="block text-xs font-semibold text-[#E2E8F0]">
            Password
          </label>
          <div className="relative mt-1">
            <Lock
              className={`pointer-events-none absolute top-3.5 left-3.5 h-4 w-4 transition-colors ${
                focusedField === "password" ? "text-[#7DD3FC]" : "text-slate-400"
              }`}
            />
            <input
              id="reg-password"
              type={showPassword ? "text" : "password"}
              autoComplete="new-password"
              value={password}
              onFocus={() => setFocusedField("password")}
              onBlur={() => setFocusedField(null)}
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
            <p role="alert" className="mt-1 text-xs text-amber-300">
              {errors.password}
            </p>
          )}
        </motion.div>

        <motion.div
          animate={
            prefersReduced ? undefined : { scale: focusedField === "confirmPassword" ? 1.01 : 1 }
          }
          transition={{ duration: 0.18 }}
        >
          <label htmlFor="reg-confirm" className="block text-xs font-semibold text-[#E2E8F0]">
            Confirm password
          </label>
          <div className="relative mt-1">
            <Lock
              className={`pointer-events-none absolute top-3.5 left-3.5 h-4 w-4 transition-colors ${
                focusedField === "confirmPassword" ? "text-[#7DD3FC]" : "text-slate-400"
              }`}
            />
            <input
              id="reg-confirm"
              type={showPassword ? "text" : "password"}
              autoComplete="new-password"
              value={confirmPassword}
              onFocus={() => setFocusedField("confirmPassword")}
              onBlur={() => setFocusedField(null)}
              onChange={(e) => setConfirmPassword(e.target.value)}
              placeholder="Re-enter password"
              className="h-11 w-full rounded-xl border border-[#7DD3FC]/20 bg-[#080D19]/75 pr-4 pl-10 text-sm text-[#F8FAFC] transition-all placeholder:text-slate-500 focus:border-[#7DD3FC] focus:ring-2 focus:ring-[#2563EB]/40 focus:outline-none"
            />
          </div>
          {errors.confirmPassword && (
            <p role="alert" className="mt-1 text-xs text-amber-300">
              {errors.confirmPassword}
            </p>
          )}
        </motion.div>

        <button
          type="submit"
          disabled={submitting}
          className="inline-flex h-11 w-full cursor-pointer items-center justify-center gap-2 rounded-xl bg-[#2563EB] text-sm font-semibold text-white shadow-[0_8px_24px_rgba(37,99,235,0.4)] transition-colors hover:bg-[#1D4ED8] focus-visible:ring-2 focus-visible:ring-[#7DD3FC] focus-visible:outline-none disabled:opacity-60"
        >
          {submitting && <Loader2 className="h-4 w-4 animate-spin" />}
          <span>{submitting ? "Checking..." : "Create Account"}</span>
        </button>
      </form>

      <div className="mt-5 rounded-2xl border border-[#7DD3FC]/20 bg-[#080D19]/65 p-4">
        <div className="flex items-start gap-2 text-xs text-slate-300">
          <Info className="mt-0.5 h-4 w-4 shrink-0 text-[#7DD3FC]" />
          <p className="leading-relaxed">
            <strong className="text-[#F8FAFC]">Temporary Preview Access:</strong> Backend signup and
            authenticated sessions arrive next. You can inspect the customer storefront below.
          </p>
        </div>
        <button
          type="button"
          onClick={() => router.push("/shop")}
          className="mt-3 inline-flex h-10 w-full cursor-pointer items-center justify-center gap-2 rounded-xl border border-[#7DD3FC]/35 bg-[#2563EB]/20 text-xs font-semibold text-[#7DD3FC] transition-colors hover:bg-[#2563EB]/30 hover:text-white focus-visible:ring-2 focus-visible:ring-[#7DD3FC] focus-visible:outline-none"
        >
          <span>Continue to Storefront Preview (/shop)</span>
          <ArrowRight className="h-4 w-4" />
        </button>
      </div>
    </AuthShell>
  );
}
