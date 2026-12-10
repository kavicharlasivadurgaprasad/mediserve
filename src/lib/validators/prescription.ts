import { z } from "zod";

export const uploadPrescriptionMetaSchema = z.object({
  patientName: z
    .string()
    .trim()
    .min(2, "Patient name must be at least 2 characters.")
    .max(100, "Patient name cannot exceed 100 characters."),
  doctorName: z
    .string()
    .trim()
    .min(2, "Prescribing clinician name must be at least 2 characters.")
    .max(100, "Clinician name cannot exceed 100 characters."),
  issuedAt: z.string().refine((val) => {
    const dt = new Date(val);
    if (Number.isNaN(dt.getTime())) return false;
    const now = Date.now();
    const minPast = now - 180 * 24 * 60 * 60 * 1000;
    return dt.getTime() <= now + 24 * 60 * 60 * 1000 && dt.getTime() >= minPast;
  }, "Prescription issue date must be valid and within the last 180 days."),
  customerNotes: z
    .string()
    .trim()
    .max(400, "Customer notes cannot exceed 400 characters.")
    .optional(),
});

export const pharmacistDecisionSchema = z
  .object({
    action: z.enum(["START_REVIEW", "APPROVE", "REJECT", "REQUEST_RESUBMISSION"]),
    expectedVersion: z.number().int().positive().optional(),
    feedback: z.string().trim().max(600).optional(),
    internalNotes: z.string().trim().max(600).optional(),
    expiresInDays: z.number().int().min(7).max(180).default(30),
    approvedItems: z
      .array(
        z.object({
          medicineId: z.string().cuid("Invalid medicine reference."),
          approvedQuantity: z.number().int().min(1).max(20),
          notes: z.string().trim().max(200).optional(),
        })
      )
      .max(20)
      .optional(),
  })
  .superRefine((val, ctx) => {
    if (val.action === "APPROVE") {
      if (!val.approvedItems || val.approvedItems.length === 0) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["approvedItems"],
          message: "Select at least one prescription medicine and quantity to approve.",
        });
      }
    }
    if (val.action === "REJECT" || val.action === "REQUEST_RESUBMISSION") {
      if (!val.feedback || val.feedback.trim().length < 5) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["feedback"],
          message: "Feedback reason (minimum 5 characters) is required.",
        });
      }
    }
  });

export type UploadPrescriptionMetaInput = z.infer<typeof uploadPrescriptionMetaSchema>;
export type PharmacistDecisionInput = z.infer<typeof pharmacistDecisionSchema>;
