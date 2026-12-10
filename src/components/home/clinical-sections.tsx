"use client";

import * as React from "react";
import Image from "next/image";
import Link from "next/link";
import { motion, useReducedMotion } from "motion/react";
import {
  CheckCircle2,
  Clock,
  FileUp,
  KeyRound,
  Lock,
  MapPin,
  PackageCheck,
  ShieldCheck,
  Stethoscope,
} from "lucide-react";
import { BlurFade } from "@/components/motion/primitives";
import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from "@/components/ui/accordion";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { DeliveryCourierIllustration } from "@/components/visuals/clinical-illustrations";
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
  const prefersReduced = useReducedMotion();
  const selectedLocationId = useCartStore((s) => s.selectedLocationId);
  const activeLocation =
    DELIVERY_LOCATIONS.find((l) => l.id === selectedLocationId) ?? DELIVERY_LOCATIONS[0]!;

  return (
    <>
      {/* 1. Visual Prescription Assistance Section */}
      <section
        id="rx-verification"
        className="scroll-mt-24 border-y border-[#DCE6F2] bg-white py-16 sm:py-20"
      >
        <div className="mx-auto grid max-w-7xl grid-cols-1 items-center gap-12 px-4 sm:px-6 lg:grid-cols-12 lg:px-8">
          <div className="lg:col-span-6">
            <BlurFade>
              <Badge variant="rx">Pharmacist Prescription Verification</Badge>
              <h2 className="font-display mt-4 text-2xl font-bold tracking-tight text-[#0F172A] sm:text-3xl">
                Upload prescriptions privately. Proceed to checkout after review.
              </h2>
              <p className="mt-4 text-base leading-relaxed text-slate-600">
                For medicines marked Rx Required, a licensed pharmacist reviews your prescription
                before payment is enabled so dosage strength, form, and pack count stay safe.
              </p>

              {/* Visual 3-Step Horizontal Flow Pills */}
              <div className="mt-6 space-y-3">
                {[
                  {
                    step: "01",
                    title: "Private Document Upload",
                    detail: "Upload PDF, JPG, or PNG up to 5 MB inside private storage.",
                  },
                  {
                    step: "02",
                    title: "Pharmacist Clinical Check",
                    detail: "Verification confirms item eligibility or asks for a clearer scan.",
                  },
                  {
                    step: "03",
                    title: "Confirmed Payment & Packing",
                    detail: "Payment unlocks only after prescription approval clears.",
                  },
                ].map((flow, idx) => (
                  <motion.div
                    key={flow.step}
                    initial={prefersReduced ? false : { opacity: 0, x: -10 }}
                    whileInView={{ opacity: 1, x: 0 }}
                    viewport={{ once: true, amount: 0.3 }}
                    transition={{ duration: 0.3, delay: idx * 0.08 }}
                    className="flex items-start gap-3.5 rounded-2xl border border-[#DCE6F2] bg-[#F8FAFC] p-3.5"
                  >
                    <span className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-[#2563EB] font-mono text-xs font-bold text-white">
                      {flow.step}
                    </span>
                    <div>
                      <p className="font-display text-sm font-bold text-[#0F172A]">{flow.title}</p>
                      <p className="mt-0.5 text-xs leading-relaxed text-slate-600">{flow.detail}</p>
                    </div>
                  </motion.div>
                ))}
              </div>

              <div className="mt-8 flex flex-wrap gap-3">
                <Button asChild className="h-11 px-5">
                  <Link href="/prescriptions">
                    <FileUp className="h-4 w-4" />
                    Go to Prescription Upload
                  </Link>
                </Button>
                <Button asChild variant="outline" className="h-11 px-5">
                  <Link href="/medicines?rx=rx">Browse Rx Medicines</Link>
                </Button>
              </div>
            </BlurFade>
          </div>

          <div className="lg:col-span-6">
            <BlurFade delay={0.12}>
              <div className="relative overflow-hidden rounded-[2rem] border border-[#DCE6F2] bg-gradient-to-br from-[#EDF5FD] to-[#D6E6F7] p-3 shadow-[0_24px_60px_-24px_rgba(20,36,61,0.22)]">
                <div className="relative aspect-[4/3] w-full overflow-hidden rounded-[1.45rem] bg-[#E8F2FC]">
                  <Image
                    src="/images/marketplace/rx-verification-studio.webp"
                    alt="MediServe digital pharmacist prescription verification workflow and sealed parcel"
                    fill
                    sizes="(max-width: 1024px) 100vw, 560px"
                    loading="lazy"
                    className="object-cover object-center"
                  />
                </div>
                <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-2xl bg-white/90 px-4 py-2.5 text-xs font-medium text-[#14243D] backdrop-blur-xs">
                  <span className="inline-flex items-center gap-1.5 font-semibold">
                    <CheckCircle2 className="h-4 w-4 text-[#15803D]" />
                    Server-enforced prescription gate prior to checkout payment
                  </span>
                  <span className="font-mono text-[11px] text-slate-500">Private Storage</span>
                </div>
              </div>
            </BlurFade>
          </div>
        </div>
      </section>

      {/* 2. Architectural Care Standards Split Matrix (Varied non-card-grid layout) */}
      <section className="bg-[#F8FAFC] py-16 sm:py-20">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="grid grid-cols-1 gap-10 lg:grid-cols-12 lg:items-start">
            <div className="lg:col-span-4">
              <BlurFade>
                <p className="text-xs font-bold tracking-[0.14em] text-[#2563EB] uppercase">
                  Trusted Care Standards
                </p>
                <h2 className="font-display mt-2 text-2xl font-bold tracking-tight text-[#0F172A] sm:text-3xl">
                  Built cleanly around patient clarity
                </h2>
                <p className="mt-3 text-sm leading-relaxed text-slate-600">
                  Every product listing exposes clear composition, pack size, and batch expiry
                  labels before an item enters your care cart.
                </p>
              </BlurFade>
            </div>

            <div className="grid grid-cols-1 gap-px overflow-hidden rounded-3xl border border-[#DCE6F2] bg-[#DCE6F2] sm:grid-cols-2 lg:col-span-8">
              {[
                {
                  icon: Stethoscope,
                  title: "Pharmacist Review",
                  body: "Orders containing Rx medicines wait for verified pharmacist review before payment unlocks.",
                },
                {
                  icon: PackageCheck,
                  title: "Valid Batch Filtering",
                  body: "Expired inventory batches are excluded automatically when counting available stock.",
                },
                {
                  icon: Lock,
                  title: "Private Record Handling",
                  body: "Uploaded prescription records remain restricted to the customer and clinical review staff.",
                },
                {
                  icon: ShieldCheck,
                  title: "Tracked Doorstep Handoff",
                  body: "Milestone tracking pairs cleanly with a verification PIN upon parcel arrival.",
                },
              ].map((benefit) => {
                const Icon = benefit.icon;
                return (
                  <div key={benefit.title} className="bg-white p-6 sm:p-7">
                    <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#DFF4FF] text-[#2563EB]">
                      <Icon className="h-5 w-5" />
                    </div>
                    <h3 className="font-display mt-4 text-base font-bold text-[#0F172A]">
                      {benefit.title}
                    </h3>
                    <p className="mt-1.5 text-sm leading-relaxed text-slate-600">{benefit.body}</p>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      </section>

      {/* 3. Deep Sapphire Connected Care Journey Rail */}
      <section
        id="how-it-works"
        className="scroll-mt-24 bg-gradient-to-b from-[#0A1426] via-[#0F1C32] to-[#14243D] py-16 text-white sm:py-20"
      >
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="max-w-2xl">
            <p className="text-xs font-bold tracking-[0.14em] text-[#7DD3FC] uppercase">
              Your Care Journey
            </p>
            <h2 className="font-display mt-2 text-2xl font-bold tracking-tight text-white sm:text-3xl">
              How MediServe works from cart to doorstep
            </h2>
          </div>

          <div className="relative mt-10 grid grid-cols-1 gap-5 md:grid-cols-2 lg:grid-cols-4">
            {[
              {
                step: "01",
                title: "Choose Essentials",
                desc: "Browse OTC wellness items, devices, and daily medicines with transparent pricing.",
              },
              {
                step: "02",
                title: "Upload Prescription",
                desc: "Attach a clear prescription file whenever an item carries an Rx Required badge.",
              },
              {
                step: "03",
                title: "Review & Checkout",
                desc: "Confirm your delivery address and proceed once eligibility checks clear.",
              },
              {
                step: "04",
                title: "Doorstep Handoff",
                desc: "Follow order status milestones and share your handoff PIN when delivered.",
              },
            ].map((item, idx) => (
              <BlurFade key={item.step} delay={idx * 0.06}>
                <div className="relative h-full rounded-3xl border border-white/15 bg-white/[0.06] p-6 backdrop-blur-sm">
                  <span className="inline-flex rounded-full border border-[#38BDF8]/40 bg-[#2563EB]/30 px-2.5 py-0.5 font-mono text-xs font-bold text-[#BAE6FD]">
                    STEP {item.step}
                  </span>
                  <h3 className="font-display mt-4 text-base font-bold text-white">{item.title}</h3>
                  <p className="mt-2 text-sm leading-relaxed text-slate-300">{item.desc}</p>
                </div>
              </BlurFade>
            ))}
          </div>
        </div>
      </section>

      {/* 4. Connected Delivery Coverage */}
      <section id="delivery-care" className="scroll-mt-24 bg-white py-16 sm:py-20">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="grid grid-cols-1 items-center gap-12 lg:grid-cols-12">
            <div className="lg:col-span-6">
              <BlurFade>
                <DeliveryCourierIllustration />
              </BlurFade>
            </div>
            <div className="lg:col-span-6">
              <BlurFade delay={0.1}>
                <span className="inline-flex items-center gap-1.5 rounded-full bg-[#DFF4FF] px-3 py-1 text-xs font-semibold text-[#14243D]">
                  <MapPin className="h-3.5 w-3.5 text-[#2563EB]" />
                  {activeLocation.city} Dispatch Region
                </span>
                <h2 className="font-display mt-3 text-2xl font-bold tracking-tight text-[#0F172A] sm:text-3xl">
                  Active hub: {activeLocation.hubLabel} ({activeLocation.etaLabel})
                </h2>
                <p className="mt-4 text-base leading-relaxed text-slate-600">
                  Delivery partners receive parcel handling details and PIN handoff verification
                  only—never private prescription records or medical notes.
                </p>

                <div className="mt-6 grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <div className="flex items-start gap-3 rounded-2xl border border-[#DCE6F2] bg-[#F8FAFC] p-4">
                    <Clock className="mt-0.5 h-5 w-5 shrink-0 text-[#2563EB]" />
                    <div>
                      <p className="text-sm font-bold text-[#0F172A]">Clear Order Steps</p>
                      <p className="mt-0.5 text-xs text-slate-600">
                        Track updates from pharmacy packing to doorstep arrival.
                      </p>
                    </div>
                  </div>
                  <div className="flex items-start gap-3 rounded-2xl border border-[#DCE6F2] bg-[#F8FAFC] p-4">
                    <KeyRound className="mt-0.5 h-5 w-5 shrink-0 text-[#2563EB]" />
                    <div>
                      <p className="text-sm font-bold text-[#0F172A]">4-Digit Handoff PIN</p>
                      <p className="mt-0.5 text-xs text-slate-600">
                        Protected handoff verification prevents wrong-door delivery.
                      </p>
                    </div>
                  </div>
                </div>
              </BlurFade>
            </div>
          </div>
        </div>
      </section>

      {/* 5. Sample Care Journeys (Clearly labeled synthetic examples) */}
      <section className="border-y border-[#DCE6F2] bg-[#F4F8FC] py-16 sm:py-20">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-end">
            <div>
              <Badge variant="sapphire">Sample Academic Scenarios</Badge>
              <h2 className="font-display mt-3 text-2xl font-bold tracking-tight text-[#0F172A] sm:text-3xl">
                Designed around everyday care workflows
              </h2>
            </div>
            <p className="text-xs text-slate-500">
              Illustrative academic examples only — not live customer endorsements.
            </p>
          </div>

          <div className="mt-8 grid grid-cols-1 gap-6 md:grid-cols-3">
            {demoStories.map((story) => (
              <article
                key={story.id}
                className="flex flex-col justify-between rounded-3xl border border-[#DCE6F2] bg-white p-6 shadow-2xs"
              >
                <div>
                  <span className="inline-block rounded-full bg-[#DFF4FF] px-3 py-1 text-[11px] font-semibold text-[#14243D]">
                    {story.careScenario}
                  </span>
                  <p className="mt-4 text-sm leading-relaxed text-slate-700">
                    &ldquo;{story.quote}&rdquo;
                  </p>
                </div>
                <div className="mt-6 border-t border-slate-100 pt-4">
                  <p className="text-xs font-bold text-[#0F172A]">{story.persona}</p>
                  <p className="text-[11px] text-slate-500">{story.city}</p>
                </div>
              </article>
            ))}
          </div>
        </div>
      </section>

      {/* 6. Asymmetric Split FAQ Section */}
      <section id="faq" className="scroll-mt-24 bg-white py-16 sm:py-20">
        <div className="mx-auto grid max-w-7xl grid-cols-1 gap-10 px-4 sm:px-6 lg:grid-cols-12 lg:px-8">
          <div className="lg:col-span-4">
            <p className="text-xs font-bold tracking-[0.14em] text-[#2563EB] uppercase">
              Questions &amp; Answers
            </p>
            <h2 className="font-display mt-2 text-2xl font-bold tracking-tight text-[#0F172A] sm:text-3xl">
              Frequently asked questions
            </h2>
            <p className="mt-3 text-sm leading-relaxed text-slate-600">
              Clear answers about synthetic inventory rules, pharmacist reviews, and customer
              account features.
            </p>
          </div>

          <div className="lg:col-span-8">
            <Accordion type="single" collapsible className="space-y-3">
              {faqs.map((faq) => (
                <AccordionItem key={faq.id} value={faq.id}>
                  <AccordionTrigger>{faq.question}</AccordionTrigger>
                  <AccordionContent>{faq.answer}</AccordionContent>
                </AccordionItem>
              ))}
            </Accordion>
          </div>
        </div>
      </section>
    </>
  );
}
