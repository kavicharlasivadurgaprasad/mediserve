"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { DeliveryStatus } from "@prisma/client";
import {
  AlertTriangle,
  ArrowLeft,
  Banknote,
  CheckCircle2,
  ExternalLink,
  KeyRound,
  MapPin,
  PackageCheck,
  Phone,
  ShieldAlert,
  Truck,
  XCircle,
} from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { formatDateTimeIN, formatPaiseToINR, formatTimeIN } from "@/lib/utils";
import type { DeliveryTaskDetail } from "@/types/delivery";

const FAILURE_CODES = [
  { value: "CUSTOMER_UNAVAILABLE", label: "Customer unavailable / unreachable" },
  { value: "INCORRECT_ADDRESS", label: "Incomplete or incorrect delivery address" },
  { value: "CUSTOMER_REFUSED", label: "Customer refused package at doorstep" },
  { value: "COD_UNAVAILABLE_OR_MISMATCH", label: "Customer COD cash unavailable" },
  { value: "PACKAGE_DAMAGED", label: "Package damaged during transit" },
  { value: "OTHER", label: "Other delivery operational reason" },
] as const;

export function DeliveryOrderDetailView({ initialDetail }: { initialDetail: DeliveryTaskDetail }) {
  const router = useRouter();
  const [detail, setDetail] = React.useState(initialDetail);
  const [busy, setBusy] = React.useState(false);

  // OTP + COD handover state
  const [otp, setOtp] = React.useState("");
  const [codRupees, setCodRupees] = React.useState("");
  const [handoverNotes, setHandoverNotes] = React.useState("");

  // Decline state
  const [declineOpen, setDeclineOpen] = React.useState(false);
  const [declineReason, setDeclineReason] = React.useState("");

  // Failure / return state
  const [failOpen, setFailOpen] = React.useState(false);
  const [reasonCode, setReasonCode] =
    React.useState<(typeof FAILURE_CODES)[number]["value"]>("CUSTOMER_UNAVAILABLE");
  const [failureReason, setFailureReason] = React.useState("");
  const [markReturnPending, setMarkReturnPending] = React.useState(false);

  const reloadDetail = React.useCallback(async () => {
    const res = await fetch(`/api/delivery/assignments/${encodeURIComponent(detail.orderId)}`, {
      cache: "no-store",
    });
    if (!res.ok) return;
    const data = (await res.json()) as { delivery?: DeliveryTaskDetail };
    if (data.delivery) setDetail(data.delivery);
  }, [detail.orderId]);

  const runStageAction = async (endpoint: string, successMsg: string) => {
    setBusy(true);
    try {
      const res = await fetch(
        `/api/delivery/assignments/${encodeURIComponent(detail.orderId)}/${endpoint}`,
        { method: "POST" }
      );
      const data = (await res.json().catch(() => null)) as {
        delivery?: DeliveryTaskDetail;
        error?: { message?: string };
      } | null;
      if (!res.ok) {
        toast.error(data?.error?.message ?? "Unable to update delivery stage.");
        return;
      }
      if (data?.delivery) setDetail(data.delivery);
      toast.success(successMsg);
    } finally {
      setBusy(false);
    }
  };

  const handleDecline = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      const res = await fetch(
        `/api/delivery/assignments/${encodeURIComponent(detail.orderId)}/decline`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ reason: declineReason }),
        }
      );
      const data = (await res.json().catch(() => null)) as { error?: { message?: string } } | null;
      if (!res.ok) {
        toast.error(data?.error?.message ?? "Unable to decline assignment.");
        return;
      }
      toast.success("Assignment declined and returned to Admin dispatch.");
      router.push("/delivery/assigned");
      router.refresh();
    } finally {
      setBusy(false);
    }
  };

  const handleCompleteWithOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    const numericRupees = Number(codRupees);
    if (!Number.isFinite(numericRupees) || numericRupees < 0) {
      toast.error("Enter the collected COD amount in rupees.");
      return;
    }
    const collectedAmountPaise = Math.round(numericRupees * 100);

    setBusy(true);
    try {
      const res = await fetch(
        `/api/delivery/assignments/${encodeURIComponent(detail.orderId)}/complete`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            otp: otp.trim(),
            collectedAmountPaise,
            notes: handoverNotes.trim() || undefined,
          }),
        }
      );
      const data = (await res.json().catch(() => null)) as {
        delivery?: DeliveryTaskDetail;
        error?: { message?: string };
      } | null;
      if (!res.ok) {
        toast.error(data?.error?.message ?? "Delivery OTP / COD verification failed.");
        await reloadDetail();
        return;
      }
      if (data?.delivery) setDetail(data.delivery);
      setOtp("");
      setCodRupees("");
      setHandoverNotes("");
      toast.success("Delivery completed! OTP verified and COD cash recorded.");
    } finally {
      setBusy(false);
    }
  };

  const handleReportFailure = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      const res = await fetch(
        `/api/delivery/assignments/${encodeURIComponent(detail.orderId)}/fail`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            reasonCode,
            failureReason,
            markReturnPending,
          }),
        }
      );
      const data = (await res.json().catch(() => null)) as {
        delivery?: DeliveryTaskDetail;
        error?: { message?: string };
      } | null;
      if (!res.ok) {
        toast.error(data?.error?.message ?? "Unable to record delivery exception.");
        return;
      }
      if (data?.delivery) setDetail(data.delivery);
      setFailOpen(false);
      setFailureReason("");
      toast.warning(
        markReturnPending
          ? "Package marked RETURN PENDING for pharmacy inspection."
          : "Failed delivery attempt recorded."
      );
    } finally {
      setBusy(false);
    }
  };

  const canAccept = detail.deliveryStatus === DeliveryStatus.ASSIGNED;
  const canDecline =
    detail.deliveryStatus === DeliveryStatus.ASSIGNED ||
    detail.deliveryStatus === DeliveryStatus.ACCEPTED;
  const canPickup = detail.deliveryStatus === DeliveryStatus.ACCEPTED;
  const canStartOut =
    detail.deliveryStatus === DeliveryStatus.PICKED_UP ||
    detail.deliveryStatus === DeliveryStatus.FAILED_ATTEMPT;
  const canComplete = detail.deliveryStatus === DeliveryStatus.OUT_FOR_DELIVERY;
  const canFail =
    detail.deliveryStatus === DeliveryStatus.OUT_FOR_DELIVERY ||
    detail.deliveryStatus === DeliveryStatus.FAILED_ATTEMPT;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Link
          href="/delivery/active"
          className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-[#DCE6F2] bg-white px-4 text-xs font-bold text-[#0F172A] hover:bg-[#F8FAFC]"
        >
          <ArrowLeft className="h-4 w-4" />
          Back to Deliveries
        </Link>
        <div className="flex flex-wrap items-center gap-2">
          <Badge variant="sapphire" data-testid="delivery-detail-status">
            Delivery: {detail.deliveryStatus}
          </Badge>
          <Badge
            variant={detail.codCollected ? "emerald" : "rx"}
            data-testid="delivery-detail-payment"
          >
            {detail.codCollected ? "COD COLLECTED" : (detail.paymentStatus ?? "COD PENDING")}
          </Badge>
        </div>
      </div>

      {/* Primary Order & Destination Summary */}
      <div className="grid gap-6 lg:grid-cols-12">
        <div className="space-y-6 lg:col-span-7">
          <section className="rounded-3xl border border-[#DCE6F2] bg-white p-6 shadow-xs">
            <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-100 pb-4">
              <div>
                <p className="font-mono text-xs font-bold text-[#2563EB]">{detail.orderNumber}</p>
                <h2 className="font-display mt-1 text-xl font-bold text-[#0F172A]">
                  {detail.recipientName}
                </h2>
              </div>
              <div className="text-right">
                <p className="text-[11px] font-semibold text-slate-500 uppercase">COD Payable</p>
                <p className="text-xl font-extrabold text-[#0F172A] tabular-nums">
                  {formatPaiseToINR(detail.codAmountPaise)}
                </p>
              </div>
            </div>

            <div className="mt-4 grid gap-4 sm:grid-cols-2">
              <div className="rounded-2xl border border-[#DCE6F2] bg-[#F8FAFC] p-4 text-xs">
                <p className="flex items-center gap-1.5 font-bold text-[#0F172A]">
                  <MapPin className="h-4 w-4 text-[#2563EB]" />
                  Customer Destination
                </p>
                <p className="mt-2 leading-relaxed text-slate-700">{detail.addressLine1}</p>
                {detail.addressLine2 && <p className="text-slate-700">{detail.addressLine2}</p>}
                {detail.landmark && <p className="text-slate-500">Landmark: {detail.landmark}</p>}
                <p className="mt-1 font-medium text-[#0F172A]">
                  {detail.city}, {detail.state} &ndash; {detail.postalCode}
                </p>
                <p className="mt-2 flex items-center gap-1.5 font-semibold text-slate-700">
                  <Phone className="h-3.5 w-3.5 text-[#2563EB]" />
                  {detail.contactPhone}
                </p>
                <a
                  href={detail.mapsQueryUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="mt-3 inline-flex min-h-[36px] items-center gap-1.5 font-bold text-[#2563EB] hover:underline"
                >
                  Open Route Map
                  <ExternalLink className="h-3.5 w-3.5" />
                </a>
              </div>

              <div className="rounded-2xl border border-[#DCE6F2] bg-[#F8FAFC] p-4 text-xs">
                <p className="flex items-center gap-1.5 font-bold text-[#0F172A]">
                  <PackageCheck className="h-4 w-4 text-[#2563EB]" />
                  Pharmacy Pickup &amp; Security
                </p>
                <p className="mt-2 font-semibold text-slate-800">{detail.pickupLocation}</p>
                <p className="mt-1 text-slate-600">
                  Only non-clinical pack identifiers are visible. Prescriptions remain strictly
                  encrypted in pharmacy custody.
                </p>
                {detail.failureReason && (
                  <p className="mt-3 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-rose-800">
                    Exception: {detail.failureReason}
                  </p>
                )}
              </div>
            </div>

            {/* Sealed Package Item Manifest (non-clinical) */}
            <div className="mt-5">
              <p className="text-xs font-bold tracking-wider text-slate-500 uppercase">
                Sealed Package Manifest ({detail.itemCount} units)
              </p>
              <div className="mt-2.5 divide-y divide-slate-100 rounded-2xl border border-[#DCE6F2] bg-white">
                {detail.items.map((item) => (
                  <div
                    key={item.id}
                    className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 text-xs"
                  >
                    <div>
                      <p className="font-bold text-[#0F172A]">{item.medicineName}</p>
                      <p className="text-slate-500">{item.packSize}</p>
                    </div>
                    <div className="flex items-center gap-2">
                      {item.requiresPrescription && (
                        <Badge variant="sapphire">Rx Verified Sealed</Badge>
                      )}
                      <span className="rounded-lg bg-[#EEF4F8] px-2.5 py-1 font-bold text-[#0F172A] tabular-nums">
                        Qty {item.quantity}
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </section>

          {/* Delivery Timeline */}
          <section className="rounded-3xl border border-[#DCE6F2] bg-white p-6 shadow-xs">
            <h3 className="font-display text-base font-bold text-[#0F172A]">
              Delivery Audit Timeline
            </h3>
            <ul className="mt-4 space-y-3 text-xs">
              {detail.statusHistory.map((ev) => (
                <li
                  key={ev.id}
                  className="flex flex-wrap items-start justify-between gap-2 rounded-2xl border border-slate-100 bg-[#F8FAFC] px-4 py-3"
                >
                  <div>
                    <p className="font-bold text-[#0F172A]">{ev.toStatus.replace(/_/g, " ")}</p>
                    {ev.note && <p className="mt-0.5 text-slate-600">{ev.note}</p>}
                  </div>
                  <span className="font-mono text-[11px] text-slate-500 tabular-nums">
                    {formatDateTimeIN(ev.createdAt, { dateStyle: "short", timeStyle: "medium" })}
                  </span>
                </li>
              ))}
            </ul>
          </section>
        </div>

        {/* Right Action Column */}
        <aside className="space-y-6 lg:col-span-5">
          {/* Stage Progression Controls */}
          <section className="rounded-3xl border border-[#DCE6F2] bg-white p-6 shadow-xs">
            <h3 className="font-display text-base font-bold text-[#0F172A]">
              Stage Transition Controls
            </h3>
            <p className="mt-1 text-xs text-slate-600">
              Advance only through validated physical handoff milestones.
            </p>

            <div className="mt-4 space-y-3">
              {canAccept && (
                <Button
                  disabled={busy}
                  onClick={() => void runStageAction("accept", "Assignment accepted.")}
                  className="min-h-[48px] w-full text-sm font-bold"
                  data-testid="detail-accept-btn"
                >
                  <CheckCircle2 className="mr-2 h-4 w-4" />
                  Accept Assignment
                </Button>
              )}

              {canPickup && (
                <Button
                  disabled={busy}
                  onClick={() =>
                    void runStageAction(
                      "pickup",
                      "Pharmacy counter pickup confirmed. Doorstep OTP generated."
                    )
                  }
                  className="min-h-[48px] w-full text-sm font-bold"
                  data-testid="detail-pickup-btn"
                >
                  <PackageCheck className="mr-2 h-4 w-4" />
                  Confirm Pharmacy Pickup
                </Button>
              )}

              {canStartOut && (
                <Button
                  disabled={busy}
                  onClick={() =>
                    void runStageAction(
                      "out-for-delivery",
                      "Marked Out for Delivery toward doorstep."
                    )
                  }
                  className="min-h-[48px] w-full text-sm font-bold"
                  data-testid="detail-out-for-delivery-btn"
                >
                  <Truck className="mr-2 h-4 w-4" />
                  {detail.deliveryStatus === DeliveryStatus.FAILED_ATTEMPT
                    ? "Retry Out for Delivery"
                    : "Start Out for Delivery"}
                </Button>
              )}

              {canDecline && (
                <Button
                  type="button"
                  variant="outline"
                  disabled={busy}
                  onClick={() => setDeclineOpen((v) => !v)}
                  className="min-h-[44px] w-full border-rose-200 text-rose-700 hover:bg-rose-50"
                >
                  <XCircle className="mr-2 h-4 w-4" />
                  Decline Assignment
                </Button>
              )}
            </div>

            {declineOpen && (
              <form
                onSubmit={handleDecline}
                className="mt-4 space-y-3 rounded-2xl border border-rose-200 bg-rose-50/70 p-4"
              >
                <label className="block text-xs font-bold text-rose-900">
                  Decline Reason (returns task to Dispatch Board)
                </label>
                <textarea
                  required
                  minLength={5}
                  maxLength={240}
                  rows={2}
                  value={declineReason}
                  onChange={(e) => setDeclineReason(e.target.value)}
                  placeholder="Provide reason..."
                  className="w-full rounded-xl border border-rose-200 bg-white px-3 py-2 text-xs outline-none focus:border-rose-500"
                />
                <Button
                  type="submit"
                  disabled={busy || declineReason.trim().length < 5}
                  className="min-h-[44px] w-full bg-rose-600 text-white hover:bg-rose-700"
                >
                  Confirm Decline
                </Button>
              </form>
            )}
          </section>

          {/* Doorstep OTP + COD Collection Form */}
          {canComplete && (
            <section
              className="rounded-3xl border border-[#2563EB]/30 bg-white p-6 shadow-sm"
              data-testid="otp-completion-panel"
            >
              <div className="flex items-center gap-2 text-base font-bold text-[#0F172A]">
                <KeyRound className="h-5 w-5 text-[#2563EB]" />
                <h3>Doorstep OTP &amp; COD Handover</h3>
              </div>
              <p className="mt-1 text-xs text-slate-600">
                Ask the customer for the 6-digit OTP displayed on their MediServe order tracking
                page and collect exact Cash on Delivery.
              </p>

              {detail.otpLockedUntil && new Date(detail.otpLockedUntil) > new Date() ? (
                <div className="mt-4 flex items-start gap-2 rounded-2xl border border-rose-200 bg-rose-50 p-4 text-xs text-rose-900">
                  <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" />
                  <div>
                    <p className="font-bold">OTP Verification Temporarily Locked</p>
                    <p className="mt-0.5">
                      Maximum failed attempts reached. Locked until{" "}
                      {formatTimeIN(detail.otpLockedUntil)}.
                    </p>
                  </div>
                </div>
              ) : (
                <form onSubmit={handleCompleteWithOtp} className="mt-4 space-y-4">
                  <div>
                    <label
                      htmlFor="delivery-otp-input"
                      className="block text-xs font-bold text-[#0F172A]"
                    >
                      6-Digit Customer Delivery OTP
                    </label>
                    <input
                      id="delivery-otp-input"
                      data-testid="delivery-otp-input"
                      type="text"
                      inputMode="numeric"
                      pattern="\d{6}"
                      maxLength={6}
                      required
                      value={otp}
                      onChange={(e) => setOtp(e.target.value.replace(/\D/g, "").slice(0, 6))}
                      placeholder="Enter 6 digits"
                      className="mt-1.5 min-h-[48px] w-full rounded-2xl border border-[#DCE6F2] bg-[#F8FAFC] px-4 font-mono text-xl font-bold tracking-[0.28em] text-[#0F172A] outline-none focus:border-[#2563EB] focus:bg-white"
                    />
                    {detail.otpAttemptsUsed > 0 && (
                      <p className="mt-1 text-[11px] font-medium text-amber-700">
                        Failed attempts used: {detail.otpAttemptsUsed} / 5
                      </p>
                    )}
                  </div>

                  <div>
                    <div className="flex items-center justify-between gap-2">
                      <label
                        htmlFor="cod-collected-rupees-input"
                        className="block text-xs font-bold text-[#0F172A]"
                      >
                        COD Cash Collected (₹ INR)
                      </label>
                      <button
                        type="button"
                        onClick={() => setCodRupees((detail.codAmountPaise / 100).toFixed(2))}
                        className="text-[11px] font-bold text-[#2563EB] hover:underline"
                        data-testid="fill-exact-cod-btn"
                      >
                        Fill Exact {formatPaiseToINR(detail.codAmountPaise)}
                      </button>
                    </div>
                    <div className="relative mt-1.5">
                      <Banknote className="pointer-events-none absolute top-3.5 left-3.5 h-4 w-4 text-slate-400" />
                      <input
                        id="cod-collected-rupees-input"
                        data-testid="cod-collected-rupees-input"
                        type="number"
                        step="0.01"
                        min="0"
                        required
                        value={codRupees}
                        onChange={(e) => setCodRupees(e.target.value)}
                        placeholder={(detail.codAmountPaise / 100).toFixed(2)}
                        className="min-h-[48px] w-full rounded-2xl border border-[#DCE6F2] bg-[#F8FAFC] pr-4 pl-10 text-base font-bold text-[#0F172A] tabular-nums outline-none focus:border-[#2563EB] focus:bg-white"
                      />
                    </div>
                  </div>

                  <div>
                    <label
                      htmlFor="handover-notes-input"
                      className="block text-xs font-semibold text-slate-600"
                    >
                      Optional Delivery Note
                    </label>
                    <input
                      id="handover-notes-input"
                      type="text"
                      maxLength={240}
                      value={handoverNotes}
                      onChange={(e) => setHandoverNotes(e.target.value)}
                      placeholder="Handed directly to recipient..."
                      className="mt-1.5 min-h-[44px] w-full rounded-2xl border border-[#DCE6F2] bg-[#F8FAFC] px-3.5 text-xs text-[#0F172A] outline-none focus:border-[#2563EB] focus:bg-white"
                    />
                  </div>

                  <Button
                    type="submit"
                    disabled={busy || otp.length !== 6 || !codRupees}
                    className="min-h-[48px] w-full bg-emerald-600 text-sm font-bold text-white hover:bg-emerald-700"
                    data-testid="complete-delivery-otp-btn"
                  >
                    <CheckCircle2 className="mr-2 h-4 w-4" />
                    Verify OTP &amp; Complete Delivery
                  </Button>
                </form>
              )}
            </section>
          )}

          {/* Failed Attempt / Return Initiation */}
          {canFail && (
            <section className="rounded-3xl border border-[#DCE6F2] bg-white p-6 shadow-xs">
              <button
                type="button"
                onClick={() => setFailOpen((v) => !v)}
                className="flex min-h-[44px] w-full items-center justify-between text-left text-sm font-bold text-rose-700"
                data-testid="toggle-failure-panel-btn"
              >
                <span className="flex items-center gap-2">
                  <AlertTriangle className="h-4 w-4" />
                  Report Delivery Failure / Return
                </span>
                <span className="text-xs">{failOpen ? "Hide" : "Open"}</span>
              </button>

              {failOpen && (
                <form onSubmit={handleReportFailure} className="mt-4 space-y-3 border-t pt-4">
                  <div>
                    <label className="block text-xs font-bold text-[#0F172A]">Reason Code</label>
                    <select
                      value={reasonCode}
                      onChange={(e) =>
                        setReasonCode(e.target.value as (typeof FAILURE_CODES)[number]["value"])
                      }
                      className="mt-1 min-h-[44px] w-full rounded-xl border border-[#DCE6F2] bg-[#F8FAFC] px-3 text-xs text-[#0F172A]"
                    >
                      {FAILURE_CODES.map((c) => (
                        <option key={c.value} value={c.value}>
                          {c.label}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-[#0F172A]">
                      Details (min 5 characters)
                    </label>
                    <textarea
                      required
                      minLength={5}
                      maxLength={240}
                      rows={2}
                      value={failureReason}
                      onChange={(e) => setFailureReason(e.target.value)}
                      placeholder="Door locked after 2 call attempts..."
                      className="mt-1 w-full rounded-xl border border-[#DCE6F2] px-3 py-2 text-xs outline-none focus:border-[#2563EB]"
                    />
                  </div>

                  <label className="flex min-h-[44px] cursor-pointer items-center gap-2.5 rounded-xl border border-amber-200 bg-amber-50/70 px-3 py-2 text-xs text-amber-950">
                    <input
                      type="checkbox"
                      checked={markReturnPending}
                      onChange={(e) => setMarkReturnPending(e.target.checked)}
                    />
                    <span>Initiate return to pharmacy inspection (`RETURN_PENDING`)</span>
                  </label>

                  <Button
                    type="submit"
                    disabled={busy || failureReason.trim().length < 5}
                    className="min-h-[44px] w-full bg-rose-600 text-white hover:bg-rose-700"
                    data-testid="submit-failure-btn"
                  >
                    Record Delivery Exception
                  </Button>
                </form>
              )}
            </section>
          )}
        </aside>
      </div>
    </div>
  );
}
