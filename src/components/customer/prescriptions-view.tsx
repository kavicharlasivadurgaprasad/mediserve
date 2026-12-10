"use client";

import * as React from "react";
import Link from "next/link";
import { motion, useReducedMotion } from "motion/react";
import {
  AlertTriangle,
  Calendar,
  CheckCircle2,
  Clock,
  ExternalLink,
  Eye,
  FileText,
  FileUp,
  History,
  Loader2,
  Pill,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  UserCheck,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import type { PrescriptionDocumentItem, PrescriptionStatusValue, PrescriptionView } from "@/types";

const ALLOWED_TYPES = new Set(["application/pdf", "image/jpeg", "image/png"]);

const STATUS_META: Record<
  PrescriptionStatusValue,
  {
    label: string;
    variant: "sapphire" | "emerald" | "rx" | "neutral" | "danger";
    description: string;
  }
> = {
  PENDING_REVIEW: {
    label: "Pending Review",
    variant: "rx",
    description: "Queued privately for licensed pharmacist inspection.",
  },
  UNDER_REVIEW: {
    label: "Under Review",
    variant: "sapphire",
    description: "A pharmacist has opened your prescription for verification.",
  },
  APPROVED: {
    label: "Approved",
    variant: "emerald",
    description: "Verified for the approved prescription medicines and quantities below.",
  },
  RESUBMISSION_REQUIRED: {
    label: "Resubmission Required",
    variant: "rx",
    description: "Please upload an updated clearer file using the resubmit panel below.",
  },
  REJECTED: {
    label: "Rejected",
    variant: "danger",
    description: "This prescription was rejected and cannot authorize Rx checkout.",
  },
  EXPIRED: {
    label: "Expired",
    variant: "neutral",
    description: "Approval validity period ended. Upload a valid prescription.",
  },
};

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  const kb = bytes / 1024;
  if (kb < 1024) return `${Math.round(kb)} KB`;
  return `${(kb / 1024).toFixed(2)} MB`;
}

function formatDateLabel(iso: string): string {
  const dt = new Date(iso);
  if (Number.isNaN(dt.getTime())) return iso;
  return dt.toLocaleDateString("en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  });
}

function uploadWithProgress(
  url: string,
  formData: FormData,
  onProgress: (pct: number) => void
): Promise<{ status: number; body: Record<string, unknown> }> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open("POST", url);
    xhr.upload.onprogress = (event) => {
      if (event.lengthComputable && event.total > 0) {
        onProgress(Math.min(95, Math.round((event.loaded / event.total) * 100)));
      }
    };
    xhr.onload = () => {
      onProgress(100);
      try {
        const parsed = JSON.parse(xhr.responseText || "{}") as Record<string, unknown>;
        resolve({ status: xhr.status, body: parsed });
      } catch {
        resolve({ status: xhr.status, body: {} });
      }
    };
    xhr.onerror = () => {
      reject(new Error("Network error occurred during prescription upload."));
    };
    xhr.send(formData);
  });
}

