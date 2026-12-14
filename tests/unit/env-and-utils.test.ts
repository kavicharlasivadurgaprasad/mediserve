import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  CONCEPT_D_STORY_REGISTRY,
  evaluateCameraKeyframes,
  getActiveSapphireScene,
  SAPPHIRE_5_SCENES,
} from "@/components/landing/story-config";
import { computeAvailableInventory } from "@/lib/domain/inventory";
import { computeCartTotals } from "@/lib/domain/pricing";
import { parseEnv } from "@/lib/env";
import { GET as liveHealthGet } from "@/app/api/health/live/route";
import { logger } from "@/lib/logger";
import { checkRateLimit, resetRateLimitStore } from "@/lib/rate-limit";
import {
  calculateDiscountPercent,
  formatDateIN,
  formatDateTimeIN,
  formatPaiseToINR,
  formatTimeIN,
} from "@/lib/utils";
import { loginSchema, registerFormSchema, registerRequestSchema } from "@/lib/validators/auth";
import { medicineQuerySchema, medicineSlugSchema } from "@/lib/validators/catalogue";
import {
  addressInputSchema,
  cartAddItemSchema,
  cartUpdateItemSchema,
  normalizeIndianPhone,
  profileUpdateSchema,
} from "@/lib/validators/customer";
import { useCartStore } from "@/stores/cart-store";
import type { CartSnapshot, Medicine } from "@/types";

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
  imageUrl: "/images/medicines/calciwell-d3-60k-softgels.webp",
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

describe("Pricing engine & customer Zod validators", () => {
  it("computes integer-paise subtotal, delivery threshold, Rx and stock flags", () => {
    const underThreshold = computeCartTotals([
      {
        unitPricePaise: 14500,
        quantity: 2,
        availableUnits: 10,
        inStock: true,
        requiresPrescription: false,
      },
    ]);
    expect(underThreshold.subtotalPaise).toBe(29000);
    expect(underThreshold.deliveryFeePaise).toBe(4900);
    expect(underThreshold.totalPaise).toBe(33900);
    expect(underThreshold.hasRxItems).toBe(false);
    expect(underThreshold.hasUnavailableItems).toBe(false);

    const overThresholdRx = computeCartTotals([
      {
        unitPricePaise: 30000,
        quantity: 2,
        availableUnits: 1,
        inStock: true,
        requiresPrescription: true,
      },
    ]);
    expect(overThresholdRx.subtotalPaise).toBe(60000);
    expect(overThresholdRx.deliveryFeePaise).toBe(0);
    expect(overThresholdRx.totalPaise).toBe(60000);
    expect(overThresholdRx.hasRxItems).toBe(true);
    expect(overThresholdRx.hasUnavailableItems).toBe(true);
  });

  it("validates Indian mobile numbers, PIN codes, cart limits, and strict payloads", () => {
    expect(normalizeIndianPhone("9876543210")).toBe("+919876543210");
    expect(normalizeIndianPhone("+91 98765-43210")).toBe("+919876543210");
    expect(normalizeIndianPhone("1234567890")).toBeNull();

    expect(profileUpdateSchema.parse({ name: "  Aarav Mehta ", phone: "9876543210" })).toEqual({
      name: "Aarav Mehta",
      phone: "+919876543210",
    });

    // Strict schema rejects client-supplied role
    expect(
      profileUpdateSchema.safeParse({ name: "Aarav", phone: null, role: "ADMIN" }).success
    ).toBe(false);

    const validAddr = addressInputSchema.parse({
      label: "Home",
      recipientName: "Aarav Mehta",
      phone: "9876543210",
      line1: "Flat 402, Lotus Residency",
      city: "Hyderabad",
      state: "Telangana",
      postalCode: "500032",
      isDefault: true,
    });
    expect(validAddr.country).toBe("India");
    expect(validAddr.phone).toBe("+919876543210");

    expect(
      addressInputSchema.safeParse({
        label: "Home",
        recipientName: "Aarav",
        phone: "9876543210",
        line1: "Flat 402, Lotus",
        city: "Hyderabad",
        state: "Telangana",
        postalCode: "050032",
      }).success
    ).toBe(false);

    expect(cartAddItemSchema.safeParse({ medicineId: "med_12345678", quantity: 0 }).success).toBe(
      false
    );
    expect(cartUpdateItemSchema.safeParse({ quantity: 25 }).success).toBe(false);
  });
});

