"use client";

import * as React from "react";
import {
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  ClipboardCheck,
  ExternalLink,
  FileText,
  History,
  Loader2,
  Play,
  Plus,
  RefreshCw,
  Search,
  ShieldAlert,
  ShieldCheck,
  Trash2,
  XCircle,
} from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";
import type { Medicine, PrescriptionStatusValue, PrescriptionView } from "@/types";
import type { PaginatedPharmacistPrescriptions } from "@/types/pharmacist";

type QueueTab =
  | "ALL"
  | "PENDING_REVIEW"
  | "UNDER_REVIEW"
  | "APPROVED"
  | "RESUBMISSION_REQUIRED"
  | "REJECTED"
  | "EXPIRED";

const STATUS_BADGE: Record<
  PrescriptionStatusValue,
  { label: string; variant: "sapphire" | "emerald" | "rx" | "neutral" | "danger" }
> = {
  PENDING_REVIEW: { label: "Pending Review", variant: "rx" },
  UNDER_REVIEW: { label: "Under Review", variant: "sapphire" },
  APPROVED: { label: "Approved", variant: "emerald" },
  RESUBMISSION_REQUIRED: { label: "Resubmission Req.", variant: "rx" },
  REJECTED: { label: "Rejected", variant: "danger" },
  EXPIRED: { label: "Expired", variant: "neutral" },
};

function formatDate(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleDateString("en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    timeZone: "Asia/Kolkata",
  });
}

