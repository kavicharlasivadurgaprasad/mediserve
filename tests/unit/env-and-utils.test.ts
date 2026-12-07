import { beforeEach, describe, expect, it } from "vitest";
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

describe("Cart store (Zustand)", () => {
  beforeEach(() => {
    useCartStore.setState({ items: [], isDrawerOpen: false });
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
});