export function PrescriptionsView({
  initialPrescriptions,
  customerName,
  maxBytes,
}: {
  initialPrescriptions: PrescriptionView[];
  customerName: string;
  maxBytes: number;
}) {
  const prefersReduced = useReducedMotion();
  const [prescriptions, setPrescriptions] =
    React.useState<PrescriptionView[]>(initialPrescriptions);

  const todayIso = React.useMemo(() => new Date().toISOString().slice(0, 10), []);
  const maxMbLabel = Math.round((maxBytes / (1024 * 1024)) * 10) / 10;

  const [patientName, setPatientName] = React.useState(customerName);
  const [doctorName, setDoctorName] = React.useState("");
  const [issuedAt, setIssuedAt] = React.useState(todayIso);
  const [customerNotes, setCustomerNotes] = React.useState("");
  const [selectedFile, setSelectedFile] = React.useState<File | null>(null);
  const [isDragging, setIsDragging] = React.useState(false);
  const [uploadProgress, setUploadProgress] = React.useState<number>(0);
  const [uploading, setUploading] = React.useState(false);
  const [errorMsg, setErrorMsg] = React.useState<string | null>(null);

  const [previewDoc, setPreviewDoc] = React.useState<{
    referenceCode: string;
    doc: PrescriptionDocumentItem;
  } | null>(null);

  const [resubmittingId, setResubmittingId] = React.useState<string | null>(null);
  const [resubmitProgress, setResubmitProgress] = React.useState<number>(0);
  const fileInputRef = React.useRef<HTMLInputElement>(null);

  const acceptCandidateFile = (file: File | undefined | null) => {
    if (!file) return;
    if (!ALLOWED_TYPES.has(file.type)) {
      setSelectedFile(null);
      setErrorMsg("Unsupported format. Please attach a valid PDF, JPG, or PNG document.");
      return;
    }
    if (file.size <= 0) {
      setSelectedFile(null);
      setErrorMsg("The selected file is empty.");
      return;
    }
    if (file.size > maxBytes) {
      setSelectedFile(null);
      setErrorMsg(`File exceeds the ${maxMbLabel} MB maximum limit.`);
      return;
    }
    setErrorMsg(null);
    setSelectedFile(file);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);

    if (!selectedFile) {
      setErrorMsg("Select or drop a PDF, JPG, or PNG prescription document before submitting.");
      return;
    }
    if (patientName.trim().length < 2 || doctorName.trim().length < 2) {
      setErrorMsg("Enter both patient name and prescribing clinician name.");
      return;
    }

    const fd = new FormData();
    fd.append("file", selectedFile);
    fd.append("patientName", patientName.trim());
    fd.append("doctorName", doctorName.trim());
    fd.append("issuedAt", issuedAt);
    if (customerNotes.trim()) {
      fd.append("customerNotes", customerNotes.trim());
    }

    setUploading(true);
    setUploadProgress(10);

    try {
      const res = await uploadWithProgress("/api/prescriptions", fd, setUploadProgress);
      if (res.status >= 400) {
        const errPayload = res.body?.error as { message?: string } | undefined;
        const msg = errPayload?.message ?? "Unable to upload prescription document.";
        setErrorMsg(msg);
        toast.error("Upload rejected", { description: msg });
        return;
      }

      const created = res.body?.prescription as PrescriptionView | undefined;
      if (created) {
        setPrescriptions((prev) => [created, ...prev]);
        setSelectedFile(null);
        setDoctorName("");
        setCustomerNotes("");
        if (fileInputRef.current) fileInputRef.current.value = "";
        toast.success(`Uploaded ${created.referenceCode}`, {
          description: "Stored privately and queued for pharmacist verification.",
        });
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Upload failed.";
      setErrorMsg(msg);
      toast.error("Upload error", { description: msg });
    } finally {
      setUploading(false);
      window.setTimeout(() => setUploadProgress(0), 500);
    }
  };

  const handleResubmit = async (rxId: string, file: File | undefined) => {
    if (!file) return;
    if (!ALLOWED_TYPES.has(file.type)) {
      toast.error("Unsupported format", {
        description: "Resubmit using a valid PDF, JPG, or PNG file.",
      });
      return;
    }
    if (file.size > maxBytes) {
      toast.error("File too large", {
        description: `Maximum allowed file size is ${maxMbLabel} MB.`,
      });
      return;
    }

    const fd = new FormData();
    fd.append("file", file);

    setResubmittingId(rxId);
    setResubmitProgress(10);
    try {
      const res = await uploadWithProgress(
        `/api/prescriptions/${rxId}/resubmit`,
        fd,
        setResubmitProgress
      );
      if (res.status >= 400) {
        const errPayload = res.body?.error as { message?: string } | undefined;
        toast.error("Resubmission failed", {
          description: errPayload?.message ?? "Please inspect the file and retry.",
        });
        return;
      }

      const updated = res.body?.prescription as PrescriptionView | undefined;
      if (updated) {
        setPrescriptions((prev) => prev.map((item) => (item.id === updated.id ? updated : item)));
        toast.success(`Resubmitted ${updated.referenceCode}`, {
          description: "Returned to Pending Review for pharmacist verification.",
        });
      }
    } catch (err) {
      toast.error("Resubmission error", {
        description: err instanceof Error ? err.message : "Failed to resubmit.",
      });
    } finally {
      setResubmittingId(null);
      setResubmitProgress(0);
    }
  };

  const approvedCount = prescriptions.filter((p) => p.status === "APPROVED").length;
  const pendingCount = prescriptions.filter(
    (p) => p.status === "PENDING_REVIEW" || p.status === "UNDER_REVIEW"
  ).length;

  return (
    <div className="space-y-8">
      {/* Top Upload Form + Safety Guidance */}
      <div className="grid grid-cols-1 gap-8 lg:grid-cols-12">
        <form
          onSubmit={handleSubmit}
          className="rounded-3xl border border-[#DCE6F2] bg-white p-6 shadow-xs sm:p-8 lg:col-span-7"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <Badge variant="sapphire">
              <ShieldCheck className="h-3.5 w-3.5 text-[#2563EB]" />
              Private Object Storage · MinIO S3
            </Badge>
            <span className="font-mono text-[11px] text-slate-500">
              Max {maxMbLabel} MB · PDF / JPG / PNG
            </span>
          </div>

          <h2 className="font-display mt-3 text-xl font-bold text-[#0F172A]">
            Upload synthetic prescription for pharmacist review
          </h2>
          <p className="mt-1.5 text-sm text-slate-600">
            Files are inspected for binary magic bytes, stored outside public web paths with
            randomized keys, and viewable only by you and reviewing pharmacists.
          </p>

          <div className="mt-5 grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label
                htmlFor="rx-patient-name"
                className="block text-xs font-semibold text-[#14243D]"
              >
                Patient Name (Synthetic)
              </label>
              <Input
                id="rx-patient-name"
                required
                value={patientName}
                onChange={(e) => setPatientName(e.target.value)}
                placeholder="Ananya Verma"
                className="mt-1.5"
              />
            </div>

            <div>
              <label
                htmlFor="rx-doctor-name"
                className="block text-xs font-semibold text-[#14243D]"
              >
                Prescribing Clinician Name
              </label>
              <Input
                id="rx-doctor-name"
                required
                value={doctorName}
                onChange={(e) => setDoctorName(e.target.value)}
                placeholder="Dr. Kavita Menon (Synthetic)"
                className="mt-1.5"
              />
            </div>

            <div>
              <label htmlFor="rx-issued-at" className="block text-xs font-semibold text-[#14243D]">
                Prescription Issue Date
              </label>
              <Input
                id="rx-issued-at"
                type="date"
                required
                max={todayIso}
                value={issuedAt}
                onChange={(e) => setIssuedAt(e.target.value)}
                className="mt-1.5"
              />
            </div>

            <div>
              <label htmlFor="rx-notes" className="block text-xs font-semibold text-[#14243D]">
                Care Notes (Optional)
              </label>
              <Input
                id="rx-notes"
                value={customerNotes}
                onChange={(e) => setCustomerNotes(e.target.value)}
                placeholder="Monthly refill or dosage clarification"
                className="mt-1.5"
              />
            </div>
          </div>

          {/* Drag-and-drop Upload Zone */}
          <div
            onDragOver={(e) => {
              e.preventDefault();
              setIsDragging(true);
            }}
            onDragLeave={() => setIsDragging(false)}
            onDrop={(e) => {
              e.preventDefault();
              setIsDragging(false);
              acceptCandidateFile(e.dataTransfer.files?.[0]);
            }}
            className={cn(
              "mt-6 flex flex-col items-center justify-center rounded-2xl border-2 border-dashed px-6 py-8 text-center transition-colors",
              isDragging
                ? "border-[#2563EB] bg-[#DFF4FF]/65"
                : "border-[#7DD3FC] bg-[#EEF4F8]/65 hover:border-[#2563EB]/75"
            )}
          >
            <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-white text-[#2563EB] shadow-xs">
              <FileUp className="h-6 w-6" />
            </div>

            <p className="font-display mt-3.5 text-sm font-semibold text-[#0F172A]">
              {selectedFile
                ? `${selectedFile.name} (${formatBytes(selectedFile.size)})`
                : "Drag & drop your prescription document here, or browse"}
            </p>
            <p className="mt-1 text-xs text-slate-500">
              Accepted formats: PDF, JPEG, PNG · SVG and HTML are strictly rejected
            </p>

            <input
              ref={fileInputRef}
              type="file"
              accept=".pdf,.jpg,.jpeg,.png,application/pdf,image/jpeg,image/png"
              onChange={(e) => acceptCandidateFile(e.target.files?.[0])}
              className="sr-only"
              aria-label="Upload prescription file"
            />

            <div className="mt-4 flex flex-wrap items-center justify-center gap-3">
              <Button
                type="button"
                variant="outline"
                disabled={uploading}
                onClick={() => fileInputRef.current?.click()}
                className="h-11 bg-white px-4"
              >
                Choose File
              </Button>
              {selectedFile && (
                <button
                  type="button"
                  onClick={() => {
                    setSelectedFile(null);
                    if (fileInputRef.current) fileInputRef.current.value = "";
                  }}
                  className="inline-flex h-11 cursor-pointer items-center gap-1 rounded-xl px-3 text-xs font-semibold text-slate-600 hover:bg-white hover:text-rose-600"
                >
                  <X className="h-3.5 w-3.5" />
                  Clear
                </button>
              )}
            </div>
          </div>

          {uploading && (
            <div className="mt-4 space-y-1.5" aria-live="polite">
              <div className="flex items-center justify-between text-xs font-semibold text-[#14243D]">
                <span>Uploading securely to private bucket...</span>
                <span className="font-mono tabular-nums">{uploadProgress}%</span>
              </div>
              <div className="h-2 w-full overflow-hidden rounded-full bg-[#EEF4F8]">
                <motion.div
                  initial={false}
                  animate={{ width: `${uploadProgress}%` }}
                  transition={{ duration: prefersReduced ? 0 : 0.2 }}
                  className="h-full rounded-full bg-gradient-to-r from-[#2563EB] to-[#38BDF8]"
                />
              </div>
            </div>
          )}

          {errorMsg && (
            <div
              role="alert"
              className="mt-4 flex items-center gap-2 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs text-rose-800"
            >
              <ShieldAlert className="h-4 w-4 shrink-0" />
              <span>{errorMsg}</span>
            </div>
          )}

          <div className="mt-6 flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-5">
            <p className="text-xs text-slate-500">
              Synthetic academic workflow only — no real patient health records.
            </p>
            <Button type="submit" disabled={uploading || !selectedFile} className="h-11 px-6">
              {uploading ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  <span>Uploading...</span>
                </>
              ) : (
                <>
                  <FileUp className="h-4 w-4" />
                  <span>Submit Prescription</span>
                </>
              )}
            </Button>
          </div>
        </form>

        {/* Right Clinical Summary & Privacy Guardrails */}
        <aside className="space-y-4 lg:col-span-5">
          <div className="rounded-3xl border border-[#DCE6F2] bg-white p-6 shadow-xs">
            <h3 className="font-display text-base font-bold text-[#0F172A]">
              Verification Summary
            </h3>
            <div className="mt-4 grid grid-cols-2 gap-3">
              <div className="rounded-2xl border border-[#DCE6F2] bg-[#F8FAFC] p-4">
                <p className="text-xs font-medium text-slate-500">Approved</p>
                <p className="font-display mt-1 text-2xl font-bold text-emerald-700 tabular-nums">
                  {approvedCount}
                </p>
              </div>
              <div className="rounded-2xl border border-[#DCE6F2] bg-[#F8FAFC] p-4">
                <p className="text-xs font-medium text-slate-500">In Queue</p>
                <p className="font-display mt-1 text-2xl font-bold text-[#2563EB] tabular-nums">
                  {pendingCount}
                </p>
              </div>
            </div>

            <div className="mt-5 space-y-2.5 text-xs text-slate-600">
              <div className="flex items-start gap-2.5">
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-[#2563EB]" />
                <span>
                  Prescription-required medicines cannot unlock checkout until a licensed pharmacist
                  explicitly approves them.
                </span>
              </div>
              <div className="flex items-start gap-2.5">
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-[#2563EB]" />
                <span>
                  Approvals are scoped strictly to the verified medicine IDs, maximum quantities,
                  and validity date window.
                </span>
              </div>
              <div className="flex items-start gap-2.5">
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-[#2563EB]" />
                <span>
                  Files stay outside `public/` and stream only via authenticated access-logged
                  routes.
                </span>
              </div>
            </div>

            <div className="mt-5 flex flex-wrap gap-2.5 border-t border-slate-100 pt-4">
              <Button asChild variant="outline" size="sm" className="h-10">
                <Link href="/cart">Check Cart Eligibility</Link>
              </Button>
              <Button asChild variant="secondary" size="sm" className="h-10">
                <Link href="/medicines?rx=rx">Browse Rx Medicines</Link>
              </Button>
            </div>
          </div>
        </aside>
      </div>

      {/* Customer Prescription History List */}
      <section aria-labelledby="rx-history-heading" className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 id="rx-history-heading" className="font-display text-lg font-bold text-[#0F172A]">
              Your Prescription Submissions ({prescriptions.length})
            </h2>
            <p className="text-xs text-slate-500">
              Inspect review status, verification timelines, pharmacist notes, and approved medicine
              quantities.
            </p>
          </div>
        </div>

        {prescriptions.length === 0 ? (
          <div className="flex flex-col items-center justify-center rounded-3xl border border-dashed border-[#DCE6F2] bg-white px-6 py-14 text-center">
            <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-[#DFF4FF] text-[#2563EB]">
              <FileText className="h-6 w-6" />
            </div>
            <h3 className="font-display mt-3 text-base font-bold text-[#0F172A]">
              No prescriptions uploaded yet
            </h3>
            <p className="mt-1 max-w-md text-xs leading-relaxed text-slate-500">
              Submit a PDF, JPEG, or PNG above whenever your care cart contains Rx-marked medicines.
            </p>
          </div>
        ) : (
          <div className="space-y-5">
            {prescriptions.map((rx) => {
              const statusMeta = STATUS_META[rx.status];
              const activeDoc = rx.documents.find((d) => d.isActive) ?? rx.documents[0];
              const isResubmitting = resubmittingId === rx.id;

              return (
                <article
                  key={rx.id}
                  data-testid={`rx-card-${rx.referenceCode}`}
                  className="rounded-3xl border border-[#DCE6F2] bg-white p-6 shadow-xs"
                >
                  <div className="flex flex-col justify-between gap-4 border-b border-slate-100 pb-4 sm:flex-row sm:items-start">
                    <div>
                      <div className="flex flex-wrap items-center gap-2.5">
                        <span className="font-mono text-sm font-bold text-[#0F172A]">
                          {rx.referenceCode}
                        </span>
                        <Badge variant={statusMeta.variant}>{statusMeta.label}</Badge>
                        <span className="font-mono text-xs text-slate-500">v{rx.version}</span>
                      </div>
                      <p className="mt-1 text-xs text-slate-600">{statusMeta.description}</p>
                      <div className="mt-2.5 flex flex-wrap gap-x-5 gap-y-1 text-xs text-slate-600">
                        <span>
                          <strong className="font-semibold text-[#0F172A]">Patient:</strong>{" "}
                          {rx.patientName}
                        </span>
                        <span>
                          <strong className="font-semibold text-[#0F172A]">Clinician:</strong>{" "}
                          {rx.doctorName}
                        </span>
                        <span className="inline-flex items-center gap-1">
                          <Calendar className="h-3.5 w-3.5 text-slate-400" />
                          Issued {formatDateLabel(rx.issuedAt)} · Valid until{" "}
                          {formatDateLabel(rx.expiresAt)}
                        </span>
                      </div>
                    </div>

                    {activeDoc && (
                      <div className="flex shrink-0 flex-wrap items-center gap-2">
                        <Button
                          type="button"
                          variant="outline"
                          onClick={() =>
                            setPreviewDoc({ referenceCode: rx.referenceCode, doc: activeDoc })
                          }
                          className="h-10 gap-1.5 text-xs"
                        >
                          <Eye className="h-3.5 w-3.5" />
                          <span>Preview Document</span>
                        </Button>
                        <a
                          href={activeDoc.streamUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          aria-label={`Open ${rx.referenceCode} document in new tab`}
                          className="inline-flex h-10 items-center gap-1 rounded-xl border border-[#DCE6F2] px-3 text-xs font-semibold text-slate-700 hover:bg-[#EEF4F8]"
                        >
                          <ExternalLink className="h-3.5 w-3.5" />
                        </a>
                      </div>
                    )}
                  </div>

                  {/* Pharmacist Feedback Banner */}
                  {rx.reviewNotes && (
                    <div
                      className={cn(
                        "mt-4 flex items-start gap-2.5 rounded-2xl border p-3.5 text-xs",
                        rx.status === "REJECTED"
                          ? "border-rose-200 bg-rose-50 text-rose-900"
                          : rx.status === "RESUBMISSION_REQUIRED"
                            ? "border-amber-200 bg-amber-50 text-amber-950"
                            : "border-emerald-200 bg-emerald-50 text-emerald-950"
                      )}
                    >
                      <UserCheck className="mt-0.5 h-4 w-4 shrink-0" />
                      <div>
                        <p className="font-semibold">
                          Pharmacist Feedback
                          {rx.reviewedByName ? ` (${rx.reviewedByName})` : ""}:
                        </p>
                        <p className="mt-0.5 leading-relaxed">{rx.reviewNotes}</p>
                      </div>
                    </div>
                  )}

                  {/* Approved Medicines Scope */}
                  {rx.approvedMedicines.length > 0 && (
                    <div className="mt-4 rounded-2xl border border-emerald-200/80 bg-emerald-50/50 p-4">
                      <p className="flex items-center gap-1.5 text-xs font-bold text-emerald-900">
                        <Pill className="h-3.5 w-3.5" />
                        Approved Medicines &amp; Maximum Permitted Quantities
                      </p>
                      <ul className="mt-2.5 grid grid-cols-1 gap-2 sm:grid-cols-2">
                        {rx.approvedMedicines.map((item) => (
                          <li
                            key={item.id}
                            className="flex items-center justify-between gap-3 rounded-xl border border-emerald-200/70 bg-white px-3 py-2 text-xs"
                          >
                            <div className="min-w-0">
                              <Link
                                href={`/medicines/${item.medicineSlug}`}
                                className="font-semibold text-[#0F172A] hover:text-[#2563EB]"
                              >
                                {item.medicineName}
                              </Link>
                              <p className="truncate text-[11px] text-slate-500">
                                {item.strength} · {item.packSize}
                              </p>
                            </div>
                            <Badge variant="emerald" className="shrink-0 tabular-nums">
                              Max {item.approvedQuantity}
                            </Badge>
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}

                  {/* Customer Resubmission Panel when RESUBMISSION_REQUIRED */}
                  {rx.status === "RESUBMISSION_REQUIRED" && (
                    <div className="mt-4 rounded-2xl border border-amber-200 bg-amber-50/75 p-4">
                      <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
                        <div>
                          <p className="font-display text-xs font-bold text-amber-950">
                            Resubmit Clearer Prescription Document
                          </p>
                          <p className="mt-0.5 text-[11px] text-amber-900">
                            Upload a new PDF, JPG, or PNG file to return this case to the pharmacist
                            review queue.
                          </p>
                        </div>
                        <label className="inline-flex h-10 cursor-pointer items-center gap-2 rounded-xl bg-[#2563EB] px-4 text-xs font-semibold text-white hover:bg-[#1D4ED8]">
                          {isResubmitting ? (
                            <>
                              <Loader2 className="h-3.5 w-3.5 animate-spin" />
                              <span>Uploading {resubmitProgress}%</span>
                            </>
                          ) : (
                            <>
                              <RefreshCw className="h-3.5 w-3.5" />
                              <span>Upload Replacement File</span>
                            </>
                          )}
                          <input
                            type="file"
                            disabled={isResubmitting}
                            accept=".pdf,.jpg,.jpeg,.png,application/pdf,image/jpeg,image/png"
                            className="sr-only"
                            onChange={(e) => {
                              void handleResubmit(rx.id, e.target.files?.[0]);
                              e.target.value = "";
                            }}
                          />
                        </label>
                      </div>
                    </div>
                  )}

                  {/* Document Integrity + Verification Timeline */}
                  <div className="mt-4 grid grid-cols-1 gap-4 border-t border-slate-100 pt-4 text-xs lg:grid-cols-2">
                    <div>
                      <p className="flex items-center gap-1.5 font-semibold text-[#0F172A]">
                        <FileText className="h-3.5 w-3.5 text-[#2563EB]" />
                        Stored Document Versions ({rx.documents.length})
                      </p>
                      <ul className="mt-2 space-y-1.5">
                        {rx.documents.map((doc) => (
                          <li
                            key={doc.id}
                            className="flex items-center justify-between gap-2 rounded-xl bg-[#F8FAFC] px-3 py-2"
                          >
                            <div className="min-w-0">
                              <span className="truncate font-medium text-[#0F172A]">
                                v{doc.version} · {doc.originalFilename}
                              </span>
                              <p className="truncate font-mono text-[10px] text-slate-500">
                                {doc.mimeType} · {formatBytes(doc.fileSizeBytes)} · {doc.scanStatus}
                              </p>
                            </div>
                            <button
                              type="button"
                              onClick={() =>
                                setPreviewDoc({ referenceCode: rx.referenceCode, doc })
                              }
                              className="shrink-0 cursor-pointer text-[11px] font-semibold text-[#2563EB] hover:underline"
                            >
                              View
                            </button>
                          </li>
                        ))}
                      </ul>
                    </div>

                    <div>
                      <p className="flex items-center gap-1.5 font-semibold text-[#0F172A]">
                        <History className="h-3.5 w-3.5 text-[#2563EB]" />
                        Verification Timeline
                      </p>
                      {rx.reviews.length === 0 ? (
                        <p className="mt-2 flex items-center gap-1.5 rounded-xl bg-[#F8FAFC] px-3 py-2 text-slate-500">
                          <Clock className="h-3.5 w-3.5" />
                          Submitted on {formatDateLabel(rx.createdAt)} · Waiting for pharmacist
                          review
                        </p>
                      ) : (
                        <ul className="mt-2 space-y-1.5">
                          {rx.reviews.map((ev) => (
                            <li key={ev.id} className="rounded-xl bg-[#F8FAFC] px-3 py-2">
                              <div className="flex items-center justify-between gap-2">
                                <span className="font-semibold text-[#0F172A]">
                                  {ev.fromStatus.replace(/_/g, " ")} →{" "}
                                  {ev.toStatus.replace(/_/g, " ")}
                                </span>
                                <span className="text-[10px] text-slate-500">
                                  {formatDateLabel(ev.createdAt)}
                                </span>
                              </div>
                              <p className="text-[11px] text-slate-600">
                                By {ev.reviewerName}
                                {ev.feedback ? ` — ${ev.feedback}` : ""}
                              </p>
                            </li>
                          ))}
                        </ul>
                      )}
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </section>

      {/* Safe Document Preview Modal */}
      {previewDoc && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={`Preview ${previewDoc.referenceCode}`}
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#080D19]/75 p-4 backdrop-blur-xs"
        >
          <div className="flex max-h-[90vh] w-full max-w-3xl flex-col overflow-hidden rounded-3xl border border-[#DCE6F2] bg-white shadow-2xl">
            <div className="flex items-center justify-between gap-3 border-b border-slate-100 px-6 py-4">
              <div className="min-w-0">
                <p className="font-mono text-sm font-bold text-[#0F172A]">
                  {previewDoc.referenceCode} · v{previewDoc.doc.version}
                </p>
                <p className="truncate text-xs text-slate-500">
                  {previewDoc.doc.originalFilename} · SHA-256{" "}
                  {previewDoc.doc.fileSha256.slice(0, 16)}...
                </p>
              </div>
              <div className="flex items-center gap-2">
                <a
                  href={previewDoc.doc.streamUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex h-9 items-center gap-1 rounded-xl border border-[#DCE6F2] px-3 text-xs font-semibold text-[#14243D] hover:bg-[#EEF4F8]"
                >
                  <ExternalLink className="h-3.5 w-3.5" />
                  <span>Open Raw</span>
                </a>
                <button
                  type="button"
                  onClick={() => setPreviewDoc(null)}
                  aria-label="Close document preview"
                  className="inline-flex h-9 w-9 cursor-pointer items-center justify-center rounded-xl border border-[#DCE6F2] text-slate-600 hover:bg-[#EEF4F8]"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            </div>

            <div className="flex-1 overflow-auto bg-[#F1F5F9] p-4">
              {previewDoc.doc.mimeType === "application/pdf" ? (
                <iframe
                  title={`PDF preview for ${previewDoc.referenceCode}`}
                  src={previewDoc.doc.streamUrl}
                  className="h-[65vh] w-full rounded-2xl border border-[#DCE6F2] bg-white"
                />
              ) : (
                <div className="flex min-h-[320px] items-center justify-center">
                  {/* Authorized authenticated binary stream endpoint */}
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={previewDoc.doc.streamUrl}
                    alt={`Prescription ${previewDoc.referenceCode}`}
                    className="max-h-[65vh] w-auto rounded-2xl border border-[#DCE6F2] bg-white object-contain shadow-sm"
                  />
                </div>
              )}
              <div className="mt-3 flex items-center gap-2 text-[11px] text-slate-500">
                <AlertTriangle className="h-3.5 w-3.5 text-[#2563EB]" />
                <span>
                  Served securely through authorized streaming headers (`nosniff`, `private,
                  no-store`).
                </span>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