export function PharmacistReviewPortal({
  initialQueue,
  rxMedicines,
  currentPharmacistId,
  initialSelectedRxId,
  initialStatus = "ALL",
  initialPagination,
}: {
  initialQueue: PrescriptionView[];
  rxMedicines: Medicine[];
  currentPharmacistId: string;
  initialSelectedRxId?: string;
  initialStatus?: QueueTab;
  initialPagination?: {
    total: number;
    page: number;
    totalPages: number;
    counts: PaginatedPharmacistPrescriptions["counts"];
  };
}) {
  const [queue, setQueue] = React.useState<PrescriptionView[]>(initialQueue);
  const [activeTab, setActiveTab] = React.useState<QueueTab>(initialStatus);
  const [assignment, setAssignment] = React.useState<"ALL" | "UNASSIGNED" | "MINE">("ALL");
  const [searchInput, setSearchInput] = React.useState("");
  const [appliedSearch, setAppliedSearch] = React.useState("");
  const [dateFrom, setDateFrom] = React.useState("");
  const [dateTo, setDateTo] = React.useState("");
  const [page, setPage] = React.useState(initialPagination?.page ?? 1);
  const [totalPages, setTotalPages] = React.useState(initialPagination?.totalPages ?? 1);
  const [totalCount, setTotalCount] = React.useState(
    initialPagination?.total ?? initialQueue.length
  );
  const [counts, setCounts] = React.useState(initialPagination?.counts ?? null);
  const [loadingQueue, setLoadingQueue] = React.useState(false);
  const [selectedId, setSelectedId] = React.useState<string | null>(
    (initialSelectedRxId && initialQueue.find((r) => r.id === initialSelectedRxId)?.id) ??
      initialQueue.find((r) => r.status === "PENDING_REVIEW" || r.status === "UNDER_REVIEW")?.id ??
      initialQueue[0]?.id ??
      null
  );

  const [selectedApprovals, setSelectedApprovals] = React.useState<
    Array<{ medicineId: string; approvedQuantity: number }>
  >(() => (rxMedicines[0] ? [{ medicineId: rxMedicines[0].id, approvedQuantity: 1 }] : []));
  const [expiresInDays, setExpiresInDays] = React.useState(30);
  const [feedback, setFeedback] = React.useState("");
  const [internalNotes, setInternalNotes] = React.useState("");
  const [submitting, setSubmitting] = React.useState(false);

  const fetchServerQueue = React.useCallback(
    async (opts?: {
      status?: QueueTab;
      assignment?: "ALL" | "UNASSIGNED" | "MINE";
      search?: string;
      dateFrom?: string;
      dateTo?: string;
      page?: number;
      silent?: boolean;
    }) => {
      setLoadingQueue(true);
      try {
        const sp = new URLSearchParams({
          paginated: "1",
          status: opts?.status ?? activeTab,
          assignment: opts?.assignment ?? assignment,
          page: String(opts?.page ?? page),
          pageSize: "10",
        });
        const q = (opts?.search ?? appliedSearch).trim();
        if (q) sp.set("search", q);
        const df = opts?.dateFrom ?? dateFrom;
        const dt = opts?.dateTo ?? dateTo;
        if (df) sp.set("dateFrom", df);
        if (dt) sp.set("dateTo", dt);

        const res = await fetch(`/api/pharmacist/prescriptions?${sp.toString()}`, {
          cache: "no-store",
        });
        if (!res.ok) {
          toast.error("Unable to load prescription queue");
          return;
        }
        const data = (await res.json()) as PaginatedPharmacistPrescriptions;
        setQueue(data.items);
        setTotalPages(data.totalPages);
        setTotalCount(data.total);
        setPage(data.page);
        setCounts(data.counts);
        if (data.items.length > 0 && !data.items.some((r) => r.id === selectedId)) {
          setSelectedId(data.items[0]!.id);
        }
        if (!opts?.silent) {
          toast("Pharmacist queue updated");
        }
      } catch {
        toast.error("Unable to refresh prescription queue");
      } finally {
        setLoadingQueue(false);
      }
    },
    [activeTab, assignment, appliedSearch, dateFrom, dateTo, page, selectedId]
  );

  const filteredQueue = queue;

  const activeRx = queue.find((r) => r.id === selectedId) ?? queue[0] ?? null;
  const activeDoc = activeRx?.documents.find((d) => d.isActive) ?? activeRx?.documents[0] ?? null;

  const isLockedByOther = Boolean(
    activeRx &&
    activeRx.status === "UNDER_REVIEW" &&
    activeRx.assignedPharmacistId &&
    activeRx.assignedPharmacistId !== currentPharmacistId
  );

  const updatePrescriptionInState = (updated: PrescriptionView) => {
    setQueue((prev) => prev.map((item) => (item.id === updated.id ? updated : item)));
    setSelectedId(updated.id);
  };

  const runDecision = async (
    action: "START_REVIEW" | "APPROVE" | "REJECT" | "REQUEST_RESUBMISSION"
  ) => {
    if (!activeRx) return;

    if ((action === "REJECT" || action === "REQUEST_RESUBMISSION") && feedback.trim().length < 5) {
      toast.error("Pharmacist feedback required", {
        description: "Provide a clear reason (at least 5 characters) for the patient.",
      });
      return;
    }
    if (action === "APPROVE" && selectedApprovals.length === 0) {
      toast.error("Select approved medicine(s)", {
        description: "Choose at least one Rx medicine and approved quantity.",
      });
      return;
    }

    setSubmitting(true);
    try {
      const res = await fetch(`/api/pharmacist/prescriptions/${activeRx.id}/decision`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action,
          expectedVersion: activeRx.version,
          feedback: feedback.trim() || undefined,
          internalNotes: internalNotes.trim() || undefined,
          expiresInDays,
          ...(action === "APPROVE" ? { approvedItems: selectedApprovals } : {}),
        }),
      });
      const payload = (await res.json()) as {
        prescription?: PrescriptionView;
        error?: { message?: string };
      };

      if (!res.ok || !payload.prescription) {
        toast.error("Review action rejected", {
          description: payload.error?.message ?? "Unable to record decision.",
        });
        return;
      }

      updatePrescriptionInState(payload.prescription);
      if (action !== "START_REVIEW") {
        setFeedback("");
        setInternalNotes("");
      }
      toast.success(`Updated ${payload.prescription.referenceCode}`, {
        description: `Status transitioned to ${payload.prescription.status.replace(/_/g, " ")}.`,
      });
    } catch (err) {
      toast.error("Review request failed", {
        description: err instanceof Error ? err.message : "Network failure.",
      });
    } finally {
      setSubmitting(false);
    }
  };

  const refreshQueue = async () => {
    await fetchServerQueue({ silent: false });
  };

  const addMedicineRow = () => {
    const unused = rxMedicines.find(
      (m) => !selectedApprovals.some((row) => row.medicineId === m.id)
    );
    const fallback = unused ?? rxMedicines[0];
    if (!fallback) return;
    setSelectedApprovals((prev) => [...prev, { medicineId: fallback.id, approvedQuantity: 1 }]);
  };

  return (
    <div className="space-y-6">
      {/* Search, Filters & Queue Controls */}
      <div className="space-y-3 rounded-3xl border border-[#DCE6F2] bg-white p-4 shadow-2xs">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-1.5">
            {(
              [
                { id: "ALL", label: "All", count: counts?.all },
                { id: "PENDING_REVIEW", label: "Pending Review", count: counts?.pendingReview },
                { id: "UNDER_REVIEW", label: "Under Review", count: counts?.underReview },
                { id: "APPROVED", label: "Approved", count: counts?.approved },
                {
                  id: "RESUBMISSION_REQUIRED",
                  label: "Resubmission",
                  count: counts?.resubmissionRequired,
                },
                { id: "REJECTED", label: "Rejected", count: counts?.rejected },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => {
                  setActiveTab(tab.id);
                  void fetchServerQueue({ status: tab.id, page: 1, silent: true });
                }}
                className={cn(
                  "inline-flex min-h-[40px] cursor-pointer items-center gap-1.5 rounded-xl px-3.5 text-xs font-semibold transition-colors",
                  activeTab === tab.id
                    ? "bg-[#2563EB] text-white"
                    : "bg-[#F8FAFC] text-slate-700 hover:bg-[#EEF4F8]"
                )}
              >
                <span>{tab.label}</span>
                {typeof tab.count === "number" && (
                  <span
                    className={cn(
                      "rounded-full px-1.5 py-0.5 text-[10px] tabular-nums",
                      activeTab === tab.id
                        ? "bg-white/20 text-white"
                        : "bg-slate-200/70 text-slate-700"
                    )}
                  >
                    {tab.count}
                  </span>
                )}
              </button>
            ))}
          </div>

          <Button type="button" variant="outline" size="sm" onClick={() => void refreshQueue()}>
            <RefreshCw className={cn("h-3.5 w-3.5", loadingQueue && "animate-spin")} />
            <span>Refresh Queue</span>
          </Button>
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            setAppliedSearch(searchInput);
            void fetchServerQueue({ search: searchInput, page: 1, silent: true });
          }}
          className="grid grid-cols-1 gap-2.5 border-t border-slate-100 pt-3 sm:grid-cols-12"
        >
          <div className="relative sm:col-span-4">
            <Search className="pointer-events-none absolute top-3 left-3 h-4 w-4 text-slate-400" />
            <Input
              aria-label="Search prescriptions"
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              placeholder="Ref code, patient or doctor..."
              className="h-10 bg-[#F8FAFC] pl-9 text-xs"
            />
          </div>
          <div className="sm:col-span-3">
            <select
              aria-label="Filter assignment"
              value={assignment}
              onChange={(e) => {
                const next = e.target.value as "ALL" | "UNASSIGNED" | "MINE";
                setAssignment(next);
                void fetchServerQueue({ assignment: next, page: 1, silent: true });
              }}
              className="h-10 w-full rounded-xl border border-[#DCE6F2] bg-[#F8FAFC] px-3 text-xs font-medium text-[#0F172A]"
            >
              <option value="ALL">All Assignments</option>
              <option value="UNASSIGNED">Unassigned Only</option>
              <option value="MINE">Assigned to Me ({counts?.assignedToMe ?? 0})</option>
            </select>
          </div>
          <div className="sm:col-span-2">
            <Input
              type="date"
              aria-label="Uploaded from date"
              value={dateFrom}
              onChange={(e) => {
                setDateFrom(e.target.value);
                void fetchServerQueue({ dateFrom: e.target.value, page: 1, silent: true });
              }}
              className="h-10 bg-[#F8FAFC] text-xs"
            />
          </div>
          <div className="sm:col-span-2">
            <Input
              type="date"
              aria-label="Uploaded to date"
              value={dateTo}
              onChange={(e) => {
                setDateTo(e.target.value);
                void fetchServerQueue({ dateTo: e.target.value, page: 1, silent: true });
              }}
              className="h-10 bg-[#F8FAFC] text-xs"
            />
          </div>
          <Button type="submit" size="sm" className="h-10 sm:col-span-1">
            Apply
          </Button>
        </form>
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Left Queue Sidebar */}
        <div className="space-y-3 lg:col-span-4">
          <div className="flex items-center justify-between">
            <p className="text-xs font-bold tracking-wider text-[#2563EB] uppercase">
              Prescriptions ({totalCount})
            </p>
            <span className="text-[11px] text-slate-500 tabular-nums">
              Page {page} of {totalPages}
            </span>
          </div>

          {loadingQueue ? (
            <div className="space-y-2.5">
              {Array.from({ length: 4 }).map((_, i) => (
                <Skeleton key={i} className="h-24 rounded-2xl bg-white" />
              ))}
            </div>
          ) : filteredQueue.length === 0 ? (
            <div className="rounded-3xl border border-dashed border-[#DCE6F2] bg-white p-8 text-center text-xs text-slate-500">
              No prescriptions match this filter.
            </div>
          ) : (
            <div className="space-y-2.5">
              {filteredQueue.map((item) => {
                const badge = STATUS_BADGE[item.status];
                const selected = activeRx?.id === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setSelectedId(item.id)}
                    className={cn(
                      "w-full cursor-pointer rounded-2xl border p-4 text-left transition-all focus-visible:ring-2 focus-visible:ring-[#2563EB] focus-visible:outline-none",
                      selected
                        ? "border-[#2563EB] bg-white shadow-xs ring-2 ring-[#2563EB]/20"
                        : "border-[#DCE6F2] bg-white hover:border-[#7DD3FC]"
                    )}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono text-xs font-bold text-[#0F172A]">
                        {item.referenceCode}
                      </span>
                      <Badge variant={badge.variant} className="text-[10px]">
                        {badge.label}
                      </Badge>
                    </div>
                    <p className="mt-1.5 text-sm font-semibold text-[#0F172A]">
                      {item.patientName}
                    </p>
                    <p className="text-xs text-slate-500">
                      {item.doctorName} · {item.customerName ?? "Patient"}
                    </p>
                    {item.assignedPharmacistName && item.status === "UNDER_REVIEW" && (
                      <p className="mt-1.5 text-[11px] font-medium text-[#2563EB]">
                        Assigned: {item.assignedPharmacistName}
                      </p>
                    )}
                  </button>
                );
              })}
            </div>
          )}

          {totalPages > 1 && (
            <div className="flex items-center justify-between rounded-2xl border border-[#DCE6F2] bg-white px-3 py-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={page <= 1 || loadingQueue}
                onClick={() => void fetchServerQueue({ page: page - 1, silent: true })}
              >
                <ChevronLeft className="h-4 w-4" />
                <span>Prev</span>
              </Button>
              <span className="text-xs font-medium text-slate-600 tabular-nums">
                {page} / {totalPages}
              </span>
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={page >= totalPages || loadingQueue}
                onClick={() => void fetchServerQueue({ page: page + 1, silent: true })}
              >
                <span>Next</span>
                <ChevronRight className="h-4 w-4" />
              </Button>
            </div>
          )}
        </div>

        {/* Right Split-Screen Review Inspector */}
        <div className="lg:col-span-8">
          {!activeRx ? (
            <div className="flex min-h-[340px] flex-col items-center justify-center rounded-3xl border border-dashed border-[#DCE6F2] bg-white p-10 text-center">
              <ClipboardCheck className="h-8 w-8 text-[#2563EB]" />
              <p className="font-display mt-3 text-base font-bold text-[#0F172A]">
                Select a prescription to review
              </p>
              <p className="mt-1 text-xs text-slate-500">
                Manual pharmacist verification governs Rx medicine checkout eligibility.
              </p>
            </div>
          ) : (
            <div className="space-y-6 rounded-3xl border border-[#DCE6F2] bg-white p-6 shadow-xs sm:p-7">
              <div className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-100 pb-4">
                <div>
                  <div className="flex flex-wrap items-center gap-2.5">
                    <span className="font-mono text-base font-bold text-[#0F172A]">
                      {activeRx.referenceCode}
                    </span>
                    <Badge variant={STATUS_BADGE[activeRx.status].variant}>
                      {STATUS_BADGE[activeRx.status].label}
                    </Badge>
                    <span className="font-mono text-xs text-slate-400">
                      Lock v{activeRx.version}
                    </span>
                  </div>
                  <p className="mt-1.5 text-xs text-slate-600">
                    <strong>Patient:</strong> {activeRx.patientName} · <strong>Doctor:</strong>{" "}
                    {activeRx.doctorName} · <strong>Issued:</strong> {formatDate(activeRx.issuedAt)}{" "}
                    · <strong>Valid Until:</strong> {formatDate(activeRx.expiresAt)}
                  </p>
                  {activeRx.customerNotes && (
                    <p className="mt-1 text-xs text-slate-500">
                      Customer note: &ldquo;{activeRx.customerNotes}&rdquo;
                    </p>
                  )}
                </div>

                {activeRx.status === "PENDING_REVIEW" && (
                  <Button
                    type="button"
                    disabled={submitting}
                    onClick={() => void runDecision("START_REVIEW")}
                    className="h-11 gap-2 px-5"
                  >
                    {submitting ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : (
                      <Play className="h-4 w-4" />
                    )}
                    <span>Start Review</span>
                  </Button>
                )}
              </div>

              {isLockedByOther && (
                <div
                  role="alert"
                  className="flex items-center gap-2.5 rounded-2xl border border-amber-200 bg-amber-50 p-3.5 text-xs text-amber-950"
                >
                  <ShieldAlert className="h-4 w-4 shrink-0" />
                  <span>
                    Currently locked under active review by{" "}
                    <strong>{activeRx.assignedPharmacistName}</strong>. Concurrent edits are
                    prevented.
                  </span>
                </div>
              )}

              {/* Authorized Document Stream Viewer */}
              {activeDoc ? (
                <div className="rounded-2xl border border-[#DCE6F2] bg-[#F8FAFC] p-4">
                  <div className="flex flex-wrap items-center justify-between gap-2 pb-3">
                    <div className="flex items-center gap-2 text-xs">
                      <FileText className="h-4 w-4 text-[#2563EB]" />
                      <span className="font-semibold text-[#0F172A]">
                        Document v{activeDoc.version}: {activeDoc.originalFilename}
                      </span>
                      <Badge variant="sapphire" className="text-[10px]">
                        {activeDoc.scanStatus}
                      </Badge>
                    </div>
                    <a
                      href={activeDoc.streamUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 text-xs font-semibold text-[#2563EB] hover:underline"
                    >
                      <span>Open Document</span>
                      <ExternalLink className="h-3.5 w-3.5" />
                    </a>
                  </div>

                  {activeDoc.mimeType === "application/pdf" ? (
                    <iframe
                      title={`Prescription review PDF ${activeRx.referenceCode}`}
                      src={activeDoc.streamUrl}
                      className="h-80 w-full rounded-xl border border-[#DCE6F2] bg-white"
                    />
                  ) : (
                    <div className="flex max-h-96 justify-center overflow-hidden rounded-xl border border-[#DCE6F2] bg-white p-2">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img
                        src={activeDoc.streamUrl}
                        alt={`Prescription ${activeRx.referenceCode}`}
                        className="max-h-88 w-auto object-contain"
                      />
                    </div>
                  )}
                </div>
              ) : (
                <p className="text-xs text-rose-600">No document attached to this prescription.</p>
              )}

              {/* Pharmacist Decision Controls (Manual Approval Only!) */}
              {activeRx.status === "UNDER_REVIEW" && !isLockedByOther && (
                <div className="space-y-5 rounded-2xl border border-[#7DD3FC]/70 bg-[#F4F9FF] p-5">
                  <div className="flex items-center justify-between gap-2">
                    <p className="font-display flex items-center gap-2 text-sm font-bold text-[#0F172A]">
                      <ShieldCheck className="h-4 w-4 text-[#2563EB]" />
                      Manual Pharmacist Decision
                    </p>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={addMedicineRow}
                      className="bg-white"
                    >
                      <Plus className="h-3.5 w-3.5" />
                      <span>Add Medicine</span>
                    </Button>
                  </div>

                  {/* Approved Rx Medicine & Quantity Selector */}
                  <div className="space-y-2.5">
                    {selectedApprovals.map((row, idx) => (
                      <div
                        key={`${row.medicineId}-${idx}`}
                        className="flex flex-col gap-2 rounded-xl border border-[#DCE6F2] bg-white p-3 sm:flex-row sm:items-center"
                      >
                        <select
                          aria-label={`Select Rx medicine ${idx + 1}`}
                          value={row.medicineId}
                          onChange={(e) => {
                            const nextId = e.target.value;
                            setSelectedApprovals((prev) =>
                              prev.map((item, i) =>
                                i === idx ? { ...item, medicineId: nextId } : item
                              )
                            );
                          }}
                          className="h-10 flex-1 rounded-lg border border-[#DCE6F2] bg-white px-3 text-xs font-medium text-[#0F172A]"
                        >
                          {rxMedicines.map((med) => (
                            <option key={med.id} value={med.id}>
                              {med.name} ({med.strength} · {med.packSize})
                            </option>
                          ))}
                        </select>

                        <div className="flex items-center gap-2">
                          <label className="text-[11px] font-semibold text-slate-600">
                            Max Qty:
                            <input
                              type="number"
                              min={1}
                              max={20}
                              value={row.approvedQuantity}
                              onChange={(e) => {
                                const q = Math.max(1, Math.min(20, Number(e.target.value) || 1));
                                setSelectedApprovals((prev) =>
                                  prev.map((item, i) =>
                                    i === idx ? { ...item, approvedQuantity: q } : item
                                  )
                                );
                              }}
                              className="ml-1.5 h-10 w-16 rounded-lg border border-[#DCE6F2] px-2 text-center text-xs font-bold tabular-nums"
                            />
                          </label>
                          <button
                            type="button"
                            disabled={selectedApprovals.length <= 1}
                            aria-label="Remove medicine row"
                            onClick={() =>
                              setSelectedApprovals((prev) => prev.filter((_, i) => i !== idx))
                            }
                            className="inline-flex h-10 w-10 cursor-pointer items-center justify-center rounded-lg text-slate-400 hover:bg-rose-50 hover:text-rose-600 disabled:opacity-30"
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>

                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                    <div className="sm:col-span-2">
                      <label
                        htmlFor="pharmacist-feedback"
                        className="block text-xs font-semibold text-[#14243D]"
                      >
                        Patient-Visible Feedback (Required for Rejection / Resubmission)
                      </label>
                      <Input
                        id="pharmacist-feedback"
                        value={feedback}
                        onChange={(e) => setFeedback(e.target.value)}
                        placeholder="e.g., Dosage verified for 2 strips, or Please upload clearer signature."
                        className="mt-1 bg-white"
                      />
                    </div>
                    <div>
                      <label
                        htmlFor="rx-expiry-days"
                        className="block text-xs font-semibold text-[#14243D]"
                      >
                        Approval Validity (Days)
                      </label>
                      <Input
                        id="rx-expiry-days"
                        type="number"
                        min={7}
                        max={180}
                        value={expiresInDays}
                        onChange={(e) =>
                          setExpiresInDays(Math.max(7, Math.min(180, Number(e.target.value) || 30)))
                        }
                        className="mt-1 bg-white tabular-nums"
                      />
                    </div>
                  </div>

                  <div className="flex flex-wrap gap-2.5 pt-1">
                    <Button
                      type="button"
                      disabled={submitting}
                      onClick={() => void runDecision("APPROVE")}
                      className="h-11 gap-2 bg-emerald-700 text-white hover:bg-emerald-800"
                    >
                      <CheckCircle2 className="h-4 w-4" />
                      <span>Approve Selected Medicines</span>
                    </Button>
                    <Button
                      type="button"
                      variant="outline"
                      disabled={submitting}
                      onClick={() => void runDecision("REQUEST_RESUBMISSION")}
                      className="h-11 gap-2 border-amber-300 bg-amber-50 text-amber-950 hover:bg-amber-100"
                    >
                      <RefreshCw className="h-4 w-4" />
                      <span>Request Resubmission</span>
                    </Button>
                    <Button
                      type="button"
                      variant="outline"
                      disabled={submitting}
                      onClick={() => void runDecision("REJECT")}
                      className="h-11 gap-2 border-rose-300 bg-rose-50 text-rose-800 hover:bg-rose-100"
                    >
                      <XCircle className="h-4 w-4" />
                      <span>Reject Prescription</span>
                    </Button>
                  </div>
                </div>
              )}

              {/* Existing Approved Medicines & Review Audit Trail */}
              {activeRx.approvedMedicines.length > 0 && (
                <div className="rounded-2xl border border-emerald-200 bg-emerald-50/50 p-4 text-xs">
                  <p className="font-bold text-emerald-950">Approved Scope</p>
                  <ul className="mt-2 space-y-1">
                    {activeRx.approvedMedicines.map((item) => (
                      <li key={item.id} className="flex items-center justify-between">
                        <span className="font-medium text-[#0F172A]">
                          {item.medicineName} ({item.strength})
                        </span>
                        <Badge variant="emerald">Max Qty {item.approvedQuantity}</Badge>
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              <div>
                <p className="flex items-center gap-1.5 text-xs font-bold text-[#0F172A]">
                  <History className="h-3.5 w-3.5 text-[#2563EB]" />
                  Review Audit History ({activeRx.reviews.length})
                </p>
                {activeRx.reviews.length === 0 ? (
                  <p className="mt-2 text-xs text-slate-500">No review actions recorded yet.</p>
                ) : (
                  <ul className="mt-2 space-y-1.5 text-xs">
                    {activeRx.reviews.map((rev) => (
                      <li key={rev.id} className="rounded-xl bg-[#F8FAFC] px-3 py-2">
                        <span className="font-semibold text-[#0F172A]">
                          {rev.fromStatus.replace(/_/g, " ")} → {rev.toStatus.replace(/_/g, " ")}
                        </span>{" "}
                        by {rev.reviewerName} · {formatDate(rev.createdAt)}
                        {rev.feedback ? ` — "${rev.feedback}"` : ""}
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
