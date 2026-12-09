import { beforeEach, describe, expect, it } from "vitest";
import {
  CONCEPT_D_STORY_REGISTRY,
  evaluateCameraKeyframes,
  getActiveSapphireScene,
  SAPPHIRE_5_SCENES,
} from "@/components/landing/story-config";
import { SYNTHETIC_MEDICINES } from "@/data/medicines";
import { parseEnv } from "@/lib/env";
import { checkRateLimit, resetRateLimitStore } from "@/lib/rate-limit";
import { calculateDiscountPercent, formatPaiseToINR } from "@/lib/utils";
import { loginSchema, registerFormSchema, registerRequestSchema } from "@/lib/validators/auth";
import { medicineService } from "@/services/medicine.service";
import { useCartStore } from "@/stores/cart-store";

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

describe("Mock medicine service", () => {
  it("filters by prescription requirement and search query", async () => {
    const rxOnly = await medicineService.listMedicines({ requiresPrescription: true });
    expect(rxOnly.length).toBeGreaterThan(0);
    expect(rxOnly.every((m) => m.requiresPrescription)).toBe(true);

    const suggestions = await medicineService.searchSuggestions("paracetamol");
    expect(suggestions.some((m) => m.slug.includes("paracetamol"))).toBe(true);

    const single = await medicineService.getMedicineBySlug("calciwell-d3-60k-softgels");
    expect(single?.name).toBe("CalciWell D3 60K");
    const missing = await medicineService.getMedicineBySlug("does-not-exist");
    expect(missing).toBeNull();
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
