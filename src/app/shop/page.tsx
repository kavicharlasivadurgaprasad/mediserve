import { Footer } from "@/components/layout/footer";
import { Navbar } from "@/components/layout/navbar";
import { CatalogueShowcase } from "@/components/home/catalogue-showcase";
import { ClinicalSections } from "@/components/home/clinical-sections";
import { HeroSection } from "@/components/home/hero-section";
import { medicineService } from "@/services/medicine.service";

export default async function ShopMarketplacePage() {
  const [categories, medicines] = await Promise.all([
    medicineService.listCategories(),
    medicineService.listMedicines(),
  ]);
  const faqs = medicineService.getFaqs();
  const demoStories = medicineService.getDemoStories();

  return (
    <div className="flex min-h-screen flex-col bg-[#F8FAF9]">
      <Navbar />
      <main id="main-content" className="flex-1">
        <HeroSection />
        <CatalogueShowcase initialCategories={categories} initialMedicines={medicines} />
        <ClinicalSections faqs={faqs} demoStories={demoStories} />
      </main>
      <Footer />
    </div>
  );
}
