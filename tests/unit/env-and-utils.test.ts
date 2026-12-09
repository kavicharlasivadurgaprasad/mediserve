import { beforeEach, describe, expect, it } from "vitest";
import {
  CONCEPT_D_STORY_REGISTRY,
  evaluateCameraKeyframes,
  getActiveSapphireScene,
  SAPPHIRE_5_SCENES,
} from "@/components/landing/story-config";
import { computeAvailableInventory } from "@/lib/domain/inventory";
import { parseEnv } from "@/lib/env";
import { checkRateLimit, resetRateLimitStore } from "@/lib/rate-limit";
import { calculateDiscountPercent, formatPaiseToINR } from "@/lib/utils";
import { loginSchema, registerFormSchema, registerRequestSchema } from "@/lib/validators/auth";
import { medicineQuerySchema, medicineSlugSchema } from "@/lib/validators/catalogue";
import { useCartStore } from "@/stores/cart-store";
import type { Medicine } from "@/types";

const SAMPLE_MEDICINE: Medicine = {
  id: "med-test-1",
  slug: "calciwell-d3-60k-softgels",
  name: "CalciWell D3 60K",
  genericName: "Cholecalciferol Softgel",
  manufacturer: "Novacare Labs (Synthetic)",
  categorySlug: "vitamins-supplements",
  categoryName: "Vitamins & Supplements",
  form: "CAPSULE",
  strength: "60,000 IU",
  packSize: "4 Softgels",
  pricePaise: 14500,
  mrpPaise: 17500,
  requiresPrescription: false,
  inStock: true,
  availableUnits: 10,
  nearestExpiryLabel: "Nov 2027",
  shortDescription: "Synthetic Vitamin D3 softgel pack for test catalogue verification.",
  imageUrl: "/images/medicines/capsule-softgel.svg",
  collectionTags: ["featured"],
};

const OUT_OF_STOCK_MEDICINE: Medicine = {
  ...SAMPLE_MEDICINE,
  id: "med-test-oos",
  slug: "septispray-povidone-iodine-mist",
  name: "SeptiSpray Povidone-Iodine Mist",
  inStock: false,
  availableUnits: 0,
  nearestExpiryLabel: "Out of stock",
};

describe("Environment validation (Zod)", () => {
  it("parses defaults safely for frontend-preview mode", () => {
    const parsed = parseEnv({});
    expect(parsed.NEXT_PUBLIC_APP_NAME).toBe("MediServe");
    expect(parsed.NEXT_PUBLIC_APP_MODE).toBe("frontend-preview");
    expect(parsed.LOG_LEVEL).toBe("info");
  });

  it("requires DATABASE_URL and AUTH_SECRET in full-stack mode", () => {
    expect(() =>
      parseEnv({
        NEXT_PUBLIC_APP_MODE: "full-stack",
      })
    ).toThrow(/DATABASE_URL|AUTH_SECRET/);

    const validFullStack = parseEnv({
      NEXT_PUBLIC_APP_MODE: "full-stack",
      DATABASE_URL: "postgresql://mediserve:mediserve_dev@127.0.0.1:5433/mediserve",
      AUTH_SECRET: "a-very-long-test-secret-key-32-chars",
    });
    expect(validFullStack.NEXT_PUBLIC_APP_MODE).toBe("full-stack");
  });

  it("rejects invalid app mode values", () => {
    expect(() =>
      parseEnv({
        NEXT_PUBLIC_APP_MODE: "invalid-mode",
      })
    ).toThrow(/Invalid environment configuration/);
  });
});

