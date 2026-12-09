import { notFound } from "next/navigation";
import { CustomerShell } from "@/components/customer/customer-shell";
import { MedicineDetailView } from "@/components/customer/medicine-detail-view";
import { getOptionalActor } from "@/lib/rbac";
import { catalogueServerService } from "@/services/catalogue.server";

export const dynamic = "force-dynamic";

export default async function MedicineDetailPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const [actor, medicine] = await Promise.all([
    getOptionalActor(),
    catalogueServerService.getMedicineBySlug(slug),
  ]);
  if (!medicine) notFound();

  const related = await catalogueServerService.getRelatedMedicines(medicine, 4);

  return (
    <CustomerShell
      breadcrumb={medicine.name}
      title={medicine.name}
      subtitle={`${medicine.genericName} · ${medicine.strength}`}
      customerName={actor?.name ?? null}
      customerEmail={actor?.email ?? null}
      customerRole={actor?.role ?? null}
    >
      <MedicineDetailView medicine={medicine} related={related} />
    </CustomerShell>
  );
}
