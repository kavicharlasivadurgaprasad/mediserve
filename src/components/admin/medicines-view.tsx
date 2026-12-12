"use client";

import * as React from "react";
import Image from "next/image";
import { MedicineForm } from "@prisma/client";
import { CheckCircle2, Edit3, Loader2, Pill, Plus, RefreshCw, Upload } from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { formatPaiseToINR } from "@/lib/utils";
import type { AdminCategoryRow, AdminMedicineRow } from "@/types/admin";

const MEDICINE_FORMS: MedicineForm[] = [
  MedicineForm.TABLET,
  MedicineForm.CAPSULE,
  MedicineForm.SYRUP,
  MedicineForm.OINTMENT,
  MedicineForm.DROPS,
  MedicineForm.INHALER,
  MedicineForm.DEVICE,
  MedicineForm.SUPPLEMENT,
  MedicineForm.INJECTION,
];

export function MedicinesAdminView({
  initialMedicines,
  categories,
}: {
  initialMedicines: AdminMedicineRow[];
  categories: AdminCategoryRow[];
}) {
  const [medicines, setMedicines] = React.useState<AdminMedicineRow[]>(initialMedicines);
  const [search, setSearch] = React.useState("");
  const [editingId, setEditingId] = React.useState<string | null>(null);
  const [saving, setSaving] = React.useState(false);
  const [uploadingImage, setUploadingImage] = React.useState(false);

  const [form, setForm] = React.useState({
    name: "",
    slug: "",
    genericName: "",
    manufacturer: "MediServe Labs",
    categoryId: categories[0]?.id ?? "",
    form: MedicineForm.TABLET as MedicineForm,
    strength: "500 mg",
    packSize: "Strip of 10",
    pricePaise: 19900,
    mrpPaise: 24900,
    requiresPrescription: false,
    description: "",
    storageInstructions: "Store in a cool, dry place below 25°C.",
    imageUrl: "/images/medicines/calciwell-d3-60k-softgels.webp",
    imageAltText: "",
    isActive: true,
    auditReason: "",
  });

  const reload = async (q?: string) => {
    const sp = new URLSearchParams();
    if ((q ?? search).trim()) sp.set("search", (q ?? search).trim());
    const res = await fetch(`/api/admin/medicines?${sp.toString()}`, { cache: "no-store" });
    if (res.ok) {
      const json = (await res.json()) as { medicines: AdminMedicineRow[] };
      setMedicines(json.medicines);
    }
  };

  const resetForm = () => {
    setEditingId(null);
    setForm({
      name: "",
      slug: "",
      genericName: "",
      manufacturer: "MediServe Labs",
      categoryId: categories[0]?.id ?? "",
      form: MedicineForm.TABLET,
      strength: "500 mg",
      packSize: "Strip of 10",
      pricePaise: 19900,
      mrpPaise: 24900,
      requiresPrescription: false,
      description: "",
      storageInstructions: "Store in a cool, dry place below 25°C.",
      imageUrl: "/images/medicines/calciwell-d3-60k-softgels.webp",
      imageAltText: "",
      isActive: true,
      auditReason: "",
    });
  };

  const startEdit = (m: AdminMedicineRow) => {
    setEditingId(m.id);
    setForm({
      name: m.name,
      slug: m.slug,
      genericName: m.genericName,
      manufacturer: m.manufacturer,
      categoryId: m.categoryId,
      form: m.form,
      strength: m.strength,
      packSize: m.packSize,
      pricePaise: m.pricePaise,
      mrpPaise: m.mrpPaise,
      requiresPrescription: m.requiresPrescription,
      description: m.description,
      storageInstructions: m.storageInstructions,
      imageUrl: m.imageUrl,
      imageAltText: `${m.name} product packaging`,
      isActive: m.isActive,
      auditReason: "",
    });
  };

  const handleImageUpload = async (file: File) => {
    setUploadingImage(true);
    try {
      const fd = new FormData();
      fd.set("file", file);
      fd.set("medicineSlug", form.slug || form.name || "medicine");
      const res = await fetch("/api/admin/product-assets", { method: "POST", body: fd });
      const json = (await res.json()) as { imageUrl?: string; error?: { message?: string } };
      if (!res.ok || !json.imageUrl) {
        toast.error(json.error?.message ?? "Product image upload failed");
        return;
      }
      setForm((prev) => ({ ...prev, imageUrl: json.imageUrl! }));
      toast.success("Product image uploaded to isolated MinIO product bucket");
    } finally {
      setUploadingImage(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const endpoint = editingId ? `/api/admin/medicines/${editingId}` : "/api/admin/medicines";
      const method = editingId ? "PATCH" : "POST";
      const payload = editingId
        ? {
            name: form.name,
            genericName: form.genericName,
            manufacturer: form.manufacturer,
            categoryId: form.categoryId,
            form: form.form,
            strength: form.strength,
            packSize: form.packSize,
            pricePaise: Number(form.pricePaise),
            mrpPaise: Number(form.mrpPaise),
            requiresPrescription: form.requiresPrescription,
            description: form.description,
            storageInstructions: form.storageInstructions,
            imageUrl: form.imageUrl,
            imageAltText: form.imageAltText || `${form.name} packaging`,
            isActive: form.isActive,
            auditReason: form.auditReason.trim() || "Catalogue record updated by admin",
          }
        : {
            ...form,
            pricePaise: Number(form.pricePaise),
            mrpPaise: Number(form.mrpPaise),
            imageAltText: form.imageAltText || `${form.name} packaging`,
          };

      const res = await fetch(endpoint, {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const json = (await res.json()) as { error?: { message?: string } };
      if (!res.ok) {
        toast.error(json.error?.message ?? "Failed to save medicine record");
        return;
      }
      toast.success(
        editingId ? "Medicine updated (historical orders preserved)" : "Medicine created"
      );
      resetForm();
      await reload();
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="grid grid-cols-1 gap-6 xl:grid-cols-12">
      {/* Create / Edit Medicine Form */}
      <section className="space-y-4 rounded-3xl border border-[#DCE6F2] bg-white p-6 shadow-xs xl:col-span-5">
        <div className="flex items-center justify-between border-b border-slate-100 pb-3">
          <h2 className="font-display flex items-center gap-2 text-base font-bold text-[#0F172A]">
            <Pill className="h-4 w-4 text-[#2563EB]" />
            {editingId ? "Edit Medicine Record" : "Add Catalogue Medicine"}
          </h2>
          {editingId && (
            <button
              type="button"
              onClick={resetForm}
              className="text-xs font-semibold text-[#2563EB]"
            >
              + Create New
            </button>
          )}
        </div>

        <form onSubmit={handleSubmit} className="space-y-3 text-xs">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label htmlFor="med-name" className="block font-semibold text-[#14243D]">
                Medicine Name
              </label>
              <Input
                id="med-name"
                value={form.name}
                onChange={(e) => setForm((p) => ({ ...p, name: e.target.value }))}
                required
                className="mt-1 bg-[#F8FAFC]"
              />
            </div>
            <div>
              <label htmlFor="med-slug" className="block font-semibold text-[#14243D]">
                Unique Slug
              </label>
              <Input
                id="med-slug"
                value={form.slug}
                disabled={Boolean(editingId)}
                onChange={(e) => setForm((p) => ({ ...p, slug: e.target.value.toLowerCase() }))}
                placeholder="e.g., dermasooth-cream-30"
                required
                className="mt-1 bg-[#F8FAFC]"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label htmlFor="med-generic" className="block font-semibold text-[#14243D]">
                Generic Composition
              </label>
              <Input
                id="med-generic"
                value={form.genericName}
                onChange={(e) => setForm((p) => ({ ...p, genericName: e.target.value }))}
                required
                className="mt-1 bg-[#F8FAFC]"
              />
            </div>
            <div>
              <label htmlFor="med-manufacturer" className="block font-semibold text-[#14243D]">
                Manufacturer
              </label>
              <Input
                id="med-manufacturer"
                value={form.manufacturer}
                onChange={(e) => setForm((p) => ({ ...p, manufacturer: e.target.value }))}
                required
                className="mt-1 bg-[#F8FAFC]"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label htmlFor="med-cat" className="block font-semibold text-[#14243D]">
                Category
              </label>
              <select
                id="med-cat"
                value={form.categoryId}
                onChange={(e) => setForm((p) => ({ ...p, categoryId: e.target.value }))}
                className="mt-1 h-10 w-full rounded-xl border border-[#DCE6F2] bg-[#F8FAFC] px-3 font-medium"
              >
                {categories.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor="med-form" className="block font-semibold text-[#14243D]">
                Dosage Form
              </label>
              <select
                id="med-form"
                value={form.form}
                onChange={(e) => setForm((p) => ({ ...p, form: e.target.value as MedicineForm }))}
                className="mt-1 h-10 w-full rounded-xl border border-[#DCE6F2] bg-[#F8FAFC] px-3 font-medium"
              >
                {MEDICINE_FORMS.map((f) => (
                  <option key={f} value={f}>
                    {f}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <div>
              <label htmlFor="med-strength" className="block font-semibold text-[#14243D]">
                Strength
              </label>
              <Input
                id="med-strength"
                value={form.strength}
                onChange={(e) => setForm((p) => ({ ...p, strength: e.target.value }))}
                required
                className="mt-1 bg-[#F8FAFC]"
              />
            </div>
            <div>
              <label htmlFor="med-pack" className="block font-semibold text-[#14243D]">
                Pack Size
              </label>
              <Input
                id="med-pack"
                value={form.packSize}
                onChange={(e) => setForm((p) => ({ ...p, packSize: e.target.value }))}
                required
                className="mt-1 bg-[#F8FAFC]"
              />
            </div>
            <div>
              <label htmlFor="med-price" className="block font-semibold text-[#14243D]">
                Price (Paise)
              </label>
              <Input
                id="med-price"
                type="number"
                min={100}
                value={form.pricePaise}
                onChange={(e) =>
                  setForm((p) => ({ ...p, pricePaise: Number(e.target.value) || 0 }))
                }
                required
                className="mt-1 bg-[#F8FAFC] tabular-nums"
              />
            </div>
            <div>
              <label htmlFor="med-mrp" className="block font-semibold text-[#14243D]">
                MRP (Paise)
              </label>
              <Input
                id="med-mrp"
                type="number"
                min={100}
                value={form.mrpPaise}
                onChange={(e) => setForm((p) => ({ ...p, mrpPaise: Number(e.target.value) || 0 }))}
                required
                className="mt-1 bg-[#F8FAFC] tabular-nums"
              />
            </div>
          </div>

          <div>
            <label htmlFor="med-desc" className="block font-semibold text-[#14243D]">
              Description
            </label>
            <Input
              id="med-desc"
              value={form.description}
              onChange={(e) => setForm((p) => ({ ...p, description: e.target.value }))}
              required
              className="mt-1 bg-[#F8FAFC]"
            />
          </div>

          {/* Product Image Upload (Isolated Product Bucket) */}
          <div className="space-y-2 rounded-2xl border border-[#DCE6F2] bg-[#F8FAFC] p-3">
            <div className="flex items-center justify-between gap-2">
              <span className="font-semibold text-[#14243D]">Product Packaging Image</span>
              <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-[#2563EB]/30 bg-white px-2.5 py-1.5 font-semibold text-[#2563EB] hover:bg-sky-50">
                {uploadingImage ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Upload className="h-3.5 w-3.5" />
                )}
                <span>Upload WebP/PNG/JPG</span>
                <input
                  type="file"
                  accept="image/webp,image/png,image/jpeg"
                  className="hidden"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) void handleImageUpload(f);
                  }}
                />
              </label>
            </div>
            <Input
              aria-label="Product image URL"
              value={form.imageUrl}
              onChange={(e) => setForm((p) => ({ ...p, imageUrl: e.target.value }))}
              className="bg-white text-[11px]"
            />
            <Input
              aria-label="Product image alt text"
              value={form.imageAltText}
              onChange={(e) => setForm((p) => ({ ...p, imageAltText: e.target.value }))}
              placeholder="Descriptive alt text..."
              className="bg-white text-[11px]"
            />
          </div>

          <div className="flex flex-wrap gap-4 pt-1">
            <label className="flex cursor-pointer items-center gap-2 font-semibold text-[#14243D]">
              <input
                type="checkbox"
                checked={form.requiresPrescription}
                onChange={(e) => setForm((p) => ({ ...p, requiresPrescription: e.target.checked }))}
              />
              Requires Pharmacist Prescription (Rx)
            </label>
            <label className="flex cursor-pointer items-center gap-2 font-semibold text-[#14243D]">
              <input
                type="checkbox"
                checked={form.isActive}
                onChange={(e) => setForm((p) => ({ ...p, isActive: e.target.checked }))}
              />
              Active in Customer Catalogue
            </label>
          </div>

          <Button
            type="submit"
            disabled={saving}
            data-testid="admin-save-medicine-btn"
            className="h-11 w-full gap-2"
          >
            {saving ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : editingId ? (
              <CheckCircle2 className="h-4 w-4" />
            ) : (
              <Plus className="h-4 w-4" />
            )}
            <span>{editingId ? "Update Medicine Record" : "Create Medicine Record"}</span>
          </Button>
        </form>
      </section>

      {/* Catalogue Table */}
      <section className="space-y-4 rounded-3xl border border-[#DCE6F2] bg-white p-6 shadow-xs xl:col-span-7">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-display text-base font-bold text-[#0F172A]">
            Medicine Catalogue ({medicines.length})
          </h2>
          <div className="flex items-center gap-2">
            <Input
              aria-label="Search admin medicines"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") void reload(search);
              }}
              placeholder="Search medicines..."
              className="h-9 w-48 bg-[#F8FAFC] text-xs"
            />
            <Button type="button" variant="outline" size="sm" onClick={() => void reload()}>
              <RefreshCw className="h-3.5 w-3.5" />
            </Button>
          </div>
        </div>

        <div className="space-y-2.5">
          {medicines.map((m) => (
            <div
              key={m.id}
              data-testid={`admin-medicine-row-${m.slug}`}
              className="flex flex-col justify-between gap-3 rounded-2xl border border-[#DCE6F2] bg-[#F8FAFC] p-3.5 sm:flex-row sm:items-center"
            >
              <div className="flex items-center gap-3">
                <div className="relative h-12 w-12 shrink-0 overflow-hidden rounded-xl border border-white bg-white">
                  <Image src={m.imageUrl} alt={m.name} fill sizes="48px" className="object-cover" />
                </div>
                <div>
                  <div className="flex flex-wrap items-center gap-1.5">
                    <p className="text-xs font-bold text-[#0F172A]">{m.name}</p>
                    <Badge variant={m.requiresPrescription ? "rx" : "neutral"}>
                      {m.requiresPrescription ? "Rx" : "OTC"}
                    </Badge>
                    <Badge variant={m.isActive ? "emerald" : "danger"}>
                      {m.isActive ? "Active" : "Inactive"}
                    </Badge>
                  </div>
                  <p className="mt-0.5 text-[11px] text-slate-500">
                    {m.categoryName} · {m.packSize} · Price:{" "}
                    <strong className="text-[#0F172A] tabular-nums">
                      {formatPaiseToINR(m.pricePaise)}
                    </strong>{" "}
                    · Sellable: <strong className="tabular-nums">{m.availableUnits}</strong>
                  </p>
                </div>
              </div>

              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => startEdit(m)}
                data-testid={`edit-medicine-${m.slug}`}
              >
                <Edit3 className="h-3.5 w-3.5" />
                <span>Edit</span>
              </Button>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
