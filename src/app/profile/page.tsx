import Link from "next/link";
import { ArrowRight, FileUp, Heart, MapPin, Package, ShieldCheck, UserCircle2 } from "lucide-react";
import { LogoutButton } from "@/components/auth/logout-button";
import { CustomerShell } from "@/components/customer/customer-shell";
import { Badge } from "@/components/ui/badge";
import { requirePageAuth } from "@/lib/rbac";

export const dynamic = "force-dynamic";

export default async function ProfilePage() {
  const actor = await requirePageAuth("/profile");

  return (
    <CustomerShell
      breadcrumb="Profile"
      title="Your MediServe Profile"
      subtitle="Manage your account details, saved delivery addresses, prescriptions, and order history."
      customerName={actor.name}
      customerEmail={actor.email}
      customerRole={actor.role}
    >
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <div className="rounded-3xl border border-[#DCE6F2] bg-white p-6 shadow-xs sm:p-8 lg:col-span-5">
          <div className="flex items-center gap-4">
            <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-[#DFF4FF] text-[#2563EB]">
              <UserCircle2 className="h-8 w-8" />
            </div>
            <div className="min-w-0">
              <Badge variant="sapphire">
                {actor.role === "CUSTOMER" ? "Verified Patient Account" : actor.role}
              </Badge>
              <h2 className="font-display mt-1.5 truncate text-lg font-bold text-[#0F172A]">
                {actor.name}
              </h2>
              <p className="truncate text-xs text-slate-500">{actor.email}</p>
            </div>
          </div>

          <p className="mt-4 text-sm leading-relaxed text-slate-600">
            Your session is authenticated with encrypted credentials and backed by PostgreSQL.
          </p>

          <div className="mt-6 flex flex-wrap gap-3">
            <LogoutButton />
          </div>
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:col-span-7">
          {[
            {
              href: "/profile/addresses",
              icon: MapPin,
              title: "Delivery Addresses",
              desc: "Choose delivery hub coverage or review address structure.",
            },
            {
              href: "/prescriptions",
              icon: FileUp,
              title: "Prescriptions",
              desc: "Manage prescription submissions and pharmacist review status.",
            },
            {
              href: "/orders",
              icon: Package,
              title: "Order History",
              desc: "View order milestones and tracking status.",
            },
            {
              href: "/wishlist",
              icon: Heart,
              title: "Saved Wishlist",
              desc: "Quick access to medicines saved locally in your browser.",
            },
          ].map((card) => {
            const Icon = card.icon;
            return (
              <Link
                key={card.href}
                href={card.href}
                className="group flex flex-col justify-between rounded-2xl border border-[#DCE6F2] bg-white p-5 transition-all hover:border-[#7DD3FC] hover:shadow-md"
              >
                <div>
                  <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#EEF4F8] text-[#2563EB] transition-colors group-hover:bg-[#2563EB] group-hover:text-white">
                    <Icon className="h-5 w-5" />
                  </div>
                  <h3 className="font-display mt-4 text-base font-bold text-[#0F172A]">
                    {card.title}
                  </h3>
                  <p className="mt-1 text-xs leading-relaxed text-slate-600">{card.desc}</p>
                </div>
                <span className="mt-4 inline-flex items-center gap-1 text-xs font-semibold text-[#2563EB]">
                  Open <ArrowRight className="h-3.5 w-3.5" />
                </span>
              </Link>
            );
          })}
          <div className="flex items-center gap-3 rounded-2xl border border-[#7DD3FC]/55 bg-[#DFF4FF]/55 p-4 text-xs text-[#14243D] sm:col-span-2">
            <ShieldCheck className="h-4 w-4 shrink-0 text-[#2563EB]" />
            <span>
              Signed-in customer session active. Prescription processing and Razorpay checkout
              arrive in the next backend milestones.
            </span>
          </div>
        </div>
      </div>
    </CustomerShell>
  );
}
