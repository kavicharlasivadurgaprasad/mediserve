"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { Calendar, CheckCircle2, Loader2, Phone, Shield, UserCircle2 } from "lucide-react";
import { toast } from "sonner";
import { LogoutButton } from "@/components/auth/logout-button";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { profileUpdateSchema } from "@/lib/validators/customer";
import type { CustomerProfile } from "@/types";

export function ProfileEditor({ initialProfile }: { initialProfile: CustomerProfile }) {
  const router = useRouter();
  const [profile, setProfile] = React.useState<CustomerProfile>(initialProfile);
  const [name, setName] = React.useState(initialProfile.name);
  const [phone, setPhone] = React.useState(initialProfile.phone ?? "");
  const [saving, setSaving] = React.useState(false);
  const [formError, setFormError] = React.useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = React.useState<{ name?: string; phone?: string }>({});

  const memberSince = React.useMemo(
    () =>
      new Intl.DateTimeFormat("en-IN", {
        day: "numeric",
        month: "short",
        year: "numeric",
        timeZone: "Asia/Kolkata",
      }).format(new Date(profile.createdAt)),
    [profile.createdAt]
  );

  const isDirty = name.trim() !== profile.name || (phone.trim() || "") !== (profile.phone ?? "");

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    setFieldErrors({});

    const parsed = profileUpdateSchema.safeParse({
      name,
      phone: phone.trim() === "" ? null : phone,
    });

    if (!parsed.success) {
      const flat = parsed.error.flatten().fieldErrors;
      setFieldErrors({
        name: flat.name?.[0],
        phone: flat.phone?.[0],
      });
      return;
    }

    setSaving(true);
    try {
      const res = await fetch("/api/profile", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(parsed.data),
      });

      const payload = (await res.json()) as {
        profile?: CustomerProfile;
        error?: { message?: string; details?: Record<string, string[]> };
      };

      if (!res.ok || !payload.profile) {
        setFormError(payload.error?.message ?? "Unable to update profile.");
        return;
      }

      setProfile(payload.profile);
      setName(payload.profile.name);
      setPhone(payload.profile.phone ?? "");
      toast.success("Profile updated");
      router.refresh();
    } catch {
      setFormError("Network error while updating your profile.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="rounded-3xl border border-[#DCE6F2] bg-white p-6 shadow-xs sm:p-8">
      <div className="flex items-center gap-4 border-b border-slate-100 pb-6">
        <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl bg-[#DFF4FF] text-[#2563EB]">
          <UserCircle2 className="h-8 w-8" />
        </div>
        <div className="min-w-0">
          <Badge variant="sapphire">
            {profile.role === "CUSTOMER" ? "Verified Patient Account" : profile.role}
          </Badge>
          <h2 className="font-display mt-1.5 truncate text-lg font-bold text-[#0F172A]">
            {profile.name}
          </h2>
          <p className="truncate text-xs text-slate-500">{profile.email}</p>
        </div>
      </div>

      <div className="mt-4 flex flex-wrap gap-4 text-xs text-slate-500">
        <span className="inline-flex items-center gap-1.5">
          <Calendar className="h-3.5 w-3.5 text-[#2563EB]" />
          Member since {memberSince}
        </span>
        <span className="inline-flex items-center gap-1.5">
          <Shield className="h-3.5 w-3.5 text-[#2563EB]" />
          Role assigned server-side ({profile.role})
        </span>
      </div>

      <form onSubmit={(e) => void handleSubmit(e)} className="mt-6 space-y-4" noValidate>
        {formError && (
          <div
            role="alert"
            className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-medium text-rose-800"
          >
            {formError}
          </div>
        )}

        <div>
          <label htmlFor="profile-name" className="block text-xs font-semibold text-[#14243D]">
            Display Name
          </label>
          <Input
            id="profile-name"
            name="name"
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Your full name"
            className="mt-1.5 h-11"
            aria-invalid={Boolean(fieldErrors.name)}
          />
          {fieldErrors.name && (
            <p className="mt-1 text-xs font-medium text-rose-600">{fieldErrors.name}</p>
          )}
        </div>

        <div>
          <label htmlFor="profile-phone" className="block text-xs font-semibold text-[#14243D]">
            Indian Mobile Number (Optional)
          </label>
          <div className="relative mt-1.5">
            <Phone className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <Input
              id="profile-phone"
              name="phone"
              type="tel"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              placeholder="+91 9876543210"
              className="h-11 pl-10"
              aria-invalid={Boolean(fieldErrors.phone)}
            />
          </div>
          {fieldErrors.phone ? (
            <p className="mt-1 text-xs font-medium text-rose-600">{fieldErrors.phone}</p>
          ) : (
            <p className="mt-1 text-[11px] text-slate-500">
              10-digit Indian mobile starting with 6–9 (saved as +91XXXXXXXXXX).
            </p>
          )}
        </div>

        <div className="rounded-2xl border border-[#DCE6F2] bg-[#F8FAFC] p-3 text-[11px] leading-relaxed text-slate-600">
          Email and password modifications require a dedicated verification flow and remain locked
          here for account security.
        </div>

        <div className="flex flex-wrap items-center gap-3 pt-2">
          <Button type="submit" disabled={saving || !isDirty} className="h-11 px-5">
            {saving ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" />
                <span>Saving...</span>
              </>
            ) : (
              <>
                <CheckCircle2 className="h-4 w-4" />
                <span>Save Profile</span>
              </>
            )}
          </Button>
          <LogoutButton />
        </div>
      </form>
    </div>
  );
}
