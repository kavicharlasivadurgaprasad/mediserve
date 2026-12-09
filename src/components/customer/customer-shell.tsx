import * as React from "react";
import Link from "next/link";
import { ChevronRight } from "lucide-react";
import { Footer } from "@/components/layout/footer";
import { Navbar } from "@/components/layout/navbar";

export function CustomerShell({
  title,
  subtitle,
  breadcrumb,
  customerName = null,
  customerEmail = null,
  customerRole = null,
  children,
}: {
  title: string;
  subtitle?: string;
  breadcrumb: string;
  customerName?: string | null;
  customerEmail?: string | null;
  customerRole?: string | null;
  children: React.ReactNode;
}) {
  return (
    <div className="flex min-h-screen flex-col bg-[#EEF4F8]">
      <Navbar
        customerName={customerName}
        customerEmail={customerEmail}
        customerRole={customerRole}
      />
      <main id="main-content" className="flex-1">
        <section className="border-b border-[#DCE6F2] bg-gradient-to-b from-white via-[#F8FAFC] to-[#EEF4F8]/90 py-8 sm:py-10">
          <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
            <nav
              aria-label="Breadcrumb"
              className="flex items-center gap-1.5 text-xs text-slate-500"
            >
              <Link href="/shop" className="font-medium hover:text-[#2563EB]">
                Storefront
              </Link>
              <ChevronRight className="h-3.5 w-3.5" />
              <span className="font-semibold text-[#14243D]">{breadcrumb}</span>
            </nav>
            <h1 className="font-display mt-3 text-2xl font-bold tracking-tight text-[#0F172A] sm:text-3xl">
              {title}
            </h1>
            {subtitle && <p className="mt-1.5 max-w-2xl text-sm text-slate-600">{subtitle}</p>}
          </div>
        </section>

        <div className="mx-auto max-w-7xl px-4 py-10 sm:px-6 lg:px-8">{children}</div>
      </main>
      <Footer />
    </div>
  );
}
