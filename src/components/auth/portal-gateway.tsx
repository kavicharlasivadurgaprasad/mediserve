"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { AnimatePresence, MotionConfig, motion, useReducedMotion } from "motion/react";
import {
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  ClipboardCheck,
  HeartPulse,
  LockKeyhole,
  ShieldCheck,
  Truck,
  UserPlus,
} from "lucide-react";
import { WORKSPACE_CONFIG, type EmployeeWorkspace } from "@/lib/auth-portal";

function PatientPortalIllustration({ reduced }: { reduced: boolean }) {
  return (
    <motion.div
      animate={reduced ? undefined : { y: [-3, 3, -3] }}
      transition={{ duration: 4.8, repeat: Infinity, ease: "easeInOut" }}
      className="relative flex h-24 w-24 shrink-0 items-center justify-center rounded-2xl border border-[#7DD3FC]/30 bg-gradient-to-br from-[#0F1C32] to-[#14243D] shadow-[0_12px_30px_rgba(37,99,235,0.28)]"
      aria-hidden="true"
    >
      <div className="pointer-events-none absolute inset-0 rounded-2xl bg-[radial-gradient(circle_at_30%_25%,rgba(125,211,252,0.22),transparent_65%)]" />
      <svg viewBox="0 0 80 80" className="relative h-16 w-16" fill="none">
        <rect
          x="18"
          y="12"
          width="44"
          height="56"
          rx="12"
          fill="#0B1325"
          stroke="#7DD3FC"
          strokeOpacity="0.45"
          strokeWidth="2"
        />
        <path d="M40 24V44M30 34H50" stroke="#7DD3FC" strokeWidth="4.5" strokeLinecap="round" />
        <rect x="28" y="52" width="24" height="5" rx="2.5" fill="#2563EB" fillOpacity="0.8" />
        <circle cx="58" cy="20" r="8" fill="#2563EB" />
        <path
          d="M54.5 20L57 22.5L61.8 17.5"
          stroke="#F8FAFC"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
    </motion.div>
  );
}

function EmployeePortalIllustration({ reduced }: { reduced: boolean }) {
  return (
    <motion.div
      animate={reduced ? undefined : { y: [-3, 3, -3] }}
      transition={{ duration: 5.2, repeat: Infinity, ease: "easeInOut", delay: 0.35 }}
      className="relative flex h-24 w-24 shrink-0 items-center justify-center rounded-2xl border border-[#7DD3FC]/30 bg-gradient-to-br from-[#0F1C32] to-[#1E3A5F] shadow-[0_12px_30px_rgba(37,99,235,0.28)]"
      aria-hidden="true"
    >
      <div className="pointer-events-none absolute inset-0 rounded-2xl bg-[radial-gradient(circle_at_70%_25%,rgba(56,189,248,0.22),transparent_65%)]" />
      <svg viewBox="0 0 80 80" className="relative h-16 w-16" fill="none">
        <path
          d="M40 12L62 20V38C62 52 52.5 62.5 40 67C27.5 62.5 18 52 18 38V20L40 12Z"
          fill="#0B1325"
          stroke="#7DD3FC"
          strokeOpacity="0.55"
          strokeWidth="2"
        />
        <circle
          cx="40"
          cy="34"
          r="9"
          stroke="#38BDF8"
          strokeWidth="2.5"
          fill="#2563EB"
          fillOpacity="0.25"
        />
        <path
          d="M28 52C30.8 46.8 35 44.5 40 44.5C45 44.5 49.2 46.8 52 52"
          stroke="#E2E8F0"
          strokeWidth="2.5"
          strokeLinecap="round"
        />
      </svg>
    </motion.div>
  );
}

const EMPLOYEE_WORKSPACES: Array<{
  key: EmployeeWorkspace;
  icon: typeof ShieldCheck;
  accent: string;
}> = [
  {
    key: "admin",
    icon: ShieldCheck,
    accent: "from-[#2563EB]/25 via-[#1E40AF]/15 to-transparent",
  },
  {
    key: "pharmacist",
    icon: ClipboardCheck,
    accent: "from-[#38BDF8]/20 via-[#2563EB]/15 to-transparent",
  },
  {
    key: "delivery",
    icon: Truck,
    accent: "from-[#7DD3FC]/20 via-[#0284C7]/15 to-transparent",
  },
];

