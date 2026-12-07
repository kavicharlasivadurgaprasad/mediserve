import { Skeleton } from "@/components/ui/skeleton";

export default function Loading() {
  return (
    <div className="mx-auto max-w-7xl px-4 py-12 sm:px-6 lg:px-8">
      <Skeleton className="h-12 w-56 rounded-xl" />
      <div className="mt-8 grid grid-cols-1 gap-8 lg:grid-cols-12">
        <div className="space-y-4 lg:col-span-7">
          <Skeleton className="h-16 w-full rounded-2xl" />
          <Skeleton className="h-24 w-4/5 rounded-2xl" />
          <Skeleton className="h-12 w-2/3 rounded-xl" />
        </div>
        <Skeleton className="h-80 w-full rounded-3xl lg:col-span-5" />
      </div>
    </div>
  );
}
