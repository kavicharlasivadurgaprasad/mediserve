"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import Image from "next/image";
import { useRouter } from "next/navigation";
import { AnimatePresence, motion, MotionConfig } from "motion/react";
import {
  AlertTriangle,
  ArrowRight,
  Banknote,
  CalendarClock,
  CheckCircle2,
  Clock,
  FileCheck2,
  Lock,
  MapPin,
  PackageCheck,
  Plus,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  ShoppingBag,
  Trash2,
  Truck,
  XCircle,
} from "lucide-react";
import { toast } from "sonner";
import { formatPaiseToINR } from "@/lib/utils";
import { addressInputSchema } from "@/lib/validators/customer";
import { useCartStore } from "@/stores/cart-store";
import type { CustomerAddress } from "@/types";
import type { CheckoutContextPayload, CheckoutSessionView } from "@/types/checkout";

interface CheckoutViewProps {
  initialContext: CheckoutContextPayload;
}

interface InlineAddressFormState {
  label: string;
  recipientName: string;
  phone: string;
  line1: string;
  line2: string;
  landmark: string;
  city: string;
  state: string;
  postalCode: string;
  isDefault: boolean;
}

const EMPTY_ADDRESS_FORM: InlineAddressFormState = {
  label: "Home",
  recipientName: "",
  phone: "",
  line1: "",
  line2: "",
  landmark: "",
  city: "",
  state: "",
  postalCode: "",
  isDefault: false,
};

function generateClientIdempotencyKey(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return `chk_${crypto.randomUUID()}`;
  }
  return `chk_${Date.now()}_${Math.random().toString(36).slice(2, 12)}`;
}

function formatCountdown(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(totalSeconds));
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
}

function formatExpiryDate(iso: string): string {
  return new Date(iso).toLocaleDateString("en-IN", {
    month: "short",
    year: "numeric",
  });
}

