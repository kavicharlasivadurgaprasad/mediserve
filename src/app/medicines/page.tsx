import { CustomerShell } from "@/components/customer/customer-shell";
import { MedicinesExplorer } from "@/components/customer/medicines-explorer";
import { getOptionalActor } from "@/lib/rbac";
import { medicineQuerySchema } from "@/lib/validators/catalogue";
import { catalogueServerService } from "@/services/catalogue.server";

export const dynamic = "force-dynamic";

export default async function MedicinesPage({
  searchParams,
}: {
  searchParams: Promise<{
    category?: string;
    q?: string;
    rx?: string;
    sort?: string;
    inStockOnly?: string;
    page?: string;
  }>;
}) {
  const resolved = await searchParams;
  const parsedQuery = medicineQuerySchema.safeParse({
    category: resolved.category,
    search: resolved.q,
    rx: resolved.rx,
    sort: resolved.sort,
    inStockOnly: resolved.inStockOnly,
    page: resolved.page,
    pageSize: 12,
  });

  const safeFilter = parsedQuery.success
    ? parsedQuery.data
    : {
        rx: "all" as const,
        collection: "all" as const,
        inStockOnly: false,
        sort: "relevance" as const,
        page: 1,
        pageSize: 12,
      };

  const [actor, categories, initialResponse] = await Promise.all([
    getOptionalActor(),
    catalogueServerService.listCategories(),
    catalogueServerService.queryMedicines(safeFilter),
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
        initialResponse={initialResponse}
        initialCategory={safeFilter.category ?? "all"}
        initialQuery={safeFilter.search ?? ""}
        initialRx={safeFilter.rx}
        initialSort={safeFilter.sort}
        initialInStockOnly={safeFilter.inStockOnly}
      />
    </CustomerShell>
  );
}
