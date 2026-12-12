import crypto from "node:crypto";
import { Prisma, PrescriptionStatus, UserRole } from "@prisma/client";
import { recordAuditLog } from "@/lib/audit";
import { prisma } from "@/lib/db";
import { DomainError } from "@/lib/domain/errors";
import {
  inspectDocumentQuarantineBoundary,
  sanitizeDisplayFilename,
} from "@/lib/domain/prescription-file";
import { assertValidPrescriptionTransition } from "@/lib/domain/prescription-state-machine";
import { getEnv } from "@/lib/env";
import { logger } from "@/lib/logger";
import { AuthenticatedActor } from "@/lib/rbac";
import { getPrescriptionStorage } from "@/lib/storage/s3-storage";
import type {
  PharmacistDecisionInput,
  UploadPrescriptionMetaInput,
} from "@/lib/validators/prescription";
import type {
  CartPrescriptionEligibility,
  CartRxMedicineEligibility,
  CartSnapshot,
  CheckoutEligibilityCode,
  PrescriptionView,
} from "@/types";

const PRESCRIPTION_FULL_SELECT = {
  id: true,
  referenceCode: true,
  customerId: true,
  patientName: true,
  doctorName: true,
  issuedAt: true,
  expiresAt: true,
  customerNotes: true,
  status: true,
  assignedPharmacistId: true,
  assignedAt: true,
  reviewedById: true,
  reviewedAt: true,
  reviewNotes: true,
  version: true,
  createdAt: true,
  updatedAt: true,
  customer: {
    select: {
      name: true,
      email: true,
    },
  },
  assignedPharmacist: {
    select: {
      name: true,
    },
  },
  reviewedBy: {
    select: {
      name: true,
    },
  },
  documents: {
    orderBy: [{ version: "desc" }, { createdAt: "desc" }],
    select: {
      id: true,
      version: true,
      originalFilename: true,
      mimeType: true,
      fileSizeBytes: true,
      fileSha256: true,
      scanStatus: true,
      isActive: true,
      createdAt: true,
    },
  },
  reviews: {
    orderBy: { createdAt: "asc" },
    select: {
      id: true,
      fromStatus: true,
      toStatus: true,
      feedback: true,
      createdAt: true,
      reviewer: {
        select: {
          name: true,
        },
      },
    },
  },
  approvedMedicines: {
    orderBy: { createdAt: "asc" },
    select: {
      id: true,
      medicineId: true,
      approvedQuantity: true,
      notes: true,
      medicine: {
        select: {
          slug: true,
          name: true,
          strength: true,
          packSize: true,
        },
      },
    },
  },
} satisfies Prisma.PrescriptionSelect;

type PrescriptionRow = Prisma.PrescriptionGetPayload<{
  select: typeof PRESCRIPTION_FULL_SELECT;
}>;

function generateReferenceCode(): string {
  const token = crypto.randomBytes(3).toString("hex").toUpperCase();
  const stamp = new Date().toISOString().slice(2, 10).replace(/-/g, "");
  return `RX-${stamp}-${token}`;
}

function mapPrescriptionRow(
  row: PrescriptionRow,
  includeCustomerIdentity = false
): PrescriptionView {
  return {
    id: row.id,
    referenceCode: row.referenceCode,
    customerId: row.customerId,
    ...(includeCustomerIdentity
      ? {
          customerName: row.customer.name,
          customerEmail: row.customer.email,
        }
      : {}),
    patientName: row.patientName,
    doctorName: row.doctorName,
    issuedAt: row.issuedAt.toISOString(),
    expiresAt: row.expiresAt.toISOString(),
    customerNotes: row.customerNotes,
    status: row.status,
    assignedPharmacistId: row.assignedPharmacistId,
    assignedPharmacistName: row.assignedPharmacist?.name ?? null,
    assignedAt: row.assignedAt?.toISOString() ?? null,
    reviewedByName: row.reviewedBy?.name ?? null,
    reviewedAt: row.reviewedAt?.toISOString() ?? null,
    reviewNotes: row.reviewNotes,
    version: row.version,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
    documents: row.documents.map((doc) => ({
      id: doc.id,
      version: doc.version,
      originalFilename: doc.originalFilename,
      mimeType: doc.mimeType,
      fileSizeBytes: doc.fileSizeBytes,
      fileSha256: doc.fileSha256,
      scanStatus: doc.scanStatus,
      isActive: doc.isActive,
      createdAt: doc.createdAt.toISOString(),
      streamUrl: `/api/prescriptions/${row.id}/file?documentId=${doc.id}`,
    })),
    reviews: row.reviews.map((rev) => ({
      id: rev.id,
      reviewerName: rev.reviewer.name,
      fromStatus: rev.fromStatus,
      toStatus: rev.toStatus,
      feedback: rev.feedback,
      createdAt: rev.createdAt.toISOString(),
    })),
    approvedMedicines: row.approvedMedicines.map((item) => ({
      id: item.id,
      medicineId: item.medicineId,
      medicineSlug: item.medicine.slug,
      medicineName: item.medicine.name,
      strength: item.medicine.strength,
      packSize: item.medicine.packSize,
      approvedQuantity: item.approvedQuantity,
      notes: item.notes,
    })),
  };
}