export function PortalGateway({
  initialView = "portals",
}: {
  initialView?: "portals" | "employee";
}) {
  const router = useRouter();
  const prefersReduced = Boolean(useReducedMotion());
  const [view, setView] = React.useState<"portals" | "employee">(initialView);

  const switchView = (nextView: "portals" | "employee") => {
    setView(nextView);
    const targetUrl = nextView === "employee" ? "/portal?view=employee" : "/portal";
    router.replace(targetUrl, { scroll: false });
  };

  return (
    <MotionConfig reducedMotion="user">
      <div className="relative min-h-screen overflow-hidden bg-[#080D19] text-[#F8FAFC]">
        {/* Atmospheric Sapphire Studio Background */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_22%_18%,rgba(37,99,235,0.22),transparent_48%),radial-gradient(ellipse_at_82%_76%,rgba(125,211,252,0.14),transparent_45%),linear-gradient(145deg,#080D19_0%,#0F1C32_52%,#14243D_100%)]"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 [background-image:linear-gradient(to_right,rgba(125,211,252,0.08)_1px,transparent_1px),linear-gradient(to_bottom,rgba(125,211,252,0.08)_1px,transparent_1px)] [background-size:48px_48px] opacity-25"
        />

        <div className="relative z-10 mx-auto flex min-h-screen max-w-6xl flex-col px-4 py-6 sm:px-6 lg:px-8">
          {/* Top Navigation Bar */}
          <header className="flex flex-wrap items-center justify-between gap-3">
            <Link
              href="/"
              className="group inline-flex items-center gap-3 rounded-2xl focus-visible:ring-2 focus-visible:ring-[#7DD3FC] focus-visible:outline-none"
            >
              <span className="flex h-10 w-10 items-center justify-center rounded-xl border border-[#7DD3FC]/35 bg-gradient-to-br from-[#2563EB] to-[#1E40AF] shadow-[0_8px_22px_rgba(37,99,235,0.4)]">
                <span className="text-lg font-extrabold text-white">+</span>
              </span>
              <span>
                <span className="font-display block text-base font-bold tracking-tight text-[#F8FAFC] group-hover:text-[#7DD3FC]">
                  MediServe
                </span>
                <span className="block text-[11px] font-medium text-slate-400">
                  Healthcare at Your Doorstep
                </span>
              </span>
            </Link>
            <div className="flex items-center gap-3">
              <Link
                href="/"
                className="inline-flex min-h-[44px] items-center gap-2 rounded-full border border-[#7DD3FC]/25 bg-white/5 px-4 text-xs font-semibold text-[#E2E8F0] transition-colors hover:border-[#7DD3FC] hover:text-white focus-visible:ring-2 focus-visible:ring-[#7DD3FC] focus-visible:outline-none"
              >
                <ArrowLeft className="h-3.5 w-3.5" />
                <span>Back to Home</span>
              </Link>
            </div>
          </header>

          {/* Main Gateway Stage */}
          <main className="flex flex-1 flex-col justify-center py-10 sm:py-12">
            <AnimatePresence mode="wait">
              {view === "portals" ? (
                <motion.section
                  key="portal-selection"
                  aria-labelledby="portal-gateway-heading"
                  initial={prefersReduced ? false : { opacity: 0, y: 14 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={prefersReduced ? undefined : { opacity: 0, y: -12 }}
                  transition={{ duration: 0.35, ease: [0.22, 1, 0.36, 1] }}
                >
                  <div className="mx-auto max-w-2xl text-center">
                    <span className="inline-flex items-center gap-2 rounded-full border border-[#7DD3FC]/30 bg-[#14243D]/70 px-3.5 py-1 text-[11px] font-semibold tracking-wider text-[#7DD3FC] uppercase">
                      <HeartPulse className="h-3.5 w-3.5" />
                      <span>MediServe Access Gateway</span>
                    </span>
                    <h1
                      id="portal-gateway-heading"
                      className="font-display mt-4 text-3xl font-extrabold tracking-tight text-[#F8FAFC] sm:text-4xl lg:text-5xl"
                    >
                      Select Your Access Portal
                    </h1>
                    <p className="mt-3 text-sm leading-relaxed text-slate-300 sm:text-base">
                      Choose Patient Portal for medicine delivery and prescriptions, or Employee
                      Portal for authorized pharmacy, delivery, and platform operations.
                    </p>
                  </div>

                  <div className="mt-10 grid grid-cols-1 gap-6 lg:grid-cols-2">
                    {/* Patient Portal Card */}
                    <motion.article
                      data-testid="portal-card-patient"
                      initial={prefersReduced ? false : { opacity: 0, y: 18 }}
                      animate={{ opacity: 1, y: 0 }}
                      transition={{ duration: 0.4, delay: 0.06 }}
                      whileHover={prefersReduced ? undefined : { y: -4 }}
                      className="group relative flex flex-col justify-between overflow-hidden rounded-3xl border border-[#7DD3FC]/25 bg-[#14243D]/60 p-6 shadow-[0_24px_60px_rgba(2,6,23,0.55)] backdrop-blur-xl sm:p-8"
                    >
                      <div
                        aria-hidden="true"
                        className="pointer-events-none absolute -top-24 -right-24 h-56 w-56 rounded-full bg-[#2563EB]/20 blur-3xl transition-opacity group-hover:opacity-100"
                      />

                      <div>
                        <div className="flex items-start justify-between gap-4">
                          <PatientPortalIllustration reduced={prefersReduced} />
                          <span className="rounded-full border border-[#7DD3FC]/30 bg-[#2563EB]/20 px-3 py-1 text-[11px] font-semibold text-[#7DD3FC]">
                            Customer Healthcare
                          </span>
                        </div>

                        <h2 className="font-display mt-6 text-2xl font-bold text-[#F8FAFC]">
                          Patient Portal
                        </h2>
                        <p className="mt-2 text-sm leading-relaxed text-slate-300">
                          Order verified medicines, manage private prescriptions, and track doorstep
                          Cash-on-Delivery shipments.
                        </p>

                        <ul className="mt-6 space-y-2.5 text-sm text-[#E2E8F0]">
                          <li className="flex items-center gap-2.5">
                            <CheckCircle2 className="h-4 w-4 shrink-0 text-[#7DD3FC]" />
                            <span>Medicine shopping &amp; curated health essentials</span>
                          </li>
                          <li className="flex items-center gap-2.5">
                            <CheckCircle2 className="h-4 w-4 shrink-0 text-[#7DD3FC]" />
                            <span>Private prescription upload &amp; pharmacist review</span>
                          </li>
                          <li className="flex items-center gap-2.5">
                            <CheckCircle2 className="h-4 w-4 shrink-0 text-[#7DD3FC]" />
                            <span>Customer order tracking &amp; delivery PIN safety</span>
                          </li>
                        </ul>
                      </div>

                      <div className="mt-8 flex flex-col gap-3 sm:flex-row">
                        <Link
                          href="/login?portal=patient"
                          data-testid="patient-portal-login-link"
                          className="inline-flex min-h-[44px] flex-1 items-center justify-center gap-2 rounded-xl bg-[#2563EB] px-5 text-sm font-semibold text-white shadow-[0_10px_24px_rgba(37,99,235,0.38)] transition-colors hover:bg-[#1D4ED8] focus-visible:ring-2 focus-visible:ring-[#7DD3FC] focus-visible:outline-none"
                        >
                          <span>Patient Login</span>
                          <ArrowRight className="h-4 w-4" />
                        </Link>
                        <Link
                          href="/register"
                          data-testid="patient-portal-register-link"
                          className="inline-flex min-h-[44px] flex-1 items-center justify-center gap-2 rounded-xl border border-[#7DD3FC]/30 bg-white/5 px-5 text-sm font-semibold text-[#F8FAFC] transition-colors hover:border-[#7DD3FC] hover:bg-white/10 focus-visible:ring-2 focus-visible:ring-[#7DD3FC] focus-visible:outline-none"
                        >
                          <UserPlus className="h-4 w-4 text-[#7DD3FC]" />
                          <span>Create Patient Account</span>
                        </Link>
                      </div>
                    </motion.article>

                    {/* Employee Portal Card */}
                    <motion.article
                      data-testid="portal-card-employee"
                      initial={prefersReduced ? false : { opacity: 0, y: 18 }}
                      animate={{ opacity: 1, y: 0 }}
                      transition={{ duration: 0.4, delay: 0.14 }}
                      whileHover={prefersReduced ? undefined : { y: -4 }}
                      className="group relative flex flex-col justify-between overflow-hidden rounded-3xl border border-[#7DD3FC]/25 bg-[#0F1C32]/75 p-6 shadow-[0_24px_60px_rgba(2,6,23,0.55)] backdrop-blur-xl sm:p-8"
                    >
                      <div
                        aria-hidden="true"
                        className="pointer-events-none absolute -right-24 -bottom-24 h-56 w-56 rounded-full bg-[#38BDF8]/15 blur-3xl transition-opacity group-hover:opacity-100"
                      />

                      <div>
                        <div className="flex items-start justify-between gap-4">
                          <EmployeePortalIllustration reduced={prefersReduced} />
                          <span className="inline-flex items-center gap-1.5 rounded-full border border-slate-500/40 bg-slate-900/70 px-3 py-1 text-[11px] font-semibold text-[#CBD5E1]">
                            <LockKeyhole className="h-3 w-3 text-[#7DD3FC]" />
                            <span>Authorized Personnel</span>
                          </span>
                        </div>

                        <h2 className="font-display mt-6 text-2xl font-bold text-[#F8FAFC]">
                          Employee Portal
                        </h2>
                        <p className="mt-2 text-sm leading-relaxed text-slate-300">
                          Dedicated role-verified workspaces for MediServe Administrators,
                          Pharmacists, and Delivery Partners.
                        </p>

                        <ul className="mt-6 space-y-2.5 text-sm text-[#E2E8F0]">
                          <li className="flex items-center gap-2.5">
                            <ShieldCheck className="h-4 w-4 shrink-0 text-[#7DD3FC]" />
                            <span>Administrator — Staff, catalogue, inventory &amp; COD</span>
                          </li>
                          <li className="flex items-center gap-2.5">
                            <ClipboardCheck className="h-4 w-4 shrink-0 text-[#7DD3FC]" />
                            <span>Pharmacist — Prescription review &amp; pharmacy packing</span>
                          </li>
                          <li className="flex items-center gap-2.5">
                            <Truck className="h-4 w-4 shrink-0 text-[#7DD3FC]" />
                            <span>Delivery Partner — Dispatch, OTP &amp; COD collection</span>
                          </li>
                        </ul>

                        <div className="mt-5 rounded-2xl border border-[#7DD3FC]/20 bg-[#080D19]/65 px-3.5 py-2.5 text-xs text-slate-300">
                          Employee accounts are created strictly through Administrator provisioning
                          — public registration is restricted to patients.
                        </div>
                      </div>

                      <div className="mt-8">
                        <button
                          type="button"
                          onClick={() => switchView("employee")}
                          data-testid="employee-portal-enter-btn"
                          className="inline-flex min-h-[44px] w-full cursor-pointer items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-[#2563EB] to-[#1E40AF] px-6 text-sm font-semibold text-white shadow-[0_10px_24px_rgba(37,99,235,0.38)] transition-all hover:brightness-110 focus-visible:ring-2 focus-visible:ring-[#7DD3FC] focus-visible:outline-none"
                        >
                          <span>Continue to Employee Workspaces</span>
                          <ArrowRight className="h-4 w-4" />
                        </button>
                      </div>
                    </motion.article>
                  </div>
                </motion.section>
              ) : (
                <motion.section
                  key="employee-workspaces"
                  aria-labelledby="employee-workspace-heading"
                  initial={prefersReduced ? false : { opacity: 0, y: 16 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={prefersReduced ? undefined : { opacity: 0, y: -12 }}
                  transition={{ duration: 0.35, ease: [0.22, 1, 0.36, 1] }}
                >
                  <div className="mb-8 flex flex-wrap items-center justify-between gap-4">
                    <button
                      type="button"
                      onClick={() => switchView("portals")}
                      data-testid="back-to-portal-selection-btn"
                      className="inline-flex min-h-[44px] cursor-pointer items-center gap-2 rounded-full border border-[#7DD3FC]/30 bg-white/5 px-4 text-xs font-semibold text-[#E2E8F0] transition-colors hover:border-[#7DD3FC] hover:text-white focus-visible:ring-2 focus-visible:ring-[#7DD3FC] focus-visible:outline-none"
                    >
                      <ArrowLeft className="h-3.5 w-3.5" />
                      <span>Back to Portal Selection</span>
                    </button>

                    <span className="inline-flex items-center gap-2 rounded-full border border-[#7DD3FC]/30 bg-[#14243D]/70 px-3.5 py-1.5 text-[11px] font-semibold tracking-wider text-[#7DD3FC] uppercase">
                      <LockKeyhole className="h-3.5 w-3.5" />
                      <span>Employee Workspace Verification</span>
                    </span>
                  </div>

                  <div className="mx-auto max-w-2xl text-center">
                    <h1
                      id="employee-workspace-heading"
                      className="font-display text-3xl font-extrabold tracking-tight text-[#F8FAFC] sm:text-4xl"
                    >
                      Select Your Operational Workspace
                    </h1>
                    <p className="mt-3 text-sm leading-relaxed text-slate-300">
                      Each workspace enforces PostgreSQL role authorization during sign-in. Choose
                      the operational workspace matching your assigned role.
                    </p>
                  </div>

                  <div className="mt-10 grid grid-cols-1 gap-6 md:grid-cols-3">
                    {EMPLOYEE_WORKSPACES.map((item, idx) => {
                      const config = WORKSPACE_CONFIG[item.key];
                      const Icon = item.icon;
                      return (
                        <motion.article
                          key={item.key}
                          data-testid={`workspace-card-${item.key}`}
                          initial={prefersReduced ? false : { opacity: 0, y: 18 }}
                          animate={{ opacity: 1, y: 0 }}
                          transition={{ duration: 0.35, delay: idx * 0.08 }}
                          whileHover={prefersReduced ? undefined : { y: -4 }}
                          className="relative flex flex-col justify-between overflow-hidden rounded-3xl border border-[#7DD3FC]/25 bg-[#14243D]/65 p-6 shadow-[0_22px_54px_rgba(2,6,23,0.5)] backdrop-blur-xl"
                        >
                          <div
                            aria-hidden="true"
                            className={`pointer-events-none absolute inset-x-0 top-0 h-28 bg-gradient-to-b ${item.accent}`}
                          />

                          <div className="relative">
                            <div className="flex items-center justify-between gap-3">
                              <div className="flex h-12 w-12 items-center justify-center rounded-2xl border border-[#7DD3FC]/35 bg-[#080D19]/80 text-[#7DD3FC]">
                                <Icon className="h-6 w-6" />
                              </div>
                              <span className="rounded-full border border-[#7DD3FC]/25 bg-[#080D19]/60 px-2.5 py-1 text-[10px] font-semibold tracking-wider text-[#7DD3FC] uppercase">
                                {config.requiredRole.replace(/_/g, " ")}
                              </span>
                            </div>

                            <h2 className="font-display mt-5 text-xl font-bold text-[#F8FAFC]">
                              {config.shortTitle}
                            </h2>
                            <p className="mt-1.5 text-xs leading-relaxed text-slate-300">
                              {config.description}
                            </p>

                            <ul className="mt-5 space-y-2 text-xs text-[#E2E8F0]">
                              {config.highlights.map((highlight) => (
                                <li key={highlight} className="flex items-start gap-2">
                                  <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#7DD3FC]" />
                                  <span>{highlight}</span>
                                </li>
                              ))}
                            </ul>
                          </div>

                          <div className="relative mt-7">
                            <Link
                              href={`/login?portal=employee&workspace=${item.key}`}
                              data-testid={`workspace-login-${item.key}`}
                              className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl bg-[#2563EB] px-4 text-sm font-semibold text-white shadow-[0_8px_22px_rgba(37,99,235,0.36)] transition-colors hover:bg-[#1D4ED8] focus-visible:ring-2 focus-visible:ring-[#7DD3FC] focus-visible:outline-none"
                            >
                              <span>{config.shortTitle} Login</span>
                              <ArrowRight className="h-4 w-4" />
                            </Link>
                          </div>
                        </motion.article>
                      );
                    })}
                  </div>
                </motion.section>
              )}
            </AnimatePresence>
          </main>
        </div>
      </div>
    </MotionConfig>
  );
}