describe("Auth schemas & rate limiter", () => {
  beforeEach(() => {
    resetRateLimitStore();
  });

  it("normalizes email and strips extra fields like role on registration schema", () => {
    const parsed = registerRequestSchema.parse({
      name: "  Ananya Verma  ",
      email: "  ANANYA.VERMA@MEDISERVE.TEST ",
      password: "CarePassword#1",
      role: "ADMIN",
    } as Record<string, unknown>);

    expect(parsed).toEqual({
      name: "Ananya Verma",
      email: "ananya.verma@mediserve.test",
      password: "CarePassword#1",
    });
    expect("role" in parsed).toBe(false);
  });

  it("rejects mismatched confirmation passwords and short login passwords", () => {
    const mismatch = registerFormSchema.safeParse({
      name: "Ananya Verma",
      email: "ananya@example.com",
      password: "CarePassword#1",
      confirmPassword: "DifferentPassword#2",
    });
    expect(mismatch.success).toBe(false);

    const shortLogin = loginSchema.safeParse({
      email: "ananya@example.com",
      password: "short",
    });
    expect(shortLogin.success).toBe(false);
  });

  it("enforces sliding-window rate limits cleanly", () => {
    expect(checkRateLimit("auth:test:ip", 2, 60_000).allowed).toBe(true);
    expect(checkRateLimit("auth:test:ip", 2, 60_000).allowed).toBe(true);
    const blocked = checkRateLimit("auth:test:ip", 2, 60_000);
    expect(blocked.allowed).toBe(false);
    expect(blocked.retryAfterSeconds).toBeGreaterThanOrEqual(1);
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

describe("FEFO inventory rules & catalogue Zod validators", () => {
  it("excludes expired batches, subtracts reserved stock, and uses FEFO earliest expiry", () => {
    const now = new Date("2026-12-10T00:00:00Z");
    const summary = computeAvailableInventory(
      [
        {
          quantityAvailable: 30,
          quantityReserved: 0,
          expiryDate: new Date("2025-11-01T00:00:00Z"),
        },
        {
          quantityAvailable: 20,
          quantityReserved: 5,
          expiryDate: new Date("2028-02-15T00:00:00Z"),
        },
        {
          quantityAvailable: 18,
          quantityReserved: 3,
          expiryDate: new Date("2027-07-10T00:00:00Z"),
        },
      ],
      now
    );

    expect(summary).toEqual({
      availableUnits: 30,
      inStock: true,
      nearestExpiryLabel: "Jul 2027",
    });
  });

  it("marks expired-only or fully reserved batches as out of stock", () => {
    const now = new Date("2026-12-10T00:00:00Z");
    const expiredOnly = computeAvailableInventory(
      [
        {
          quantityAvailable: 40,
          quantityReserved: 0,
          expiryDate: new Date("2026-01-01T00:00:00Z"),
        },
      ],
      now
    );
    expect(expiredOnly).toEqual({
      availableUnits: 0,
      inStock: false,
      nearestExpiryLabel: "Out of stock",
    });

    const fullyReserved = computeAvailableInventory(
      [
        {
          quantityAvailable: 12,
          quantityReserved: 12,
          expiryDate: new Date("2028-01-01T00:00:00Z"),
        },
      ],
      now
    );
    expect(fullyReserved).toEqual({
      availableUnits: 0,
      inStock: false,
      nearestExpiryLabel: "Out of stock",
    });
  });

  it("validates query parameters and rejects unsafe slugs or inverted price ranges", () => {
    const valid = medicineQuerySchema.parse({
      search: "  paracetamol ",
      rx: "otc",
      inStockOnly: "true",
      minPricePaise: "5000",
      maxPricePaise: "25000",
      sort: "price-asc",
      page: "2",
      pageSize: "12",
    });
    expect(valid.search).toBe("paracetamol");
    expect(valid.inStockOnly).toBe(true);
    expect(valid.page).toBe(2);

    const invertedPrices = medicineQuerySchema.safeParse({
      minPricePaise: 50000,
      maxPricePaise: 10000,
    });
    expect(invertedPrices.success).toBe(false);

    expect(medicineSlugSchema.safeParse("calciwell-d3-60k-softgels").success).toBe(true);
    expect(medicineSlugSchema.safeParse("../secret").success).toBe(false);
  });
});

describe("Concept D 6-scene story registry & 5-scene camera controller", () => {
  it("activates Scenes 1–2 and queues Scenes 3–6 cleanly", () => {
    expect(CONCEPT_D_STORY_REGISTRY).toHaveLength(6);
    expect(CONCEPT_D_STORY_REGISTRY.filter((s) => s.active).map((s) => s.order)).toEqual([1, 2]);
    expect(CONCEPT_D_STORY_REGISTRY.filter((s) => !s.active).map((s) => s.order)).toEqual([
      3, 4, 5, 6,
    ]);
  });

  it("maps mandatory 5-scene scroll boundaries and evaluates desktop & mobile camera keyframes", () => {
    expect(SAPPHIRE_5_SCENES.map((s) => [s.start, s.end])).toEqual([
      [0.0, 0.15],
      [0.15, 0.35],
      [0.35, 0.6],
      [0.6, 0.8],
      [0.8, 1.0],
    ]);
    expect(getActiveSapphireScene(0.05).key).toBe("emergence");
    expect(getActiveSapphireScene(0.25).key).toBe("levitation");
    expect(getActiveSapphireScene(0.45).key).toBe("transformation");
    expect(getActiveSapphireScene(0.75).key).toBe("formation");
    expect(getActiveSapphireScene(0.95).key).toBe("healthcare-reveal");

    const k0 = evaluateCameraKeyframes(0, false);
    const k100 = evaluateCameraKeyframes(1, false);
    expect(k0.position[2]).toBeGreaterThan(k100.position[2]);
    const kMob = evaluateCameraKeyframes(0.5, true);
    expect(kMob.position[0]).toBeGreaterThanOrEqual(0);
  });
});

describe("Cart & Wishlist store (Zustand)", () => {
  beforeEach(() => {
    useCartStore.setState({ items: [], wishlistIds: [], isDrawerOpen: false });
  });

  it("adds items, caps quantity at available batch units, and blocks out-of-stock items", () => {
    const added = useCartStore.getState().addItem(SAMPLE_MEDICINE, 2);
    expect(added.added).toBe(true);
    expect(useCartStore.getState().items[0]?.quantity).toBe(2);

    const exceeded = useCartStore
      .getState()
      .addItem(SAMPLE_MEDICINE, SAMPLE_MEDICINE.availableUnits + 10);
    expect(exceeded.added).toBe(false);
    expect(exceeded.reason).toContain("available");

    const blocked = useCartStore.getState().addItem(OUT_OF_STOCK_MEDICINE, 1);
    expect(blocked.added).toBe(false);
    expect(blocked.reason).toBe("Out of stock");
  });

  it("toggles wishlist medicine IDs cleanly", () => {
    expect(useCartStore.getState().toggleWishlist(SAMPLE_MEDICINE.id)).toBe(true);
    expect(useCartStore.getState().wishlistIds).toContain(SAMPLE_MEDICINE.id);
    expect(useCartStore.getState().toggleWishlist(SAMPLE_MEDICINE.id)).toBe(false);
    expect(useCartStore.getState().wishlistIds).not.toContain(SAMPLE_MEDICINE.id);
  });
});
