"use client";

import * as React from "react";
import { UserRole } from "@prisma/client";
import { Eye, EyeOff, Loader2, ShieldAlert, UserCheck, UserPlus, UserX } from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import type { AdminStaffRow } from "@/types/admin";

export function StaffViewClient({
  initialStaff,
  currentAdminId,
}: {
  initialStaff: AdminStaffRow[];
  currentAdminId: string;
}) {
  const [staff, setStaff] = React.useState<AdminStaffRow[]>(initialStaff);
  const [name, setName] = React.useState("");
  const [email, setEmail] = React.useState("");
  const [phone, setPhone] = React.useState("");
  const [role, setRole] = React.useState<"PHARMACIST" | "DELIVERY_PARTNER">("PHARMACIST");
  const [password, setPassword] = React.useState("");
  const [showPassword, setShowPassword] = React.useState(false);
  const [isActive, setIsActive] = React.useState(true);
  const [mustChangePassword, setMustChangePassword] = React.useState(true);
  const [creating, setCreating] = React.useState(false);
  const [reason, setReason] = React.useState("");

  const reload = async () => {
    const res = await fetch("/api/admin/staff", { cache: "no-store" });
    if (res.ok) {
      const json = (await res.json()) as { staff: AdminStaffRow[] };
      setStaff(json.staff);
    }
  };

  const handleProvision = async (e: React.FormEvent) => {
    e.preventDefault();
    setCreating(true);
    try {
      const res = await fetch("/api/admin/staff", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: name.trim(),
          email: email.trim(),
          phone: phone.trim() || undefined,
          role,
          password,
          isActive,
          mustChangePassword,
        }),
      });
      const json = (await res.json()) as { error?: { message?: string } };
      if (!res.ok) {
        toast.error(json.error?.message ?? "Unable to provision staff account");
        return;
      }
      toast.success(`Provisioned ${role.replace(/_/g, " ")} account for ${email}`);
      setName("");
      setEmail("");
      setPhone("");
      setPassword("");
      setIsActive(true);
      setMustChangePassword(true);
      await reload();
    } finally {
      setCreating(false);
    }
  };

  const toggleStatus = async (member: AdminStaffRow) => {
    if (reason.trim().length < 5) {
      toast.error("Enter an audit reason (min 5 characters) before modifying staff status.");
      return;
    }
    const res = await fetch(`/api/admin/staff/${member.id}/status`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ isActive: !member.isActive, reason: reason.trim() }),
    });
    const json = (await res.json()) as { error?: { message?: string } };
    if (!res.ok) {
      toast.error(json.error?.message ?? "Status change rejected");
      return;
    }
    toast.success(`${member.name} ${member.isActive ? "suspended" : "activated"}`);
    setReason("");
    await reload();
  };

  return (
    <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
      {/* Provision Controlled Staff Form */}
      <section className="space-y-4 rounded-3xl border border-[#DCE6F2] bg-white p-6 shadow-xs lg:col-span-4">
        <div className="border-b border-slate-100 pb-3">
          <h2 className="font-display flex items-center gap-2 text-base font-bold text-[#0F172A]">
            <UserPlus className="h-4 w-4 text-[#2563EB]" />
            Provision Staff Account
          </h2>
          <p className="mt-1 text-xs text-slate-500">
            Create verified PHARMACIST or DELIVERY_PARTNER accounts. Additional ADMIN accounts
            require CLI provisioning (`staff:provision-admin`).
          </p>
        </div>

        <form onSubmit={handleProvision} className="space-y-3">
          <div>
            <label htmlFor="staff-name" className="block text-xs font-semibold text-[#14243D]">
              Full Name
            </label>
            <Input
              id="staff-name"
              value={name}
              onChange={(e) => setName(e.target.value)}
              required
              className="mt-1 bg-[#F8FAFC]"
            />
          </div>
          <div>
            <label htmlFor="staff-email" className="block text-xs font-semibold text-[#14243D]">
              Staff Email
            </label>
            <Input
              id="staff-email"
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              required
              className="mt-1 bg-[#F8FAFC]"
            />
          </div>
          <div>
            <label htmlFor="staff-role" className="block text-xs font-semibold text-[#14243D]">
              Operational Role
            </label>
            <select
              id="staff-role"
              value={role}
              onChange={(e) => setRole(e.target.value as "PHARMACIST" | "DELIVERY_PARTNER")}
              className="mt-1 h-10 w-full rounded-xl border border-[#DCE6F2] bg-[#F8FAFC] px-3 text-xs font-semibold"
            >
              <option value="PHARMACIST">PHARMACIST (Synthetic License)</option>
              <option value="DELIVERY_PARTNER">DELIVERY_PARTNER</option>
            </select>
          </div>
          <div>
            <label htmlFor="staff-phone" className="block text-xs font-semibold text-[#14243D]">
              Phone (Optional)
            </label>
            <Input
              id="staff-phone"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              className="mt-1 bg-[#F8FAFC]"
            />
          </div>
          <div>
            <label htmlFor="staff-password" className="block text-xs font-semibold text-[#14243D]">
              Initial Password (Min 10 chars, upper/lower/digit/symbol)
            </label>
            <div className="relative mt-1">
              <Input
                id="staff-password"
                type={showPassword ? "text" : "password"}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                required
                className="bg-[#F8FAFC] pr-10"
              />
              <button
                type="button"
                onClick={() => setShowPassword((prev) => !prev)}
                aria-label={showPassword ? "Conceal staff password" : "Reveal staff password"}
                className="absolute top-1.5 right-1.5 inline-flex h-7 w-7 cursor-pointer items-center justify-center rounded-md text-slate-500 hover:bg-slate-200/70 hover:text-slate-900"
              >
                {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </button>
            </div>
          </div>

          <div className="space-y-2 rounded-2xl border border-[#DCE6F2] bg-[#F8FAFC] p-3">
            <label className="flex min-h-[36px] cursor-pointer items-center gap-2.5 text-xs font-medium text-[#14243D]">
              <input
                type="checkbox"
                checked={isActive}
                onChange={(e) => setIsActive(e.target.checked)}
                data-testid="staff-is-active-checkbox"
                className="h-4 w-4 rounded border-slate-300 text-[#2563EB] focus:ring-[#2563EB]"
              />
              <span>Activate account immediately</span>
            </label>
            <label className="flex min-h-[36px] cursor-pointer items-center gap-2.5 text-xs font-medium text-[#14243D]">
              <input
                type="checkbox"
                checked={mustChangePassword}
                onChange={(e) => setMustChangePassword(e.target.checked)}
                data-testid="staff-must-change-password-checkbox"
                className="h-4 w-4 rounded border-slate-300 text-[#2563EB] focus:ring-[#2563EB]"
              />
              <span>Require password change on first login</span>
            </label>
          </div>
          <Button
            type="submit"
            disabled={creating}
            data-testid="admin-provision-staff-btn"
            className="h-11 w-full gap-2"
          >
            {creating && <Loader2 className="h-4 w-4 animate-spin" />}
            <span>Provision Staff Account</span>
          </Button>
        </form>
      </section>

      {/* Staff Directory */}
      <section className="space-y-4 rounded-3xl border border-[#DCE6F2] bg-white p-6 shadow-xs lg:col-span-8">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-display text-base font-bold text-[#0F172A]">
            Staff & Role Directory ({staff.length})
          </h2>
          <div className="flex items-center gap-2">
            <ShieldAlert className="h-4 w-4 text-[#2563EB]" />
            <Input
              aria-label="Staff status audit reason"
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder="Audit reason for status change..."
              className="h-9 w-64 bg-[#F8FAFC] text-xs"
            />
          </div>
        </div>

        <div className="space-y-2.5">
          {staff.map((m) => (
            <div
              key={m.id}
              data-testid={`staff-row-${m.email}`}
              className="flex flex-col justify-between gap-3 rounded-2xl border border-[#DCE6F2] bg-[#F8FAFC] p-4 sm:flex-row sm:items-center"
            >
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <p className="text-sm font-bold text-[#0F172A]">{m.name}</p>
                  <Badge variant={m.role === UserRole.ADMIN ? "sapphire" : "rx"}>{m.role}</Badge>
                  <Badge variant={m.isActive ? "emerald" : "danger"}>
                    {m.isActive ? "Active" : "Suspended"}
                  </Badge>
                  {m.mustChangePassword && <Badge variant="rx">Password Init Pending</Badge>}
                </div>
                <p className="mt-0.5 text-xs text-slate-600">
                  {m.email} · {m.reviewedPrescriptionsCount} Rx reviewed ·{" "}
                  {m.assignedDeliveriesCount} deliveries
                </p>
              </div>

              {m.id !== currentAdminId && (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => void toggleStatus(m)}
                  data-testid={`toggle-staff-${m.email}`}
                  className={
                    m.isActive
                      ? "border-rose-200 text-rose-700"
                      : "border-emerald-200 text-emerald-700"
                  }
                >
                  {m.isActive ? (
                    <UserX className="h-3.5 w-3.5" />
                  ) : (
                    <UserCheck className="h-3.5 w-3.5" />
                  )}
                  <span>{m.isActive ? "Suspend" : "Activate"}</span>
                </Button>
              )}
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
