import { notFound } from "next/navigation";
import { CustomerShell } from "@/components/customer/customer-shell";
import { MedicineDetailView } from "@/components/customer/medicine-detail-view";
import { getOptionalActor } from "@/lib/rbac";
import { medicineService } from "@/services/medicine.service";

export const dynamic = "force-dynamic";

export default async function MedicineDetailPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const [actor, medicine] = await Promise.all([
    getOptionalActor(),
    medicineService.getMedicineBySlug(slug),
  ]);
  if (!medicine) notFound();

  const relatedAll = await medicineService.listMedicines({ categorySlug: medicine.categorySlug });
  const related = relatedAll.filter((m) => m.id !== medicine.id).slice(0, 4);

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
