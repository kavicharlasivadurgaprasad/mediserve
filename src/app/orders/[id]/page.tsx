import Link from "next/link";
import {
  ArrowLeft,
  CheckCircle2,
  Clock,
  FileCheck2,
  KeyRound,
  PackageCheck,
  Truck,
} from "lucide-react";
import { CustomerShell } from "@/components/customer/customer-shell";
import { Badge } from "@/components/ui/badge";
import { requirePageAuth } from "@/lib/rbac";

export const dynamic = "force-dynamic";

const SAMPLE_STEPS = [
  {
    label: "Order Submitted",
    detail: "Order summary & items recorded",
    icon: Clock,
    state: "done",
  },
  {
    label: "Pharmacist Prescription Check",
    detail: "Required before payment on Rx medicines",
    icon: FileCheck2,
    state: "done",
  },
  {
    label: "Pharmacy Packing",
    detail: "Sealed tamper-evident parcel preparation",
    icon: PackageCheck,
    state: "current",
  },
  {
    label: "Out for Delivery",
    detail: "Courier en route to delivery hub",
    icon: Truck,
    state: "upcoming",
  },
  {
    label: "PIN-Verified Handoff",
    detail: "Completed with 4-digit customer PIN",
    icon: KeyRound,
    state: "upcoming",
  },
];

export default async function OrderDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const actor = await requirePageAuth(`/orders/${id}`);

  return (
    <CustomerShell
      breadcrumb={`Order ${id}`}
      title={`Order Tracking Preview (${id})`}
      subtitle="Illustrative milestone timeline demonstrating MediServe's prescription-to-doorstep journey."
      customerName={actor.name}
      customerEmail={actor.email}
      customerRole={actor.role}
    >
      <div className="space-y-6">
        <Link
          href="/orders"
          className="inline-flex items-center gap-2 text-xs font-semibold text-[#2563EB] hover:underline"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Back to Orders
        </Link>

        <div className="rounded-3xl border border-[#DCE6F2] bg-white p-6 shadow-xs sm:p-8">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-5">
            <div>
              <p className="font-mono text-xs font-semibold text-[#2563EB]">{id}</p>
              <h2 className="font-display mt-1 text-lg font-bold text-[#0F172A]">
                Sample Order Lifecycle Preview
              </h2>
            </div>
            <Badge variant="sapphire">Template Layout Only</Badge>
          </div>

          <ol className="mt-6 space-y-4">
            {SAMPLE_STEPS.map((step) => {
              const Icon = step.icon;
              const isDone = step.state === "done";
              const isCurrent = step.state === "current";
              return (
                <li
                  key={step.label}
                  className={`flex items-start gap-4 rounded-2xl border p-4 ${
                    isCurrent ? "border-[#7DD3FC] bg-[#DFF4FF]/55" : "border-[#DCE6F2] bg-[#F8FAFC]"
                  }`}
                >
                  <div
                    className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${
                      isDone
                        ? "bg-[#DFF4FF] text-[#2563EB]"
                        : isCurrent
                          ? "bg-[#2563EB] text-white"
                          : "bg-white text-slate-400"
                    }`}
                  >
                    {isDone ? <CheckCircle2 className="h-5 w-5" /> : <Icon className="h-5 w-5" />}
                  </div>
                  <div>
                    <p className="font-display text-sm font-bold text-[#0F172A]">{step.label}</p>
                    <p className="mt-0.5 text-xs text-slate-600">{step.detail}</p>
                  </div>
                </li>
              );
            })}
          </ol>
        </div>
      </div>
    </CustomerShell>
  );
}
