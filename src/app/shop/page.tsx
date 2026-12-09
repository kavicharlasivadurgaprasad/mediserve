import { Footer } from "@/components/layout/footer";
import { Navbar } from "@/components/layout/navbar";
import { CatalogueShowcase } from "@/components/home/catalogue-showcase";
import { ClinicalSections } from "@/components/home/clinical-sections";
import { HeroSection } from "@/components/home/hero-section";
import { requirePageAuth } from "@/lib/rbac";
import { catalogueServerService } from "@/services/catalogue.server";
import { medicineService } from "@/services/medicine.service";

export const dynamic = "force-dynamic";

export default async function ShopMarketplacePage() {
  const actor = await requirePageAuth("/shop");

  const [categories, medicinesResult] = await Promise.all([
    catalogueServerService.listCategories(),
    catalogueServerService.queryMedicines({ page: 1, pageSize: 50 }),
  ]);
  const faqs = medicineService.getFaqs();
  const demoStories = medicineService.getDemoStories();

  return (
    <div className="flex min-h-screen flex-col bg-[#EEF4F8]">
      <Navbar customerName={actor.name} customerEmail={actor.email} customerRole={actor.role} />
      <main id="main-content" className="flex-1">
        <HeroSection customerName={actor.name} />
        <CatalogueShowcase
          initialCategories={categories}
          initialMedicines={medicinesResult.items}
        />
        <ClinicalSections faqs={faqs} demoStories={demoStories} />
      </main>
      <Footer />
    </div>
  );
}
