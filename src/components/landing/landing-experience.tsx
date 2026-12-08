"use client";

import * as React from "react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { useGSAP } from "@gsap/react";
import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import {
  ArrowRight,
  CheckCircle2,
  FastForward,
  Lock,
  Move3d,
  ShieldCheck,
  Sparkles,
  Truck,
} from "lucide-react";
import type { SceneScrollState } from "@/components/landing/mediserve-3d-rig";
import { WebGLFallbackScene } from "@/components/landing/webgl-fallback";

gsap.registerPlugin(useGSAP, ScrollTrigger);

const Hero3DCanvas = dynamic(() => import("@/components/landing/hero-3d-canvas"), {
  ssr: false,
  loading: () => <WebGLFallbackScene reason="Initializing 3D Showcase..." />,
});

const STORY_CHAPTERS = [
  {
    id: "discovery",
    step: "01 · CLINICAL DISCOVERY",
    title: "Batch-verified formulations with FEFO precision.",
    body: "Every medicine in our catalogue is tracked down to individual batch expiry dates. Expiring inventory reservations lock stock atomically before checkout.",
    bullets: ["First-Expired, First-Out batch allocation", "Clear OTC vs. Rx regulatory badges"],
    align: "left" as const,
  },
  {
    id: "verification",
    step: "02 · PHARMACIST PRE-GATE",
    title: "Licensed pharmacist approval before a single rupee is charged.",
    body: "Prescriptions are stored privately outside public folders and reviewed inside a dedicated clinical portal. Payment remains locked until an authorized pharmacist approves.",
    bullets: [
      "Private encrypted prescription streaming",
      "Rejected or expired Rx blocked server-side",
    ],
    align: "right" as const,
  },
  {
    id: "delivery",
    step: "03 · PIN-VERIFIED HANDOFF",
    title: "Sealed cold-chain care, confirmed at your doorstep.",
    body: "Couriers receive sealed parcel instructions only—never private medical files—and complete handoff through a rate-limited 4-digit customer confirmation PIN.",
    bullets: [
      "Hashed delivery PIN with retry protection",
      "Immutable audit trail across all 4 roles",
    ],
    align: "left" as const,
  },
];

