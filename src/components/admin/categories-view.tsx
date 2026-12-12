"use client";

import * as React from "react";
import { FolderTree, Loader2, Plus } from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import type { AdminCategoryRow } from "@/types/admin";

export function CategoriesAdminView({
  initialCategories,
}: {
  initialCategories: AdminCategoryRow[];
}) {
  const [categories, setCategories] = React.useState<AdminCategoryRow[]>(initialCategories);
  const [editingId, setEditingId] = React.useState<string | null>(null);
  const [name, setName] = React.useState("");
  const [slug, setSlug] = React.useState("");
  const [description, setDescription] = React.useState("");
  const [iconName, setIconName] = React.useState("activity");
  const [sortOrder, setSortOrder] = React.useState(10);
  const [isActive, setIsActive] = React.useState(true);
  const [saving, setSaving] = React.useState(false);

  const reload = async () => {
    const res = await fetch("/api/admin/categories", { cache: "no-store" });
    if (res.ok) {
      const json = (await res.json()) as { categories: AdminCategoryRow[] };
      setCategories(json.categories);
    }
  };

  const reset = () => {
    setEditingId(null);
    setName("");
    setSlug("");
    setDescription("");
    setIconName("activity");
    setSortOrder(10);
    setIsActive(true);
  };

  const saveCategory = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const res = await fetch(
        editingId ? `/api/admin/categories/${editingId}` : "/api/admin/categories",
        {
          method: editingId ? "PATCH" : "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            name: name.trim(),
            slug: slug.trim(),
            description: description.trim() || null,
            iconName: iconName.trim() || "activity",
            sortOrder: Number(sortOrder) || 0,
            isActive,
          }),
        }
      );
      const json = (await res.json()) as { error?: { message?: string } };
      if (!res.ok) {
        toast.error(json.error?.message ?? "Unable to save category");
        return;
      }
      toast.success(editingId ? "Category updated" : "Category created");
      reset();
      await reload();
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
      <section className="space-y-4 rounded-3xl border border-[#DCE6F2] bg-white p-6 shadow-xs lg:col-span-4">
        <div className="flex items-center justify-between border-b border-slate-100 pb-3">
          <h2 className="font-display flex items-center gap-2 text-base font-bold text-[#0F172A]">
            <FolderTree className="h-4 w-4 text-[#2563EB]" />
            {editingId ? "Edit Category" : "New Category"}
          </h2>
          {editingId && (
            <button type="button" onClick={reset} className="text-xs font-semibold text-[#2563EB]">
              + New
            </button>
          )}
        </div>

        <form onSubmit={saveCategory} className="space-y-3 text-xs">
          <div>
            <label htmlFor="cat-name" className="block font-semibold text-[#14243D]">
              Name
            </label>
            <Input
              id="cat-name"
              value={name}
              onChange={(e) => setName(e.target.value)}
              required
              className="mt-1 bg-[#F8FAFC]"
            />
          </div>
          <div>
            <label htmlFor="cat-slug" className="block font-semibold text-[#14243D]">
              Slug
            </label>
            <Input
              id="cat-slug"
              value={slug}
              onChange={(e) => setSlug(e.target.value.toLowerCase())}
              required
              className="mt-1 bg-[#F8FAFC]"
            />
          </div>
          <div>
            <label htmlFor="cat-desc" className="block font-semibold text-[#14243D]">
              Description
            </label>
            <Input
              id="cat-desc"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              className="mt-1 bg-[#F8FAFC]"
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="cat-icon" className="block font-semibold text-[#14243D]">
                Illustration Key
              </label>
              <Input
                id="cat-icon"
                value={iconName}
                onChange={(e) => setIconName(e.target.value)}
                className="mt-1 bg-[#F8FAFC]"
              />
            </div>
            <div>
              <label htmlFor="cat-order" className="block font-semibold text-[#14243D]">
                Sort Order
              </label>
              <Input
                id="cat-order"
                type="number"
                min={0}
                value={sortOrder}
                onChange={(e) => setSortOrder(Number(e.target.value) || 0)}
                className="mt-1 bg-[#F8FAFC] tabular-nums"
              />
            </div>
          </div>
          <label className="flex cursor-pointer items-center gap-2 font-semibold text-[#14243D]">
            <input
              type="checkbox"
              checked={isActive}
              onChange={(e) => setIsActive(e.target.checked)}
            />
            Active in Customer Marketplace
          </label>
          <Button type="submit" disabled={saving} className="h-11 w-full gap-2">
            {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Plus className="h-4 w-4" />}
            <span>{editingId ? "Save Category Changes" : "Create Category"}</span>
          </Button>
        </form>
      </section>

      <section className="space-y-3 rounded-3xl border border-[#DCE6F2] bg-white p-6 shadow-xs lg:col-span-8">
        <h2 className="font-display text-base font-bold text-[#0F172A]">
          Healthcare Categories ({categories.length})
        </h2>
        <div className="space-y-2.5">
          {categories.map((c) => (
            <div
              key={c.id}
              data-testid={`admin-cat-${c.slug}`}
              className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#DCE6F2] bg-[#F8FAFC] p-4 text-xs"
            >
              <div>
                <div className="flex items-center gap-2">
                  <span className="font-bold text-[#0F172A]">{c.name}</span>
                  <Badge variant={c.isActive ? "emerald" : "danger"}>
                    {c.isActive ? "Active" : "Inactive"}
                  </Badge>
                  <Badge variant="sapphire" className="tabular-nums">
                    {c.medicineCount} medicine(s)
                  </Badge>
                </div>
                <p className="mt-0.5 text-slate-500">
                  Slug: {c.slug} · Order #{c.sortOrder} · {c.description ?? "—"}
                </p>
              </div>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => {
                  setEditingId(c.id);
                  setName(c.name);
                  setSlug(c.slug);
                  setDescription(c.description ?? "");
                  setIconName(c.iconName ?? "activity");
                  setSortOrder(c.sortOrder);
                  setIsActive(c.isActive);
                }}
              >
                Edit
              </Button>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
