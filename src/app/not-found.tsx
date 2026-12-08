import Link from "next/link";
import { Button } from "@/components/ui/button";

export default function NotFound() {
  return (
    <div className="flex min-h-[70vh] items-center justify-center px-4">
      <div className="max-w-md rounded-3xl border border-slate-200 bg-white p-8 text-center">
        <p className="font-mono text-xs font-semibold text-[#2563EB]">ERROR 404</p>
        <h1 className="font-display mt-2 text-2xl font-bold text-[#0F172A]">Page not found</h1>
        <p className="mt-2 text-sm text-slate-600">
          The requested page is not available. Return to the MediServe homepage or browse the
          customer storefront.
        </p>
        <div className="mt-6 flex flex-wrap justify-center gap-3">
          <Button asChild>
            <Link href="/">Back to Home</Link>
          </Button>
          <Button asChild variant="outline">
            <Link href="/shop">Open Storefront</Link>
          </Button>
        </div>
      </div>
    </div>
  );
}
