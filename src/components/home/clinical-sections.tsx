"use client";

import * as React from "react";
import {
  CheckCircle2,
  Clock,
  FileUp,
  KeyRound,
  Lock,
  PackageCheck,
  ShieldCheck,
  Stethoscope,
} from "lucide-react";
import { toast } from "sonner";
import { BlurFade } from "@/components/motion/primitives";
import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from "@/components/ui/accordion";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  DeliveryCourierIllustration,
  RxWorkflowIllustration,
} from "@/components/visuals/clinical-illustrations";
import { DELIVERY_LOCATIONS } from "@/data/homepage";
import { useCartStore } from "@/stores/cart-store";
import type { DemoStory, FaqItem } from "@/types";

export function ClinicalSections({
  faqs,
  demoStories,
}: {
  faqs: FaqItem[];
  demoStories: DemoStory[];
}) {
  const selectedLocationId = useCartStore((s) => s.selectedLocationId);
  const activeLocation =
    DELIVERY_LOCATIONS.find((l) => l.id === selectedLocationId) ?? DELIVERY_LOCATIONS[0]!;

  const handleRxPreviewClick = () => {
    toast.info("Rx Upload Portal Preview", {
      description:
        "Private prescription upload & Pharmacist Split-Screen Review arrive in upcoming milestones. No files are uploaded in M0.",
    });
  };

  return (
    <>
      {/* 7. Prescription Upload Promotional Section */}
      <section
        id="rx-verification"
        className="border-y border-slate-200/70 bg-white py-16 sm:py-20"
      >
        <div className="mx-auto grid max-w-7xl grid-cols-1 items-center gap-12 px-4 sm:px-6 lg:grid-cols-12 lg:px-8">
          <div className="lg:col-span-6">
            <BlurFade>
              <Badge variant="rx">Pre-Payment Rx Safety Gate</Badge>
              <h2 className="font-display mt-4 text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl">
                Upload your prescription first. Pay only after pharmacist sign-off.
              </h2>
              <p className="mt-4 text-base leading-relaxed text-slate-600">
                Unlike generic marketplaces that capture money first and cancel later, MediServe
                enforces licensed pharmacist approval prior to payment for every Rx-marked medicine.
              </p>

              <ul className="mt-6 space-y-3 text-sm text-slate-700">
                {[
                  "Private file storage outside public folders (PDF, JPG, PNG up to 5 MB)",
                  "Rejected or expired prescriptions are automatically blocked from checkout",
                  "Server revalidates approval, batch stock, and pricing before payment",
                ].map((item) => (
                  <li key={item} className="flex items-start gap-2.5">
                    <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
                    <span>{item}</span>
                  </li>
                ))}
              </ul>

              <div className="mt-8 flex flex-wrap gap-3">
                <Button type="button" onClick={handleRxPreviewClick}>
                  <FileUp className="h-4 w-4" />
                  Preview Rx Upload Flow
                </Button>
                <Button asChild variant="outline">
                  <a href="#how-it-works">See 4-Step Verification</a>
                </Button>
              </div>
            </BlurFade>
          </div>

          <div className="lg:col-span-6">
            <BlurFade delay={0.12}>
              <RxWorkflowIllustration />
            </BlurFade>
          </div>
        </div>
      </section>

      {/* 8. Healthcare Service Benefits */}
      <section className="mx-auto max-w-7xl px-4 py-16 sm:px-6 sm:py-20 lg:px-8">
        <BlurFade>
          <div className="max-w-2xl">
            <p className="text-xs font-semibold tracking-wider text-emerald-700 uppercase">
              Built for Clinical Accountability
            </p>
            <h2 className="font-display mt-1.5 text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl">
              Security and pharmacy rigor at every layer
            </h2>
          </div>
        </BlurFade>

        <div className="mt-10 grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-4">
          {[
            {
              icon: Stethoscope,
              title: "Licensed Pharmacist Gate",
              body: "Every Rx order stays gated until an authorized pharmacist approves dosage and validity.",
            },
            {
              icon: PackageCheck,
              title: "FEFO Batch Freshness",
              body: "Expiring reservations and row-locked FEFO allocation ensure non-expired inventory.",
            },
            {
              icon: Lock,
              title: "Zero Public Rx Exposure",
              body: "Prescriptions stream exclusively through auth-checked handlers with strict CSP headers.",
            },
            {
              icon: ShieldCheck,
              title: "Immutable Audit Trail",
              body: "Every review, stock change, and PIN handoff appends to an immutable audit ledger.",
            },
          ].map((benefit, idx) => {
            const Icon = benefit.icon;
            return (
              <BlurFade key={benefit.title} delay={idx * 0.05}>
                <div className="h-full rounded-2xl border border-slate-200/90 bg-white p-6">
                  <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-[#ECFDF5] text-emerald-700">
                    <Icon className="h-5 w-5" />
                  </div>
                  <h3 className="font-display mt-5 text-base font-semibold text-slate-900">
                    {benefit.title}
                  </h3>
                  <p className="mt-2 text-sm leading-relaxed text-slate-600">{benefit.body}</p>
                </div>
              </BlurFade>
            );
          })}
        </div>
      </section>

      {/* 9. How MediServe Works */}
      <section
        id="how-it-works"
        className="border-y border-slate-200/70 bg-[#F1F5F3]/70 py-16 sm:py-20"
      >
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="max-w-2xl">
            <p className="text-xs font-semibold tracking-wider text-emerald-700 uppercase">
              End-to-End Care Journey
            </p>
            <h2 className="font-display mt-1.5 text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl">
              How MediServe works
            </h2>
          </div>

          <div className="mt-10 grid grid-cols-1 gap-6 md:grid-cols-2 lg:grid-cols-4">
            {[
              {
                step: "01",
                title: "Select Medicines",
                desc: "Browse OTC wellness items or Rx therapies with transparent composition and expiry.",
              },
              {
                step: "02",
                title: "Pharmacist Reviews Rx",
                desc: "For Rx items, a licensed pharmacist validates your private upload prior to payment.",
              },
              {
                step: "03",
                title: "FEFO Reserve & Pay",
                desc: "Server locks non-expired batches, computes integer-paise totals, and confirms via Razorpay.",
              },
              {
                step: "04",
                title: "PIN-Verified Delivery",
                desc: "Courier hands off the sealed parcel using your private 4-digit confirmation PIN.",
              },
            ].map((item, idx) => (
              <BlurFade key={item.step} delay={idx * 0.06}>
                <div className="relative h-full rounded-2xl border border-slate-200/90 bg-white p-6">
                  <span className="font-mono text-xs font-semibold text-emerald-700">
                    STEP {item.step}
                  </span>
                  <h3 className="font-display mt-3 text-base font-semibold text-slate-900">
                    {item.title}
                  </h3>
                  <p className="mt-2 text-sm leading-relaxed text-slate-600">{item.desc}</p>
                </div>
              </BlurFade>
            ))}
          </div>
        </div>
      </section>

      {/* 10. Delivery & Convenience Section */}
      <section id="delivery-care" className="mx-auto max-w-7xl px-4 py-16 sm:px-6 sm:py-20 lg:px-8">
        <div className="grid grid-cols-1 items-center gap-12 lg:grid-cols-12">
          <div className="lg:col-span-6">
            <BlurFade>
              <DeliveryCourierIllustration />
            </BlurFade>
          </div>
          <div className="lg:col-span-6">
            <BlurFade delay={0.1}>
              <p className="text-xs font-semibold tracking-wider text-emerald-700 uppercase">
                Last-Mile Reliability
              </p>
              <h2 className="font-display mt-1.5 text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl">
                Tamper-evident delivery in {activeLocation.city} ({activeLocation.etaLabel})
              </h2>
              <p className="mt-4 text-base leading-relaxed text-slate-600">
                Dispatched from{" "}
                <strong className="font-semibold text-slate-800">{activeLocation.hubLabel}</strong>{" "}
                (demo hub). Every delivery partner sees only parcel handling instructions—never
                sensitive prescription documents.
              </p>

              <div className="mt-6 grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div className="flex items-start gap-3 rounded-2xl border border-slate-200 bg-white p-4">
                  <Clock className="mt-0.5 h-5 w-5 shrink-0 text-emerald-600" />
                  <div>
                    <p className="text-sm font-semibold text-slate-900">Predictable Slots</p>
                    <p className="mt-0.5 text-xs text-slate-500">
                      Real-time status steps from packing to doorstep arrival.
                    </p>
                  </div>
                </div>
                <div className="flex items-start gap-3 rounded-2xl border border-slate-200 bg-white p-4">
                  <KeyRound className="mt-0.5 h-5 w-5 shrink-0 text-emerald-600" />
                  <div>
                    <p className="text-sm font-semibold text-slate-900">Hashed Handoff PIN</p>
                    <p className="mt-0.5 text-xs text-slate-500">
                      Rate-limited 4-digit PIN with retry lockout safeguards delivery completion.
                    </p>
                  </div>
                </div>
              </div>
            </BlurFade>
          </div>
        </div>
      </section>

      {/* 11. Clearly Labeled Demo Testimonials */}
      <section className="border-y border-slate-200/70 bg-white py-16 sm:py-20">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-end">
            <div>
              <Badge variant="neutral">Synthetic Academic Demo Personas</Badge>
              <h2 className="font-display mt-3 text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl">
                Designed around real care scenarios
              </h2>
            </div>
            <p className="text-xs text-slate-500">
              Illustrative user journeys only — no fabricated ratings or live patient reviews.
            </p>
          </div>

          <div className="mt-8 grid grid-cols-1 gap-6 md:grid-cols-3">
            {demoStories.map((story) => (
              <article
                key={story.id}
                className="flex flex-col justify-between rounded-2xl border border-slate-200/90 bg-[#F8FAF9] p-6"
              >
                <div>
                  <span className="inline-block rounded-full bg-emerald-100/80 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-900">
                    {story.careScenario}
                  </span>
                  <p className="mt-4 text-sm leading-relaxed text-slate-700">
                    &ldquo;{story.quote}&rdquo;
                  </p>
                </div>
                <div className="mt-6 border-t border-slate-200/80 pt-4">
                  <p className="text-xs font-semibold text-slate-900">{story.persona}</p>
                  <p className="text-[11px] text-slate-500">{story.city}</p>
                </div>
              </article>
            ))}
          </div>
        </div>
      </section>

      {/* 12. Frequently Asked Questions */}
      <section id="faq" className="mx-auto max-w-4xl px-4 py-16 sm:px-6 sm:py-20 lg:px-8">
        <div className="text-center">
          <p className="text-xs font-semibold tracking-wider text-emerald-700 uppercase">
            Platform &amp; Clinical Clarity
          </p>
          <h2 className="font-display mt-1.5 text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl">
            Frequently asked questions
          </h2>
        </div>

        <Accordion type="single" collapsible className="mt-10 space-y-3">
          {faqs.map((faq) => (
            <AccordionItem key={faq.id} value={faq.id}>
              <AccordionTrigger>{faq.question}</AccordionTrigger>
              <AccordionContent>{faq.answer}</AccordionContent>
            </AccordionItem>
          ))}
        </Accordion>
      </section>
    </>
  );
}
