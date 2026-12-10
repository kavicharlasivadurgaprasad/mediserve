import { PrescriptionStatus } from "@prisma/client";
import { DomainError } from "@/lib/domain/errors";

const ALLOWED_TRANSITIONS: Record<PrescriptionStatus, ReadonlyArray<PrescriptionStatus>> = {
  PENDING_REVIEW: [PrescriptionStatus.UNDER_REVIEW, PrescriptionStatus.EXPIRED],
  UNDER_REVIEW: [
    PrescriptionStatus.APPROVED,
    PrescriptionStatus.REJECTED,
    PrescriptionStatus.RESUBMISSION_REQUIRED,
    PrescriptionStatus.EXPIRED,
  ],
  RESUBMISSION_REQUIRED: [PrescriptionStatus.PENDING_REVIEW, PrescriptionStatus.EXPIRED],
  APPROVED: [PrescriptionStatus.EXPIRED],
  REJECTED: [],
  EXPIRED: [],
};

export function assertValidPrescriptionTransition(
  fromStatus: PrescriptionStatus,
  toStatus: PrescriptionStatus,
  feedback?: string | null
): void {
  if (fromStatus === toStatus) {
    throw new DomainError(
      "INVALID_STATUS_TRANSITION",
      `Prescription is already in ${toStatus} state.`,
      409
    );
  }

  const allowed = ALLOWED_TRANSITIONS[fromStatus] ?? [];
  if (!allowed.includes(toStatus)) {
    throw new DomainError(
      "INVALID_STATUS_TRANSITION",
      `Transition from ${fromStatus} to ${toStatus} is not permitted.`,
      409
    );
  }

  if (
    (toStatus === PrescriptionStatus.REJECTED ||
      toStatus === PrescriptionStatus.RESUBMISSION_REQUIRED) &&
    (!feedback || feedback.trim().length < 5)
  ) {
    throw new DomainError(
      "FEEDBACK_REQUIRED",
      "A clear pharmacist feedback reason (minimum 5 characters) is required when rejecting or requesting resubmission.",
      400
    );
  }
}
