import Link from "next/link";
import { UserRole } from "@prisma/client";
import { Truck } from "lucide-react";
import { LogoutButton } from "@/components/auth/logout-button";
import { Badge } from "@/components/ui/badge";
import { requirePageAuth } from "@/lib/rbac";

export const dynamic = "force-dynamic";

export default async function DeliveryPortalPendingPage() {
  const actor = await requirePageAuth("/delivery", [UserRole.DELIVERY_PARTNER]);

  return (
    <main className="flex min-h-screen items-center justify-center bg-[#EEF4F8] px-4 py-12">
      <div className="w-full max-w-lg rounded-3xl border border-[#DCE6F2] bg-white p-8 shadow-sm">
        <div className="flex items-center justify-between gap-3">
          <span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-[#080D19] text-[#7DD3FC]">
            <Truck className="h-6 w-6" />
          </span>
          <Badge variant="sapphire">DELIVERY PARTNER · UPCOMING MILESTONE</Badge>
        </div>
        <h1 className="font-display mt-5 text-2xl font-bold text-[#0F172A]">
          Delivery Partner Portal Coming Next
        </h1>
        <p className="mt-2 text-sm leading-relaxed text-slate-600">
          Signed in as <strong>{actor.name}</strong> ({actor.email}). The delivery partner route
          queue, COD cash handoff UI, and delivery verification PIN flow are scheduled for the
          upcoming Delivery Portal milestone.
        </p>
        <div className="mt-6 flex flex-wrap items-center gap-3">
          <Link
            href="/shop"
            className="inline-flex min-h-[44px] items-center rounded-xl bg-[#2563EB] px-4 text-xs font-semibold text-white hover:bg-[#1D4ED8]"
          >
            Return to Storefront
          </Link>
          <LogoutButton className="h-11 border border-[#DCE6F2]" />
        </div>
      </div>
    </main>
  );
}
