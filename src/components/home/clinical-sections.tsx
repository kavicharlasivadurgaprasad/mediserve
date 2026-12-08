"use client";

import * as React from "react";
import Link from "next/link";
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

  return (
    <>
      {/* Prescription Upload Section */}
      <section id="rx-verification" className="border-y border-[#DCE6F2] bg-white py-16 sm:py-20">
        <div className="mx-auto grid max-w-7xl grid-cols-1 items-center gap-12 px-4 sm:px-6 lg:grid-cols-12 lg:px-8">
          <div className="lg:col-span-6">
            <BlurFade>
              <Badge variant="rx">Pharmacist Prescription Review</Badge>
              <h2 className="font-display mt-4 text-2xl font-bold tracking-tight text-[#0F172A] sm:text-3xl">
                Upload your prescription first. Complete payment after review.
              </h2>
              <p className="mt-4 text-base leading-relaxed text-slate-600">
                For medicines marked Rx Required, a licensed pharmacist reviews your prescription
                before payment is requested so your order stays safe and accurate.
              </p>

              <ul className="mt-6 space-y-3 text-sm text-slate-700">
                {[
                  "Private prescription upload (PDF, JPG, or PNG up to 5 MB)",
                  "Clear status updates if an uploaded prescription needs a clearer photo",
                  "Availability and pricing confirmed cleanly prior to payment",
                ].map((item) => (
                  <li key={item} className="flex items-start gap-2.5">
                    <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-[#2563EB]" />
                    <span>{item}</span>
                  </li>
                ))}
              </ul>

              <div className="mt-8 flex flex-wrap gap-3">
                <Button asChild>
                  <Link href="/prescriptions">
                    <FileUp className="h-4 w-4" />
                    Go to Prescription Upload
                  </Link>
                </Button>
                <Button asChild variant="outline">
                  <a href="#how-it-works">See How It Works</a>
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

      {/* Healthcare Safety Benefits */}
      <section className="mx-auto max-w-7xl px-4 py-16 sm:px-6 sm:py-20 lg:px-8">
        <BlurFade>
          <div className="max-w-2xl">
            <p className="text-xs font-semibold tracking-wider text-[#2563EB] uppercase">
              Trusted Care Standards
            </p>
            <h2 className="font-display mt-1.5 text-2xl font-bold tracking-tight text-[#0F172A] sm:text-3xl">
              Safety and reliability built around patients
            </h2>
          </div>
        </BlurFade>

        <div className="mt-10 grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-4">
          {[
            {
              icon: Stethoscope,
              title: "Pharmacist Verification",
              body: "Every prescription order is reviewed by a licensed pharmacist before payment is enabled.",
            },
            {
              icon: PackageCheck,
              title: "Fresh Batch Dates",
              body: "Clear nearest expiry information displayed on every product card before you order.",
            },
            {
              icon: Lock,
              title: "Private Rx Handling",
              body: "Uploaded prescription records remain private and restricted to reviewing care staff.",
            },
            {
              icon: ShieldCheck,
              title: "Tracked Handoff",
              body: "Clear delivery milestones paired with a 4-digit confirmation PIN at your doorstep.",
            },
          ].map((benefit, idx) => {
            const Icon = benefit.icon;
            return (
              <BlurFade key={benefit.title} delay={idx * 0.05}>
                <div className="h-full rounded-2xl border border-[#DCE6F2] bg-white p-6 shadow-xs">
                  <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-[#DFF4FF] text-[#2563EB]">
                    <Icon className="h-5 w-5" />
                  </div>
                  <h3 className="font-display mt-5 text-base font-semibold text-[#0F172A]">
                    {benefit.title}
                  </h3>
                  <p className="mt-2 text-sm leading-relaxed text-slate-600">{benefit.body}</p>
                </div>
              </BlurFade>
            );
          })}
        </div>
      </section>

      {/* How MediServe Works */}
      <section id="how-it-works" className="border-y border-[#DCE6F2] bg-[#F8FAFC] py-16 sm:py-20">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="max-w-2xl">
            <p className="text-xs font-semibold tracking-wider text-[#2563EB] uppercase">
              Your Care Journey
            </p>
            <h2 className="font-display mt-1.5 text-2xl font-bold tracking-tight text-[#0F172A] sm:text-3xl">
              How MediServe works
            </h2>
          </div>

          <div className="mt-10 grid grid-cols-1 gap-6 md:grid-cols-2 lg:grid-cols-4">
            {[
              {
                step: "01",
                title: "Choose Essentials",
                desc: "Search or browse healthcare essentials with transparent composition and expiry dates.",
              },
              {
                step: "02",
                title: "Upload Prescription",
                desc: "For Rx medicines, submit a prescription photo or PDF for pharmacist verification.",
              },
              {
                step: "03",
                title: "Confirm Checkout",
                desc: "Review itemized totals and complete payment once prescription review passes.",
              },
              {
                step: "04",
                title: "Doorstep Delivery",
                desc: "Track your order and share your 4-digit handoff PIN when the courier arrives.",
              },
            ].map((item, idx) => (
              <BlurFade key={item.step} delay={idx * 0.06}>
                <div className="relative h-full rounded-2xl border border-[#DCE6F2] bg-white p-6">
                  <span className="font-mono text-xs font-semibold text-[#2563EB]">
                    STEP {item.step}
                  </span>
                  <h3 className="font-display mt-3 text-base font-semibold text-[#0F172A]">
                    {item.title}
                  </h3>
                  <p className="mt-2 text-sm leading-relaxed text-slate-600">{item.desc}</p>
                </div>
              </BlurFade>
            ))}
          </div>
        </div>
      </section>

      {/* Delivery Care Section */}
      <section id="delivery-care" className="mx-auto max-w-7xl px-4 py-16 sm:px-6 sm:py-20 lg:px-8">
        <div className="grid grid-cols-1 items-center gap-12 lg:grid-cols-12">
          <div className="lg:col-span-6">
            <BlurFade>
              <DeliveryCourierIllustration />
            </BlurFade>
          </div>
          <div className="lg:col-span-6">
            <BlurFade delay={0.1}>
              <p className="text-xs font-semibold tracking-wider text-[#2563EB] uppercase">
                Connected Delivery
              </p>
              <h2 className="font-display mt-1.5 text-2xl font-bold tracking-tight text-[#0F172A] sm:text-3xl">
                Estimated hub coverage in {activeLocation.city} ({activeLocation.etaLabel})
              </h2>
              <p className="mt-4 text-base leading-relaxed text-slate-600">
                Sample dispatch hub:{" "}
                <strong className="font-semibold text-[#0F172A]">{activeLocation.hubLabel}</strong>.
                Delivery partners receive parcel handling instructions only—never private
                prescription documents.
              </p>

              <div className="mt-6 grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div className="flex items-start gap-3 rounded-2xl border border-[#DCE6F2] bg-white p-4">
                  <Clock className="mt-0.5 h-5 w-5 shrink-0 text-[#2563EB]" />
                  <div>
                    <p className="text-sm font-semibold text-[#0F172A]">Live Order Steps</p>
                    <p className="mt-0.5 text-xs text-slate-500">
                      Track progress from packing to doorstep handoff.
                    </p>
                  </div>
                </div>
                <div className="flex items-start gap-3 rounded-2xl border border-[#DCE6F2] bg-white p-4">
                  <KeyRound className="mt-0.5 h-5 w-5 shrink-0 text-[#2563EB]" />
                  <div>
                    <p className="text-sm font-semibold text-[#0F172A]">Confirmation PIN</p>
                    <p className="mt-0.5 text-xs text-slate-500">
                      Protected 4-digit handoff PIN confirms safe delivery.
                    </p>
                  </div>
                </div>
              </div>
            </BlurFade>
          </div>
        </div>
      </section>

      {/* Illustrative Customer Care Scenarios */}
      <section className="border-y border-[#DCE6F2] bg-white py-16 sm:py-20">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-end">
            <div>
              <Badge variant="sapphire">Sample Care Journeys</Badge>
              <h2 className="font-display mt-3 text-2xl font-bold tracking-tight text-[#0F172A] sm:text-3xl">
                Designed around everyday patient needs
              </h2>
            </div>
            <p className="text-xs text-slate-500">
              Illustrative scenarios only — no fabricated customer reviews or ratings.
            </p>
          </div>

          <div className="mt-8 grid grid-cols-1 gap-6 md:grid-cols-3">
            {demoStories.map((story) => (
              <article
                key={story.id}
                className="flex flex-col justify-between rounded-2xl border border-[#DCE6F2] bg-[#F8FAFC] p-6"
              >
                <div>
                  <span className="inline-block rounded-full bg-[#DFF4FF] px-2.5 py-0.5 text-[11px] font-semibold text-[#14243D]">
                    {story.careScenario}
                  </span>
                  <p className="mt-4 text-sm leading-relaxed text-slate-700">
                    &ldquo;{story.quote}&rdquo;
                  </p>
                </div>
                <div className="mt-6 border-t border-[#DCE6F2] pt-4">
                  <p className="text-xs font-semibold text-[#0F172A]">{story.persona}</p>
                  <p className="text-[11px] text-slate-500">{story.city}</p>
                </div>
              </article>
            ))}
          </div>
        </div>
      </section>

      {/* FAQ */}
      <section id="faq" className="mx-auto max-w-4xl px-4 py-16 sm:px-6 sm:py-20 lg:px-8">
        <div className="text-center">
          <p className="text-xs font-semibold tracking-wider text-[#2563EB] uppercase">
            Questions &amp; Answers
          </p>
          <h2 className="font-display mt-1.5 text-2xl font-bold tracking-tight text-[#0F172A] sm:text-3xl">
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