describe("Cart & Wishlist store (Zustand optimistic sync & rollback)", () => {
  beforeEach(() => {
    useCartStore.getState().resetCustomerState();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("optimistically adds items, hydrates authoritative server totals, and rolls back on failure", async () => {
    const serverSnapshot: CartSnapshot = {
      cartId: "cart-test-1",
      items: [
        {
          id: "ci-1",
          medicineId: SAMPLE_MEDICINE.id,
          quantity: 2,
          unitPricePaiseAtAdd: SAMPLE_MEDICINE.pricePaise,
          currentUnitPricePaise: SAMPLE_MEDICINE.pricePaise,
          lineTotalPaise: SAMPLE_MEDICINE.pricePaise * 2,
          priceChanged: false,
          priceDeltaPaise: 0,
          isUnavailable: false,
          exceedsAvailableStock: false,
          medicine: SAMPLE_MEDICINE,
        },
      ],
      itemCount: 2,
      distinctItemCount: 1,
      subtotalPaise: SAMPLE_MEDICINE.pricePaise * 2,
      deliveryFeePaise: 4900,
      totalPaise: SAMPLE_MEDICINE.pricePaise * 2 + 4900,
      freeDeliveryProgressPercent: 58,
      amountToFreeDeliveryPaise: 20900,
      hasRxItems: false,
      hasUnavailableItems: false,
      hasPriceChanges: false,
    };

    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValueOnce(
        new Response(JSON.stringify({ cart: serverSnapshot }), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        })
      )
    );

    const added = await useCartStore.getState().addItem(SAMPLE_MEDICINE, 2);
    expect(added.added).toBe(true);
    expect(useCartStore.getState().items[0]?.quantity).toBe(2);
    expect(useCartStore.getState().cartTotals.subtotalPaise).toBe(SAMPLE_MEDICINE.pricePaise * 2);

    // Stock guard before network call
    const exceeded = await useCartStore
      .getState()
      .addItem(SAMPLE_MEDICINE, SAMPLE_MEDICINE.availableUnits + 10);
    expect(exceeded.added).toBe(false);
    expect(exceeded.reason).toContain("available");

    const blocked = await useCartStore.getState().addItem(OUT_OF_STOCK_MEDICINE, 1);
    expect(blocked.added).toBe(false);
    expect(blocked.reason).toBe("Out of stock");

    // Server error rolls back quantity cleanly
    vi.stubGlobal(
      "fetch",
      vi
        .fn()
        .mockResolvedValueOnce(
          new Response(
            JSON.stringify({ error: { code: "CONFLICT", message: "Stock limit reached" } }),
            { status: 409, headers: { "Content-Type": "application/json" } }
          )
        )
    );
    const failedUpdate = await useCartStore.getState().updateQuantity(SAMPLE_MEDICINE.id, 5);
    expect(failedUpdate.ok).toBe(false);
    expect(useCartStore.getState().items[0]?.quantity).toBe(2);
  });

  it("toggles wishlist medicine IDs cleanly and rolls back on server error", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            saved: true,
            items: [
              {
                id: "w-1",
                medicineId: SAMPLE_MEDICINE.id,
                addedAt: new Date().toISOString(),
                isUnavailable: false,
                medicine: SAMPLE_MEDICINE,
              },
            ],
          }),
          { status: 200, headers: { "Content-Type": "application/json" } }
        )
      )
    );

    const saved = await useCartStore.getState().toggleWishlist(SAMPLE_MEDICINE.id, SAMPLE_MEDICINE);
    expect(saved.ok).toBe(true);
    expect(saved.saved).toBe(true);
    expect(useCartStore.getState().wishlistIds).toContain(SAMPLE_MEDICINE.id);

    vi.stubGlobal("fetch", vi.fn().mockRejectedValueOnce(new Error("Offline")));
    const failedRemove = await useCartStore.getState().toggleWishlist(SAMPLE_MEDICINE.id);
    expect(failedRemove.ok).toBe(false);
    expect(useCartStore.getState().wishlistIds).toContain(SAMPLE_MEDICINE.id);
  });
});

describe("Container runtime date formatting, log redaction, and liveness probe", () => {
  it("formats Indian timestamps deterministically regardless of container OS timezone", () => {
    const sampleIso = "2026-12-14T04:08:27.000Z";
    expect(formatDateIN(sampleIso)).toBe("14 Dec 2026");
    expect(formatTimeIN(sampleIso).toLowerCase()).toContain("09:38");
    expect(
      formatDateTimeIN(sampleIso, {
        month: "short",
        day: "numeric",
        hour: "2-digit",
        minute: "2-digit",
      })
    ).toContain("14 Dec");
  });

  it("redacts sensitive fields from structured stdout/stderr JSON logs", () => {
    const infoSpy = vi.spyOn(console, "info").mockImplementation(() => {});
    logger.info("container_smoke_event", {
      orderId: "ord-1",
      password: "SuperSecretPassword!",
      deliveryPin: "123456",
      nested: { authToken: "jwt-secret", otpCode: "654321" },
    });

    expect(infoSpy).toHaveBeenCalledTimes(1);
    const logged = String(infoSpy.mock.calls[0]?.[0] ?? "");
    expect(logged).toContain('"orderId":"ord-1"');
    expect(logged).not.toContain("SuperSecretPassword!");
    expect(logged).not.toContain("123456");
    expect(logged).not.toContain("jwt-secret");
    expect(logged).not.toContain("654321");
    expect(logged).toContain("[REDACTED]");
    infoSpy.mockRestore();
  });

  it("returns 200 no-store payload from /api/health/live without DB dependency", async () => {
    const res = await liveHealthGet();
    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toBe("no-store");
    const body = (await res.json()) as { status: string; service: string };
    expect(body.status).toBe("ok");
    expect(body.service).toBe("mediserve-web");
  });
});
