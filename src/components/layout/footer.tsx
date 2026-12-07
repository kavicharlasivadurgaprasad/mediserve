import Link from "next/link";
import { ShieldCheck } from "lucide-react";

export function Footer() {
  return (
    <footer className="border-t border-slate-200 bg-white">
      <div className="mx-auto max-w-7xl px-4 py-14 sm:px-6 lg:px-8">
        <div className="grid grid-cols-1 gap-10 md:grid-cols-2 lg:grid-cols-12">
          {/* Brand Column */}
          <div className="lg:col-span-4">
            <Link href="/" className="inline-flex items-center gap-2.5">
              <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-emerald-600 text-white">
                <svg
                  viewBox="0 0 24 24"
                  className="h-4.5 w-4.5"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2.4"
                  strokeLinecap="round"
                  aria-hidden="true"
                >
                  <path d="M12 5v14M5 12h14" />
                </svg>
              </div>
              <span className="font-display text-lg font-bold text-slate-900">MediServe</span>
            </Link>
            <p className="mt-4 max-w-sm text-sm leading-relaxed text-slate-600">
              Healthcare at Your Doorstep. An academic full-stack &amp; AWS cloud medicine delivery
              architecture enforcing pharmacist-approved prescriptions prior to payment.
            </p>
            <div className="mt-5 inline-flex items-center gap-2 rounded-full border border-emerald-200 bg-emerald-50 px-3 py-1 text-xs font-medium text-emerald-800">
              <ShieldCheck className="h-3.5 w-3.5" />
              Synthetic Data &amp; Test Mode Preview Only
            </div>
          </div>

          {/* Care Categories */}
          <div className="lg:col-span-2">
            <h3 className="font-display text-xs font-semibold tracking-wider text-slate-900 uppercase">
              Care Categories
            </h3>
            <ul className="mt-4 space-y-2.5 text-sm text-slate-600">
              <li>
                <a href="#categories" className="transition-colors hover:text-emerald-700">
                  Cardiac Care
                </a>
              </li>
              <li>
                <a href="#categories" className="transition-colors hover:text-emerald-700">
                  Diabetes Care
                </a>
              </li>
              <li>
                <a href="#categories" className="transition-colors hover:text-emerald-700">
                  Respiratory
                </a>
              </li>
              <li>
                <a href="#categories" className="transition-colors hover:text-emerald-700">
                  Home Diagnostics
                </a>
              </li>
            </ul>
          </div>

          {/* Clinical Workflow */}
          <div className="lg:col-span-3">
            <h3 className="font-display text-xs font-semibold tracking-wider text-slate-900 uppercase">
              Safety &amp; Verification
            </h3>
            <ul className="mt-4 space-y-2.5 text-sm text-slate-600">
              <li>
                <a href="#rx-verification" className="transition-colors hover:text-emerald-700">
                  Pre-Payment Rx Verification
                </a>
              </li>
              <li>
                <a href="#how-it-works" className="transition-colors hover:text-emerald-700">
                  FEFO Batch Expiry Tracking
                </a>
              </li>
              <li>
                <a href="#delivery-care" className="transition-colors hover:text-emerald-700">
                  PIN-Verified Doorstep Handoff
                </a>
              </li>
              <li>
                <a href="#faq" className="transition-colors hover:text-emerald-700">
                  Clinical FAQs
                </a>
              </li>
            </ul>
          </div>

          {/* Platform Architecture */}
          <div className="lg:col-span-3">
            <h3 className="font-display text-xs font-semibold tracking-wider text-slate-900 uppercase">
              Platform Architecture
            </h3>
            <ul className="mt-4 space-y-2.5 text-sm text-slate-600">
              <li>
                <Link href="/api/health" className="transition-colors hover:text-emerald-700">
                  System Health Probe
                </Link>
              </li>
              <li>
                <span className="text-slate-500">Customer &amp; Pharmacist Portals (M1–M2)</span>
              </li>
              <li>
                <span className="text-slate-500">PostgreSQL + Prisma FEFO (M3–M6)</span>
              </li>
              <li>
                <span className="text-slate-500">Docker + AWS Terraform IaC (M8)</span>
              </li>
            </ul>
          </div>
        </div>

        <div className="mt-12 flex flex-col items-start justify-between gap-4 border-t border-slate-100 pt-8 text-xs text-slate-500 sm:flex-row sm:items-center">
          <p>
            &copy; {new Date().getFullYear()} MediServe Academic Portfolio Platform. No real medical
            advice, patient health information, or live payments.
          </p>
          <p className="font-mono text-[11px] text-slate-400">
            Milestone 0 · Frontend Preview · Node 24 LTS
          </p>
        </div>
      </div>
    </footer>
  );
}
