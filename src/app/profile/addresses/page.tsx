import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { AddressesView } from "@/components/customer/addresses-view";
import { CustomerShell } from "@/components/customer/customer-shell";

export default function AddressesPage() {
  return (
    <CustomerShell
      breadcrumb="Delivery Addresses"
      title="Delivery Hubs & Addresses"
      subtitle="Choose your preferred city hub for storefront delivery estimates."
    >
      <div className="space-y-6">
        <Link
          href="/profile"
          className="inline-flex items-center gap-2 text-xs font-semibold text-[#2563EB] hover:underline"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Back to Profile
        </Link>
        <AddressesView />
      </div>
    </CustomerShell>
  );
}
