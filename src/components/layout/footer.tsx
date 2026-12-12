import Link from "next/link";
import { ShieldCheck } from "lucide-react";

export function Footer() {
  return (
    <footer className="border-t border-[#14243D] bg-[#080D19] text-[#F8FAFC]">
      <div className="mx-auto max-w-7xl px-4 py-14 sm:px-6 lg:px-8">
        <div className="grid grid-cols-1 gap-10 md:grid-cols-2 lg:grid-cols-12">
          {/* Brand Column */}
          <div className="lg:col-span-4">
            <Link href="/" className="inline-flex items-center gap-2.5">
              <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#2563EB] text-white shadow-[0_6px_18px_rgba(37,99,235,0.4)]">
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
              <div>
                <span className="font-display text-lg font-bold text-[#F8FAFC]">MediServe</span>
                <p className="text-[10px] font-semibold tracking-wider text-[#7DD3FC] uppercase">
                  Healthcare at Your Doorstep
                </p>
              </div>
            </Link>
            <p className="mt-4 max-w-sm text-sm leading-relaxed text-slate-300">
              A modern medicine delivery experience connecting patients with everyday health
              essentials, pharmacist prescription review, and convenient doorstep delivery.
            </p>
            <div className="mt-5 inline-flex items-center gap-2 rounded-full border border-[#7DD3FC]/25 bg-[#14243D] px-3 py-1 text-xs font-medium text-[#7DD3FC]">
              <ShieldCheck className="h-3.5 w-3.5" />
              Synthetic Medicine Catalogue
            </div>
          </div>

          {/* Care Categories */}
          <div className="lg:col-span-3">
            <h3 className="font-display text-xs font-semibold tracking-wider text-[#7DD3FC] uppercase">
              Healthcare Categories
            </h3>
            <ul className="mt-4 space-y-2.5 text-sm text-slate-300">
              <li>
                <Link
                  href="/medicines?category=cardiac-care"
                  className="transition-colors hover:text-[#7DD3FC]"
                >
                  Cardiac Care
                </Link>
              </li>
              <li>
                <Link
                  href="/medicines?category=diabetes-care"
                  className="transition-colors hover:text-[#7DD3FC]"
                >
                  Diabetes Care
                </Link>
              </li>
              <li>
                <Link
                  href="/medicines?category=respiratory"
                  className="transition-colors hover:text-[#7DD3FC]"
                >
                  Respiratory Care
                </Link>
              </li>
              <li>
                <Link
                  href="/medicines?category=diagnostics"
                  className="transition-colors hover:text-[#7DD3FC]"
                >
                  Home Diagnostics
                </Link>
              </li>
            </ul>
          </div>

          {/* Customer Journeys */}
          <div className="lg:col-span-3">
            <h3 className="font-display text-xs font-semibold tracking-wider text-[#7DD3FC] uppercase">
              Customer Services
            </h3>
            <ul className="mt-4 space-y-2.5 text-sm text-slate-300">
              <li>
                <Link href="/medicines" className="transition-colors hover:text-[#7DD3FC]">
                  Order Medicines
                </Link>
              </li>
              <li>
                <Link href="/prescriptions" className="transition-colors hover:text-[#7DD3FC]">
                  Upload Prescription
                </Link>
              </li>
              <li>
                <Link href="/orders" className="transition-colors hover:text-[#7DD3FC]">
                  Order History &amp; Tracking
                </Link>
              </li>
              <li>
                <Link href="/wishlist" className="transition-colors hover:text-[#7DD3FC]">
                  Saved Wishlist
                </Link>
              </li>
            </ul>
          </div>

          {/* Account & Availability */}
          <div className="lg:col-span-2">
            <h3 className="font-display text-xs font-semibold tracking-wider text-[#7DD3FC] uppercase">
              Account
            </h3>
            <ul className="mt-4 space-y-2.5 text-sm text-slate-300">
              <li>
                <Link href="/portal" className="transition-colors hover:text-[#7DD3FC]">
                  Sign In / Portals
                </Link>
              </li>
              <li>
                <Link href="/register" className="transition-colors hover:text-[#7DD3FC]">
                  Create Account
                </Link>
              </li>
              <li>
                <Link href="/profile" className="transition-colors hover:text-[#7DD3FC]">
                  Profile &amp; Addresses
                </Link>
              </li>
              <li>
                <Link href="/cart" className="transition-colors hover:text-[#7DD3FC]">
                  Care Cart
                </Link>
              </li>
            </ul>
          </div>
        </div>

        <div className="mt-12 flex flex-col items-start justify-between gap-4 border-t border-white/10 pt-8 text-xs text-slate-400 sm:flex-row sm:items-center">
          <p>
            &copy; {new Date().getFullYear()} MediServe — Healthcare at Your Doorstep. Synthetic
            sample data only; no real medical advice or live payments.
          </p>
          <Link href="/" className="font-mono text-[11px] text-[#7DD3FC] hover:underline">
            Return to Homepage
          </Link>
        </div>
      </div>
    </footer>
  );
}
