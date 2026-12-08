import { CustomerShell } from "@/components/customer/customer-shell";
import { MedicinesExplorer } from "@/components/customer/medicines-explorer";
import { medicineService } from "@/services/medicine.service";

export default async function MedicinesPage({
  searchParams,
}: {
  searchParams: Promise<{ category?: string; q?: string }>;
}) {
  const resolved = await searchParams;
  const [categories, medicines] = await Promise.all([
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
