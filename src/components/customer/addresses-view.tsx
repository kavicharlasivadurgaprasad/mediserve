"use client";

import * as React from "react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { Check, Edit3, Loader2, MapPin, Phone, Plus, Star, Trash2, X } from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { addressInputSchema } from "@/lib/validators/customer";
import type { CustomerAddress } from "@/types";

interface AddressFormState {
  label: string;
  recipientName: string;
  phone: string;
  line1: string;
  line2: string;
  landmark: string;
  city: string;
  state: string;
  postalCode: string;
  isDefault: boolean;
}

const EMPTY_FORM: AddressFormState = {
  label: "Home",
  recipientName: "",
  phone: "",
  line1: "",
  line2: "",
  landmark: "",
  city: "",
  state: "",
  postalCode: "",
  isDefault: false,
};

const QUICK_LABELS = ["Home", "Work", "Parents", "Clinic"];

function sortAddresses(list: CustomerAddress[]): CustomerAddress[] {
  return [...list].sort((a, b) => {
    if (a.isDefault !== b.isDefault) return a.isDefault ? -1 : 1;
    return b.updatedAt.localeCompare(a.updatedAt);
  });
}

export function AddressesView({
  initialAddresses,
  defaultRecipientName,
}: {
  initialAddresses: CustomerAddress[];
  defaultRecipientName: string;
}) {
  const prefersReduced = useReducedMotion();
  const [addresses, setAddresses] = React.useState<CustomerAddress[]>(() =>
    sortAddresses(initialAddresses)
  );
  const [formOpen, setFormOpen] = React.useState(false);
  const [editingId, setEditingId] = React.useState<string | null>(null);
  const [form, setForm] = React.useState<AddressFormState>({
    ...EMPTY_FORM,
    recipientName: defaultRecipientName,
  });
  const [fieldErrors, setFieldErrors] = React.useState<Record<string, string>>({});
  const [formError, setFormError] = React.useState<string | null>(null);
  const [saving, setSaving] = React.useState(false);
  const [busyId, setBusyId] = React.useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = React.useState<string | null>(null);

  const openCreateForm = () => {
    setEditingId(null);
    setForm({
      ...EMPTY_FORM,
      recipientName: defaultRecipientName,
      isDefault: addresses.length === 0,
    });
    setFieldErrors({});
    setFormError(null);
    setFormOpen(true);
  };

  const openEditForm = (addr: CustomerAddress) => {
    setEditingId(addr.id);
    setForm({
      label: addr.label,
      recipientName: addr.recipientName,
      phone: addr.phone,
      line1: addr.line1,
      line2: addr.line2 ?? "",
      landmark: addr.landmark ?? "",
      city: addr.city,
      state: addr.state,
      postalCode: addr.postalCode,
      isDefault: addr.isDefault,
    });
    setFieldErrors({});
    setFormError(null);
    setFormOpen(true);
  };

  const refreshFromServer = async () => {
    const res = await fetch("/api/addresses", { cache: "no-store" });
    if (res.ok) {
      const payload = (await res.json()) as { addresses: CustomerAddress[] };
      setAddresses(sortAddresses(payload.addresses));
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    setFieldErrors({});

    const parsed = addressInputSchema.safeParse({
      ...form,
      country: "India",
    });

    if (!parsed.success) {
      const flat = parsed.error.flatten().fieldErrors;
      const mapped: Record<string, string> = {};
      for (const [k, msgs] of Object.entries(flat)) {
        if (msgs && msgs[0]) mapped[k] = msgs[0];
      }
      setFieldErrors(mapped);
      return;
    }

    setSaving(true);
    try {
      const url = editingId ? `/api/addresses/${encodeURIComponent(editingId)}` : "/api/addresses";
      const method = editingId ? "PATCH" : "POST";

      const res = await fetch(url, {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(parsed.data),
      });

      const payload = (await res.json()) as {
        address?: CustomerAddress;
        error?: { message?: string; details?: Record<string, string[]> };
      };

      if (!res.ok || !payload.address) {
        setFormError(payload.error?.message ?? "Unable to save delivery address.");
        return;
      }

      await refreshFromServer();
      setFormOpen(false);
      setEditingId(null);
      toast.success(editingId ? "Delivery address updated" : "Delivery address saved");
    } catch {
      setFormError("Network error while saving address.");
    } finally {
      setSaving(false);
    }
  };

  const handleSetDefault = async (addressId: string) => {
    setBusyId(addressId);
    try {
      const res = await fetch(`/api/addresses/${encodeURIComponent(addressId)}/default`, {
        method: "PATCH",
      });
      if (!res.ok) {
        const err = (await res.json()) as { error?: { message?: string } };
        toast.error("Unable to update default address", {
          description: err?.error?.message,
        });
        return;
      }
      await refreshFromServer();
      toast.success("Default delivery address updated");
    } catch {
      toast.error("Network error while updating default address.");
    } finally {
      setBusyId(null);
    }
  };

  const handleDelete = async (addressId: string) => {
    setBusyId(addressId);
    try {
      const res = await fetch(`/api/addresses/${encodeURIComponent(addressId)}`, {
        method: "DELETE",
      });
      if (!res.ok) {
        const err = (await res.json()) as { error?: { message?: string } };
        toast.error("Unable to delete address", {
          description: err?.error?.message,
        });
        return;
      }
      setConfirmDeleteId(null);
      await refreshFromServer();
      toast("Delivery address removed");
    } catch {
      toast.error("Network error while deleting address.");
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-[#DCE6F2] bg-white p-5 shadow-xs">
        <div>
          <h2 className="font-display text-lg font-bold text-[#0F172A]">
            Saved Delivery Addresses ({addresses.length})
          </h2>
          <p className="mt-0.5 text-xs text-slate-500">
            At most one address is marked default for your account at any time.
          </p>
        </div>
        <Button
          type="button"
          onClick={formOpen ? () => setFormOpen(false) : openCreateForm}
          className="h-11 px-5"
        >
          {formOpen ? (
            <>
              <X className="h-4 w-4" />
              <span>Close Form</span>
            </>
          ) : (
            <>
              <Plus className="h-4 w-4" />
              <span>Add Delivery Address</span>
            </>
          )}
        </Button>
      </div>

      {/* Animated Create / Edit Address Form */}
      <AnimatePresence initial={false}>
        {formOpen && (
          <motion.form
            key={editingId ?? "new-address-form"}
            initial={prefersReduced ? false : { opacity: 0, y: -8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={prefersReduced ? undefined : { opacity: 0, y: -8 }}
            transition={{ duration: 0.2 }}
            onSubmit={(e) => void handleSubmit(e)}
            noValidate
            className="rounded-3xl border border-[#7DD3FC] bg-white p-6 shadow-sm sm:p-8"
          >
            <h3 className="font-display text-lg font-bold text-[#0F172A]">
              {editingId ? "Edit Delivery Address" : "New Delivery Address"}
            </h3>

            {formError && (
              <div
                role="alert"
                className="mt-4 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs font-medium text-rose-800"
              >
                {formError}
              </div>
            )}

            <div className="mt-5 space-y-4">
              <div>
                <span className="block text-xs font-semibold text-[#14243D]">Address Label</span>
                <div className="mt-2 flex flex-wrap gap-2">
                  {QUICK_LABELS.map((preset) => (
                    <button
                      key={preset}
                      type="button"
                      onClick={() => setForm((f) => ({ ...f, label: preset }))}
                      className={`min-h-[36px] cursor-pointer rounded-full border px-3.5 text-xs font-semibold transition-colors ${
                        form.label === preset
                          ? "border-[#2563EB] bg-[#DFF4FF] text-[#14243D]"
                          : "border-[#DCE6F2] bg-[#F8FAFC] text-slate-600 hover:border-[#7DD3FC]"
                      }`}
                    >
                      {preset}
                    </button>
                  ))}
                  <Input
                    id="addr-label"
                    aria-label="Custom address label"
                    value={form.label}
                    onChange={(e) => setForm((f) => ({ ...f, label: e.target.value }))}
                    placeholder="Custom label"
                    className="h-9 w-40 text-xs"
                  />
                </div>
                {fieldErrors.label && (
                  <p className="mt-1 text-xs font-medium text-rose-600">{fieldErrors.label}</p>
                )}
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <label
                    htmlFor="addr-recipient"
                    className="block text-xs font-semibold text-[#14243D]"
                  >
                    Recipient Name
                  </label>
                  <Input
                    id="addr-recipient"
                    value={form.recipientName}
                    onChange={(e) => setForm((f) => ({ ...f, recipientName: e.target.value }))}
                    placeholder="Full name"
                    className="mt-1.5 h-11"
                  />
                  {fieldErrors.recipientName && (
                    <p className="mt-1 text-xs font-medium text-rose-600">
                      {fieldErrors.recipientName}
                    </p>
                  )}
                </div>

                <div>
                  <label
                    htmlFor="addr-phone"
                    className="block text-xs font-semibold text-[#14243D]"
                  >
                    Contact Mobile Number
                  </label>
                  <Input
                    id="addr-phone"
                    type="tel"
                    value={form.phone}
                    onChange={(e) => setForm((f) => ({ ...f, phone: e.target.value }))}
                    placeholder="+91 9876543210"
                    className="mt-1.5 h-11"
                  />
                  {fieldErrors.phone && (
                    <p className="mt-1 text-xs font-medium text-rose-600">{fieldErrors.phone}</p>
                  )}
                </div>
              </div>

              <div>
                <label htmlFor="addr-line1" className="block text-xs font-semibold text-[#14243D]">
                  Address Line 1
                </label>
                <Input
                  id="addr-line1"
                  value={form.line1}
                  onChange={(e) => setForm((f) => ({ ...f, line1: e.target.value }))}
                  placeholder="House / Flat No., Building, Street"
                  className="mt-1.5 h-11"
                />
                {fieldErrors.line1 && (
                  <p className="mt-1 text-xs font-medium text-rose-600">{fieldErrors.line1}</p>
                )}
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <label
                    htmlFor="addr-line2"
                    className="block text-xs font-semibold text-[#14243D]"
                  >
                    Address Line 2 (Optional)
                  </label>
                  <Input
                    id="addr-line2"
                    value={form.line2}
                    onChange={(e) => setForm((f) => ({ ...f, line2: e.target.value }))}
                    placeholder="Locality, Sector, Floor"
                    className="mt-1.5 h-11"
                  />
                  {fieldErrors.line2 && (
                    <p className="mt-1 text-xs font-medium text-rose-600">{fieldErrors.line2}</p>
                  )}
                </div>

                <div>
                  <label
                    htmlFor="addr-landmark"
                    className="block text-xs font-semibold text-[#14243D]"
                  >
                    Landmark (Optional)
                  </label>
                  <Input
                    id="addr-landmark"
                    value={form.landmark}
                    onChange={(e) => setForm((f) => ({ ...f, landmark: e.target.value }))}
                    placeholder="Near Metro Station / Clinic"
                    className="mt-1.5 h-11"
                  />
                  {fieldErrors.landmark && (
                    <p className="mt-1 text-xs font-medium text-rose-600">{fieldErrors.landmark}</p>
                  )}
                </div>
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-4">
                <div>
                  <label htmlFor="addr-city" className="block text-xs font-semibold text-[#14243D]">
                    City
                  </label>
                  <Input
                    id="addr-city"
                    value={form.city}
                    onChange={(e) => setForm((f) => ({ ...f, city: e.target.value }))}
                    placeholder="Hyderabad"
                    className="mt-1.5 h-11"
                  />
                  {fieldErrors.city && (
                    <p className="mt-1 text-xs font-medium text-rose-600">{fieldErrors.city}</p>
                  )}
                </div>

                <div>
                  <label
                    htmlFor="addr-state"
                    className="block text-xs font-semibold text-[#14243D]"
                  >
                    State
                  </label>
                  <Input
                    id="addr-state"
                    value={form.state}
                    onChange={(e) => setForm((f) => ({ ...f, state: e.target.value }))}
                    placeholder="Telangana"
                    className="mt-1.5 h-11"
                  />
                  {fieldErrors.state && (
                    <p className="mt-1 text-xs font-medium text-rose-600">{fieldErrors.state}</p>
                  )}
                </div>

                <div>
                  <label htmlFor="addr-pin" className="block text-xs font-semibold text-[#14243D]">
                    PIN Code
                  </label>
                  <Input
                    id="addr-pin"
                    inputMode="numeric"
                    maxLength={6}
                    value={form.postalCode}
                    onChange={(e) => setForm((f) => ({ ...f, postalCode: e.target.value }))}
                    placeholder="500032"
                    className="mt-1.5 h-11 font-mono"
                  />
                  {fieldErrors.postalCode && (
                    <p className="mt-1 text-xs font-medium text-rose-600">
                      {fieldErrors.postalCode}
                    </p>
                  )}
                </div>

                <div>
                  <label
                    htmlFor="addr-country"
                    className="block text-xs font-semibold text-[#14243D]"
                  >
                    Country
                  </label>
                  <Input
                    id="addr-country"
                    value="India"
                    readOnly
                    className="mt-1.5 h-11 bg-[#F8FAFC] text-slate-600"
                  />
                </div>
              </div>

              <label className="flex cursor-pointer items-center gap-2.5 pt-1 text-xs font-semibold text-[#14243D]">
                <input
                  type="checkbox"
                  checked={form.isDefault}
                  onChange={(e) => setForm((f) => ({ ...f, isDefault: e.target.checked }))}
                  className="h-4 w-4 rounded border-slate-300 text-[#2563EB] focus:ring-[#2563EB]"
                />
                <span>Set as default delivery address</span>
              </label>
            </div>

            <div className="mt-6 flex flex-wrap gap-3">
              <Button type="submit" disabled={saving} className="h-11 px-6">
                {saving ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    <span>Saving...</span>
                  </>
                ) : (
                  <>
                    <Check className="h-4 w-4" />
                    <span>{editingId ? "Update Address" : "Save Address"}</span>
                  </>
                )}
              </Button>
              <Button
                type="button"
                variant="outline"
                onClick={() => {
                  setFormOpen(false);
                  setEditingId(null);
                }}
                className="h-11 px-5"
              >
                Cancel
              </Button>
            </div>
          </motion.form>
        )}
      </AnimatePresence>

      {/* Address List or Empty State */}
      {addresses.length === 0 ? (
        <div className="flex flex-col items-center justify-center rounded-3xl border border-dashed border-[#DCE6F2] bg-white px-6 py-16 text-center">
          <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-[#DFF4FF] text-[#2563EB]">
            <MapPin className="h-7 w-7" />
          </div>
          <h3 className="font-display mt-4 text-lg font-bold text-[#0F172A]">
            No delivery addresses saved yet
          </h3>
          <p className="mt-1.5 max-w-md text-sm text-slate-500">
            Add your home or clinic address with a valid 6-digit Indian PIN code for doorstep
            delivery.
          </p>
          <Button type="button" onClick={openCreateForm} className="mt-5 h-11 px-6">
            <Plus className="h-4 w-4" />
            Add First Address
          </Button>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          <AnimatePresence initial={false}>
            {addresses.map((addr) => {
              const busy = busyId === addr.id;
              return (
                <motion.article
                  key={addr.id}
                  layout={!prefersReduced}
                  initial={prefersReduced ? false : { opacity: 0, y: 8 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={prefersReduced ? undefined : { opacity: 0, scale: 0.96 }}
                  transition={{ duration: 0.18 }}
                  className={`flex flex-col justify-between rounded-2xl border p-5 shadow-xs transition-colors ${
                    addr.isDefault
                      ? "border-[#2563EB] bg-white ring-1 ring-[#2563EB]/20"
                      : "border-[#DCE6F2] bg-white"
                  }`}
                >
                  <div>
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <Badge variant="sapphire">{addr.label}</Badge>
                        {addr.isDefault && (
                          <Badge variant="otc" className="gap-1">
                            <Star className="h-3 w-3 fill-current" />
                            Default Address
                          </Badge>
                        )}
                      </div>
                    </div>

                    <h3 className="font-display mt-3 text-base font-bold text-[#0F172A]">
                      {addr.recipientName}
                    </h3>
                    <p className="mt-1 text-xs leading-relaxed text-slate-600">
                      {addr.line1}
                      {addr.line2 ? `, ${addr.line2}` : ""}
                      {addr.landmark ? ` (Near ${addr.landmark})` : ""}
                    </p>
                    <p className="mt-0.5 text-xs font-medium text-slate-700">
                      {addr.city}, {addr.state} –{" "}
                      <span className="font-mono">{addr.postalCode}</span>, {addr.country}
                    </p>
                    <p className="mt-2 inline-flex items-center gap-1.5 text-xs font-medium text-[#14243D] tabular-nums">
                      <Phone className="h-3.5 w-3.5 text-[#2563EB]" />
                      {addr.phone}
                    </p>
                  </div>

                  <div className="mt-5 flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-4">
                    <div className="flex flex-wrap items-center gap-2">
                      {!addr.isDefault && (
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          disabled={busy}
                          onClick={() => void handleSetDefault(addr.id)}
                          className="h-9 text-xs"
                        >
                          Set as Default
                        </Button>
                      )}
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        disabled={busy}
                        onClick={() => openEditForm(addr)}
                        className="h-9 text-xs"
                      >
                        <Edit3 className="h-3.5 w-3.5" />
                        <span>Edit</span>
                      </Button>
                    </div>

                    {confirmDeleteId === addr.id ? (
                      <div className="flex items-center gap-1.5">
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          disabled={busy}
                          onClick={() => void handleDelete(addr.id)}
                          className="h-9 border-rose-200 bg-rose-50 text-xs text-rose-700 hover:bg-rose-100"
                        >
                          Confirm Delete
                        </Button>
                        <Button
                          type="button"
                          size="sm"
                          variant="ghost"
                          onClick={() => setConfirmDeleteId(null)}
                          className="h-9 text-xs"
                        >
                          Cancel
                        </Button>
                      </div>
                    ) : (
                      <Button
                        type="button"
                        size="sm"
                        variant="ghost"
                        disabled={busy}
                        aria-label={`Delete ${addr.label} address`}
                        onClick={() => setConfirmDeleteId(addr.id)}
                        className="h-9 text-xs text-slate-500 hover:bg-rose-50 hover:text-rose-600"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                        <span>Delete</span>
                      </Button>
                    )}
                  </div>
                </motion.article>
              );
            })}
          </AnimatePresence>
        </div>
      )}
    </div>
  );
}
