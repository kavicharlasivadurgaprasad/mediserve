"use client";

import * as React from "react";
import { History, Loader2, Lock, Save, ShieldCheck, UserCheck } from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import type { CustomerProfile } from "@/types";

function formatTime(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString("en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    timeZone: "Asia/Kolkata",
  });
}

export function PharmacistProfileView({
  initialProfile,
  recentActivity,
}: {
  initialProfile: CustomerProfile;
  recentActivity: Array<{
    id: string;
    action: string;
    entityType: string;
    entityId: string;
    summary: string;
    createdAt: string;
  }>;
}) {
  const [profile, setProfile] = React.useState(initialProfile);
  const [name, setName] = React.useState(initialProfile.name);
  const [phone, setPhone] = React.useState(initialProfile.phone ?? "");
  const [saving, setSaving] = React.useState(false);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const res = await fetch("/api/profile", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: name.trim(),
          phone: phone.trim() || null,
        }),
      });
      const payload = (await res.json()) as {
        profile?: CustomerProfile;
        error?: { message?: string };
      };
      if (!res.ok || !payload.profile) {
        toast.error("Unable to update profile", {
          description: payload.error?.message ?? "Please verify your inputs.",
        });
        return;
      }
      setProfile(payload.profile);
      setName(payload.profile.name);
      setPhone(payload.profile.phone ?? "");
      toast.success("Pharmacist profile updated");
    } catch {
      toast.error("Network error while updating profile");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
      <section className="space-y-5 rounded-3xl border border-[#DCE6F2] bg-white p-6 shadow-xs lg:col-span-6">
        <div className="flex items-start justify-between gap-3 border-b border-slate-100 pb-4">
          <div className="flex items-center gap-3">
            <span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-[#EEF4F8] text-[#2563EB]">
              <UserCheck className="h-6 w-6" />
            </span>
            <div>
              <h2 className="font-display text-lg font-bold text-[#0F172A]">{profile.name}</h2>
              <p className="text-xs text-slate-500">{profile.email}</p>
            </div>
          </div>
          <Badge variant="sapphire" className="gap-1">
            <ShieldCheck className="h-3.5 w-3.5" />
            {profile.role}
          </Badge>
        </div>

        <form onSubmit={handleSave} className="space-y-4">
          <div>
            <label htmlFor="pharm-name" className="block text-xs font-semibold text-[#14243D]">
              Full Name
            </label>
            <Input
              id="pharm-name"
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="mt-1 bg-[#F8FAFC]"
              required
            />
          </div>

          <div>
            <label htmlFor="pharm-phone" className="block text-xs font-semibold text-[#14243D]">
              Operational Contact Number
            </label>
            <Input
              id="pharm-phone"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              placeholder="+91 9876543210"
              className="mt-1 bg-[#F8FAFC]"
            />
          </div>

          <div className="rounded-2xl border border-[#DCE6F2] bg-[#F8FAFC] p-3.5 text-xs text-slate-600">
            <p className="flex items-center gap-1.5 font-semibold text-[#14243D]">
              <Lock className="h-3.5 w-3.5 text-[#2563EB]" />
              Role & Privilege Boundary
            </p>
            <p className="mt-1 leading-relaxed">
              Account roles (`{profile.role}`) and pharmacy verification credentials are provisioned
              server-side and cannot be modified via self-service profile forms.
            </p>
          </div>

          <Button type="submit" disabled={saving} className="h-11 gap-2">
            {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
            <span>Save Profile Details</span>
          </Button>
        </form>
      </section>

      <section className="rounded-3xl border border-[#DCE6F2] bg-white p-6 shadow-xs lg:col-span-6">
        <h2 className="font-display flex items-center gap-2 text-base font-bold text-[#0F172A]">
          <History className="h-4 w-4 text-[#2563EB]" />
          Recent Clinical & Fulfillment Audit Log ({recentActivity.length})
        </h2>
        <p className="mt-1 text-xs text-slate-500">
          Member since {formatTime(profile.createdAt)} · Immutable server audit events
        </p>

        {recentActivity.length === 0 ? (
          <p className="mt-6 rounded-2xl bg-[#F8FAFC] p-5 text-center text-xs text-slate-500">
            No pharmacist audit events recorded for this account yet.
          </p>
        ) : (
          <ul className="mt-4 space-y-2.5 text-xs">
            {recentActivity.map((ev) => (
              <li
                key={ev.id}
                className="rounded-2xl border border-[#DCE6F2] bg-[#F8FAFC] px-3.5 py-2.5"
              >
                <p className="font-semibold text-[#0F172A]">{ev.summary}</p>
                <p className="mt-0.5 text-[11px] text-slate-500">{formatTime(ev.createdAt)}</p>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
