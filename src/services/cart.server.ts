import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/db";
import { DomainError } from "@/lib/domain/errors";
import { computeAvailableInventory } from "@/lib/domain/inventory";
import { MAX_CART_ITEM_QUANTITY, computeCartTotals } from "@/lib/domain/pricing";
import { MEDICINE_PUBLIC_SELECT, mapMedicineRow } from "@/services/catalogue.server";
import type { CartItemView, CartSnapshot } from "@/types";

type TxClient = Prisma.TransactionClient;

const CART_INCLUDE = {
  items: {
    orderBy: { createdAt: "asc" },
    select: {
      id: true,
      medicineId: true,
      quantity: true,
      unitPricePaiseAtAdd: true,
      medicine: {
        select: MEDICINE_PUBLIC_SELECT,
      },
    },
  },
} satisfies Prisma.CartInclude;

function buildCartSnapshot(
  cart: Prisma.CartGetPayload<{ include: typeof CART_INCLUDE }>,
  now: Date
): CartSnapshot {
  const mappedItems: CartItemView[] = cart.items.map((row) => {
    const medicineDto = mapMedicineRow(row.medicine, now);
    const currentUnitPricePaise = medicineDto.pricePaise;
    const isUnavailable =
      !row.medicine.isActive ||
      !row.medicine.category.isActive ||
      !medicineDto.inStock ||
      medicineDto.availableUnits <= 0;
    const exceedsAvailableStock = !isUnavailable && row.quantity > medicineDto.availableUnits;
    const unitPricePaiseAtAdd =
      row.unitPricePaiseAtAdd > 0 ? row.unitPricePaiseAtAdd : currentUnitPricePaise;
    const priceChanged = currentUnitPricePaise !== unitPricePaiseAtAdd;

    return {
      id: row.id,
      medicineId: row.medicineId,
      quantity: row.quantity,
      unitPricePaiseAtAdd,
      currentUnitPricePaise,
      lineTotalPaise: currentUnitPricePaise * row.quantity,
      priceChanged,
      priceDeltaPaise: currentUnitPricePaise - unitPricePaiseAtAdd,
      isUnavailable,
      exceedsAvailableStock,
      medicine: medicineDto,
    };
  });

  const totals = computeCartTotals(
    mappedItems.map((item) => ({
      unitPricePaise: item.currentUnitPricePaise,
      quantity: item.quantity,
      availableUnits: item.medicine.availableUnits,
      inStock: !item.isUnavailable,
      requiresPrescription: item.medicine.requiresPrescription,
    }))
  );

  return {
    cartId: cart.id,
    items: mappedItems,
    ...totals,
    hasPriceChanges: mappedItems.some((item) => item.priceChanged),
  };
}

async function ensureAndLockCart(tx: TxClient, userId: string): Promise<{ id: string }> {
  const cart = await tx.cart.upsert({
    where: { userId },
    create: { userId },
    update: {},
    select: { id: true },
  });

  // Lock the customer's cart row so concurrent add/update mutations serialize safely
  await tx.$queryRaw`SELECT id FROM "Cart" WHERE id = ${cart.id} FOR UPDATE`;
  return cart;
}

async function loadSnapshotTx(tx: TxClient, cartId: string): Promise<CartSnapshot> {
  const fullCart = await tx.cart.findUniqueOrThrow({
    where: { id: cartId },
    include: CART_INCLUDE,
  });
  return buildCartSnapshot(fullCart, new Date());
}

/**
 * Adds a medicine to a customer's persisted cart inside an existing transaction.
 * Does NOT reserve or deduct InventoryBatch rows.
 */
export async function addMedicineToCartTx(
  tx: TxClient,
  userId: string,
  medicineId: string,
  quantity: number
): Promise<CartSnapshot> {
  if (!Number.isInteger(quantity) || quantity < 1 || quantity > MAX_CART_ITEM_QUANTITY) {
    throw new DomainError(
      "INVALID_QUANTITY",
      `Quantity must be between 1 and ${MAX_CART_ITEM_QUANTITY}.`,
      400
    );
  }

  const cart = await ensureAndLockCart(tx, userId);

  const medicine = await tx.medicine.findUnique({
    where: { id: medicineId },
    select: {
      id: true,
      pricePaise: true,
      isActive: true,
      category: { select: { isActive: true } },
      batches: {
        where: {
          isActive: true,
          isQuarantined: false,
          isRecalled: false,
          quantityAvailable: { gt: 0 },
        },
        orderBy: { expiryDate: "asc" },
        select: {
          quantityAvailable: true,
          quantityReserved: true,
          expiryDate: true,
        },
      },
    },
  });

  if (!medicine || !medicine.isActive || !medicine.category.isActive) {
    throw new DomainError("MEDICINE_NOT_FOUND", "This medicine is no longer available.", 404);
  }

  const inventory = computeAvailableInventory(medicine.batches, new Date());
  if (!inventory.inStock || inventory.availableUnits <= 0) {
    throw new DomainError("OUT_OF_STOCK", "This item is currently out of stock or expired.", 409);
  }

  const existing = await tx.cartItem.findUnique({
    where: { cartId_medicineId: { cartId: cart.id, medicineId } },
    select: { id: true, quantity: true },
  });

  const targetQuantity = (existing?.quantity ?? 0) + quantity;
  if (targetQuantity > MAX_CART_ITEM_QUANTITY) {
    throw new DomainError(
      "QUANTITY_LIMIT_EXCEEDED",
      `Maximum ${MAX_CART_ITEM_QUANTITY} units per medicine allowed in cart.`,
      400
    );
  }
  if (targetQuantity > inventory.availableUnits) {
    throw new DomainError(
      "INSUFFICIENT_STOCK",
      `Only ${inventory.availableUnits} unit(s) available in current valid batch.`,
      409
    );
  }

  if (existing) {
    await tx.cartItem.update({
      where: { id: existing.id },
      data: { quantity: targetQuantity },
    });
  } else {
    await tx.cartItem.create({
      data: {
        cartId: cart.id,
        medicineId,
        quantity: targetQuantity,
        unitPricePaiseAtAdd: medicine.pricePaise,
      },
    });
  }

  return loadSnapshotTx(tx, cart.id);
}

