import { SYNTHETIC_CATEGORIES } from "@/data/categories";
import { DELIVERY_LOCATIONS, DEMO_PATIENT_STORIES, MEDISERVE_FAQS } from "@/data/homepage";
import { SYNTHETIC_MEDICINES } from "@/data/medicines";
import type {
  Category,
  CollectionTag,
  DeliveryLocation,
  DemoStory,
  FaqItem,
  Medicine,
} from "@/types";

export interface MedicineFilterQuery {
  search?: string;
  categorySlug?: string;
  collection?: CollectionTag;
  requiresPrescription?: boolean;
}

/**
 * Modular Frontend Service Layer.
 * Designed so UI components consume async service contracts now and can later
 * switch cleanly to `/api/*` endpoints without component rewrites.
 */
export const medicineService = {
  async listMedicines(query: MedicineFilterQuery = {}): Promise<Medicine[]> {
    let items = [...SYNTHETIC_MEDICINES];

    if (query.categorySlug && query.categorySlug !== "all") {
      items = items.filter((m) => m.categorySlug === query.categorySlug);
    }

    if (query.collection) {
      items = items.filter((m) => m.collectionTags.includes(query.collection!));
    }

    if (typeof query.requiresPrescription === "boolean") {
      items = items.filter((m) => m.requiresPrescription === query.requiresPrescription);
    }

    if (query.search && query.search.trim().length > 0) {
      const q = query.search.trim().toLowerCase();
      items = items.filter(
        (m) =>
          m.name.toLowerCase().includes(q) ||
          m.genericName.toLowerCase().includes(q) ||
          m.categoryName.toLowerCase().includes(q)
      );
    }

    return items;
  },

  async searchSuggestions(term: string, limit = 5): Promise<Medicine[]> {
    const trimmed = term.trim().toLowerCase();
    if (!trimmed) return [];
    return SYNTHETIC_MEDICINES.filter(
      (m) =>
        m.name.toLowerCase().includes(trimmed) ||
        m.genericName.toLowerCase().includes(trimmed) ||
        m.categoryName.toLowerCase().includes(trimmed)
    ).slice(0, limit);
  },

  async listCategories(): Promise<Category[]> {
    return [...SYNTHETIC_CATEGORIES];
  },

  async getMedicineBySlug(slug: string): Promise<Medicine | null> {
    return SYNTHETIC_MEDICINES.find((m) => m.slug === slug) ?? null;
  },

  getLocations(): DeliveryLocation[] {
    return [...DELIVERY_LOCATIONS];
  },

  getFaqs(): FaqItem[] {
    return [...MEDISERVE_FAQS];
  },

  getDemoStories(): DemoStory[] {
    return [...DEMO_PATIENT_STORIES];
  },
};
