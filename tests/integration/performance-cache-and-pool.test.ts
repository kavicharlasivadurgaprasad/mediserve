// @vitest-environment node
import crypto from "node:crypto";
import bcrypt from "bcryptjs";
import { UserRole } from "@prisma/client";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import {
  getOrSetCached,
  invalidateCacheTags,
  resetAllCaches,
  shouldRunSyncTask,
} from "@/lib/cache";
import { prisma } from "@/lib/db";
import { adminServerService } from "@/services/admin.server";
import { catalogueServerService } from "@/services/catalogue.server";

describe("Performance Cache Invalidation & Query Safety", () => {
  const suffix = crypto.randomBytes(4).toString("hex");
  const createdCategoryIds: string[] = [];
  let adminActor: { userId: string; name: string; email: string; role: UserRole };

  beforeAll(async () => {
    resetAllCaches();
    const hash = await bcrypt.hash("PerfCachePass#2026", 10);
    const admin = await prisma.user.create({
      data: {
        name: "Perf Cache Admin",
        email: `perf.admin.${suffix}@mediserve.test`,
        passwordHash: hash,
        role: UserRole.ADMIN,
        isActive: true,
      },
    });
    adminActor = {
      userId: admin.id,
      name: admin.name,
      email: admin.email,
      role: UserRole.ADMIN,
    };
  });

  beforeEach(() => {
    resetAllCaches();
  });

  afterAll(async () => {
    if (createdCategoryIds.length > 0) {
      await prisma.category.deleteMany({
        where: { id: { in: createdCategoryIds } },
      });
    }
    invalidateCacheTags(["catalogue:categories"]);
    await prisma.$disconnect();
  });

  it("caches public active categories cleanly and invalidates immediately upon Admin category creation", async () => {
    const before = await catalogueServerService.listCategories();
    const spy = vi.spyOn(prisma.category, "findMany");

    // Repeated read hits in-process cache without extra SQL query
    const second = await catalogueServerService.listCategories();
    expect(second).toEqual(before);
    expect(spy).toHaveBeenCalledTimes(0);

    // Admin creates a new synthetic category -> invalidates catalogue:categories tag immediately
    const createdCat = await adminServerService.createCategory(adminActor, {
      name: `Perf Cached Cat ${suffix}`,
      slug: `perf-cat-${suffix}`,
      description: "Synthetic category invalidation test",
      sortOrder: 99,
      isActive: true,
    });
    createdCategoryIds.push(createdCat.id);

    const after = await catalogueServerService.listCategories();
    expect(spy).toHaveBeenCalledTimes(1);
    expect(after.some((c) => c.id === createdCat.id)).toBe(true);

    // Deactivate category -> invalidates again
    await adminServerService.updateCategory(adminActor, createdCat.id, { isActive: false });
    const afterDeactivate = await catalogueServerService.listCategories();
    expect(afterDeactivate.some((c) => c.id === createdCat.id)).toBe(false);

    spy.mockRestore();
  });

  it("debounces periodic alert sync tasks and respects tag-based cache invalidation", async () => {
    let calls = 0;
    const v1 = await getOrSetCached("test:k1", 60_000, ["tag-a"], async () => {
      calls += 1;
      return "value-1";
    });
    const v2 = await getOrSetCached("test:k1", 60_000, ["tag-a"], async () => {
      calls += 1;
      return "value-2";
    });
    expect(v1).toBe("value-1");
    expect(v2).toBe("value-1");
    expect(calls).toBe(1);

    invalidateCacheTags(["tag-a"]);
    const v3 = await getOrSetCached("test:k1", 60_000, ["tag-a"], async () => {
      calls += 1;
      return "value-3";
    });
    expect(v3).toBe("value-3");
    expect(calls).toBe(2);

    expect(shouldRunSyncTask("sync:test-task", 20_000)).toBe(true);
    expect(shouldRunSyncTask("sync:test-task", 20_000)).toBe(false);
  });
});
