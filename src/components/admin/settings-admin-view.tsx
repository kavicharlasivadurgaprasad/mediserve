"use client";

import * as React from "react";
import { Loader2, Lock, Save, Settings } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import type { PlatformSettingsDto } from "@/types/admin";

export function SettingsAdminView({ initialSettings }: { initialSettings: PlatformSettingsDto }) {
  const [form, setForm] = React.useState(initialSettings);
  const [saving, setSaving] = React.useState(false);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const res = await fetch("/api/admin/settings", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          deliveryFeePaise: Number(form.deliveryFeePaise),
          freeDeliveryThresholdPaise: Number(form.freeDeliveryThresholdPaise),
          reservationMinutes: Number(form.reservationMinutes),
          fefoMinShelfLifeDays: Number(form.fefoMinShelfLifeDays),
          lowStockThreshold: Number(form.lowStockThreshold),
          nearExpiryDaysPrimary: Number(form.nearExpiryDaysPrimary),
          nearExpiryDaysSecondary: Number(form.nearExpiryDaysSecondary),
          nearExpiryDaysTertiary: Number(form.nearExpiryDaysTertiary),
          allowCustomerPreDispatchCancel: form.allowCustomerPreDispatchCancel,
          codEnabled: form.codEnabled,
        }),
      });
      const json = (await res.json()) as {
        settings?: PlatformSettingsDto;
        error?: { message?: string };
      };
      if (!res.ok || !json.settings) {
        toast.error(json.error?.message ?? "Settings update rejected");
        return;
      }
      setForm(json.settings);
      toast.success("Platform operational settings updated & audited");
    } finally {
      setSaving(false);
    }
  };

  return (
    <form
      onSubmit={handleSave}
      className="max-w-3xl space-y-6 rounded-3xl border border-[#DCE6F2] bg-white p-6 text-xs shadow-xs"
    >
      <div className="border-b border-slate-100 pb-4">
        <h2 className="font-display flex items-center gap-2 text-base font-bold text-[#0F172A]">
          <Settings className="h-4 w-4 text-[#2563EB]" />
          Configurable Operational Thresholds & Checkout Policy
        </h2>
        <p className="mt-1 text-slate-500">
          Updates govern future checkouts and alerts without modifying historical order totals.
        </p>
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <div>
          <label htmlFor="set-deliv-fee" className="block font-semibold text-[#14243D]">
            Standard Delivery Fee (Paise)
          </label>
          <Input
            id="set-deliv-fee"
            type="number"
            min={0}
            value={form.deliveryFeePaise}
            onChange={(e) =>
              setForm((p) => ({ ...p, deliveryFeePaise: Number(e.target.value) || 0 }))
            }
            className="mt-1 bg-[#F8FAFC] tabular-nums"
          />
        </div>
        <div>
          <label htmlFor="set-free-thresh" className="block font-semibold text-[#14243D]">
            Free Delivery Threshold (Paise)
          </label>
          <Input
            id="set-free-thresh"
            type="number"
            min={0}
            value={form.freeDeliveryThresholdPaise}
            onChange={(e) =>
              setForm((p) => ({ ...p, freeDeliveryThresholdPaise: Number(e.target.value) || 0 }))
            }
            className="mt-1 bg-[#F8FAFC] tabular-nums"
          />
        </div>
        <div>
          <label htmlFor="set-res-min" className="block font-semibold text-[#14243D]">
            Checkout Reservation Window (Minutes)
          </label>
          <Input
            id="set-res-min"
            type="number"
            min={5}
            max={60}
            value={form.reservationMinutes}
            onChange={(e) =>
              setForm((p) => ({ ...p, reservationMinutes: Number(e.target.value) || 15 }))
            }
            className="mt-1 bg-[#F8FAFC] tabular-nums"
          />
        </div>
        <div>
          <label htmlFor="set-fefo-days" className="block font-semibold text-[#14243D]">
            FEFO Min Remaining Shelf Life (Days)
          </label>
          <Input
            id="set-fefo-days"
            type="number"
            min={0}
            max={90}
            value={form.fefoMinShelfLifeDays}
            onChange={(e) =>
              setForm((p) => ({ ...p, fefoMinShelfLifeDays: Number(e.target.value) || 7 }))
            }
            className="mt-1 bg-[#F8FAFC] tabular-nums"
          />
        </div>
        <div>
          <label htmlFor="set-low-stock" className="block font-semibold text-[#14243D]">
            Low Stock Alert Threshold (Units)
          </label>
          <Input
            id="set-low-stock"
            type="number"
            min={1}
            max={500}
            value={form.lowStockThreshold}
            onChange={(e) =>
              setForm((p) => ({ ...p, lowStockThreshold: Number(e.target.value) || 15 }))
            }
            className="mt-1 bg-[#F8FAFC] tabular-nums"
          />
        </div>
        <div>
          <label htmlFor="set-exp-primary" className="block font-semibold text-[#14243D]">
            Primary Near-Expiry Alert (Days)
          </label>
          <Input
            id="set-exp-primary"
            type="number"
            min={7}
            max={90}
            value={form.nearExpiryDaysPrimary}
            onChange={(e) =>
              setForm((p) => ({ ...p, nearExpiryDaysPrimary: Number(e.target.value) || 30 }))
            }
            className="mt-1 bg-[#F8FAFC] tabular-nums"
          />
        </div>
      </div>

      <div className="space-y-2.5 pt-1">
        <label className="flex cursor-pointer items-center gap-2 font-semibold text-[#14243D]">
          <input
            type="checkbox"
            checked={form.allowCustomerPreDispatchCancel}
            onChange={(e) =>
              setForm((p) => ({ ...p, allowCustomerPreDispatchCancel: e.target.checked }))
            }
          />
          Allow Customer Self-Service Cancellation Prior to Dispatch
        </label>
        <label className="flex cursor-pointer items-center gap-2 font-semibold text-[#14243D]">
          <input
            type="checkbox"
            checked={form.codEnabled}
            onChange={(e) => setForm((p) => ({ ...p, codEnabled: e.target.checked }))}
          />
          Enable Cash on Delivery Checkout
        </label>
      </div>

      <div className="flex items-start gap-2 rounded-2xl border border-[#DCE6F2] bg-[#F8FAFC] p-3.5 text-slate-600">
        <Lock className="mt-0.5 h-4 w-4 shrink-0 text-[#2563EB]" />
        <p>
          Mandatory Domain Invariants Locked: Pharmacist prescription verification (`APPROVED` &
          unexpired), negative-stock prevention, and database secrets cannot be disabled or exposed
          through platform settings.
        </p>
      </div>

      <Button
        type="submit"
        disabled={saving}
        data-testid="save-platform-settings-btn"
        className="h-11 gap-2"
      >
        {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
        <span>Save Platform Settings</span>
      </Button>
    </form>
  );
}
