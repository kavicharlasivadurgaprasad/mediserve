import Link from "next/link";
import { ArrowRight, Info, Package } from "lucide-react";
import { CustomerShell } from "@/components/customer/customer-shell";
import { Button } from "@/components/ui/button";
import { requirePageAuth } from "@/lib/rbac";

export const dynamic = "force-dynamic";

export default async function OrdersPage() {
  const actor = await requirePageAuth("/orders");

  return (
    <CustomerShell
      breadcrumb="Orders"
      title="Orders & Delivery Tracking"
      subtitle="View order status updates, prescription review states, and doorstep delivery tracking."
      customerName={actor.name}
      customerEmail={actor.email}
      customerRole={actor.role}
    >
      <div className="space-y-6">
        <div className="flex flex-col items-center justify-center rounded-3xl border border-dashed border-[#DCE6F2] bg-white px-6 py-16 text-center">
          <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-[#DFF4FF] text-[#2563EB]">
            <Package className="h-7 w-7" />
          </div>
          <h2 className="font-display mt-4 text-xl font-bold text-[#0F172A]">
            No orders placed yet, {actor.name}
          </h2>
          <p className="mt-2 max-w-md text-sm text-slate-500">
            Once checkout and payment capture are enabled in upcoming backend milestones, your real
            orders and doorstep PIN tracking will appear here.
          </p>
          <div className="mt-6 flex flex-wrap justify-center gap-3">
            <Button asChild>
              <Link href="/shop">Browse Medicines</Link>
            </Button>
            <Button asChild variant="outline">
              <Link href="/orders/sample-tracking">
                View Sample Tracking Layout
                <ArrowRight className="h-4 w-4" />
              </Link>
            </Button>
          </div>
        </div>

        <div className="flex items-start gap-2.5 rounded-2xl border border-[#DCE6F2] bg-white p-4 text-xs text-slate-600">
          <Info className="mt-0.5 h-4 w-4 shrink-0 text-[#2563EB]" />
          <p>
            No fabricated order records are displayed. Use &ldquo;View Sample Tracking Layout&rdquo;
            to inspect the prescription-to-doorstep status timeline structure.
          </p>
        </div>
      </div>
    </CustomerShell>
  );
}