export function CheckoutView({ initialContext }: CheckoutViewProps) {
  const [context, setContext] = useState<CheckoutContextPayload>(initialContext);
  const [activeSession, setActiveSession] = useState<CheckoutSessionView | null>(
    initialContext.activeSession
  );
  const [terminalBanner, setTerminalBanner] = useState<CheckoutSessionView | null>(null);
  const [selectedAddressId, setSelectedAddressId] = useState<string>(() => {
    const def = initialContext.addresses.find((a) => a.isDefault) ?? initialContext.addresses[0];
    return def?.id ?? "";
  });

  const [showAddressForm, setShowAddressForm] = useState<boolean>(
    initialContext.addresses.length === 0
  );
  const [addressForm, setAddressForm] = useState<InlineAddressFormState>(EMPTY_ADDRESS_FORM);
  const [addressFieldErrors, setAddressFieldErrors] = useState<Record<string, string>>({});
  const [addressError, setAddressError] = useState<string | null>(null);
  const [savingAddress, setSavingAddress] = useState<boolean>(false);

  const router = useRouter();
  const [submittingCheckout, setSubmittingCheckout] = useState<boolean>(false);
  const [placingOrder, setPlacingOrder] = useState<boolean>(false);
  const [cancellingCheckout, setCancellingCheckout] = useState<boolean>(false);
  const [refreshingContext, setRefreshingContext] = useState<boolean>(false);
  const [checkoutError, setCheckoutError] = useState<{
    code?: string;
    message: string;
  } | null>(null);

  const [remainingSeconds, setRemainingSeconds] = useState<number>(
    initialContext.activeSession?.remainingSeconds ?? 0
  );

  const idempotencyKeyRef = useRef<string>(generateClientIdempotencyKey());
  const orderIdempotencyKeyRef = useRef<string>(`ord_${generateClientIdempotencyKey()}`);
  const applyCartSnapshot = useCartStore((s) => s.applyCartSnapshot);

  useEffect(() => {
    applyCartSnapshot(context.cart);
  }, [context.cart, applyCartSnapshot]);

  const refreshCheckoutContext = useCallback(async () => {
    setRefreshingContext(true);
    try {
      const res = await fetch("/api/checkout", { cache: "no-store" });
      if (!res.ok) return;
      const payload = (await res.json()) as CheckoutContextPayload;
      setContext(payload);
      setActiveSession(payload.activeSession);
      if (payload.activeSession) {
        setRemainingSeconds(payload.activeSession.remainingSeconds);
      } else {
        setRemainingSeconds(0);
      }
      if (!selectedAddressId && payload.addresses.length > 0) {
        const nextDefault = payload.addresses.find((a) => a.isDefault) ?? payload.addresses[0];
        if (nextDefault) setSelectedAddressId(nextDefault.id);
      }
    } finally {
      setRefreshingContext(false);
    }
  }, [selectedAddressId]);

  const syncExpiredSession = useCallback(
    async (sessionId: string) => {
      try {
        const res = await fetch(`/api/checkout/${encodeURIComponent(sessionId)}`, {
          cache: "no-store",
        });
        if (!res.ok) return;
        const payload = (await res.json()) as { session: CheckoutSessionView };
        if (payload.session.status === "EXPIRED" || payload.session.status === "CANCELLED") {
          setActiveSession(null);
          setTerminalBanner(payload.session);
          setRemainingSeconds(0);
          idempotencyKeyRef.current = generateClientIdempotencyKey();
          toast.warning("Reservation window expired", {
            description: "Held inventory batches have been released back to stock.",
          });
          await refreshCheckoutContext();
        } else {
          setActiveSession(payload.session);
          setRemainingSeconds(payload.session.remainingSeconds);
        }
      } catch {
        // Ignore transient network poll error
      }
    },
    [refreshCheckoutContext]
  );

  // Live countdown synchronized strictly to server expiresAt timestamp.
  useEffect(() => {
    if (
      !activeSession ||
      (activeSession.status !== "ACTIVE" && activeSession.status !== "READY_FOR_PAYMENT")
    ) {
      return;
    }

    const expiresAtMs = Date.parse(activeSession.expiresAt);
    let expiryTriggered = false;

    const updateTimer = () => {
      const diffSec = Math.max(0, Math.floor((expiresAtMs - Date.now()) / 1000));
      setRemainingSeconds(diffSec);
      if (diffSec <= 0 && !expiryTriggered) {
        expiryTriggered = true;
        void syncExpiredSession(activeSession.id);
      }
    };

    updateTimer();
    const interval = window.setInterval(updateTimer, 1000);
    return () => window.clearInterval(interval);
  }, [activeSession, syncExpiredSession]);

  const handleSaveInlineAddress = async (e: React.FormEvent) => {
    e.preventDefault();
    setAddressError(null);
    setAddressFieldErrors({});

    const parsed = addressInputSchema.safeParse({
      ...addressForm,
      country: "India",
    });

    if (!parsed.success) {
      const flat = parsed.error.flatten().fieldErrors;
      const mapped: Record<string, string> = {};
      for (const [k, msgs] of Object.entries(flat)) {
        if (msgs && msgs[0]) mapped[k] = msgs[0];
      }
      setAddressFieldErrors(mapped);
      return;
    }

    setSavingAddress(true);
    try {
      const res = await fetch("/api/addresses", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(parsed.data),
      });

      const payload = (await res.json()) as {
        address?: CustomerAddress;
        error?: { message?: string };
      };

      if (!res.ok || !payload.address) {
        setAddressError(payload.error?.message ?? "Unable to save delivery address.");
        return;
      }

      const savedAddress = payload.address;
      setContext((prev) => ({
        ...prev,
        addresses: [
          savedAddress,
          ...prev.addresses.map((addr) =>
            savedAddress.isDefault ? { ...addr, isDefault: false } : addr
          ),
        ],
      }));
      setSelectedAddressId(savedAddress.id);
      setAddressForm(EMPTY_ADDRESS_FORM);
      setShowAddressForm(false);
      toast.success("Delivery address added and selected");
    } catch {
      setAddressError("Network error while saving delivery address.");
    } finally {
      setSavingAddress(false);
    }
  };

  const handleCreateCheckoutSession = async () => {
    if (!selectedAddressId) {
      setCheckoutError({
        code: "ADDRESS_REQUIRED",
        message: "Please select or add a delivery address before reserving stock.",
      });
      return;
    }

    setSubmittingCheckout(true);
    setCheckoutError(null);
    setTerminalBanner(null);

    try {
      const key = idempotencyKeyRef.current;
      const res = await fetch("/api/checkout", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Idempotency-Key": key,
        },
        body: JSON.stringify({
          addressId: selectedAddressId,
          idempotencyKey: key,
        }),
      });

      const payload = (await res.json()) as {
        session?: CheckoutSessionView;
        idempotentReplay?: boolean;
        error?: { code?: string; message?: string };
      };

      if (!res.ok || !payload.session) {
        setCheckoutError({
          code: payload.error?.code,
          message: payload.error?.message ?? "Checkout validation failed. Please review your cart.",
        });
        toast.error("Checkout blocked by validation", {
          description: payload.error?.message,
        });
        await refreshCheckoutContext();
        return;
      }

      setActiveSession(payload.session);
      setRemainingSeconds(payload.session.remainingSeconds);
      toast.success("Inventory reserved for 15 minutes", {
        description: `Checkout ${payload.session.checkoutNumber} is ready for payment integration.`,
      });
    } catch {
      setCheckoutError({
        code: "NETWORK_ERROR",
        message: "Network error while creating checkout reservation. Retry safely.",
      });
    } finally {
      setSubmittingCheckout(false);
    }
  };

  const handlePlaceCodOrder = async () => {
    if (!activeSession) return;
    setPlacingOrder(true);
    setCheckoutError(null);
    try {
      const orderKey = orderIdempotencyKeyRef.current;
      const res = await fetch("/api/orders", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Idempotency-Key": orderKey,
        },
        body: JSON.stringify({
          checkoutSessionId: activeSession.id,
          paymentMethod: "CASH_ON_DELIVERY",
          idempotencyKey: orderKey,
        }),
      });

      const payload = (await res.json()) as {
        order?: { id: string; orderNumber: string };
        error?: { code?: string; message?: string };
      };

      if (!res.ok || !payload.order) {
        setCheckoutError({
          code: payload.error?.code,
          message:
            payload.error?.message ??
            "Unable to confirm your order. Please verify stock and Rx status.",
        });
        toast.error("Order placement blocked", {
          description: payload.error?.message,
        });
        await refreshCheckoutContext();
        return;
      }

      // Sync remaining unpurchased cart items cleanly with navbar & drawer
      try {
        const cartRes = await fetch("/api/cart", { cache: "no-store" });
        if (cartRes.ok) {
          const cartData = (await cartRes.json()) as { cart?: CheckoutContextPayload["cart"] };
          if (cartData.cart) {
            applyCartSnapshot(cartData.cart);
          }
        }
      } catch {
        // Non-blocking UI cart refresh
      }

      toast.success(`Order ${payload.order.orderNumber} confirmed (Cash on Delivery)`);
      router.push(`/orders/confirmation/${encodeURIComponent(payload.order.id)}`);
    } catch {
      setCheckoutError({
        code: "NETWORK_ERROR",
        message: "Network error while placing your COD order. Retry safely.",
      });
    } finally {
      setPlacingOrder(false);
    }
  };

  const handleCancelCheckout = async () => {
    if (!activeSession) return;
    setCancellingCheckout(true);
    setCheckoutError(null);
    try {
      const res = await fetch(`/api/checkout/${encodeURIComponent(activeSession.id)}/cancel`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ reason: "Customer cancelled checkout reservation" }),
      });

      const payload = (await res.json()) as {
        session?: CheckoutSessionView;
        releasedUnits?: number;
        error?: { message?: string };
      };

      if (!res.ok || !payload.session) {
        toast.error("Unable to cancel checkout", {
          description: payload.error?.message,
        });
        return;
      }

      setActiveSession(null);
      setTerminalBanner(payload.session);
      setRemainingSeconds(0);
      idempotencyKeyRef.current = generateClientIdempotencyKey();
      toast.success("Checkout cancelled & reserved stock released");
      await refreshCheckoutContext();
    } catch {
      toast.error("Network error while cancelling checkout.");
    } finally {
      setCancellingCheckout(false);
    }
  };

  const currentStep = useMemo(() => {
    if (activeSession) return 3;
    if (selectedAddressId && context.cart.items.length > 0) return 2;
    return 1;
  }, [activeSession, selectedAddressId, context.cart.items.length]);

  const canReserveStock =
    context.cart.items.length > 0 &&
    !context.cart.hasUnavailableItems &&
    context.eligibility.eligibleForCheckout &&
    Boolean(selectedAddressId) &&
    !submittingCheckout;

  return (
    <MotionConfig reducedMotion="user">
      <div className="space-y-6">
        {/* 3-Step Checkout Progress Bar */}
        <motion.div
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.28 }}
          className="rounded-3xl border border-slate-200/80 bg-white/95 p-4 shadow-sm sm:p-5"
        >
          <ol aria-label="Checkout stages" className="grid gap-3 sm:grid-cols-3">
            {[
              {
                step: 1,
                title: "1. Delivery Address",
                subtitle: "Choose or add recipient address",
              },
              {
                step: 2,
                title: "2. Review & Reserve Stock",
                subtitle: "Rx verification & FEFO lock",
              },
              {
                step: 3,
                title: "3. Cash on Delivery",
                subtitle: "Confirm COD order securely",
              },
            ].map((item) => {
              const isDone = currentStep > item.step || (item.step === 3 && Boolean(activeSession));
              const isCurrent = currentStep === item.step && !isDone;
              return (
                <li
                  key={item.step}
                  className={`flex items-center gap-3 rounded-2xl border px-4 py-3 transition-colors ${
                    isDone
                      ? "border-emerald-200 bg-emerald-50/70 text-emerald-950"
                      : isCurrent
                        ? "border-blue-300 bg-blue-50/80 text-slate-900"
                        : "border-slate-200 bg-slate-50/60 text-slate-500"
                  }`}
                >
                  <span
                    className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-xl text-xs font-bold tabular-nums ${
                      isDone
                        ? "bg-emerald-600 text-white"
                        : isCurrent
                          ? "bg-blue-600 text-white"
                          : "bg-slate-200 text-slate-600"
                    }`}
                  >
                    {isDone ? <CheckCircle2 className="h-4 w-4" /> : item.step}
                  </span>
                  <div className="min-w-0">
                    <p className="text-xs font-bold tracking-wider uppercase">{item.title}</p>
                    <p className="truncate text-xs text-slate-600">{item.subtitle}</p>
                  </div>
                </li>
              );
            })}
          </ol>
        </motion.div>

        {/* Cancelled / Expired Feedback Banner */}
        <AnimatePresence>
          {terminalBanner && !activeSession && (
            <motion.div
              initial={{ opacity: 0, y: -8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -8 }}
              data-testid="checkout-terminal-banner"
              className="flex flex-wrap items-center justify-between gap-4 rounded-3xl border border-amber-200 bg-amber-50/90 p-5 text-amber-950"
            >
              <div className="flex items-start gap-3">
                <Clock className="mt-0.5 h-5 w-5 shrink-0 text-amber-700" />
                <div>
                  <p className="text-sm font-bold">
                    Checkout {terminalBanner.checkoutNumber}{" "}
                    {terminalBanner.status === "EXPIRED" ? "Expired" : "Cancelled"}
                  </p>
                  <p className="mt-1 text-xs text-amber-900">
                    {terminalBanner.failureReason ??
                      "Temporary FEFO stock and prescription allocations were safely released."}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setTerminalBanner(null)}
                className="min-h-[44px] rounded-xl border border-amber-300 bg-white px-4 py-2 text-xs font-semibold text-amber-900 hover:bg-amber-100"
              >
                Dismiss
              </button>
            </motion.div>
          )}
        </AnimatePresence>

        {/* Validation / Server Error Banner */}
        <AnimatePresence>
          {checkoutError && (
            <motion.div
              initial={{ opacity: 0, y: -6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -6 }}
              role="alert"
              data-testid="checkout-error-banner"
              className="flex flex-wrap items-center justify-between gap-4 rounded-3xl border border-rose-200 bg-rose-50/95 p-5 text-rose-950"
            >
              <div className="flex items-start gap-3">
                <ShieldAlert className="mt-0.5 h-5 w-5 shrink-0 text-rose-600" />
                <div>
                  <p className="text-sm font-bold">
                    Checkout Blocked ({checkoutError.code ?? "VALIDATION"})
                  </p>
                  <p className="mt-1 text-xs leading-relaxed text-rose-900">
                    {checkoutError.message}
                  </p>
                </div>
              </div>
              <div className="flex flex-wrap gap-2">
                <Link
                  href="/prescriptions"
                  className="inline-flex min-h-[44px] items-center rounded-xl border border-rose-200 bg-white px-4 py-2 text-xs font-semibold text-rose-800 hover:bg-rose-100"
                >
                  Check Prescriptions
                </Link>
                <Link
                  href="/cart"
                  className="inline-flex min-h-[44px] items-center rounded-xl bg-rose-700 px-4 py-2 text-xs font-semibold text-white hover:bg-rose-800"
                >
                  Adjust Cart
                </Link>
              </div>
            </motion.div>
          )}
        </AnimatePresence>

        {/* ACTIVE RESERVATION / FOUNDATIONAL ORDER VIEW */}
        {activeSession ? (
          <motion.div
            key={activeSession.id}
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.3 }}
            className="grid gap-6 lg:grid-cols-12"
            data-testid="active-checkout-session"
          >
            <div className="space-y-6 lg:col-span-8">
              {/* Midnight Sapphire Reservation Countdown Banner */}
              <div className="relative overflow-hidden rounded-3xl bg-gradient-to-br from-[#080D19] via-[#14243D] to-[#1D3B6E] p-6 text-white shadow-lg sm:p-8">
                <div className="flex flex-wrap items-start justify-between gap-4">
                  <div>
                    <div className="inline-flex items-center gap-2 rounded-full border border-sky-400/30 bg-sky-400/15 px-3 py-1 text-xs font-semibold text-sky-200">
                      <Lock className="h-3.5 w-3.5" />
                      Temporary FEFO Stock Hold Active
                    </div>
                    <h2 className="mt-3 text-2xl font-bold tracking-tight">
                      Reservation Confirmed
                    </h2>
                    <p className="mt-1 text-sm text-slate-200">
                      Checkout{" "}
                      <span className="font-mono font-semibold">
                        {activeSession.checkoutNumber}
                      </span>
                      {activeSession.order && (
                        <>
                          {" "}
                          &middot; Order{" "}
                          <span
                            className="font-mono font-semibold"
                            data-testid="checkout-order-number"
                          >
                            {activeSession.order.orderNumber}
                          </span>
                        </>
                      )}
                    </p>
                  </div>

                  <div
                    className="rounded-2xl border border-white/15 bg-white/10 px-4 py-3 text-right backdrop-blur-md"
                    data-testid="reservation-countdown"
                  >
                    <p className="text-[11px] font-semibold tracking-wider text-sky-200 uppercase">
                      Reservation Expires In
                    </p>
                    <p className="mt-1 font-mono text-2xl font-extrabold text-white tabular-nums">
                      {formatCountdown(remainingSeconds)}
                    </p>
                  </div>
                </div>

                <div className="mt-5 grid gap-3 sm:grid-cols-3">
                  <div className="rounded-2xl border border-white/10 bg-white/5 px-4 py-3">
                    <p className="text-[11px] tracking-wider text-sky-200 uppercase">
                      Checkout Status
                    </p>
                    <p
                      className="mt-1 text-xs font-bold text-white"
                      data-testid="checkout-status-badge"
                    >
                      {activeSession.status}
                    </p>
                  </div>
                  <div className="rounded-2xl border border-white/10 bg-white/5 px-4 py-3">
                    <p className="text-[11px] tracking-wider text-sky-200 uppercase">
                      Reservation Status
                    </p>
                    <p
                      className="mt-1 text-xs font-bold text-white"
                      data-testid="reservation-status-badge"
                    >
                      {activeSession.reservation?.status ?? "ACTIVE"} (
                      {activeSession.reservation?.totalReservedUnits ?? 0} units)
                    </p>
                  </div>
                  <div className="rounded-2xl border border-white/10 bg-white/5 px-4 py-3">
                    <p className="text-[11px] tracking-wider text-sky-200 uppercase">
                      Order Status
                    </p>
                    <p
                      className="mt-1 text-xs font-bold text-white"
                      data-testid="order-status-badge"
                    >
                      {activeSession.order?.status ?? "PENDING_PAYMENT"}
                    </p>
                  </div>
                </div>
              </div>

              {/* Reserved FEFO Medicines & Batch Breakdown */}
              <div className="rounded-3xl border border-slate-200/80 bg-white/95 p-6 shadow-sm">
                <div className="flex items-center justify-between gap-3">
                  <div className="flex items-center gap-2.5">
                    <PackageCheck className="h-5 w-5 text-blue-600" />
                    <h3 className="text-lg font-bold text-slate-900">
                      Reserved Medicines &amp; FEFO Batches
                    </h3>
                  </div>
                  <button
                    type="button"
                    onClick={() => void syncExpiredSession(activeSession.id)}
                    disabled={refreshingContext}
                    className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-100"
                  >
                    <RefreshCw
                      className={`h-3.5 w-3.5 ${refreshingContext ? "animate-spin" : ""}`}
                    />
                    Sync Status
                  </button>
                </div>

                <div className="mt-4 divide-y divide-slate-100">
                  {activeSession.reservation?.items.map((item) => (
                    <div
                      key={item.medicineId}
                      className="flex flex-col gap-4 py-4 sm:flex-row sm:items-center sm:justify-between"
                    >
                      <div className="flex items-start gap-3.5">
                        <Image
                          src={item.medicineImageUrl}
                          alt={item.medicineName}
                          width={64}
                          height={64}
                          className="h-16 w-16 shrink-0 rounded-2xl border border-slate-100 bg-slate-50 object-cover"
                        />
                        <div>
                          <div className="flex flex-wrap items-center gap-2">
                            <p className="text-sm font-bold text-slate-900">{item.medicineName}</p>
                            {item.requiresPrescription && (
                              <span className="rounded-full bg-blue-50 px-2.5 py-0.5 text-[11px] font-semibold text-blue-700">
                                Rx Verified
                              </span>
                            )}
                          </div>
                          <p className="mt-0.5 text-xs text-slate-500">
                            {item.packSize} &middot; Qty{" "}
                            <span className="font-semibold text-slate-700 tabular-nums">
                              {item.quantity}
                            </span>{" "}
                            &times;{" "}
                            <span className="tabular-nums">
                              {formatPaiseToINR(item.unitPricePaise)}
                            </span>
                          </p>
                          <div className="mt-2 flex flex-wrap gap-1.5">
                            {item.batches.map((b) => (
                              <span
                                key={b.batchNumber}
                                className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 px-2 py-0.5 text-[11px] text-slate-700 tabular-nums"
                              >
                                <CalendarClock className="h-3 w-3 text-blue-600" />
                                Batch {b.batchNumber} &middot; Exp {formatExpiryDate(b.expiryDate)}{" "}
                                ({b.quantity})
                              </span>
                            ))}
                          </div>
                        </div>
                      </div>

                      <p className="text-right text-sm font-bold text-slate-900 tabular-nums">
                        {formatPaiseToINR(item.lineTotalPaise)}
                      </p>
                    </div>
                  ))}
                </div>
              </div>

              {/* Immutable Delivery Snapshot & Linked Prescription Summary */}
              <div className="grid gap-6 md:grid-cols-2">
                <div className="rounded-3xl border border-slate-200/80 bg-white/95 p-6 shadow-sm">
                  <div className="flex items-center gap-2">
                    <MapPin className="h-5 w-5 text-blue-600" />
                    <h3 className="text-base font-bold text-slate-900">Locked Delivery Address</h3>
                  </div>
                  <div className="mt-3 rounded-2xl border border-slate-200 bg-slate-50/70 p-4 text-xs leading-relaxed text-slate-700">
                    <p className="font-bold text-slate-900">
                      {activeSession.addressSnapshot.label} &mdash;{" "}
                      {activeSession.addressSnapshot.recipientName}
                    </p>
                    <p className="mt-1">{activeSession.addressSnapshot.line1}</p>
                    {activeSession.addressSnapshot.line2 && (
                      <p>{activeSession.addressSnapshot.line2}</p>
                    )}
                    {activeSession.addressSnapshot.landmark && (
                      <p className="text-slate-500">
                        Landmark: {activeSession.addressSnapshot.landmark}
                      </p>
                    )}
                    <p>
                      {activeSession.addressSnapshot.city}, {activeSession.addressSnapshot.state}{" "}
                      &ndash; {activeSession.addressSnapshot.postalCode}
                    </p>
                    <p className="mt-1.5 font-semibold text-slate-800">
                      Phone: {activeSession.addressSnapshot.phone}
                    </p>
                  </div>
                </div>

                <div className="rounded-3xl border border-slate-200/80 bg-white/95 p-6 shadow-sm">
                  <div className="flex items-center gap-2">
                    <FileCheck2 className="h-5 w-5 text-blue-600" />
                    <h3 className="text-base font-bold text-slate-900">Prescription Clearance</h3>
                  </div>
                  {activeSession.requiresPrescription ? (
                    <div className="mt-3 space-y-2">
                      {activeSession.prescriptions.map((rx) => (
                        <div
                          key={rx.id}
                          className="rounded-2xl border border-emerald-200 bg-emerald-50/70 p-3.5 text-xs text-emerald-950"
                        >
                          <p className="font-bold">Verified Prescription {rx.referenceCode}</p>
                          <p className="mt-1 text-emerald-800">
                            Status: {rx.status} &middot; Valid until{" "}
                            {new Date(rx.expiresAt).toLocaleDateString("en-IN")}
                          </p>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <div className="mt-3 rounded-2xl border border-slate-200 bg-slate-50 p-4 text-xs text-slate-600">
                      All reserved items are over-the-counter essentials. No prescription required.
                    </div>
                  )}
                </div>
              </div>
            </div>

            {/* Right Sticky Payment Readiness Summary */}
            <aside className="lg:col-span-4">
              <div className="sticky top-24 rounded-3xl border border-slate-200/80 bg-white/95 p-6 shadow-sm">
                <h3 className="text-lg font-bold text-slate-900">Server-Verified Totals</h3>

                <dl className="mt-4 space-y-2.5 text-sm">
                  <div className="flex justify-between text-slate-600">
                    <dt>Subtotal</dt>
                    <dd className="font-medium text-slate-900 tabular-nums">
                      {formatPaiseToINR(activeSession.pricing.subtotalPaise)}
                    </dd>
                  </div>
                  <div className="flex justify-between text-slate-600">
                    <dt>Delivery Fee</dt>
                    <dd className="font-medium text-slate-900 tabular-nums">
                      {activeSession.pricing.deliveryFeePaise === 0
                        ? "FREE"
                        : formatPaiseToINR(activeSession.pricing.deliveryFeePaise)}
                    </dd>
                  </div>
                  <div className="flex justify-between text-slate-600">
                    <dt>Tax (MRP-Inclusive GST)</dt>
                    <dd className="font-medium text-slate-900 tabular-nums">
                      {formatPaiseToINR(activeSession.pricing.taxPaise)}
                    </dd>
                  </div>
                  <div className="flex justify-between border-t border-slate-200 pt-3 text-base font-bold text-slate-900">
                    <dt>Payable Amount</dt>
                    <dd className="tabular-nums" data-testid="checkout-total-amount">
                      {formatPaiseToINR(activeSession.pricing.totalPaise)}
                    </dd>
                  </div>
                </dl>

                <div
                  className="mt-5 rounded-2xl border-2 border-[#2563EB] bg-blue-50/70 p-4 text-xs leading-relaxed text-slate-800"
                  data-testid="cod-payment-option"
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 font-bold text-[#0F172A]">
                      <Banknote className="h-4 w-4 text-[#2563EB]" />
                      <span>Cash on Delivery (COD)</span>
                    </div>
                    <span className="rounded-full bg-[#2563EB] px-2.5 py-0.5 text-[10px] font-bold tracking-wider text-white uppercase">
                      Selected
                    </span>
                  </div>
                  <p className="mt-2 text-slate-600">
                    Pay cash on doorstep delivery verification. Payment starts as{" "}
                    <strong className="text-slate-900">PENDING</strong>. Online payments (Razorpay /
                    UPI / Cards) are deferred and unavailable.
                  </p>
                </div>

                <div className="mt-5 space-y-3">
                  <button
                    type="button"
                    onClick={handlePlaceCodOrder}
                    disabled={placingOrder || remainingSeconds <= 0}
                    data-testid="place-cod-order-btn"
                    className="inline-flex min-h-[48px] w-full items-center justify-center gap-2 rounded-2xl bg-[#2563EB] px-5 py-3 text-sm font-semibold text-white shadow-sm transition hover:bg-[#1D4ED8] disabled:cursor-not-allowed disabled:bg-slate-200 disabled:text-slate-500"
                  >
                    <CheckCircle2 className="h-4 w-4" />
                    {placingOrder ? "Confirming COD Order..." : "Place Order (Cash on Delivery)"}
                  </button>

                  <button
                    type="button"
                    onClick={handleCancelCheckout}
                    disabled={cancellingCheckout || placingOrder}
                    data-testid="cancel-checkout-button"
                    className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-2xl border border-rose-200 bg-rose-50 px-5 py-2.5 text-sm font-semibold text-rose-700 transition hover:bg-rose-100 disabled:opacity-60"
                  >
                    <XCircle className="h-4 w-4" />
                    {cancellingCheckout ? "Releasing Stock..." : "Cancel Checkout & Release Stock"}
                  </button>
                </div>
              </div>
            </aside>
          </motion.div>
        ) : context.cart.items.length === 0 ? (
          /* EMPTY CART STATE */
          <motion.div
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            className="rounded-3xl border border-slate-200/80 bg-white/95 p-12 text-center shadow-sm"
          >
            <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-blue-50 text-blue-600">
              <ShoppingBag className="h-7 w-7" />
            </div>
            <h2 className="mt-4 text-xl font-bold text-slate-900">Your cart is empty</h2>
            <p className="mx-auto mt-2 max-w-md text-sm text-slate-600">
              Add verified medicines or everyday health essentials before initiating checkout and
              FEFO stock reservation.
            </p>
            <Link
              href="/medicines"
              className="mt-6 inline-flex min-h-[44px] items-center gap-2 rounded-full bg-blue-600 px-6 py-2.5 text-sm font-semibold text-white shadow-sm hover:bg-blue-700"
            >
              Browse Medicines
              <ArrowRight className="h-4 w-4" />
            </Link>
          </motion.div>
        ) : (
          /* DRAFT CHECKOUT: ADDRESS SELECTION, RX GATE & RESERVE ACTION */
          <div className="grid gap-6 lg:grid-cols-12">
            <div className="space-y-6 lg:col-span-8">
              {/* Step 1: Delivery Address Selection + Inline Add Form */}
              <motion.section
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.25 }}
                className="rounded-3xl border border-slate-200/80 bg-white/95 p-6 shadow-sm"
              >
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-2.5">
                    <MapPin className="h-5 w-5 text-blue-600" />
                    <div>
                      <h2 className="text-lg font-bold text-slate-900">1. Delivery Address</h2>
                      <p className="text-xs text-slate-500">
                        Address details are snapshotted immutably onto your foundational order.
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setShowAddressForm((prev) => !prev)}
                    data-testid="toggle-inline-address-btn"
                    className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-blue-200 bg-blue-50 px-4 py-2 text-xs font-semibold text-blue-700 hover:bg-blue-100"
                  >
                    <Plus className="h-4 w-4" />
                    {showAddressForm ? "Hide Address Form" : "Add New Address"}
                  </button>
                </div>

                {context.addresses.length > 0 && (
                  <div
                    className="mt-4 grid gap-3 sm:grid-cols-2"
                    role="radiogroup"
                    aria-label="Saved delivery addresses"
                  >
                    {context.addresses.map((addr) => {
                      const selected = selectedAddressId === addr.id;
                      return (
                        <button
                          key={addr.id}
                          type="button"
                          role="radio"
                          aria-checked={selected}
                          onClick={() => setSelectedAddressId(addr.id)}
                          data-testid={`address-option-${addr.id}`}
                          className={`min-h-[44px] rounded-2xl border p-4 text-left transition ${
                            selected
                              ? "border-blue-600 bg-blue-50/60 ring-2 ring-blue-600/20"
                              : "border-slate-200 bg-slate-50/50 hover:border-slate-300"
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-xs font-bold tracking-wider text-slate-900 uppercase">
                              {addr.label}
                            </span>
                            <div className="flex items-center gap-1.5">
                              {addr.isDefault && (
                                <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-semibold text-emerald-800">
                                  Default
                                </span>
                              )}
                              {selected && <CheckCircle2 className="h-4 w-4 text-blue-600" />}
                            </div>
                          </div>
                          <p className="mt-1.5 text-sm font-semibold text-slate-900">
                            {addr.recipientName}
                          </p>
                          <p className="mt-0.5 text-xs text-slate-600">
                            {addr.line1}
                            {addr.line2 ? `, ${addr.line2}` : ""}
                          </p>
                          <p className="text-xs text-slate-600">
                            {addr.city}, {addr.state} &ndash; {addr.postalCode}
                          </p>
                          <p className="mt-1 text-xs font-medium text-slate-700">{addr.phone}</p>
                        </button>
                      );
                    })}
                  </div>
                )}

                {context.addresses.length === 0 && !showAddressForm && (
                  <p className="mt-4 rounded-2xl border border-amber-200 bg-amber-50 p-4 text-xs text-amber-900">
                    No delivery addresses saved yet. Add a delivery address above to continue.
                  </p>
                )}

                {/* Inline Add Address Form */}
                <AnimatePresence>
                  {showAddressForm && (
                    <motion.form
                      initial={{ opacity: 0, height: 0 }}
                      animate={{ opacity: 1, height: "auto" }}
                      exit={{ opacity: 0, height: 0 }}
                      onSubmit={handleSaveInlineAddress}
                      className="mt-5 overflow-hidden rounded-2xl border border-slate-200 bg-slate-50/90 p-5"
                      data-testid="inline-address-form"
                    >
                      <h3 className="text-sm font-bold text-slate-900">New Delivery Address</h3>
                      {addressError && (
                        <p className="mt-2 rounded-xl bg-rose-50 p-2.5 text-xs font-medium text-rose-700">
                          {addressError}
                        </p>
                      )}

                      <div className="mt-4 grid gap-3 sm:grid-cols-2">
                        <div>
                          <label
                            htmlFor="chk-addr-label"
                            className="text-xs font-semibold text-slate-700"
                          >
                            Address Label
                          </label>
                          <input
                            id="chk-addr-label"
                            type="text"
                            value={addressForm.label}
                            onChange={(e) =>
                              setAddressForm((f) => ({ ...f, label: e.target.value }))
                            }
                            placeholder="Home / Clinic"
                            className="mt-1 min-h-[44px] w-full rounded-xl border border-slate-300 bg-white px-3 text-sm text-slate-900"
                          />
                          {addressFieldErrors.label && (
                            <p className="mt-1 text-[11px] text-rose-600">
                              {addressFieldErrors.label}
                            </p>
                          )}
                        </div>

                        <div>
                          <label
                            htmlFor="chk-addr-recipient"
                            className="text-xs font-semibold text-slate-700"
                          >
                            Recipient Name
                          </label>
                          <input
                            id="chk-addr-recipient"
                            type="text"
                            value={addressForm.recipientName}
                            onChange={(e) =>
                              setAddressForm((f) => ({ ...f, recipientName: e.target.value }))
                            }
                            placeholder="Full name"
                            className="mt-1 min-h-[44px] w-full rounded-xl border border-slate-300 bg-white px-3 text-sm text-slate-900"
                          />
                          {addressFieldErrors.recipientName && (
                            <p className="mt-1 text-[11px] text-rose-600">
                              {addressFieldErrors.recipientName}
                            </p>
                          )}
                        </div>

                        <div>
                          <label
                            htmlFor="chk-addr-phone"
                            className="text-xs font-semibold text-slate-700"
                          >
                            Mobile Number
                          </label>
                          <input
                            id="chk-addr-phone"
                            type="tel"
                            value={addressForm.phone}
                            onChange={(e) =>
                              setAddressForm((f) => ({ ...f, phone: e.target.value }))
                            }
                            placeholder="9876543210"
                            className="mt-1 min-h-[44px] w-full rounded-xl border border-slate-300 bg-white px-3 text-sm text-slate-900"
                          />
                          {addressFieldErrors.phone && (
                            <p className="mt-1 text-[11px] text-rose-600">
                              {addressFieldErrors.phone}
                            </p>
                          )}
                        </div>

                        <div>
                          <label
                            htmlFor="chk-addr-pincode"
                            className="text-xs font-semibold text-slate-700"
                          >
                            PIN Code
                          </label>
                          <input
                            id="chk-addr-pincode"
                            type="text"
                            value={addressForm.postalCode}
                            onChange={(e) =>
                              setAddressForm((f) => ({ ...f, postalCode: e.target.value }))
                            }
                            placeholder="560001"
                            className="mt-1 min-h-[44px] w-full rounded-xl border border-slate-300 bg-white px-3 text-sm text-slate-900"
                          />
                          {addressFieldErrors.postalCode && (
                            <p className="mt-1 text-[11px] text-rose-600">
                              {addressFieldErrors.postalCode}
                            </p>
                          )}
                        </div>

                        <div className="sm:col-span-2">
                          <label
                            htmlFor="chk-addr-line1"
                            className="text-xs font-semibold text-slate-700"
                          >
                            Street Address (Line 1)
                          </label>
                          <input
                            id="chk-addr-line1"
                            type="text"
                            value={addressForm.line1}
                            onChange={(e) =>
                              setAddressForm((f) => ({ ...f, line1: e.target.value }))
                            }
                            placeholder="House/Flat no., Street, Locality"
                            className="mt-1 min-h-[44px] w-full rounded-xl border border-slate-300 bg-white px-3 text-sm text-slate-900"
                          />
                          {addressFieldErrors.line1 && (
                            <p className="mt-1 text-[11px] text-rose-600">
                              {addressFieldErrors.line1}
                            </p>
                          )}
                        </div>

                        <div>
                          <label
                            htmlFor="chk-addr-city"
                            className="text-xs font-semibold text-slate-700"
                          >
                            City
                          </label>
                          <input
                            id="chk-addr-city"
                            type="text"
                            value={addressForm.city}
                            onChange={(e) =>
                              setAddressForm((f) => ({ ...f, city: e.target.value }))
                            }
                            placeholder="Bengaluru"
                            className="mt-1 min-h-[44px] w-full rounded-xl border border-slate-300 bg-white px-3 text-sm text-slate-900"
                          />
                          {addressFieldErrors.city && (
                            <p className="mt-1 text-[11px] text-rose-600">
                              {addressFieldErrors.city}
                            </p>
                          )}
                        </div>

                        <div>
                          <label
                            htmlFor="chk-addr-state"
                            className="text-xs font-semibold text-slate-700"
                          >
                            State
                          </label>
                          <input
                            id="chk-addr-state"
                            type="text"
                            value={addressForm.state}
                            onChange={(e) =>
                              setAddressForm((f) => ({ ...f, state: e.target.value }))
                            }
                            placeholder="Karnataka"
                            className="mt-1 min-h-[44px] w-full rounded-xl border border-slate-300 bg-white px-3 text-sm text-slate-900"
                          />
                          {addressFieldErrors.state && (
                            <p className="mt-1 text-[11px] text-rose-600">
                              {addressFieldErrors.state}
                            </p>
                          )}
                        </div>
                      </div>

                      <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
                        <label className="inline-flex min-h-[44px] items-center gap-2 text-xs font-medium text-slate-700">
                          <input
                            type="checkbox"
                            checked={addressForm.isDefault}
                            onChange={(e) =>
                              setAddressForm((f) => ({ ...f, isDefault: e.target.checked }))
                            }
                            className="h-4 w-4 rounded border-slate-300 text-blue-600"
                          />
                          Set as default delivery address
                        </label>

                        <button
                          type="submit"
                          disabled={savingAddress}
                          data-testid="save-inline-address-btn"
                          className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-blue-600 px-5 py-2 text-xs font-semibold text-white hover:bg-blue-700 disabled:opacity-60"
                        >
                          {savingAddress ? "Saving..." : "Save & Use Address"}
                        </button>
                      </div>
                    </motion.form>
                  )}
                </AnimatePresence>
              </motion.section>

              {/* Step 2: Prescription Eligibility Gate */}
              <motion.section
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.28, delay: 0.05 }}
                className={`rounded-3xl border p-6 shadow-sm ${
                  context.eligibility.eligibleForCheckout
                    ? "border-emerald-200/80 bg-emerald-50/40"
                    : "border-rose-200 bg-rose-50/70"
                }`}
                data-testid="checkout-rx-gate-panel"
              >
                <div className="flex flex-wrap items-start justify-between gap-4">
                  <div className="flex items-start gap-3">
                    {context.eligibility.eligibleForCheckout ? (
                      <ShieldCheck className="mt-0.5 h-5 w-5 shrink-0 text-emerald-700" />
                    ) : (
                      <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-rose-700" />
                    )}
                    <div>
                      <h2 className="text-base font-bold text-slate-900">
                        2. Prescription Verification Status
                      </h2>
                      <p className="mt-1 text-xs leading-relaxed text-slate-700">
                        {context.eligibility.summaryMessage}
                      </p>
                    </div>
                  </div>
                  <Link
                    href="/prescriptions"
                    className="inline-flex min-h-[44px] items-center rounded-xl border border-slate-200 bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                  >
                    Manage Prescriptions
                  </Link>
                </div>

                {context.eligibility.rxItemsStatus.length > 0 && (
                  <ul className="mt-4 space-y-2">
                    {context.eligibility.rxItemsStatus.map((rxItem) => (
                      <li
                        key={rxItem.medicineId}
                        className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-slate-200/80 bg-white px-4 py-3 text-xs"
                      >
                        <div>
                          <span className="font-bold text-slate-900">{rxItem.medicineName}</span>{" "}
                          <span className="text-slate-500 tabular-nums">
                            (Qty requested: {rxItem.requestedQuantity})
                          </span>
                          <p className="mt-0.5 text-slate-600">{rxItem.reason}</p>
                        </div>
                        <span
                          className={`rounded-full px-2.5 py-1 text-[11px] font-semibold ${
                            rxItem.covered
                              ? "bg-emerald-100 text-emerald-800"
                              : "bg-rose-100 text-rose-800"
                          }`}
                        >
                          {rxItem.covered ? "Approved" : "Blocked"}
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
              </motion.section>

              {/* Step 2B: Medicines in Cart */}
              <motion.section
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.3, delay: 0.08 }}
                className="rounded-3xl border border-slate-200/80 bg-white/95 p-6 shadow-sm"
              >
                <div className="flex items-center justify-between gap-3">
                  <div className="flex items-center gap-2.5">
                    <Truck className="h-5 w-5 text-blue-600" />
                    <h2 className="text-lg font-bold text-slate-900">
                      Medicines for FEFO Reservation ({context.cart.itemCount})
                    </h2>
                  </div>
                  <Link
                    href="/cart"
                    className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-slate-200 px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    Edit in Cart
                  </Link>
                </div>

                <div className="mt-4 divide-y divide-slate-100">
                  {context.cart.items.map((item) => (
                    <div key={item.id} className="flex items-center justify-between gap-4 py-4">
                      <div className="flex items-center gap-3.5">
                        <Image
                          src={
                            item.medicine.imageUrl ??
                            "/images/medicines/calciwell-d3-60k-softgels.webp"
                          }
                          alt={item.medicine.name}
                          width={56}
                          height={56}
                          className="h-14 w-14 shrink-0 rounded-2xl border border-slate-100 bg-slate-50 object-cover"
                        />
                        <div>
                          <div className="flex flex-wrap items-center gap-2">
                            <p className="text-sm font-bold text-slate-900">{item.medicine.name}</p>
                            {item.medicine.requiresPrescription && (
                              <span className="rounded-full bg-blue-50 px-2 py-0.5 text-[11px] font-semibold text-blue-700">
                                Rx Required
                              </span>
                            )}
                          </div>
                          <p className="mt-0.5 text-xs text-slate-500">
                            {item.medicine.packSize} &middot; Qty{" "}
                            <span className="font-semibold text-slate-800 tabular-nums">
                              {item.quantity}
                            </span>{" "}
                            &times;{" "}
                            <span className="tabular-nums">
                              {formatPaiseToINR(item.currentUnitPricePaise)}
                            </span>
                          </p>
                          {(item.isUnavailable || item.exceedsAvailableStock) && (
                            <p className="mt-1 text-[11px] font-semibold text-rose-600">
                              {item.isUnavailable
                                ? "Currently out of stock or inactive."
                                : "Requested quantity exceeds currently available non-expired stock."}
                            </p>
                          )}
                        </div>
                      </div>
                      <p className="text-sm font-bold text-slate-900 tabular-nums">
                        {formatPaiseToINR(item.lineTotalPaise)}
                      </p>
                    </div>
                  ))}
                </div>
              </motion.section>
            </div>

            {/* Right Sticky Server Pricing & Reserve Stock CTA */}
            <aside className="lg:col-span-4">
              <motion.div
                initial={{ opacity: 0, y: 12 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.3, delay: 0.1 }}
                className="sticky top-24 rounded-3xl border border-slate-200/80 bg-white/95 p-6 shadow-sm"
              >
                <h2 className="text-lg font-bold text-slate-900">Order Pricing Summary</h2>

                <dl className="mt-4 space-y-2.5 text-sm">
                  <div className="flex justify-between text-slate-600">
                    <dt>Subtotal</dt>
                    <dd className="font-medium text-slate-900 tabular-nums">
                      {formatPaiseToINR(context.cart.subtotalPaise)}
                    </dd>
                  </div>
                  <div className="flex justify-between text-slate-600">
                    <dt>Delivery Fee</dt>
                    <dd className="font-medium text-slate-900 tabular-nums">
                      {context.cart.deliveryFeePaise === 0
                        ? "FREE"
                        : formatPaiseToINR(context.cart.deliveryFeePaise)}
                    </dd>
                  </div>
                  <div className="flex justify-between text-slate-600">
                    <dt>Tax (MRP-Inclusive GST)</dt>
                    <dd className="font-medium text-slate-900 tabular-nums">₹0.00</dd>
                  </div>
                  <div className="flex justify-between border-t border-slate-200 pt-3 text-base font-bold text-slate-900">
                    <dt>Server Total</dt>
                    <dd className="tabular-nums" data-testid="draft-checkout-total">
                      {formatPaiseToINR(context.cart.totalPaise)}
                    </dd>
                  </div>
                </dl>

                <div className="mt-4 rounded-2xl border border-slate-200 bg-slate-50 p-3.5 text-xs text-slate-600">
                  <p className="font-semibold text-slate-800">
                    FEFO Allocation &amp; Hold Guarantee
                  </p>
                  <p className="mt-1">
                    Reserves earliest non-expired batches (at least {context.minShelfLifeDays} days
                    remaining shelf life) exclusively for {context.reservationWindowMinutes} minutes
                    while preparing your order.
                  </p>
                </div>

                <button
                  type="button"
                  onClick={handleCreateCheckoutSession}
                  disabled={!canReserveStock}
                  data-testid="reserve-stock-checkout-btn"
                  className="mt-5 inline-flex min-h-[48px] w-full items-center justify-center gap-2 rounded-2xl bg-[#14243D] px-5 py-3 text-sm font-semibold text-white shadow-sm transition hover:bg-[#1E3A63] disabled:cursor-not-allowed disabled:bg-slate-200 disabled:text-slate-500"
                >
                  <Lock className="h-4 w-4" />
                  {submittingCheckout
                    ? "Locking Batches & Validating..."
                    : "Confirm & Reserve Stock"}
                </button>

                {!selectedAddressId && (
                  <p className="mt-2 text-center text-xs font-medium text-amber-700">
                    Select or add a delivery address to reserve stock.
                  </p>
                )}
                {selectedAddressId && !context.eligibility.eligibleForCheckout && (
                  <p className="mt-2 text-center text-xs font-medium text-rose-700">
                    Prescription approval or stock adjustment required before reservation.
                  </p>
                )}
              </motion.div>
            </aside>
          </div>
        )}
      </div>
    </MotionConfig>
  );
}