export function LandingExperience({ forceFallback = false }: { forceFallback?: boolean }) {
  const rootRef = React.useRef<HTMLDivElement>(null);
  const scrollRef = React.useRef<SceneScrollState>({
    progress: 0,
    dragYaw: 0,
    dragPitch: 0,
  });

  const [reducedMotion, setReducedMotion] = React.useState(false);
  const [introSkipped, setIntroSkipped] = React.useState(false);
  const [scrollPercent, setScrollPercent] = React.useState(0);
  const introTlRef = React.useRef<gsap.core.Timeline | null>(null);

  React.useEffect(() => {
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    const update = () => setReducedMotion(mq.matches);
    update();
    mq.addEventListener("change", update);
    return () => mq.removeEventListener("change", update);
  }, []);

  useGSAP(
    () => {
      if (reducedMotion || introSkipped) {
        gsap.set("[data-intro-item]", { opacity: 1, y: 0, clearProps: "transform" });
        gsap.set("[data-story-card]", { opacity: 1, y: 0, clearProps: "transform" });
        return;
      }

      // Coordinated cinematic intro timeline (~1.0s, non-blocking)
      const tl = gsap.timeline({ defaults: { ease: "power3.out" } });
      introTlRef.current = tl;
      tl.fromTo(
        "[data-intro-item]",
        { opacity: 0, y: 18 },
        { opacity: 1, y: 0, duration: 0.55, stagger: 0.08 }
      );

      // Scroll-driven 3D camera progress & story cards
      ScrollTrigger.create({
        trigger: rootRef.current,
        start: "top top",
        end: "bottom bottom",
        scrub: 0.65,
        onUpdate: (self) => {
          scrollRef.current.progress = self.progress;
          setScrollPercent(Math.round(self.progress * 100));
        },
      });

      gsap.utils.toArray<HTMLElement>("[data-story-card]").forEach((card) => {
        gsap.fromTo(
          card,
          { opacity: 0.2, y: 24 },
          {
            opacity: 1,
            y: 0,
            duration: 0.4,
            ease: "power2.out",
            scrollTrigger: {
              trigger: card,
              start: "top 92%",
              end: "top 55%",
              toggleActions: "play none none reverse",
            },
          }
        );
      });
    },
    { scope: rootRef, dependencies: [reducedMotion, introSkipped] }
  );

  const handleSkipIntro = () => {
    introTlRef.current?.progress(1).kill();
    setIntroSkipped(true);
  };

  return (
    <div
      ref={rootRef}
      className="relative min-h-screen bg-[#031410] text-slate-50 selection:bg-emerald-400/30 selection:text-emerald-100"
    >
      {/* Fixed Interactive 3D WebGL Canvas Backdrop */}
      <div className="fixed inset-0 z-0">
        <Hero3DCanvas
          scrollRef={scrollRef}
          reducedMotion={reducedMotion}
          forceFallback={forceFallback}
        />
        {/* Subtle radial edge vignette keeping soft white text ultra-legible */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 bg-gradient-to-r from-[#031410]/80 via-transparent to-[#031410]/45"
        />
      </div>

      {/* Top Glass Header (Always immediately interactive) */}
      <header className="fixed top-0 right-0 left-0 z-30 border-b border-emerald-300/10 bg-[#031410]/65 backdrop-blur-xl">
        <div className="mx-auto flex h-16 max-w-7xl items-center justify-between gap-3 px-4 sm:px-6 lg:h-[72px] lg:px-8">
          <Link
            href="/"
            className="flex items-center gap-2.5 rounded-xl focus-visible:ring-2 focus-visible:ring-emerald-400 focus-visible:outline-none"
          >
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-emerald-500 text-[#031410] shadow-[0_0_24px_rgba(16,185,129,0.45)]">
              <svg
                viewBox="0 0 24 24"
                className="h-5 w-5"
                fill="none"
                stroke="currentColor"
                strokeWidth="2.6"
                strokeLinecap="round"
                aria-hidden="true"
              >
                <path d="M12 5v14M5 12h14" />
              </svg>
            </div>
            <div className="leading-tight">
              <span className="font-display text-lg font-bold tracking-tight text-white">
                MediServe
              </span>
              <span className="hidden text-[10px] font-medium tracking-wider text-emerald-300/80 uppercase sm:block">
                Future of Healthcare Delivery
              </span>
            </div>
          </Link>

          <nav
            aria-label="Story chapters"
            className="hidden items-center gap-6 text-xs font-medium text-slate-300 md:flex"
          >
            <a href="#discovery" className="transition-colors hover:text-emerald-300">
              Discovery
            </a>
            <a href="#verification" className="transition-colors hover:text-emerald-300">
              Rx Pre-Gate
            </a>
            <a href="#delivery" className="transition-colors hover:text-emerald-300">
              Doorstep PIN
            </a>
            <a href="#get-started" className="transition-colors hover:text-emerald-300">
              Get Started
            </a>
          </nav>

          <div className="flex items-center gap-2 sm:gap-2.5">
            {!introSkipped && !reducedMotion && (
              <button
                type="button"
                onClick={handleSkipIntro}
                className="hidden h-10 cursor-pointer items-center gap-1.5 rounded-xl border border-emerald-300/20 bg-white/5 px-3 text-xs font-medium text-emerald-200 transition-colors hover:bg-white/10 sm:inline-flex"
              >
                <FastForward className="h-3.5 w-3.5" />
                <span>Skip Intro</span>
              </button>
            )}
            <Link
              href="/login"
              className="inline-flex h-10 items-center rounded-xl border border-emerald-300/25 bg-[#06261E]/80 px-3.5 text-xs font-semibold text-white transition-colors hover:border-emerald-300/60 hover:bg-[#083529]"
            >
              Login
            </Link>
            <Link
              href="/shop"
              className="inline-flex h-10 items-center gap-1.5 rounded-xl bg-emerald-500 px-3.5 text-xs font-semibold text-[#031410] shadow-[0_4px_20px_rgba(16,185,129,0.35)] transition-colors hover:bg-emerald-400"
            >
              <span>Demo Shop</span>
              <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </div>
        </div>

        {/* Subtle scroll progress bar */}
        <div className="h-[2px] w-full bg-emerald-950/80">
          <div
            className="h-full bg-gradient-to-r from-emerald-500 to-emerald-300 transition-[width] duration-75"
            style={{ width: `${scrollPercent}%` }}
          />
        </div>
      </header>

      {/* Scroll-Driven Storytelling Overlay (pointer-events-none lets users drag 3D canvas freely!) */}
      <main className="pointer-events-none relative z-10">
        {/* CHAPTER 1: Full-Viewport 3D Hero */}
        <section
          id="intro"
          className="mx-auto flex min-h-screen max-w-7xl flex-col justify-end px-4 pt-24 pb-12 sm:px-6 lg:justify-center lg:px-8"
        >
          <div className="pointer-events-auto max-w-xl rounded-3xl border border-emerald-300/15 bg-[#041A14]/70 p-6 backdrop-blur-xl sm:p-8 lg:bg-[#041A14]/55">
            <div
              data-intro-item
              className="inline-flex items-center gap-2 rounded-full border border-emerald-300/25 bg-emerald-400/10 px-3.5 py-1 text-xs font-semibold text-emerald-200"
            >
              <Sparkles className="h-3.5 w-3.5 text-emerald-300" />
              <span>MediServe Clinical Platform</span>
            </div>

            <h1
              data-intro-item
              className="font-display mt-5 text-4xl leading-[1.06] font-bold tracking-tight text-white sm:text-5xl lg:text-6xl"
            >
              Healthcare.{" "}
              <span className="bg-gradient-to-r from-emerald-300 to-teal-200 bg-clip-text text-transparent">
                Reimagined.
              </span>
            </h1>

            <p data-intro-item className="mt-4 text-sm leading-relaxed text-slate-300 sm:text-base">
              Precision medicine delivery engineered around licensed pharmacist verification before
              payment, FEFO batch transparency, and PIN-confirmed doorstep handoff.
            </p>

            <div data-intro-item className="mt-7 flex flex-wrap items-center gap-3">
              <Link
                href="/shop"
                className="inline-flex h-12 items-center gap-2 rounded-xl bg-emerald-500 px-5 text-sm font-semibold text-[#031410] shadow-[0_8px_28px_rgba(16,185,129,0.35)] transition-all hover:bg-emerald-400"
              >
                <span>Preview Demo Marketplace</span>
                <ArrowRight className="h-4 w-4" />
              </Link>
              <Link
                href="/login"
                className="inline-flex h-12 items-center gap-2 rounded-xl border border-emerald-300/25 bg-white/5 px-5 text-sm font-semibold text-white transition-colors hover:border-emerald-300/60 hover:bg-white/10"
              >
                <span>Sign In</span>
              </Link>
            </div>

            <div
              data-intro-item
              className="mt-6 flex flex-wrap items-center justify-between gap-3 border-t border-emerald-300/15 pt-4 text-xs text-slate-400"
            >
              <span className="inline-flex items-center gap-1.5 text-emerald-200/90">
                <Move3d className="h-4 w-4 text-emerald-400" />
                Drag open canvas to rotate 3D bottle
              </span>
              <span className="font-mono text-[11px] text-slate-400">
                Academic Prototype · Synthetic Data
              </span>
            </div>
          </div>
        </section>

        {/* CHAPTERS 2, 3, 4: Scroll Storytelling Sections */}
        {STORY_CHAPTERS.map((chapter) => (
          <section
            key={chapter.id}
            id={chapter.id}
            className="mx-auto flex min-h-[88vh] max-w-7xl items-center px-4 py-20 sm:px-6 lg:px-8"
          >
            <div
              data-story-card
              className={`pointer-events-auto w-full max-w-lg rounded-3xl border border-emerald-300/20 bg-[#041A14]/75 p-6 shadow-[0_24px_60px_rgba(0,0,0,0.45)] backdrop-blur-xl sm:p-8 ${
                chapter.align === "right" ? "ml-auto" : "mr-auto"
              }`}
            >
              <p className="font-mono text-xs font-semibold tracking-wider text-emerald-300">
                {chapter.step}
              </p>
              <h2 className="font-display mt-3 text-2xl leading-snug font-bold text-white sm:text-3xl">
                {chapter.title}
              </h2>
              <p className="mt-3 text-sm leading-relaxed text-slate-300 sm:text-base">
                {chapter.body}
              </p>
              <ul className="mt-5 space-y-2.5 border-t border-emerald-300/15 pt-4 text-xs text-emerald-100/90 sm:text-sm">
                {chapter.bullets.map((b) => (
                  <li key={b} className="flex items-center gap-2.5">
                    <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-400" />
                    <span>{b}</span>
                  </li>
                ))}
              </ul>
            </div>
          </section>
        ))}

        {/* CHAPTER 5: Final Get Started Showcase */}
        <section
          id="get-started"
          className="mx-auto flex min-h-[80vh] max-w-7xl items-center justify-center px-4 py-20 sm:px-6 lg:px-8"
        >
          <div
            data-story-card
            className="pointer-events-auto w-full max-w-2xl rounded-[32px] border border-emerald-300/25 bg-[#041A14]/80 p-8 text-center shadow-[0_30px_80px_rgba(0,0,0,0.55)] backdrop-blur-2xl sm:p-12"
          >
            <div className="mx-auto inline-flex items-center gap-2 rounded-full border border-emerald-300/25 bg-emerald-400/10 px-3.5 py-1 text-xs font-semibold text-emerald-200">
              <ShieldCheck className="h-3.5 w-3.5 text-emerald-300" />
              <span>Ready to Explore MediServe</span>
            </div>

            <h2 className="font-display mt-5 text-3xl font-bold tracking-tight text-white sm:text-4xl">
              Step into the clinical marketplace.
            </h2>
            <p className="mx-auto mt-3 max-w-lg text-sm leading-relaxed text-slate-300 sm:text-base">
              Sign in through our animated portal experience or launch the explicitly labeled Demo
              Marketplace preview to explore synthetic medicines and live cart controls.
            </p>

            <div className="mt-8 flex flex-wrap items-center justify-center gap-3">
              <Link
                href="/login"
                className="inline-flex h-12 items-center gap-2 rounded-xl bg-emerald-500 px-6 text-sm font-semibold text-[#031410] shadow-[0_8px_28px_rgba(16,185,129,0.35)] transition-colors hover:bg-emerald-400"
              >
                <Lock className="h-4 w-4" />
                <span>Login</span>
              </Link>
              <Link
                href="/register"
                className="inline-flex h-12 items-center gap-2 rounded-xl border border-emerald-300/30 bg-white/5 px-6 text-sm font-semibold text-white transition-colors hover:bg-white/10"
              >
                <span>Create Account</span>
              </Link>
              <Link
                href="/shop"
                className="inline-flex h-12 items-center gap-2 rounded-xl border border-emerald-400/35 bg-emerald-950/60 px-5 text-sm font-semibold text-emerald-200 transition-colors hover:bg-emerald-900/70"
              >
                <Truck className="h-4 w-4 text-emerald-300" />
                <span>Demo Marketplace (/shop)</span>
              </Link>
            </div>
          </div>
        </section>
      </main>
    </div>
  );
}