export interface AuditRequestContext {
  ipAddress?: string | null;
  userAgent?: string | null;
}

export const prescriptionServerService = {
  async createPrescriptionUpload(params: {
    actor: AuthenticatedActor;
    meta: UploadPrescriptionMetaInput;
    fileBuffer: Buffer;
    claimedMimeType?: string | null;
    originalFilename?: string | null;
    requestContext?: AuditRequestContext;
  }): Promise<PrescriptionView> {
    const env = getEnv();
    const validated = inspectDocumentQuarantineBoundary({
      buffer: params.fileBuffer,
      claimedMimeType: params.claimedMimeType,
      maxBytes: env.PRESCRIPTION_MAX_BYTES,
    });

    const storage = getPrescriptionStorage();
    const prescriptionId = `rx_${crypto.randomUUID().replace(/-/g, "").slice(0, 22)}`;
    const storageKey = storage.generatePrescriptionKey(
      params.actor.userId,
      prescriptionId,
      validated.extension
    );
    const displayFilename = sanitizeDisplayFilename(params.originalFilename, validated.extension);
    const issuedAtDate = new Date(params.meta.issuedAt);
    const defaultExpiry = new Date(issuedAtDate.getTime() + 180 * 24 * 60 * 60 * 1000);

    await storage.putPrivateObject({
      key: storageKey,
      body: params.fileBuffer,
      contentType: validated.validatedMimeType,
      sha256: validated.fileSha256,
    });

    try {
      const created = await prisma.$transaction(async (tx) => {
        const record = await tx.prescription.create({
          data: {
            id: prescriptionId,
            referenceCode: generateReferenceCode(),
            customerId: params.actor.userId,
            patientName: params.meta.patientName,
            doctorName: params.meta.doctorName,
            issuedAt: issuedAtDate,
            expiresAt: defaultExpiry,
            customerNotes: params.meta.customerNotes ?? null,
            status: PrescriptionStatus.PENDING_REVIEW,
            documents: {
              create: {
                uploadedById: params.actor.userId,
                version: 1,
                storageBucket: storage.bucket,
                storageKey,
                originalFilename: displayFilename,
                mimeType: validated.validatedMimeType,
                fileSizeBytes: validated.fileSizeBytes,
                fileSha256: validated.fileSha256,
                scanStatus: validated.scanStatus,
                isActive: true,
              },
            },
          },
          select: PRESCRIPTION_FULL_SELECT,
        });

        await tx.auditLog.create({
          data: {
            actorId: params.actor.userId,
            actorRole: params.actor.role,
            action: "PRESCRIPTION_UPLOADED",
            entityType: "Prescription",
            entityId: record.id,
            metadata: {
              referenceCode: record.referenceCode,
              mimeType: validated.validatedMimeType,
              fileSizeBytes: validated.fileSizeBytes,
              fileSha256: validated.fileSha256,
              scanStatus: validated.scanStatus,
              version: 1,
            },
            ipAddress: params.requestContext?.ipAddress ?? null,
            userAgent: params.requestContext?.userAgent ?? null,
          },
        });

        return record;
      });

      return mapPrescriptionRow(created, false);
    } catch (err) {
      // Remove orphaned object from MinIO/S3 if PostgreSQL write fails
      try {
        await storage.deletePrivateObject(storageKey);
      } catch (cleanupErr) {
        logger.error("Failed to cleanup orphaned prescription object after DB failure", {
          storageKey,
          reason: cleanupErr instanceof Error ? cleanupErr.message : "unknown_error",
        });
      }
      throw err;
    }
  },

  async resubmitPrescriptionDocument(params: {
    actor: AuthenticatedActor;
    prescriptionId: string;
    fileBuffer: Buffer;
    claimedMimeType?: string | null;
    originalFilename?: string | null;
    customerNotes?: string;
    requestContext?: AuditRequestContext;
  }): Promise<PrescriptionView> {
    const existing = await prisma.prescription.findUnique({
      where: { id: params.prescriptionId },
      select: {
        id: true,
        customerId: true,
        status: true,
        version: true,
        referenceCode: true,
        documents: {
          orderBy: { version: "desc" },
          take: 1,
          select: { version: true },
        },
      },
    });

    if (!existing) {
      throw new DomainError("NOT_FOUND", "Prescription not found.", 404);
    }

    if (existing.customerId !== params.actor.userId) {
      await recordAuditLog({
        actorId: params.actor.userId,
        actorRole: params.actor.role,
        action: "PRESCRIPTION_ACCESS_DENIED",
        entityType: "Prescription",
        entityId: existing.id,
        metadata: { operation: "resubmit", reason: "not_owner" },
        ipAddress: params.requestContext?.ipAddress ?? null,
        userAgent: params.requestContext?.userAgent ?? null,
      });
      throw new DomainError("FORBIDDEN", "Access denied for this prescription.", 403);
    }

    assertValidPrescriptionTransition(existing.status, PrescriptionStatus.PENDING_REVIEW);

    const env = getEnv();
    const validated = inspectDocumentQuarantineBoundary({
      buffer: params.fileBuffer,
      claimedMimeType: params.claimedMimeType,
      maxBytes: env.PRESCRIPTION_MAX_BYTES,
    });

    const storage = getPrescriptionStorage();
    const nextDocVersion = (existing.documents[0]?.version ?? 0) + 1;
    const storageKey = storage.generatePrescriptionKey(
      params.actor.userId,
      existing.id,
      validated.extension
    );
    const displayFilename = sanitizeDisplayFilename(params.originalFilename, validated.extension);

    await storage.putPrivateObject({
      key: storageKey,
      body: params.fileBuffer,
      contentType: validated.validatedMimeType,
      sha256: validated.fileSha256,
    });

    try {
      const updated = await prisma.$transaction(async (tx) => {
        await tx.prescriptionDocument.updateMany({
          where: { prescriptionId: existing.id, isActive: true },
          data: { isActive: false },
        });

        await tx.prescriptionDocument.create({
          data: {
            prescriptionId: existing.id,
            uploadedById: params.actor.userId,
            version: nextDocVersion,
            storageBucket: storage.bucket,
            storageKey,
            originalFilename: displayFilename,
            mimeType: validated.validatedMimeType,
            fileSizeBytes: validated.fileSizeBytes,
            fileSha256: validated.fileSha256,
            scanStatus: validated.scanStatus,
            isActive: true,
          },
        });

        await tx.prescriptionReview.create({
          data: {
            prescriptionId: existing.id,
            reviewerId: params.actor.userId,
            fromStatus: existing.status,
            toStatus: PrescriptionStatus.PENDING_REVIEW,
            feedback: "Customer uploaded an updated prescription document for re-verification.",
          },
        });

        const nextRecord = await tx.prescription.update({
          where: { id: existing.id },
          data: {
            status: PrescriptionStatus.PENDING_REVIEW,
            customerNotes: params.customerNotes ?? undefined,
            assignedPharmacistId: null,
            assignedAt: null,
            version: { increment: 1 },
          },
          select: PRESCRIPTION_FULL_SELECT,
        });

        await tx.auditLog.create({
          data: {
            actorId: params.actor.userId,
            actorRole: params.actor.role,
            action: "PRESCRIPTION_RESUBMITTED",
            entityType: "Prescription",
            entityId: existing.id,
            metadata: {
              referenceCode: existing.referenceCode,
              documentVersion: nextDocVersion,
              mimeType: validated.validatedMimeType,
              fileSizeBytes: validated.fileSizeBytes,
              fileSha256: validated.fileSha256,
            },
            ipAddress: params.requestContext?.ipAddress ?? null,
            userAgent: params.requestContext?.userAgent ?? null,
          },
        });

        return nextRecord;
      });

      return mapPrescriptionRow(updated, false);
    } catch (err) {
      try {
        await storage.deletePrivateObject(storageKey);
      } catch {
        // Ignore secondary cleanup error
      }
      throw err;
    }
  },

  async listCustomerPrescriptions(customerId: string): Promise<PrescriptionView[]> {
    const rows = await prisma.prescription.findMany({
      where: { customerId },
      orderBy: { createdAt: "desc" },
      select: PRESCRIPTION_FULL_SELECT,
    });
    return rows.map((r) => mapPrescriptionRow(r, false));
  },

  async listPharmacistQueue(statusFilter?: PrescriptionStatus): Promise<PrescriptionView[]> {
    const rows = await prisma.prescription.findMany({
      where: statusFilter ? { status: statusFilter } : undefined,
      orderBy: [{ status: "asc" }, { createdAt: "asc" }],
      select: PRESCRIPTION_FULL_SELECT,
    });
    return rows.map((r) => mapPrescriptionRow(r, true));
  },

  async queryPharmacistQueue(
    pharmacistId: string,
    params: {
      search?: string;
      status?: "ALL" | PrescriptionStatus;
      assignment?: "ALL" | "UNASSIGNED" | "MINE";
      dateFrom?: string;
      dateTo?: string;
      page?: number;
      pageSize?: number;
    } = {}
  ) {
    const page = Math.max(1, params.page ?? 1);
    const pageSize = Math.min(30, Math.max(1, params.pageSize ?? 10));
    const where: Prisma.PrescriptionWhereInput = {};

    if (params.status && params.status !== "ALL") {
      where.status = params.status;
    }
    if (params.assignment === "UNASSIGNED") {
      where.assignedPharmacistId = null;
    } else if (params.assignment === "MINE") {
      where.assignedPharmacistId = pharmacistId;
    }
    if (params.search && params.search.trim().length > 0) {
      const q = params.search.trim();
      where.OR = [
        { referenceCode: { contains: q, mode: "insensitive" } },
        { patientName: { contains: q, mode: "insensitive" } },
        { doctorName: { contains: q, mode: "insensitive" } },
      ];
    }
    if (params.dateFrom || params.dateTo) {
      where.createdAt = {
        ...(params.dateFrom ? { gte: new Date(`${params.dateFrom}T00:00:00.000Z`) } : {}),
        ...(params.dateTo ? { lte: new Date(`${params.dateTo}T23:59:59.999Z`) } : {}),
      };
    }

    const [
      total,
      rows,
      allCount,
      pendingCount,
      underCount,
      mineCount,
      approvedCount,
      resubmissionCount,
      rejectedCount,
    ] = await Promise.all([
      prisma.prescription.count({ where }),
      prisma.prescription.findMany({
        where,
        orderBy: [{ status: "asc" }, { createdAt: "desc" }],
        skip: (page - 1) * pageSize,
        take: pageSize,
        select: PRESCRIPTION_FULL_SELECT,
      }),
      prisma.prescription.count(),
      prisma.prescription.count({ where: { status: PrescriptionStatus.PENDING_REVIEW } }),
      prisma.prescription.count({ where: { status: PrescriptionStatus.UNDER_REVIEW } }),
      prisma.prescription.count({ where: { assignedPharmacistId: pharmacistId } }),
      prisma.prescription.count({ where: { status: PrescriptionStatus.APPROVED } }),
      prisma.prescription.count({ where: { status: PrescriptionStatus.RESUBMISSION_REQUIRED } }),
      prisma.prescription.count({ where: { status: PrescriptionStatus.REJECTED } }),
    ]);

    return {
      items: rows.map((r) => mapPrescriptionRow(r, true)),
      total,
      page,
      pageSize,
      totalPages: Math.max(1, Math.ceil(total / pageSize)),
      counts: {
        all: allCount,
        pendingReview: pendingCount,
        underReview: underCount,
        assignedToMe: mineCount,
        approved: approvedCount,
        resubmissionRequired: resubmissionCount,
        rejected: rejectedCount,
      },
    };
  },

  async getPrescriptionForActor(
    actor: AuthenticatedActor,
    prescriptionId: string,
    requestContext?: AuditRequestContext
  ): Promise<PrescriptionView> {
    const row = await prisma.prescription.findUnique({
      where: { id: prescriptionId },
      select: PRESCRIPTION_FULL_SELECT,
    });

    if (!row) {
      throw new DomainError("NOT_FOUND", "Prescription not found.", 404);
    }

    const canView =
      row.customerId === actor.userId ||
      actor.role === UserRole.PHARMACIST ||
      actor.role === UserRole.ADMIN;

    if (!canView) {
      await recordAuditLog({
        actorId: actor.userId,
        actorRole: actor.role,
        action: "PRESCRIPTION_ACCESS_DENIED",
        entityType: "Prescription",
        entityId: row.id,
        metadata: { operation: "read_metadata" },
        ipAddress: requestContext?.ipAddress ?? null,
        userAgent: requestContext?.userAgent ?? null,
      });
      throw new DomainError("FORBIDDEN", "Access denied for this prescription.", 403);
    }

    return mapPrescriptionRow(
      row,
      actor.role === UserRole.PHARMACIST || actor.role === UserRole.ADMIN
    );
  },

  async streamAuthorizedPrescriptionDocument(params: {
    actor: AuthenticatedActor;
    prescriptionId: string;
    documentId?: string;
    requestContext?: AuditRequestContext;
  }): Promise<{
    bytes: Uint8Array;
    mimeType: string;
    downloadFilename: string;
  }> {
    const rx = await prisma.prescription.findUnique({
      where: { id: params.prescriptionId },
      select: {
        id: true,
        customerId: true,
        referenceCode: true,
        documents: {
          orderBy: [{ isActive: "desc" }, { version: "desc" }],
          select: {
            id: true,
            storageKey: true,
            mimeType: true,
            scanStatus: true,
            version: true,
          },
        },
      },
    });

    if (!rx) {
      throw new DomainError("NOT_FOUND", "Prescription not found.", 404);
    }

    const isOwner = rx.customerId === params.actor.userId;
    const isPharmacistOrAdmin =
      params.actor.role === UserRole.PHARMACIST || params.actor.role === UserRole.ADMIN;

    if (!isOwner && !isPharmacistOrAdmin) {
      await recordAuditLog({
        actorId: params.actor.userId,
        actorRole: params.actor.role,
        action: "PRESCRIPTION_ACCESS_DENIED",
        entityType: "Prescription",
        entityId: rx.id,
        metadata: { operation: "stream_document", reason: "role_or_ownership_denied" },
        ipAddress: params.requestContext?.ipAddress ?? null,
        userAgent: params.requestContext?.userAgent ?? null,
      });
      throw new DomainError(
        "FORBIDDEN",
        "You are not authorized to view this prescription file.",
        403
      );
    }

    const doc = params.documentId
      ? rx.documents.find((d) => d.id === params.documentId)
      : rx.documents[0];

    if (!doc) {
      throw new DomainError("NOT_FOUND", "Prescription document was not found.", 404);
    }

    if (doc.scanStatus === "QUARANTINED") {
      throw new DomainError(
        "DOCUMENT_QUARANTINED",
        "This document is quarantined and cannot be streamed.",
        403
      );
    }

    const storage = getPrescriptionStorage();
    const obj = await storage.getPrivateObjectBytes(doc.storageKey);

    await recordAuditLog({
      actorId: params.actor.userId,
      actorRole: params.actor.role,
      action: "PRESCRIPTION_DOCUMENT_VIEWED",
      entityType: "PrescriptionDocument",
      entityId: doc.id,
      metadata: {
        prescriptionId: rx.id,
        referenceCode: rx.referenceCode,
        documentVersion: doc.version,
        mimeType: doc.mimeType,
      },
      ipAddress: params.requestContext?.ipAddress ?? null,
      userAgent: params.requestContext?.userAgent ?? null,
    });

    const ext =
      doc.mimeType === "application/pdf" ? "pdf" : doc.mimeType === "image/png" ? "png" : "jpg";
    return {
      bytes: obj.body,
      mimeType: doc.mimeType,
      downloadFilename: `${rx.referenceCode}-v${doc.version}.${ext}`,
    };
  },

  async applyPharmacistDecision(params: {
    actor: AuthenticatedActor;
    prescriptionId: string;
    input: PharmacistDecisionInput;
    requestContext?: AuditRequestContext;
  }): Promise<PrescriptionView> {
    if (params.actor.role !== UserRole.PHARMACIST) {
      await recordAuditLog({
        actorId: params.actor.userId,
        actorRole: params.actor.role,
        action: "PRESCRIPTION_REVIEW_FORBIDDEN",
        entityType: "Prescription",
        entityId: params.prescriptionId,
        metadata: { attemptedAction: params.input.action },
        ipAddress: params.requestContext?.ipAddress ?? null,
        userAgent: params.requestContext?.userAgent ?? null,
      });
      throw new DomainError(
        "FORBIDDEN",
        "Only licensed pharmacist accounts can review or approve prescriptions.",
        403
      );
    }

    const actionToStatus: Record<PharmacistDecisionInput["action"], PrescriptionStatus> = {
      START_REVIEW: PrescriptionStatus.UNDER_REVIEW,
      APPROVE: PrescriptionStatus.APPROVED,
      REJECT: PrescriptionStatus.REJECTED,
      REQUEST_RESUBMISSION: PrescriptionStatus.RESUBMISSION_REQUIRED,
    };

    const actionToAudit: Record<PharmacistDecisionInput["action"], string> = {
      START_REVIEW: "PRESCRIPTION_REVIEW_STARTED",
      APPROVE: "PRESCRIPTION_APPROVED",
      REJECT: "PRESCRIPTION_REJECTED",
      REQUEST_RESUBMISSION: "PRESCRIPTION_RESUBMISSION_REQUESTED",
    };

    const targetStatus = actionToStatus[params.input.action];

    return prisma.$transaction(async (tx) => {
      // Lock prescription row to prevent concurrent conflicting review decisions
      await tx.$queryRaw`SELECT id FROM "Prescription" WHERE id = ${params.prescriptionId} FOR UPDATE`;

      const rx = await tx.prescription.findUnique({
        where: { id: params.prescriptionId },
        select: {
          id: true,
          referenceCode: true,
          customerId: true,
          status: true,
          assignedPharmacistId: true,
          version: true,
        },
      });

      if (!rx) {
        throw new DomainError("NOT_FOUND", "Prescription not found.", 404);
      }

      if (
        params.input.expectedVersion !== undefined &&
        rx.version !== params.input.expectedVersion
      ) {
        throw new DomainError(
          "CONFLICT",
          "This prescription was updated by another reviewer. Refresh and review the latest version.",
          409
        );
      }

      if (
        rx.assignedPharmacistId &&
        rx.assignedPharmacistId !== params.actor.userId &&
        rx.status === PrescriptionStatus.UNDER_REVIEW
      ) {
        throw new DomainError(
          "REVIEW_LOCKED_BY_OTHER",
          "Another pharmacist is actively reviewing this prescription.",
          409
        );
      }

      assertValidPrescriptionTransition(rx.status, targetStatus, params.input.feedback);

      let approvedMedRows: Array<{
        medicineId: string;
        approvedQuantity: number;
        notes: string | null;
      }> = [];

      if (targetStatus === PrescriptionStatus.APPROVED) {
        const items = params.input.approvedItems ?? [];
        const uniqueMedicineIds = [...new Set(items.map((item) => item.medicineId))];

        const dbMeds = await tx.medicine.findMany({
          where: {
            id: { in: uniqueMedicineIds },
            isActive: true,
          },
          select: { id: true, requiresPrescription: true, name: true },
        });

        if (dbMeds.length !== uniqueMedicineIds.length) {
          throw new DomainError(
            "INVALID_MEDICINE",
            "One or more selected medicines are inactive or do not exist.",
            400
          );
        }

        const rxOnlyCheck = dbMeds.filter((m) => !m.requiresPrescription);
        if (rxOnlyCheck.length > 0) {
          throw new DomainError(
            "NOT_RX_MEDICINE",
            `OTC item ${rxOnlyCheck[0]?.name ?? ""} does not require prescription approval.`,
            400
          );
        }

        approvedMedRows = items.map((item) => ({
          medicineId: item.medicineId,
          approvedQuantity: item.approvedQuantity,
          notes: item.notes ?? null,
        }));

        await tx.prescriptionMedicineApproval.deleteMany({
          where: { prescriptionId: rx.id },
        });
        await tx.prescriptionMedicineApproval.createMany({
          data: approvedMedRows.map((entry) => ({
            prescriptionId: rx.id,
            medicineId: entry.medicineId,
            approvedQuantity: entry.approvedQuantity,
            notes: entry.notes,
          })),
        });
      }

      const now = new Date();
      const nextExpiresAt =
        targetStatus === PrescriptionStatus.APPROVED
          ? new Date(now.getTime() + params.input.expiresInDays * 24 * 60 * 60 * 1000)
          : undefined;

      await tx.prescriptionReview.create({
        data: {
          prescriptionId: rx.id,
          reviewerId: params.actor.userId,
          fromStatus: rx.status,
          toStatus: targetStatus,
          feedback: params.input.feedback ?? null,
          internalNotes: params.input.internalNotes ?? null,
        },
      });

      const updated = await tx.prescription.update({
        where: { id: rx.id },
        data: {
          status: targetStatus,
          assignedPharmacistId: params.actor.userId,
          assignedAt: rx.status === PrescriptionStatus.PENDING_REVIEW ? now : undefined,
          reviewedById:
            targetStatus === PrescriptionStatus.UNDER_REVIEW ? undefined : params.actor.userId,
          reviewedAt: targetStatus === PrescriptionStatus.UNDER_REVIEW ? undefined : now,
          reviewNotes:
            targetStatus === PrescriptionStatus.UNDER_REVIEW
              ? undefined
              : (params.input.feedback ?? "Approved after pharmacist review."),
          expiresAt: nextExpiresAt,
          version: { increment: 1 },
        },
        select: PRESCRIPTION_FULL_SELECT,
      });

      await tx.auditLog.create({
        data: {
          actorId: params.actor.userId,
          actorRole: params.actor.role,
          action: actionToAudit[params.input.action],
          entityType: "Prescription",
          entityId: rx.id,
          metadata: {
            referenceCode: rx.referenceCode,
            fromStatus: rx.status,
            toStatus: targetStatus,
            approvedMedicineCount: approvedMedRows.length,
            approvedMedicines: approvedMedRows.map((m) => ({
              medicineId: m.medicineId,
              approvedQuantity: m.approvedQuantity,
            })),
          },
          ipAddress: params.requestContext?.ipAddress ?? null,
          userAgent: params.requestContext?.userAgent ?? null,
        },
      });

      return mapPrescriptionRow(updated, true);
    });
  },

  /**
   * Authoritative server-side cart prescription eligibility verification.
   * Never trusts client claims, frontend prescription toggles, or unapproved uploads.
   */
  async evaluateCartPrescriptionEligibility(
    customerId: string,
    cart: CartSnapshot,
    now: Date = new Date()
  ): Promise<CartPrescriptionEligibility> {
    if (cart.items.length === 0) {
      return {
        eligibleForCheckout: false,
        requiresPrescription: false,
        blockingReasonCode: "CART_EMPTY",
        summaryMessage: "Add medicines to your care cart before proceeding to checkout.",
        rxItemsStatus: [],
        matchedPrescriptionIds: [],
      };
    }

    if (cart.hasUnavailableItems) {
      return {
        eligibleForCheckout: false,
        requiresPrescription: cart.hasRxItems,
        blockingReasonCode: "STOCK_UNAVAILABLE",
        summaryMessage:
          "Adjust or remove out-of-stock or excess-stock items before prescription and checkout validation.",
        rxItemsStatus: [],
        matchedPrescriptionIds: [],
      };
    }

    const rxItems = cart.items.filter((item) => item.medicine.requiresPrescription);
    if (rxItems.length === 0) {
      return {
        eligibleForCheckout: true,
        requiresPrescription: false,
        blockingReasonCode: "OTC_ONLY_ELIGIBLE",
        summaryMessage: "Your cart contains only over-the-counter items and needs no prescription.",
        rxItemsStatus: [],
        matchedPrescriptionIds: [],
      };
    }

    const customerPrescriptions = await prisma.prescription.findMany({
      where: { customerId },
      orderBy: { reviewedAt: "desc" },
      select: {
        id: true,
        referenceCode: true,
        status: true,
        expiresAt: true,
        approvedMedicines: {
          select: {
            medicineId: true,
            approvedQuantity: true,
          },
        },
      },
    });

    const validApprovedPrescriptions = customerPrescriptions.filter(
      (rx) => rx.status === PrescriptionStatus.APPROVED && rx.expiresAt > now
    );

    const matchedPrescriptionIds = new Set<string>();
    const rxItemsStatus: CartRxMedicineEligibility[] = rxItems.map((item) => {
      const approvalsForMedicine = validApprovedPrescriptions
        .map((rx) => {
          const match = rx.approvedMedicines.find((a) => a.medicineId === item.medicineId);
          return match ? { rx, approvedQuantity: match.approvedQuantity } : null;
        })
        .filter(
          (x): x is { rx: (typeof validApprovedPrescriptions)[number]; approvedQuantity: number } =>
            Boolean(x)
        );

      const sufficientMatch = approvalsForMedicine.find(
        (entry) => entry.approvedQuantity >= item.quantity
      );

      if (sufficientMatch) {
        matchedPrescriptionIds.add(sufficientMatch.rx.id);
        return {
          medicineId: item.medicineId,
          medicineName: item.medicine.name,
          medicineSlug: item.medicine.slug,
          requestedQuantity: item.quantity,
          covered: true,
          approvedQuantity: sufficientMatch.approvedQuantity,
          approvedPrescriptionId: sufficientMatch.rx.id,
          approvedReferenceCode: sufficientMatch.rx.referenceCode,
          expiresAt: sufficientMatch.rx.expiresAt.toISOString(),
          reason: `Approved on ${sufficientMatch.rx.referenceCode} (up to ${sufficientMatch.approvedQuantity} units).`,
        };
      }

      const maxApprovedQty = approvalsForMedicine.reduce(
        (max, entry) => Math.max(max, entry.approvedQuantity),
        0
      );

      if (maxApprovedQty > 0 && maxApprovedQty < item.quantity) {
        return {
          medicineId: item.medicineId,
          medicineName: item.medicine.name,
          medicineSlug: item.medicine.slug,
          requestedQuantity: item.quantity,
          covered: false,
          approvedQuantity: maxApprovedQty,
          approvedPrescriptionId: null,
          approvedReferenceCode: null,
          expiresAt: null,
          reason: `Requested ${item.quantity} unit(s), but your active prescription covers only ${maxApprovedQty} unit(s).`,
        };
      }

      const anyExpiredForMed = customerPrescriptions.some(
        (rx) =>
          (rx.status === PrescriptionStatus.EXPIRED ||
            (rx.status === PrescriptionStatus.APPROVED && rx.expiresAt <= now)) &&
          rx.approvedMedicines.some((a) => a.medicineId === item.medicineId)
      );

      return {
        medicineId: item.medicineId,
        medicineName: item.medicine.name,
        medicineSlug: item.medicine.slug,
        requestedQuantity: item.quantity,
        covered: false,
        approvedQuantity: 0,
        approvedPrescriptionId: null,
        approvedReferenceCode: null,
        expiresAt: null,
        reason: anyExpiredForMed
          ? "Previous approval for this medicine has expired."
          : "No active pharmacist-approved prescription covers this medicine.",
      };
    });

    const allCovered = rxItemsStatus.every((row) => row.covered);
    if (allCovered) {
      return {
        eligibleForCheckout: true,
        requiresPrescription: true,
        blockingReasonCode: "APPROVED_COVERAGE_COMPLETE",
        summaryMessage:
          "All prescription-required items in your cart are verified by an active pharmacist approval.",
        rxItemsStatus,
        matchedPrescriptionIds: [...matchedPrescriptionIds],
      };
    }

    // Determine the clearest customer-facing blocking reason
    let blockingReasonCode: CheckoutEligibilityCode = "MISSING_PRESCRIPTION";
    let summaryMessage =
      "Upload a prescription and wait for pharmacist review before checking out Rx medicines.";

    const hasQtyExceeded = rxItemsStatus.some((r) => !r.covered && r.approvedQuantity > 0);
    const hasPending = customerPrescriptions.some(
      (rx) =>
        rx.status === PrescriptionStatus.PENDING_REVIEW ||
        rx.status === PrescriptionStatus.UNDER_REVIEW
    );
    const hasResubmission = customerPrescriptions.some(
      (rx) => rx.status === PrescriptionStatus.RESUBMISSION_REQUIRED
    );
    const hasExpired =
      customerPrescriptions.some(
        (rx) =>
          rx.status === PrescriptionStatus.EXPIRED ||
          (rx.status === PrescriptionStatus.APPROVED && rx.expiresAt <= now)
      ) && validApprovedPrescriptions.length === 0;
    const hasRejectedOnly =
      customerPrescriptions.some((rx) => rx.status === PrescriptionStatus.REJECTED) &&
      validApprovedPrescriptions.length === 0;

    if (hasQtyExceeded) {
      blockingReasonCode = "QUANTITY_EXCEEDS_APPROVED";
      summaryMessage =
        "Cart quantity exceeds your pharmacist-approved prescription limit. Reduce quantity or upload an updated prescription.";
    } else if (validApprovedPrescriptions.length > 0) {
      blockingReasonCode = "MEDICINE_NOT_COVERED";
      summaryMessage =
        "One or more Rx items in your cart are not listed on your active approved prescription.";
    } else if (hasResubmission) {
      blockingReasonCode = "RESUBMISSION_REQUIRED";
      summaryMessage =
        "Your prescription requires resubmission with a clearer document before pharmacist approval.";
    } else if (hasPending) {
      blockingReasonCode = "PENDING_REVIEW";
      summaryMessage =
        "Your uploaded prescription is awaiting pharmacist review. Checkout unlocks after approval.";
    } else if (hasExpired) {
      blockingReasonCode = "EXPIRED_ONLY";
      summaryMessage =
        "Your prior prescription approval has expired. Please upload a valid current prescription.";
    } else if (hasRejectedOnly) {
      blockingReasonCode = "REJECTED_ONLY";
      summaryMessage =
        "Your previous prescription was rejected by the reviewing pharmacist. Please upload a valid prescription.";
    }

    return {
      eligibleForCheckout: false,
      requiresPrescription: true,
      blockingReasonCode,
      summaryMessage,
      rxItemsStatus,
      matchedPrescriptionIds: [...matchedPrescriptionIds],
    };
  },
};