export const cartServerService = {
  async getCart(userId: string): Promise<CartSnapshot> {
    const cart = await prisma.cart.upsert({
      where: { userId },
      create: { userId },
      update: {},
      include: CART_INCLUDE,
    });
    return buildCartSnapshot(cart, new Date());
  },

  async getCartCount(userId: string): Promise<{ itemCount: number; distinctItemCount: number }> {
    const cart = await prisma.cart.findUnique({
      where: { userId },
      select: {
        items: {
          select: { quantity: true },
        },
      },
    });

    if (!cart) {
      return { itemCount: 0, distinctItemCount: 0 };
    }

    const itemCount = cart.items.reduce((sum, item) => sum + item.quantity, 0);
    return { itemCount, distinctItemCount: cart.items.length };
  },

  async addItem(userId: string, medicineId: string, quantity: number): Promise<CartSnapshot> {
    return prisma.$transaction((tx) => addMedicineToCartTx(tx, userId, medicineId, quantity));
  },

  async setItemQuantity(
    userId: string,
    medicineId: string,
    quantity: number
  ): Promise<CartSnapshot> {
    if (!Number.isInteger(quantity) || quantity < 0 || quantity > MAX_CART_ITEM_QUANTITY) {
      throw new DomainError(
        "INVALID_QUANTITY",
        `Quantity must be between 0 and ${MAX_CART_ITEM_QUANTITY}.`,
        400
      );
    }

    return prisma.$transaction(async (tx) => {
      const cart = await ensureAndLockCart(tx, userId);

      const existing = await tx.cartItem.findUnique({
        where: { cartId_medicineId: { cartId: cart.id, medicineId } },
        select: { id: true },
      });
      if (!existing) {
        throw new DomainError("CART_ITEM_NOT_FOUND", "Medicine is not in your cart.", 404);
      }

      if (quantity === 0) {
        await tx.cartItem.delete({ where: { id: existing.id } });
        return loadSnapshotTx(tx, cart.id);
      }

      const medicine = await tx.medicine.findUnique({
        where: { id: medicineId },
        select: {
          id: true,
          isActive: true,
          category: { select: { isActive: true } },
          batches: {
            where: {
              isActive: true,
              isQuarantined: false,
              isRecalled: false,
              quantityAvailable: { gt: 0 },
            },
            orderBy: { expiryDate: "asc" },
            select: {
              quantityAvailable: true,
              quantityReserved: true,
              expiryDate: true,
            },
          },
        },
      });

      if (!medicine || !medicine.isActive || !medicine.category.isActive) {
        throw new DomainError(
          "MEDICINE_NOT_FOUND",
          "This medicine is no longer active in the catalogue.",
          404
        );
      }

      const inventory = computeAvailableInventory(medicine.batches, new Date());
      if (!inventory.inStock || inventory.availableUnits <= 0) {
        throw new DomainError(
          "OUT_OF_STOCK",
          "This item is currently out of stock or expired.",
          409
        );
      }

      if (quantity > inventory.availableUnits) {
        throw new DomainError(
          "INSUFFICIENT_STOCK",
          `Only ${inventory.availableUnits} unit(s) available in current valid batch.`,
          409
        );
      }

      await tx.cartItem.update({
        where: { id: existing.id },
        data: { quantity },
      });

      return loadSnapshotTx(tx, cart.id);
    });
  },

  async removeItem(userId: string, medicineId: string): Promise<CartSnapshot> {
    return prisma.$transaction(async (tx) => {
      const cart = await ensureAndLockCart(tx, userId);
      const deleted = await tx.cartItem.deleteMany({
        where: { cartId: cart.id, medicineId },
      });
      if (deleted.count === 0) {
        throw new DomainError("CART_ITEM_NOT_FOUND", "Medicine is not in your cart.", 404);
      }
      return loadSnapshotTx(tx, cart.id);
    });
  },

  async clearCart(userId: string): Promise<CartSnapshot> {
    return prisma.$transaction(async (tx) => {
      const cart = await ensureAndLockCart(tx, userId);
      await tx.cartItem.deleteMany({
        where: { cartId: cart.id },
      });
      return loadSnapshotTx(tx, cart.id);
    });
  },
};
