import { beforeEach, describe, expect, it } from "vitest";
import { CONCEPT_D_STORY_REGISTRY } from "@/components/landing/story-config";
import { SYNTHETIC_MEDICINES } from "@/data/medicines";
import { parseEnv } from "@/lib/env";
import { calculateDiscountPercent, formatPaiseToINR } from "@/lib/utils";
import { medicineService } from "@/services/medicine.service";
import { useCartStore } from "@/stores/cart-store";

describe("Environment validation (Zod)", () => {
  it("parses defaults safely for frontend-preview mode", () => {
    const parsed = parseEnv({});
    expect(parsed.NEXT_PUBLIC_APP_NAME).toBe("MediServe");
    expect(parsed.NEXT_PUBLIC_APP_MODE).toBe("frontend-preview");
    expect(parsed.LOG_LEVEL).toBe("info");
  });

  it("rejects invalid app mode values", () => {
    expect(() =>
      parseEnv({
        NEXT_PUBLIC_APP_MODE: "invalid-mode",
      })
    ).toThrow(/Invalid environment configuration/);
  });
});

describe("Currency & discount helpers (integer paise)", () => {
  it("formats paise accurately to INR", () => {
    expect(formatPaiseToINR(24500)).toBe("₹245");
    expect(formatPaiseToINR(3250)).toBe("₹32.50");
  });

  it("computes discount percentage cleanly", () => {
    expect(calculateDiscountPercent(20000, 15000)).toBe(25);
    expect(calculateDiscountPercent(10000, 12000)).toBe(0);
  });
});

describe("Mock medicine service", () => {
  it("filters by prescription requirement and search query", async () => {
    const rxOnly = await medicineService.listMedicines({ requiresPrescription: true });
    expect(rxOnly.length).toBeGreaterThan(0);
    expect(rxOnly.every((m) => m.requiresPrescription)).toBe(true);

    const suggestions = await medicineService.searchSuggestions("paracetamol");
    expect(suggestions.some((m) => m.slug.includes("paracetamol"))).toBe(true);
  });
});

describe("Concept D 6-scene story registry", () => {
  it("activates Scenes 1–2 and queues Scenes 3–6 cleanly", () => {
    expect(CONCEPT_D_STORY_REGISTRY).toHaveLength(6);
    expect(CONCEPT_D_STORY_REGISTRY.filter((s) => s.active).map((s) => s.order)).toEqual([1, 2]);
    expect(CONCEPT_D_STORY_REGISTRY.filter((s) => !s.active).map((s) => s.order)).toEqual([
      3, 4, 5, 6,
    ]);
  });
});

describe("Cart & Wishlist store (Zustand)", () => {
  beforeEach(() => {
    useCartStore.setState({ items: [], wishlistIds: [], isDrawerOpen: false });
  });

  it("adds items and caps quantity at available batch units", () => {
    const sample = SYNTHETIC_MEDICINES[0]!;
    const added = useCartStore.getState().addItem(sample, 2);
    expect(added.added).toBe(true);
    expect(useCartStore.getState().items[0]?.quantity).toBe(2);

    const exceeded = useCartStore.getState().addItem(sample, sample.availableUnits + 10);
    expect(exceeded.added).toBe(false);
    expect(exceeded.reason).toContain("available");
  });

  it("toggles wishlist medicine IDs cleanly", () => {
    const id = SYNTHETIC_MEDICINES[0]!.id;
    expect(useCartStore.getState().toggleWishlist(id)).toBe(true);
    expect(useCartStore.getState().wishlistIds).toContain(id);
    expect(useCartStore.getState().toggleWishlist(id)).toBe(false);
    expect(useCartStore.getState().wishlistIds).not.toContain(id);
  });
});
