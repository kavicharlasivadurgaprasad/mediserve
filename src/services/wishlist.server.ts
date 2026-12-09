import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/db";
import { DomainError } from "@/lib/domain/errors";
import { MEDICINE_PUBLIC_SELECT, mapMedicineRow } from "@/services/catalogue.server";
import { addMedicineToCartTx } from "@/services/cart.server";
import type { CartSnapshot, WishlistItemView } from "@/types";

type TxClient = Prisma.TransactionClient;

async function fetchWishlistTx(tx: TxClient, userId: string): Promise<WishlistItemView[]> {
  const rows = await tx.wishlistItem.findMany({
    where: { userId },
    orderBy: { createdAt: "desc" },
    select: {
      id: true,
      medicineId: true,
      createdAt: true,
      medicine: {
        select: MEDICINE_PUBLIC_SELECT,
      },
    },
  });

  const now = new Date();
  return rows.map((row) => {
    const medicineDto = mapMedicineRow(row.medicine, now);
    const isUnavailable =
      !row.medicine.isActive ||
      !row.medicine.category.isActive ||
      !medicineDto.inStock ||
      medicineDto.availableUnits <= 0;

    return {
      id: row.id,
      medicineId: row.medicineId,
      addedAt: row.createdAt.toISOString(),
      isUnavailable,
      medicine: medicineDto,
    };
  });
}

export const wishlistServerService = {
  async listWishlist(userId: string): Promise<WishlistItemView[]> {
    return prisma.$transaction((tx) => fetchWishlistTx(tx, userId));
  },

  async addItem(userId: string, medicineId: string): Promise<WishlistItemView[]> {
    return prisma.$transaction(async (tx) => {
      const medicine = await tx.medicine.findFirst({
        where: { id: medicineId, isActive: true, category: { isActive: true } },
        select: { id: true },
      });

      if (!medicine) {
        throw new DomainError("MEDICINE_NOT_FOUND", "Medicine not found or unavailable.", 404);
      }

      await tx.wishlistItem.upsert({
        where: { userId_medicineId: { userId, medicineId } },
        update: {},
        create: { userId, medicineId },
      });

      return fetchWishlistTx(tx, userId);
    });
  },

  async toggleItem(
    userId: string,
    medicineId: string
  ): Promise<{ saved: boolean; items: WishlistItemView[] }> {
    return prisma.$transaction(async (tx) => {
      const existing = await tx.wishlistItem.findUnique({
        where: { userId_medicineId: { userId, medicineId } },
        select: { id: true },
      });

      if (existing) {
        await tx.wishlistItem.delete({ where: { id: existing.id } });
        return {
          saved: false,
          items: await fetchWishlistTx(tx, userId),
        };
      }

      const medicine = await tx.medicine.findFirst({
        where: { id: medicineId, isActive: true, category: { isActive: true } },
        select: { id: true },
      });
      if (!medicine) {
        throw new DomainError("MEDICINE_NOT_FOUND", "Medicine not found or unavailable.", 404);
      }

      await tx.wishlistItem.create({
        data: { userId, medicineId },
      });

      return {
        saved: true,
        items: await fetchWishlistTx(tx, userId),
      };
    });
  },

  async removeItem(userId: string, medicineId: string): Promise<WishlistItemView[]> {
    return prisma.$transaction(async (tx) => {
      const deleted = await tx.wishlistItem.deleteMany({
        where: { userId, medicineId },
      });
      if (deleted.count === 0) {
        throw new DomainError("WISHLIST_ITEM_NOT_FOUND", "Medicine is not in your wishlist.", 404);
      }
      return fetchWishlistTx(tx, userId);
    });
  },

  async moveToCart(
    userId: string,
    medicineId: string
  ): Promise<{ cart: CartSnapshot; wishlist: WishlistItemView[] }> {
    return prisma.$transaction(async (tx) => {
      const existing = await tx.wishlistItem.findUnique({
        where: { userId_medicineId: { userId, medicineId } },
        select: { id: true },
      });
      if (!existing) {
        throw new DomainError("WISHLIST_ITEM_NOT_FOUND", "Medicine is not in your wishlist.", 404);
      }

      const cart = await addMedicineToCartTx(tx, userId, medicineId, 1);
      await tx.wishlistItem.delete({ where: { id: existing.id } });
      const wishlist = await fetchWishlistTx(tx, userId);

      return { cart, wishlist };
    });
  },
};
