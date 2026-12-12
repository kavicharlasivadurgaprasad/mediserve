import Link from "next/link";
import { UserRole } from "@prisma/client";
import { ArrowLeft } from "lucide-react";
import { AddressesView } from "@/components/customer/addresses-view";
import { CustomerShell } from "@/components/customer/customer-shell";
import { requirePageAuth } from "@/lib/rbac";
import { accountServerService } from "@/services/account.server";

export const dynamic = "force-dynamic";

export default async function AddressesPage() {
  const actor = await requirePageAuth("/profile/addresses", [UserRole.CUSTOMER]);
  const initialAddresses = await accountServerService.listAddresses(actor.userId);

  return (
    <CustomerShell
      breadcrumb="Delivery Addresses"
      title="Delivery Addresses"
      subtitle="Add, edit, delete, and manage your default doorstep delivery address."
      customerName={actor.name}
      customerEmail={actor.email}
      customerRole={actor.role}
    >
      <div className="space-y-6">
        <Link
          href="/profile"
          className="inline-flex items-center gap-2 text-xs font-semibold text-[#2563EB] hover:underline"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Back to Profile
        </Link>
        <AddressesView initialAddresses={initialAddresses} defaultRecipientName={actor.name} />
      </div>
    </CustomerShell>
  );
}
