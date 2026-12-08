"use client";

import * as React from "react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { useGSAP } from "@gsap/react";
import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import { ArrowDown, ArrowRight, CheckCircle2, Lock, Move3d, Sparkles } from "lucide-react";
import type { SceneScrollState } from "@/components/landing/mediserve-3d-rig";
import { CONCEPT_D_STORY_REGISTRY } from "@/components/landing/story-config";
import { WebGLFallbackScene } from "@/components/landing/webgl-fallback";

gsap.registerPlugin(useGSAP, ScrollTrigger);

const Hero3DCanvas = dynamic(() => import("@/components/landing/hero-3d-canvas"), {
  ssr: false,
  loading: () => <WebGLFallbackScene reason="Preparing Bright Clinical Studio..." />,
});

export function LandingExperience({ forceFallback = false }: { forceFallback?: boolean }) {
  const rootRef = React.useRef<HTMLDivElement>(null);
  const scrollRef = React.useRef<SceneScrollState>({
    progress: 0,
    dragYaw: 0,
    dragPitch: 0,
  });

  const [reducedMotion, setReducedMotion] = React.useState(false);
  const [scrollPercent, setScrollPercent] = React.useState(0);

  React.useEffect(() => {
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    const update = () => setReducedMotion(mq.matches);
    update();
    mq.addEventListener("change", update);
    return () => mq.removeEventListener("change", update);
  }, []);

  useGSAP(
    () => {
      gsap.registerPlugin(ScrollTrigger);

      const syncScrollProgress = () => {
        const doc = document.documentElement;
        const maxScroll = Math.max(1, doc.scrollHeight - window.innerHeight);
        const progress = Math.min(1, Math.max(0, window.scrollY / maxScroll));
        scrollRef.current.progress = progress;
        scrollRef.current.invalidate?.();
        setScrollPercent(Math.round(progress * 100));
      };

      window.addEventListener("scroll", syncScrollProgress, { passive: true });
      syncScrollProgress();

      if (reducedMotion) {
        gsap.set("[data-s1-reveal]", { opacity: 1, y: 0, clearProps: "transform" });
        gsap.set("[data-s2-card]", { opacity: 1, y: 0, clearProps: "transform" });
        return () => {
          window.removeEventListener("scroll", syncScrollProgress);
        };
      }

      // Scene 1: Coordinated Apple-style staggered studio reveal (~0.8s, non-blocking)
      gsap.fromTo(
        "[data-s1-reveal]",
        { opacity: 0, y: 16 },
        { opacity: 1, y: 0, duration: 0.65, stagger: 0.08, ease: "power3.out" }
      );

      // Scene 2: Reversible scroll-controlled capsule rotation, split & particle choreography
      ScrollTrigger.create({
        trigger: rootRef.current,
        start: "top top",
        end: "bottom bottom",
        scrub: 0.65,
        onUpdate: (self) => {
          scrollRef.current.progress = self.progress;
          scrollRef.current.invalidate?.();
          setScrollPercent(Math.round(self.progress * 100));
        },
      });

      gsap.utils.toArray<HTMLElement>("[data-s2-card]").forEach((card) => {
        gsap.fromTo(
          card,
          { opacity: 0.88, y: 14 },
          {
            opacity: 1,
            y: 0,
            duration: 0.3,
            ease: "power2.out",
            scrollTrigger: {
              trigger: card,
              start: "top 96%",
              end: "top 65%",
              toggleActions: "play none none reverse",
            },
          }
        );
      });

      ScrollTrigger.refresh();
      return () => {
        window.removeEventListener("scroll", syncScrollProgress);
      };
    },
    { scope: rootRef, dependencies: [reducedMotion] }
  );

  const upcomingScenes = CONCEPT_D_STORY_REGISTRY.filter((s) => !s.active);

  return (
    <div
      ref={rootRef}
      className="relative min-h-screen bg-[#F8FAFC] text-[#0F172A] selection:bg-[#BAE6FD]/60 selection:text-[#0F172A]"
    >
      {/* Persistent Fixed Bright Studio 3D Canvas */}
      <div className="fixed inset-0 z-0">
        <Hero3DCanvas
          scrollRef={scrollRef}
          reducedMotion={reducedMotion}
          forceFallback={forceFallback}
        />
        {/* Subtle studio vignette on desktop left edge only so mobile top capsule stays crisp */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 bg-gradient-to-t from-white/75 via-transparent to-transparent lg:bg-gradient-to-r lg:from-white/75 lg:via-white/20 lg:to-transparent"
        />
      </div>

      {/* Apple-Inspired Frosted Pearl Navigation */}
      <header className="fixed top-0 right-0 left-0 z-30 border-b border-slate-200/70 bg-white/75 backdrop-blur-xl">
        <div className="mx-auto flex h-16 max-w-7xl items-center justify-between gap-3 px-4 sm:px-6 lg:h-[68px] lg:px-8">
          <Link
            href="/"
            className="flex items-center gap-2.5 rounded-xl focus-visible:ring-2 focus-visible:ring-[#0284C7] focus-visible:outline-none"
          >
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#0284C7] text-white shadow-[0_6px_18px_rgba(2,132,199,0.28)]">
              <svg
                viewBox="0 0 24 24"
                className="h-5 w-5"
                fill="none"
                stroke="currentColor"
                strokeWidth="2.5"
                strokeLinecap="round"
                aria-hidden="true"
              >
                <path d="M12 5v14M5 12h14" />
              </svg>
            </div>
            <div className="leading-tight">
              <span className="font-display text-lg font-bold tracking-tight text-[#0F172A]">
                MediServe
              </span>
              <span className="hidden text-[10px] font-semibold tracking-wider text-[#0284C7] uppercase sm:block">
                Concept D · Clinical Studio
              </span>
            </div>
          </Link>

          <nav
            aria-label="Storytelling navigation"
            className="hidden items-center gap-7 text-xs font-semibold text-slate-600 md:flex"
          >
            <a href="#scene-care" className="transition-colors hover:text-[#0284C7]">
              Overview
            </a>
            <a href="#scene-inside" className="transition-colors hover:text-[#0284C7]">
              Inside the Capsule
            </a>
            <a href="#scene-standards" className="transition-colors hover:text-[#0284C7]">
              Clinical Standards
            </a>
            <Link href="/shop" className="transition-colors hover:text-[#0284C7]">
              Demo Marketplace
            </Link>
          </nav>

          <div className="flex items-center gap-2 sm:gap-2.5">
            <Link
              href="/login"
              className="inline-flex h-10 items-center rounded-full border border-slate-300/90 bg-white px-4 text-xs font-semibold text-[#0F172A] transition-colors hover:border-[#0284C7] hover:text-[#0284C7]"
            >
              Login
            </Link>
            <Link
              href="/register"
              className="inline-flex h-10 items-center gap-1.5 rounded-full bg-[#0284C7] px-4 text-xs font-semibold text-white shadow-[0_6px_20px_rgba(2,132,199,0.28)] transition-colors hover:bg-[#0369A1]"
            >
              <span>Get Started</span>
              <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </div>
        </div>

        {/* Hairline Ocean-Blue scroll progress indicator */}
        <div className="h-[2px] w-full bg-slate-200/70">
          <div
            data-testid="scroll-progress-bar"
            className="h-full bg-[#0284C7] transition-[width] duration-75"
            style={{ width: `${scrollPercent}%` }}
          />
        </div>
      </header>

      {/* Scroll-Driven Storytelling Track (pointer-events-none lets users drag 3D capsule freely) */}
      <main className="pointer-events-none relative z-10">
        {/* ================================================================= */}
        {/* SCENE 1 — A NEW DIMENSION OF CARE                                 */}
        {/* ================================================================= */}
        <section
          id="scene-care"
          className="relative mx-auto flex min-h-screen max-w-7xl flex-col justify-end px-4 pt-20 pb-6 sm:px-6 lg:justify-center lg:px-8 lg:pt-24 lg:pb-10"
        >
          <div className="pointer-events-auto max-w-xl rounded-3xl border border-slate-200/80 bg-white/80 p-5 shadow-[0_24px_60px_-20px_rgba(15,23,42,0.1)] backdrop-blur-xl sm:p-8 lg:bg-white/75 lg:p-9">
            <div
              data-s1-reveal
              className="inline-flex items-center gap-2 rounded-full border border-[#BAE6FD] bg-[#F0F9FF] px-3.5 py-1 text-[11px] font-semibold tracking-wider text-[#0284C7] uppercase"
            >
              <Sparkles className="h-3.5 w-3.5" />
              <span>A New Dimension of Care</span>
            </div>

            <h1
              data-s1-reveal
              className="font-display mt-5 text-4xl leading-[1.06] font-bold tracking-tight text-[#0F172A] sm:text-5xl lg:text-[3.75rem]"
            >
              Healthcare. <span className="block text-[#0284C7]">Beautifully simplified.</span>
            </h1>

            <p data-s1-reveal className="mt-4 text-base leading-relaxed text-slate-600 sm:text-lg">
              A smarter way to experience everyday care.
            </p>

            <div data-s1-reveal className="mt-7 flex flex-wrap items-center gap-3">
              <Link
                href="/shop"
                className="inline-flex h-12 items-center gap-2 rounded-full bg-[#0284C7] px-6 text-sm font-semibold text-white shadow-[0_10px_28px_rgba(2,132,199,0.28)] transition-all hover:bg-[#0369A1]"
              >
                <span>Preview Demo Marketplace</span>
                <ArrowRight className="h-4 w-4" />
              </Link>
              <Link
                href="/login"
                className="inline-flex h-12 items-center gap-2 rounded-full border border-slate-300 bg-white px-6 text-sm font-semibold text-[#0F172A] transition-colors hover:border-[#0284C7] hover:text-[#0284C7]"
              >
                <Lock className="h-3.5 w-3.5 text-[#0284C7]" />
                <span>Login</span>
              </Link>
            </div>

            <div
              data-s1-reveal
              className="mt-6 flex flex-wrap items-center justify-between gap-2 border-t border-slate-200/80 pt-4 text-xs text-slate-500"
            >
              <span className="inline-flex items-center gap-1.5 font-medium text-slate-700">
                <Move3d className="h-4 w-4 text-[#0284C7]" />
                Drag open studio to inspect capsule
              </span>
              <span className="font-mono text-[11px] text-slate-400">
                Synthetic Prototype · Scenes 1–2
              </span>
            </div>
          </div>

          {/* Animated Scroll Indicator */}
          <a
            href="#scene-inside"
            aria-label="Scroll to discover what's inside"
            className="pointer-events-auto mx-auto mt-8 inline-flex flex-col items-center gap-2 text-xs font-semibold text-slate-600 transition-colors hover:text-[#0284C7] lg:absolute lg:bottom-7 lg:left-1/2 lg:mt-0 lg:-translate-x-1/2"
          >
            <span>Scroll to discover what&apos;s inside</span>
            <span className="flex h-8 w-8 items-center justify-center rounded-full border border-slate-200 bg-white/90 shadow-xs">
              <ArrowDown
                className={`h-4 w-4 text-[#0284C7] ${reducedMotion ? "" : "animate-bounce"}`}
              />
            </span>
          </a>
        </section>

        {/* ================================================================= */}
        {/* SCENE 2 — DISCOVER WHAT'S INSIDE (SCROLL-CONTROLLED CAPSULE)      */}
        {/* ================================================================= */}
        <section
          id="scene-inside"
          className="mx-auto flex min-h-[95vh] max-w-7xl items-center px-4 py-20 sm:px-6 lg:px-8"
        >
          <div
            data-s2-card
            className="pointer-events-auto max-w-md rounded-3xl border border-slate-200/80 bg-white/82 p-7 shadow-[0_24px_60px_-20px_rgba(15,23,42,0.12)] backdrop-blur-xl sm:p-9"
          >
            <p className="font-mono text-xs font-semibold tracking-wider text-[#0284C7]">
              SCENE 02 · DISCOVER WHAT&apos;S INSIDE
            </p>
            <h2 className="font-display mt-3 text-3xl leading-tight font-bold text-[#0F172A]">
              Engineered clarity in every formulation.
            </h2>
            <p className="mt-3.5 text-sm leading-relaxed text-slate-600 sm:text-base">
              As you scroll, the frosted sky-blue dome rotates horizontal and separates smoothly to
              reveal pure clinical particles—representing verified batch integrity and pharmacist
              accountability inside every MediServe order.
            </p>
          </div>
        </section>

        <section
          id="scene-standards"
          className="mx-auto flex min-h-[95vh] max-w-7xl items-center justify-end px-4 py-20 sm:px-6 lg:px-8"
        >
          <div
            data-s2-card
            className="pointer-events-auto w-full max-w-lg rounded-3xl border border-slate-200/80 bg-white/85 p-7 shadow-[0_24px_60px_-20px_rgba(15,23,42,0.12)] backdrop-blur-xl sm:p-9"
          >
            <p className="font-mono text-xs font-semibold tracking-wider text-[#0284C7]">
              CLINICAL ARCHITECTURE
            </p>
            <h2 className="font-display mt-2.5 text-2xl leading-snug font-bold text-[#0F172A] sm:text-3xl">
              Safety built before payment ever happens.
            </h2>

            <div className="mt-6 space-y-4">
              {[
                {
                  title: "Pharmacist Approval Before Payment",
                  desc: "Orders containing Rx medicines remain gated until a licensed pharmacist reviews and approves the prescription.",
                },
                {
                  title: "FEFO Expiring Stock Reservations",
                  desc: "Row-locked non-expired batch allocation prevents overselling while keeping medicine freshness transparent.",
                },
                {
                  title: "Private Prescription Storage",
                  desc: "Uploaded prescriptions are isolated outside public folders and streamed solely to authorized reviewers.",
                },
              ].map((item) => (
                <div
                  key={item.title}
                  className="flex items-start gap-3 rounded-2xl border border-slate-200/80 bg-[#F8FAFC]/90 p-4"
                >
                  <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-[#0284C7]" />
                  <div>
                    <h3 className="font-display text-sm font-semibold text-[#0F172A]">
                      {item.title}
                    </h3>
                    <p className="mt-1 text-xs leading-relaxed text-slate-600">{item.desc}</p>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* Transition & Extensible Future Scenes Preview */}
        <section className="mx-auto flex min-h-[75vh] max-w-7xl items-center justify-center px-4 py-20 sm:px-6 lg:px-8">
          <div
            data-s2-card
            className="pointer-events-auto w-full max-w-3xl rounded-[32px] border border-slate-200/90 bg-white/95 p-8 text-center shadow-[0_30px_80px_-24px_rgba(15,23,42,0.14)] backdrop-blur-2xl sm:p-11"
          >
            <p className="font-mono text-xs font-semibold tracking-wider text-[#0284C7]">
              SCENES 01–02 COMPLETE · NEXT CHAPTERS READY AFTER APPROVAL
            </p>
            <h2 className="font-display mt-3 text-3xl font-bold tracking-tight text-[#0F172A] sm:text-4xl">
              Experience the marketplace preview now.
            </h2>
            <p className="mx-auto mt-3 max-w-xl text-sm leading-relaxed text-slate-600 sm:text-base">
              Scroll back up to smoothly re-seal the capsule, or enter our demo marketplace and
              authentication views while Scenes 3–6 await your visual sign-off.
            </p>

            {/* Extensible Scene 3–6 Roadmap Chips */}
            <div className="mt-6 grid grid-cols-1 gap-2.5 text-left sm:grid-cols-2">
              {upcomingScenes.map((scene) => (
                <div
                  key={scene.id}
                  className="rounded-2xl border border-slate-200/80 bg-[#F1F5F9]/80 px-4 py-3"
                >
                  <p className="font-mono text-[10px] font-semibold text-[#0284C7]">
                    SCENE 0{scene.order} · QUEUED
                  </p>
                  <p className="mt-0.5 text-xs font-semibold text-[#0F172A]">{scene.title}</p>
                </div>
              ))}
            </div>

            <div className="mt-8 flex flex-wrap items-center justify-center gap-3">
              <Link
                href="/shop"
                className="inline-flex h-12 items-center gap-2 rounded-full bg-[#0284C7] px-6 text-sm font-semibold text-white shadow-[0_10px_28px_rgba(2,132,199,0.28)] transition-colors hover:bg-[#0369A1]"
              >
                <span>Preview Demo Marketplace (/shop)</span>
                <ArrowRight className="h-4 w-4" />
              </Link>
              <Link
                href="/login"
                className="inline-flex h-12 items-center gap-2 rounded-full border border-slate-300 bg-white px-6 text-sm font-semibold text-[#0F172A] transition-colors hover:border-[#0284C7] hover:text-[#0284C7]"
              >
                <span>Login</span>
              </Link>
              <Link
                href="/register"
                className="inline-flex h-12 items-center gap-2 rounded-full border border-slate-200 bg-[#F1F5F9] px-6 text-sm font-semibold text-slate-700 transition-colors hover:bg-slate-200/70"
              >
                <span>Register</span>
              </Link>
            </div>
          </div>
        </section>
      </main>
    </div>
  );
}
