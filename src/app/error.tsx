"use client";

import { AlertTriangle, RotateCcw } from "lucide-react";
import { Button } from "@/components/ui/button";

export default function ErrorPage({
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <div className="flex min-h-[60vh] items-center justify-center px-4">
      <div className="max-w-md rounded-3xl border border-slate-200 bg-white p-8 text-center shadow-xs">
        <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-red-50 text-red-700">
          <AlertTriangle className="h-6 w-6" />
        </div>
        <h2 className="font-display mt-4 text-xl font-bold text-slate-900">
          Something interrupted this view
        </h2>
        <p className="mt-2 text-sm text-slate-600">
          Please try reloading the clinical preview. No personal or payment data was affected.
        </p>
        <Button type="button" onClick={reset} className="mt-6">
          <RotateCcw className="h-4 w-4" />
          Retry View
        </Button>
      </div>
    </div>
  );
}
