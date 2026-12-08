"use client";

import * as React from "react";
import { CheckCircle2, FileUp, Info, ShieldAlert } from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";

const ALLOWED_TYPES = new Set(["application/pdf", "image/jpeg", "image/png"]);
const MAX_BYTES = 5 * 1024 * 1024;

export function PrescriptionsView() {
  const [selectedFile, setSelectedFile] = React.useState<{ name: string; sizeKb: number } | null>(
    null
  );
  const [errorMsg, setErrorMsg] = React.useState<string | null>(null);
  const inputRef = React.useRef<HTMLInputElement>(null);

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    if (!ALLOWED_TYPES.has(file.type)) {
      setSelectedFile(null);
      setErrorMsg("Please select a valid PDF, JPG, or PNG prescription document.");
      return;
    }
    if (file.size > MAX_BYTES) {
      setSelectedFile(null);
      setErrorMsg("File exceeds the 5 MB limit.");
      return;
    }

    setErrorMsg(null);
    setSelectedFile({ name: file.name, sizeKb: Math.max(1, Math.round(file.size / 1024)) });
    toast.info("Prescription File Checked Locally", {
      description:
        "File type and size verified. Private server upload and pharmacist review unlock once the backend is connected.",
    });
  };

  return (
    <div className="grid grid-cols-1 gap-8 lg:grid-cols-12">
      <div className="rounded-3xl border border-[#DCE6F2] bg-white p-6 shadow-xs sm:p-8 lg:col-span-7">
        <Badge variant="rx">Prescription Upload Preview</Badge>
        <h2 className="font-display mt-3 text-xl font-bold text-[#0F172A]">
          Submit a prescription for pharmacist review
        </h2>
        <p className="mt-2 text-sm text-slate-600">
          Select a clear PDF, JPG, or PNG image (up to 5 MB). Prescriptions are checked by a
          licensed pharmacist before payment is enabled on Rx items.
        </p>

        <div className="mt-6 flex flex-col items-center justify-center rounded-2xl border-2 border-dashed border-[#7DD3FC] bg-[#EEF4F8]/60 px-6 py-10 text-center">
          <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-[#DFF4FF] text-[#2563EB]">
            <FileUp className="h-6 w-6" />
          </div>
          <p className="font-display mt-4 text-sm font-semibold text-[#0F172A]">
            {selectedFile
              ? `${selectedFile.name} (${selectedFile.sizeKb} KB)`
              : "Choose a prescription file to preview validation"}
          </p>
          <p className="mt-1 text-xs text-slate-500">Accepted formats: PDF, JPG, PNG · Max 5 MB</p>

          <input
            ref={inputRef}
            type="file"
            accept=".pdf,.jpg,.jpeg,.png,application/pdf,image/jpeg,image/png"
            onChange={handleFileChange}
            className="sr-only"
            aria-label="Upload prescription file"
          />
          <Button
            type="button"
            variant="secondary"
            className="mt-5"
            onClick={() => inputRef.current?.click()}
          >
            Select Prescription File
          </Button>
        </div>

        {errorMsg && (
          <div
            role="alert"
            className="mt-4 flex items-center gap-2 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-xs text-red-800"
          >
            <ShieldAlert className="h-4 w-4 shrink-0" />
            <span>{errorMsg}</span>
          </div>
        )}

        {selectedFile && !errorMsg && (
          <div className="mt-4 flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs text-emerald-900">
            <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-700" />
            <span>
              Document checked locally. Actual encrypted upload requires an active backend session.
            </span>
          </div>
        )}
      </div>

      <aside className="h-fit space-y-4 rounded-3xl border border-[#DCE6F2] bg-white p-6 shadow-xs lg:col-span-5">
        <h3 className="font-display text-base font-bold text-[#0F172A]">Prescription Status</h3>
        <div className="flex items-start gap-2.5 rounded-2xl border border-[#7DD3FC]/50 bg-[#EEF4F8] p-4 text-xs text-[#14243D]">
          <Info className="mt-0.5 h-4 w-4 shrink-0 text-[#2563EB]" />
          <p className="leading-relaxed">
            No user session is active in frontend preview mode. Uploaded prescription history and
            real-time pharmacist approval notifications connect during backend integration.
          </p>
        </div>
      </aside>
    </div>
  );
}
