import { DELIVERY_LOCATIONS, DEMO_PATIENT_STORIES, MEDISERVE_FAQS } from "@/data/homepage";
import type {
  CatalogueSortOption,
  Category,
  CollectionTag,
  DeliveryLocation,
  DemoStory,
  FaqItem,
  Medicine,
  PaginatedMedicinesResponse,
} from "@/types";

export interface MedicineFilterQuery {
  categorySlug?: string;
  rxFilter?: "all" | "otc" | "rx";
  requiresPrescription?: boolean;
  collection?: CollectionTag | "all";
  search?: string;
  inStockOnly?: boolean;
  minPricePaise?: number;
  maxPricePaise?: number;
  sort?: CatalogueSortOption;
  page?: number;
  pageSize?: number;
}

function buildMedicineSearchParams(filter?: MedicineFilterQuery): URLSearchParams {
  const params = new URLSearchParams();
  if (!filter) return params;

  if (filter.search?.trim()) params.set("search", filter.search.trim());
  if (filter.categorySlug && filter.categorySlug !== "all") {
    params.set("category", filter.categorySlug);
  }
  if (filter.rxFilter && filter.rxFilter !== "all") {
    params.set("rx", filter.rxFilter);
  } else if (filter.requiresPrescription !== undefined) {
    params.set("rx", filter.requiresPrescription ? "rx" : "otc");
  }
  if (filter.collection && filter.collection !== "all") {
    params.set("collection", filter.collection);
  }
  if (filter.inStockOnly) params.set("inStockOnly", "true");
  if (filter.minPricePaise !== undefined) {
    params.set("minPricePaise", String(filter.minPricePaise));
  }
  if (filter.maxPricePaise !== undefined) {
    params.set("maxPricePaise", String(filter.maxPricePaise));
  }
  if (filter.sort && filter.sort !== "relevance") params.set("sort", filter.sort);
  if (filter.page !== undefined) params.set("page", String(filter.page));
  if (filter.pageSize !== undefined) params.set("pageSize", String(filter.pageSize));

  return params;
}

async function parseErrorMessage(res: Response, fallback: string): Promise<string> {
  try {
    const payload = (await res.json()) as { error?: { message?: string } };
    if (payload?.error?.message) return payload.error.message;
  } catch {
    // Ignore invalid JSON
  }
  return fallback;
}

export const medicineService = {
  async listMedicinesPaginated(
    filter?: MedicineFilterQuery,
    signal?: AbortSignal
  ): Promise<PaginatedMedicinesResponse> {
    const query = buildMedicineSearchParams(filter).toString();
    const url = query ? `/api/medicines?${query}` : "/api/medicines";
    const res = await fetch(url, {
      method: "GET",
      cache: "no-store",
      signal,
    });

    if (!res.ok) {
      throw new Error(await parseErrorMessage(res, "Unable to load medicine catalogue."));
    }

    return (await res.json()) as PaginatedMedicinesResponse;
  },

  async listMedicines(filter?: MedicineFilterQuery, signal?: AbortSignal): Promise<Medicine[]> {
    const result = await this.listMedicinesPaginated(
      {
        ...filter,
        pageSize: filter?.pageSize ?? 50,
      },
      signal
    );
    return result.items;
  },

  async searchSuggestions(query: string, limit = 6, signal?: AbortSignal): Promise<Medicine[]> {
    const trimmed = query.trim();
    if (!trimmed) return [];

    const result = await this.listMedicinesPaginated(
      {
        search: trimmed,
        page: 1,
        pageSize: Math.min(Math.max(1, limit), 12),
      },
      signal
    );
    return result.items;
  },

  async listCategories(signal?: AbortSignal): Promise<Category[]> {
    const res = await fetch("/api/categories", {
      method: "GET",
      cache: "no-store",
      signal,
    });

    if (!res.ok) {
      throw new Error(await parseErrorMessage(res, "Unable to load healthcare categories."));
    }

    const payload = (await res.json()) as { categories: Category[] };
    return payload.categories;
  },

  async getMedicineBySlug(
    slug: string,
    signal?: AbortSignal
  ): Promise<{ medicine: Medicine; related: Medicine[] } | null> {
    const res = await fetch(`/api/medicines/${encodeURIComponent(slug)}`, {
      method: "GET",
      cache: "no-store",
      signal,
    });

    if (res.status === 404) {
      return null;
    }

    if (!res.ok) {
      throw new Error(await parseErrorMessage(res, "Unable to load medicine details."));
    }

    return (await res.json()) as { medicine: Medicine; related: Medicine[] };
  },

  getLocations(): DeliveryLocation[] {
    return DELIVERY_LOCATIONS;
  },

  getFaqs(): FaqItem[] {
    return MEDISERVE_FAQS;
  },

  getDemoStories(): DemoStory[] {
    return DEMO_PATIENT_STORIES;
  },
};
