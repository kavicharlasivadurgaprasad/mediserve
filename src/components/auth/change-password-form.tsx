"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { AlertCircle, CheckCircle2, Eye, EyeOff, KeyRound, Loader2, Lock } from "lucide-react";
import { toast } from "sonner";
import { AuthShell } from "@/components/auth/auth-shell";
import { changePasswordSchema } from "@/lib/validators/auth";

export function ChangePasswordForm({
  userName,
  userEmail,
  workspaceBadge,
  forced,
}: {
  userName: string;
  userEmail: string;
  workspaceBadge: string;
  forced: boolean;
}) {
  const router = useRouter();
  const [currentPassword, setCurrentPassword] = React.useState("");
  const [newPassword, setNewPassword] = React.useState("");
  const [confirmNewPassword, setConfirmNewPassword] = React.useState("");
  const [showCurrent, setShowCurrent] = React.useState(false);
  const [showNew, setShowNew] = React.useState(false);
  const [showConfirm, setShowConfirm] = React.useState(false);
  const [formError, setFormError] = React.useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = React.useState<{
    currentPassword?: string;
    newPassword?: string;
    confirmNewPassword?: string;
  }>({});
  const [submitting, setSubmitting] = React.useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);

    const parsed = changePasswordSchema.safeParse({
      currentPassword,
      newPassword,
      confirmNewPassword,
    });

    if (!parsed.success) {
      const next: typeof fieldErrors = {};
      for (const issue of parsed.error.issues) {
        if (issue.path[0] === "currentPassword") next.currentPassword = issue.message;
        if (issue.path[0] === "newPassword") next.newPassword = issue.message;
        if (issue.path[0] === "confirmNewPassword") next.confirmNewPassword = issue.message;
      }
      setFieldErrors(next);
      return;
    }

    setFieldErrors({});
    setSubmitting(true);

    try {
      const res = await fetch("/api/profile/password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(parsed.data),
      });
      const json = (await res.json()) as {
        updated?: boolean;
        defaultRedirect?: string;
        error?: { message?: string };
      };

      if (!res.ok || !json.updated) {
        const message = json.error?.message ?? "Unable to update password.";
        setFormError(message);
        toast.error("Password update rejected", { description: message });
        setSubmitting(false);
        return;
      }

      toast.success("Password updated", {
        description: "Redirecting to your verified workspace.",
      });
      router.replace(json.defaultRedirect ?? "/shop");
      router.refresh();
    } catch {
      setFormError("Unable to reach the security service. Please retry.");
      setSubmitting(false);
    }
  };

  return (
    <AuthShell
      modeLabel={workspaceBadge}
      title={forced ? "Set your personal workspace password." : "Update your account password."}
      subtitle={
        forced
          ? "Your Administrator enabled mandatory first-login password setup before accessing operational tools."
          : "Choose a strong unique password with uppercase, lowercase, numeric, and symbol characters."
      }
      highlights={[
        `Signed in as ${userName} (${userEmail})`,
        "Passwords are hashed with bcrypt cost factor 12",
        "Password updates are recorded in the security audit log",
      ]}
    >
      <div>
        <div className="inline-flex items-center gap-2 rounded-full border border-[#7DD3FC]/30 bg-[#2563EB]/20 px-3 py-1 text-[11px] font-semibold text-[#7DD3FC]">
          <KeyRound className="h-3.5 w-3.5" />
          <span>{forced ? "Mandatory First-Login Security Step" : "Account Security"}</span>
        </div>
        <h2 className="font-display mt-3 text-2xl font-bold text-[#F8FAFC]">
          {forced ? "Complete Account Setup" : "Change Password"}
        </h2>
        <p className="mt-1 text-xs text-slate-300">
          Enter your temporary initial password and create your private operational password.
        </p>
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
        <div>
          <label htmlFor="current-password" className="block text-xs font-semibold text-[#E2E8F0]">
            Current / Initial Password
          </label>
          <div className="relative mt-1.5">
            <Lock className="pointer-events-none absolute top-3.5 left-3.5 h-4 w-4 text-slate-400" />
            <input
              id="current-password"
              type={showCurrent ? "text" : "password"}
              autoComplete="current-password"
              value={currentPassword}
              onChange={(e) => setCurrentPassword(e.target.value)}
              placeholder="Temporary password from administrator"
              className="h-11 w-full rounded-xl border border-[#7DD3FC]/20 bg-[#080D19]/75 pr-11 pl-10 text-sm text-[#F8FAFC] placeholder:text-slate-500 focus:border-[#7DD3FC] focus:ring-2 focus:ring-[#2563EB]/40 focus:outline-none"
            />
            <button
              type="button"
              onClick={() => setShowCurrent((s) => !s)}
              aria-label={showCurrent ? "Hide current password" : "Show current password"}
              className="absolute top-1.5 right-1.5 inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-lg text-slate-400 hover:bg-white/10 hover:text-white"
            >
              {showCurrent ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
            </button>
          </div>
          {fieldErrors.currentPassword && (
            <p role="alert" className="mt-1.5 text-xs text-amber-300">
              {fieldErrors.currentPassword}
            </p>
          )}
        </div>

        <div>
          <label htmlFor="new-password" className="block text-xs font-semibold text-[#E2E8F0]">
            New Private Password (min 10 chars, upper/lower/digit/symbol)
          </label>
          <div className="relative mt-1.5">
            <Lock className="pointer-events-none absolute top-3.5 left-3.5 h-4 w-4 text-slate-400" />
            <input
              id="new-password"
              type={showNew ? "text" : "password"}
              autoComplete="new-password"
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              placeholder="Create a strong private password"
              className="h-11 w-full rounded-xl border border-[#7DD3FC]/20 bg-[#080D19]/75 pr-11 pl-10 text-sm text-[#F8FAFC] placeholder:text-slate-500 focus:border-[#7DD3FC] focus:ring-2 focus:ring-[#2563EB]/40 focus:outline-none"
            />
            <button
              type="button"
              onClick={() => setShowNew((s) => !s)}
              aria-label={showNew ? "Hide new password" : "Show new password"}
              className="absolute top-1.5 right-1.5 inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-lg text-slate-400 hover:bg-white/10 hover:text-white"
            >
              {showNew ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
            </button>
          </div>
          {fieldErrors.newPassword && (
            <p role="alert" className="mt-1.5 text-xs text-amber-300">
              {fieldErrors.newPassword}
            </p>
          )}
        </div>

        <div>
          <label
            htmlFor="confirm-new-password"
            className="block text-xs font-semibold text-[#E2E8F0]"
          >
            Confirm New Password
          </label>
          <div className="relative mt-1.5">
            <CheckCircle2 className="pointer-events-none absolute top-3.5 left-3.5 h-4 w-4 text-slate-400" />
            <input
              id="confirm-new-password"
              type={showConfirm ? "text" : "password"}
              autoComplete="new-password"
              value={confirmNewPassword}
              onChange={(e) => setConfirmNewPassword(e.target.value)}
              placeholder="Repeat your new password"
              className="h-11 w-full rounded-xl border border-[#7DD3FC]/20 bg-[#080D19]/75 pr-11 pl-10 text-sm text-[#F8FAFC] placeholder:text-slate-500 focus:border-[#7DD3FC] focus:ring-2 focus:ring-[#2563EB]/40 focus:outline-none"
            />
            <button
              type="button"
              onClick={() => setShowConfirm((s) => !s)}
              aria-label={showConfirm ? "Hide confirm password" : "Show confirm password"}
              className="absolute top-1.5 right-1.5 inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-lg text-slate-400 hover:bg-white/10 hover:text-white"
            >
              {showConfirm ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
            </button>
          </div>
          {fieldErrors.confirmNewPassword && (
            <p role="alert" className="mt-1.5 text-xs text-amber-300">
              {fieldErrors.confirmNewPassword}
            </p>
          )}
        </div>

        <button
          type="submit"
          disabled={submitting}
          data-testid="submit-password-change-btn"
          className="inline-flex h-11 w-full cursor-pointer items-center justify-center gap-2 rounded-xl bg-[#2563EB] text-sm font-semibold text-white shadow-[0_8px_24px_rgba(37,99,235,0.4)] transition-colors hover:bg-[#1D4ED8] focus-visible:ring-2 focus-visible:ring-[#7DD3FC] focus-visible:outline-none disabled:opacity-60"
        >
          {submitting && <Loader2 className="h-4 w-4 animate-spin" />}
          <span>{submitting ? "Updating password..." : "Save Password & Continue"}</span>
        </button>
      </form>
    </AuthShell>
  );
}
