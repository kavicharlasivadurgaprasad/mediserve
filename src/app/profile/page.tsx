import Link from "next/link";
import { ArrowRight, FileUp, Heart, MapPin, Package, ShieldCheck, ShoppingBag } from "lucide-react";
import { CustomerShell } from "@/components/customer/customer-shell";
import { ProfileEditor } from "@/components/customer/profile-editor";
import { requirePageAuth } from "@/lib/rbac";
import { accountServerService } from "@/services/account.server";
import { cartServerService } from "@/services/cart.server";
import { wishlistServerService } from "@/services/wishlist.server";

export const dynamic = "force-dynamic";

export default async function ProfilePage() {
  const actor = await requirePageAuth("/profile");

  const [profile, addresses, cartCounts, wishlistItems] = await Promise.all([
    accountServerService.getProfile(actor.userId),
    accountServerService.listAddresses(actor.userId),
    cartServerService.getCartCount(actor.userId),
    wishlistServerService.listWishlist(actor.userId),
  ]);

  const defaultAddr = addresses.find((a) => a.isDefault) ?? addresses[0] ?? null;

  return (
    <CustomerShell
      breadcrumb="Profile"
      title="Your MediServe Profile"
      subtitle="Manage your account details, saved delivery addresses, cart, wishlist, and prescriptions."
      customerName={profile.name}
      customerEmail={profile.email}
      customerRole={actor.role}
    >
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <div className="lg:col-span-5">
          <ProfileEditor initialProfile={profile} />
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:col-span-7">
          {[
            {
              href: "/profile/addresses",
              icon: MapPin,
              title: "Delivery Addresses",
              desc: defaultAddr
                ? `${addresses.length} saved · Default: ${defaultAddr.label} (${defaultAddr.city} ${defaultAddr.postalCode})`
                : "Add and manage Indian doorstep delivery addresses.",
            },
            {
              href: "/cart",
              icon: ShoppingBag,
              title: "Care Cart",
              desc:
                cartCounts.itemCount > 0
                  ? `${cartCounts.itemCount} unit(s) saved across ${cartCounts.distinctItemCount} medicine(s).`
                  : "Review saved medicines and estimated order totals.",
            },
            {
              href: "/wishlist",
              icon: Heart,
              title: "Saved Wishlist",
              desc:
                wishlistItems.length > 0
                  ? `${wishlistItems.length} medicine(s) saved for quick refills.`
                  : "Quick access to medicines saved to your account.",
            },
            {
              href: "/prescriptions",
              icon: FileUp,
              title: "Prescriptions",
              desc: "View prescription verification requirements before checkout.",
            },
            {
              href: "/orders",
              icon: Package,
              title: "Order History",
              desc: "View order milestones and tracking updates once checkout launches.",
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
              Your cart, wishlist, profile, and delivery addresses persist securely in PostgreSQL
              with strict per-customer access control.
            </span>
          </div>
        </div>
      </div>
    </CustomerShell>
  );
}
