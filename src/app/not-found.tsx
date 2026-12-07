import Link from "next/link";
import { Button } from "@/components/ui/button";

export default function NotFound() {
  return (
    <div className="flex min-h-[70vh] items-center justify-center px-4">
      <div className="max-w-md rounded-3xl border border-slate-200 bg-white p-8 text-center">
        <p className="font-mono text-xs font-semibold text-emerald-700">ERROR 404</p>
        <h1 className="font-display mt-2 text-2xl font-bold text-slate-900">Page not found</h1>
        <p className="mt-2 text-sm text-slate-600">
          During Milestone 0, only the MediServe homepage and health probe are active. Remaining
          storefront and role portals arrive next.
        </p>
        <Button asChild className="mt-6">
          <Link href="/">Return to Homepage</Link>
        </Button>
      </div>
    </div>
  );
}
