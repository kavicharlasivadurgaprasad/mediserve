import { CustomerShell } from "@/components/customer/customer-shell";
import { MedicinesExplorer } from "@/components/customer/medicines-explorer";
import { getOptionalActor } from "@/lib/rbac";
import { medicineService } from "@/services/medicine.service";

export const dynamic = "force-dynamic";

export default async function MedicinesPage({
  searchParams,
}: {
  searchParams: Promise<{ category?: string; q?: string }>;
}) {
  const resolved = await searchParams;
  const [actor, categories, medicines] = await Promise.all([
    getOptionalActor(),
    medicineService.listCategories(),
    medicineService.listMedicines({
      categorySlug: resolved.category,
      search: resolved.q,
    }),
  ]);

  return (
    <CustomerShell
      breadcrumb="Medicines"
      title="Medicine & Wellness Catalogue"
      subtitle="Search everyday care essentials and prescription medicines with transparent pack strength and expiry dates."
      customerName={actor?.name ?? null}
      customerEmail={actor?.email ?? null}
      customerRole={actor?.role ?? null}
    >
      <MedicinesExplorer
        categories={categories}
        initialMedicines={medicines}
        initialCategory={resolved.category ?? "all"}
        initialQuery={resolved.q ?? ""}
      />
    </CustomerShell>
  );
}
