import { notFound } from "next/navigation";
import { CustomerShell } from "@/components/customer/customer-shell";
import { MedicineDetailView } from "@/components/customer/medicine-detail-view";
import { medicineService } from "@/services/medicine.service";

export default async function MedicineDetailPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const medicine = await medicineService.getMedicineBySlug(slug);
  if (!medicine) notFound();

  const relatedAll = await medicineService.listMedicines({ categorySlug: medicine.categorySlug });
  const related = relatedAll.filter((m) => m.id !== medicine.id).slice(0, 4);

  return (
    <CustomerShell
      breadcrumb={medicine.name}
      title={medicine.name}
      subtitle={`${medicine.genericName} · ${medicine.strength}`}
    >
      <MedicineDetailView medicine={medicine} related={related} />
    </CustomerShell>
  );
}
