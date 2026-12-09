import { Prisma, UserRole } from "@prisma/client";
import { recordAuditLog } from "@/lib/audit";
import { prisma } from "@/lib/db";
import { DomainError } from "@/lib/domain/errors";
import { AuthorizationError } from "@/lib/rbac";
import type { AddressInput, ProfileUpdateInput } from "@/lib/validators/customer";
import type { CustomerAddress, CustomerProfile } from "@/types";

const MAX_ADDRESSES_PER_USER = 15;

type RequestAuditMeta = {
  actorRole?: UserRole;
  ipAddress?: string | null;
  userAgent?: string | null;
};

const ADDRESS_SELECT = {
  id: true,
  userId: true,
  label: true,
  recipientName: true,
  phone: true,
  line1: true,
  line2: true,
  landmark: true,
  city: true,
  state: true,
  postalCode: true,
  country: true,
  isDefault: true,
  createdAt: true,
  updatedAt: true,
} satisfies Prisma.AddressSelect;

function mapAddress(
  row: Prisma.AddressGetPayload<{ select: typeof ADDRESS_SELECT }>
): CustomerAddress {
  return {
    id: row.id,
    label: row.label,
    recipientName: row.recipientName,
    phone: row.phone,
    line1: row.line1,
    line2: row.line2,
    landmark: row.landmark,
    city: row.city,
    state: row.state,
    postalCode: row.postalCode,
    country: row.country,
    isDefault: row.isDefault,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

async function lockUserForAddressMutation(tx: Prisma.TransactionClient, userId: string) {
  await tx.$queryRaw`SELECT id FROM "User" WHERE id = ${userId} FOR UPDATE`;
}

export const accountServerService = {
  async getProfile(userId: string): Promise<CustomerProfile> {
    const user = await prisma.user.findUnique({
      where: { id: userId },
      select: {
        id: true,
        name: true,
        email: true,
        phone: true,
        role: true,
        isActive: true,
        createdAt: true,
      },
    });

    if (!user || !user.isActive) {
      throw new AuthorizationError("UNAUTHORIZED", "Account unavailable.", 401);
    }

    return {
      id: user.id,
      name: user.name,
      email: user.email,
      phone: user.phone,
      role: user.role,
      createdAt: user.createdAt.toISOString(),
    };
  },

  async updateProfile(
    userId: string,
    input: ProfileUpdateInput,
    meta?: RequestAuditMeta
  ): Promise<CustomerProfile> {
    const updated = await prisma.user.update({
      where: { id: userId },
      data: {
        name: input.name,
        phone: input.phone,
      },
      select: {
        id: true,
        name: true,
        email: true,
        phone: true,
        role: true,
        createdAt: true,
      },
    });

    await recordAuditLog({
      actorId: userId,
      actorRole: meta?.actorRole ?? updated.role,
      action: "PROFILE_UPDATED",
      entityType: "User",
      entityId: userId,
      metadata: {
        updatedFields: ["name", "phone"],
        hasPhone: Boolean(updated.phone),
      },
      ipAddress: meta?.ipAddress ?? null,
      userAgent: meta?.userAgent ?? null,
    });

    return {
      id: updated.id,
      name: updated.name,
      email: updated.email,
      phone: updated.phone,
      role: updated.role,
      createdAt: updated.createdAt.toISOString(),
    };
  },

  async listAddresses(userId: string): Promise<CustomerAddress[]> {
    const rows = await prisma.address.findMany({
      where: { userId },
      orderBy: [{ isDefault: "desc" }, { updatedAt: "desc" }],
      select: ADDRESS_SELECT,
    });

    return rows.map(mapAddress);
  },

  async getAddressById(userId: string, addressId: string): Promise<CustomerAddress> {
    const row = await prisma.address.findUnique({
      where: { id: addressId },
      select: ADDRESS_SELECT,
    });

    if (!row) {
      throw new DomainError("ADDRESS_NOT_FOUND", "Delivery address not found.", 404);
    }
    if (row.userId !== userId) {
      throw new AuthorizationError("FORBIDDEN", "Access denied for this delivery address.", 403);
    }

    return mapAddress(row);
  },

  async createAddress(
    userId: string,
    input: AddressInput,
    meta?: RequestAuditMeta
  ): Promise<CustomerAddress> {
    const created = await prisma.$transaction(async (tx) => {
      await lockUserForAddressMutation(tx, userId);

      const existingCount = await tx.address.count({ where: { userId } });
      if (existingCount >= MAX_ADDRESSES_PER_USER) {
        throw new DomainError(
          "ADDRESS_LIMIT_REACHED",
          `You can store up to ${MAX_ADDRESSES_PER_USER} delivery addresses.`,
          400
        );
      }

      const makeDefault = input.isDefault || existingCount === 0;
      if (makeDefault) {
        await tx.address.updateMany({
          where: { userId, isDefault: true },
          data: { isDefault: false },
        });
      }

      return tx.address.create({
        data: {
          userId,
          label: input.label,
          recipientName: input.recipientName,
          phone: input.phone,
          line1: input.line1,
          line2: input.line2,
          landmark: input.landmark,
          city: input.city,
          state: input.state,
          postalCode: input.postalCode,
          country: input.country,
          isDefault: makeDefault,
        },
        select: ADDRESS_SELECT,
      });
    });

    await recordAuditLog({
      actorId: userId,
      actorRole: meta?.actorRole ?? null,
      action: "ADDRESS_CREATED",
      entityType: "Address",
      entityId: created.id,
      metadata: { label: created.label, city: created.city, isDefault: created.isDefault },
      ipAddress: meta?.ipAddress ?? null,
      userAgent: meta?.userAgent ?? null,
    });

    return mapAddress(created);
  },

  async updateAddress(
    userId: string,
    addressId: string,
    input: AddressInput,
    meta?: RequestAuditMeta
  ): Promise<CustomerAddress> {
    const updated = await prisma.$transaction(async (tx) => {
      await lockUserForAddressMutation(tx, userId);

      const existing = await tx.address.findUnique({
        where: { id: addressId },
        select: { id: true, userId: true, isDefault: true },
      });
      if (!existing) {
        throw new DomainError("ADDRESS_NOT_FOUND", "Delivery address not found.", 404);
      }
      if (existing.userId !== userId) {
        throw new AuthorizationError("FORBIDDEN", "Access denied for this delivery address.", 403);
      }

      let nextDefault = input.isDefault;
      if (input.isDefault) {
        await tx.address.updateMany({
          where: { userId, isDefault: true, id: { not: addressId } },
          data: { isDefault: false },
        });
      } else if (existing.isDefault) {
        const otherAddress = await tx.address.findFirst({
          where: { userId, id: { not: addressId } },
          orderBy: { updatedAt: "desc" },
          select: { id: true },
        });
        if (otherAddress) {
          await tx.address.update({
            where: { id: otherAddress.id },
            data: { isDefault: true },
          });
        } else {
          // Single remaining address stays default
          nextDefault = true;
        }
      }

      return tx.address.update({
        where: { id: addressId },
        data: {
          label: input.label,
          recipientName: input.recipientName,
          phone: input.phone,
          line1: input.line1,
          line2: input.line2,
          landmark: input.landmark,
          city: input.city,
          state: input.state,
          postalCode: input.postalCode,
          country: input.country,
          isDefault: nextDefault,
        },
        select: ADDRESS_SELECT,
      });
    });

    await recordAuditLog({
      actorId: userId,
      actorRole: meta?.actorRole ?? null,
      action: "ADDRESS_UPDATED",
      entityType: "Address",
      entityId: updated.id,
      metadata: { label: updated.label, city: updated.city, isDefault: updated.isDefault },
      ipAddress: meta?.ipAddress ?? null,
      userAgent: meta?.userAgent ?? null,
    });

    return mapAddress(updated);
  },

  async setDefaultAddress(
    userId: string,
    addressId: string,
    meta?: RequestAuditMeta
  ): Promise<CustomerAddress> {
    const updated = await prisma.$transaction(async (tx) => {
      await lockUserForAddressMutation(tx, userId);

      const existing = await tx.address.findUnique({
        where: { id: addressId },
        select: { id: true, userId: true },
      });
      if (!existing) {
        throw new DomainError("ADDRESS_NOT_FOUND", "Delivery address not found.", 404);
      }
      if (existing.userId !== userId) {
        throw new AuthorizationError("FORBIDDEN", "Access denied for this delivery address.", 403);
      }

      await tx.address.updateMany({
        where: { userId, isDefault: true, id: { not: addressId } },
        data: { isDefault: false },
      });

      return tx.address.update({
        where: { id: addressId },
        data: { isDefault: true },
        select: ADDRESS_SELECT,
      });
    });

    await recordAuditLog({
      actorId: userId,
      actorRole: meta?.actorRole ?? null,
      action: "ADDRESS_DEFAULT_CHANGED",
      entityType: "Address",
      entityId: updated.id,
      metadata: { label: updated.label },
      ipAddress: meta?.ipAddress ?? null,
      userAgent: meta?.userAgent ?? null,
    });

    return mapAddress(updated);
  },

  async deleteAddress(userId: string, addressId: string, meta?: RequestAuditMeta): Promise<void> {
    await prisma.$transaction(async (tx) => {
      await lockUserForAddressMutation(tx, userId);

      const existing = await tx.address.findUnique({
        where: { id: addressId },
        select: { id: true, userId: true, isDefault: true, label: true },
      });
      if (!existing) {
        throw new DomainError("ADDRESS_NOT_FOUND", "Delivery address not found.", 404);
      }
      if (existing.userId !== userId) {
        throw new AuthorizationError("FORBIDDEN", "Access denied for this delivery address.", 403);
      }

      await tx.address.delete({ where: { id: addressId } });

      if (existing.isDefault) {
        const replacement = await tx.address.findFirst({
          where: { userId },
          orderBy: { updatedAt: "desc" },
          select: { id: true },
        });
        if (replacement) {
          await tx.address.update({
            where: { id: replacement.id },
            data: { isDefault: true },
          });
        }
      }
    });

    await recordAuditLog({
      actorId: userId,
      actorRole: meta?.actorRole ?? null,
      action: "ADDRESS_DELETED",
      entityType: "Address",
      entityId: addressId,
      metadata: {},
      ipAddress: meta?.ipAddress ?? null,
      userAgent: meta?.userAgent ?? null,
    });
  },
};
