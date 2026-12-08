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
  loading: () => <WebGLFallbackScene reason="Initializing Sapphire Studio..." />,
});

export function LandingExperience({ forceFallback = false }: { forceFallback?: boolean }) {
  const rootRef = React.useRef<HTMLDivElement>(null);
  const scrollRef = React.useRef<SceneScrollState>({
    progress: 0,
    introProgress: 0,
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
        scrollRef.current.introProgress = 1;
        scrollRef.current.invalidate?.();
        gsap.set("[data-s1-reveal]", { opacity: 1, y: 0, clearProps: "transform" });
        gsap.set("[data-s2-card]", { opacity: 1, y: 0, clearProps: "transform" });
        return () => {
          window.removeEventListener("scroll", syncScrollProgress);
        };
      }

      // 10-step Cinematic Opening: dark glow -> spotlight -> metallic sweep -> capsule levitation -> text reveal
      const introDriver = { t: 0 };
      gsap.to(introDriver, {
        t: 1,
        duration: 1.4,
        ease: "power2.out",
        onUpdate: () => {
          scrollRef.current.introProgress = introDriver.t;
          scrollRef.current.invalidate?.();
        },
      });

      gsap.fromTo(
        "[data-s1-reveal]",
        { opacity: 0, y: 18 },
        { opacity: 1, y: 0, duration: 0.65, delay: 0.15, stagger: 0.08, ease: "power3.out" }
      );

      // Scroll-Controlled Capsule Split, Cross Assembly & Dark-to-Pearl Transition
      // (Single deterministic scroll source; 3D rig damps smoothly per frame via delta)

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

  // Smoothly switch UI surface contrast once environment transitions into bright Pearl White
  const isPearlStage = scrollPercent >= 68;
  const upcomingScenes = CONCEPT_D_STORY_REGISTRY.filter((s) => !s.active);

  return (
    <div
      ref={rootRef}
      className={`relative min-h-screen transition-colors duration-500 selection:bg-[#2563EB]/25 ${
        isPearlStage ? "bg-[#F8FAFC] text-[#0F172A]" : "bg-[#080D19] text-[#F8FAFC]"
      }`}
    >
      {/* Persistent WebGL Canvas Stage */}
      <div className="fixed inset-0 z-0">
        <Hero3DCanvas
          scrollRef={scrollRef}
          reducedMotion={reducedMotion}
          forceFallback={forceFallback}
        />
        {/* Atmospheric sapphire glow vignette on dark stage; softens in Pearl White finale */}
        <div
          aria-hidden="true"
          className={`pointer-events-none absolute inset-0 transition-opacity duration-500 ${
            isPearlStage
              ? "bg-gradient-to-t from-[#F8FAFC]/80 via-transparent to-transparent opacity-80"
              : "bg-gradient-to-t from-[#080D19]/80 via-transparent to-[#080D19]/30 lg:bg-gradient-to-r lg:from-[#080D19]/80 lg:via-[#080D19]/25 lg:to-transparent"
          }`}
        />
      </div>

      {/* Top Glass Header (Adapts seamlessly from Midnight Sapphire -> Pearl White) */}
      <header
        className={`fixed top-0 right-0 left-0 z-30 border-b backdrop-blur-xl transition-colors duration-200 ${
          isPearlStage
            ? "border-slate-200/80 bg-white/85 text-[#0F172A]"
            : "border-[#7DD3FC]/15 bg-[#080D19]/70 text-[#F8FAFC]"
        }`}
      >
        <div className="mx-auto flex h-16 max-w-7xl items-center justify-between gap-3 px-4 sm:px-6 lg:h-[68px] lg:px-8">
          <Link
            href="/"
            className="flex items-center gap-2.5 rounded-xl focus-visible:ring-2 focus-visible:ring-[#7DD3FC] focus-visible:outline-none"
          >
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#2563EB] text-white shadow-[0_6px_20px_rgba(37,99,235,0.4)]">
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
              <span className="font-display text-lg font-bold tracking-tight">MediServe</span>
              <span
                className={`hidden text-[10px] font-semibold tracking-wider uppercase sm:block ${
                  isPearlStage ? "text-[#2563EB]" : "text-[#7DD3FC]"
                }`}
              >
                Sapphire Clinical Series
              </span>
            </div>
          </Link>

          <nav
            aria-label="Storytelling navigation"
            className={`hidden items-center gap-7 text-xs font-semibold md:flex ${
              isPearlStage ? "text-slate-600" : "text-[#E2E8F0]/80"
            }`}
          >
            <a href="#scene-care" className="transition-colors hover:text-[#7DD3FC]">
              Overview
            </a>
            <a href="#scene-inside" className="transition-colors hover:text-[#7DD3FC]">
              Inside the Capsule
            </a>
            <a href="#scene-cross" className="transition-colors hover:text-[#7DD3FC]">
              Clinical Cross
            </a>
            <Link href="/shop" className="transition-colors hover:text-[#7DD3FC]">
              Demo Marketplace
            </Link>
          </nav>

          <div className="flex items-center gap-2 sm:gap-2.5">
            <Link
              href="/login"
              className={`inline-flex h-10 items-center rounded-full border px-4 text-xs font-semibold transition-colors ${
                isPearlStage
                  ? "border-slate-300 bg-white text-[#0F172A] hover:border-[#2563EB] hover:text-[#2563EB]"
                  : "border-[#E2E8F0]/25 bg-[#14243D]/70 text-[#F8FAFC] hover:border-[#7DD3FC]"
              }`}
            >
              Login
            </Link>
            <Link
              href="/register"
              className="inline-flex h-10 items-center gap-1.5 rounded-full bg-[#2563EB] px-4 text-xs font-semibold text-white shadow-[0_6px_22px_rgba(37,99,235,0.42)] transition-colors hover:bg-[#1D4ED8]"
            >
              <span>Get Started</span>
              <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </div>
        </div>

        {/* Ice-Blue to Sapphire scroll progress bar */}
        <div
          className={isPearlStage ? "h-[2px] w-full bg-slate-200" : "h-[2px] w-full bg-[#14243D]"}
        >
          <div
            data-testid="scroll-progress-bar"
            className="h-full bg-gradient-to-r from-[#2563EB] to-[#7DD3FC] transition-[width] duration-75"
            style={{ width: `${scrollPercent}%` }}
          />
        </div>
      </header>

      {/* Scroll-Driven Storytelling Track (pointer-events-none lets users drag capsule directly) */}
      <main className="pointer-events-none relative z-10">
        {/* ================================================================= */}
        {/* SCENE 1 — SAPPHIRE CRYSTAL HERO                                   */}
        {/* ================================================================= */}
        <section
          id="scene-care"
          className="relative mx-auto flex min-h-screen max-w-7xl flex-col justify-end px-4 pt-20 pb-6 sm:px-6 lg:justify-center lg:px-8 lg:pt-24 lg:pb-10"
        >
          <div className="pointer-events-auto max-w-xl rounded-3xl border border-[#7DD3FC]/20 bg-[#080D19]/70 p-5 shadow-[0_28px_80px_rgba(0,0,0,0.48)] backdrop-blur-xl sm:p-8 lg:bg-[#080D19]/60 lg:p-9">
            <div
              data-s1-reveal
              className="inline-flex items-center gap-2 rounded-full border border-[#7DD3FC]/30 bg-[#14243D]/80 px-3.5 py-1 text-[11px] font-semibold tracking-wider text-[#7DD3FC] uppercase"
            >
              <Sparkles className="h-3.5 w-3.5" />
              <span>Sapphire Crystal Edition</span>
            </div>

            <h1
              data-s1-reveal
              className="font-display mt-5 text-4xl leading-[1.06] font-bold tracking-tight text-[#F8FAFC] sm:text-5xl lg:text-[3.75rem]"
            >
              Care. <span className="text-[#7DD3FC]">Reimagined.</span>
            </h1>

            <p data-s1-reveal className="mt-4 text-base leading-relaxed text-[#E2E8F0] sm:text-lg">
              The future of care. Within your reach.
            </p>

            <div data-s1-reveal className="mt-7 flex flex-wrap items-center gap-3">
              <Link
                href="/shop"
                className="inline-flex h-12 items-center gap-2 rounded-full bg-[#2563EB] px-6 text-sm font-semibold text-white shadow-[0_10px_28px_rgba(37,99,235,0.4)] transition-all hover:bg-[#1D4ED8]"
              >
                <span>Preview Demo Marketplace</span>
                <ArrowRight className="h-4 w-4" />
              </Link>
              <Link
                href="/login"
                className="inline-flex h-12 items-center gap-2 rounded-full border border-[#E2E8F0]/30 bg-[#14243D]/60 px-6 text-sm font-semibold text-[#F8FAFC] transition-colors hover:border-[#7DD3FC]"
              >
                <Lock className="h-3.5 w-3.5 text-[#7DD3FC]" />
                <span>Login</span>
              </Link>
            </div>

            <div
              data-s1-reveal
              className="mt-6 flex flex-wrap items-center justify-between gap-2 border-t border-[#7DD3FC]/15 pt-4 text-xs text-[#E2E8F0]/70"
            >
              <span className="inline-flex items-center gap-1.5 font-medium text-[#7DD3FC]">
                <Move3d className="h-4 w-4" />
                Drag studio stage to inspect titanium &amp; crystal
              </span>
              <span className="font-mono text-[11px] text-[#E2E8F0]/60">Synthetic Prototype</span>
            </div>
          </div>

          <a
            href="#scene-inside"
            aria-label="Scroll to open the capsule"
            className="pointer-events-auto mx-auto mt-8 inline-flex flex-col items-center gap-2 text-xs font-semibold text-[#E2E8F0]/85 transition-colors hover:text-[#7DD3FC] lg:absolute lg:bottom-7 lg:left-10 lg:mx-0 lg:mt-0 lg:flex-row lg:gap-3"
          >
            <span>Scroll to open the capsule</span>
            <span className="flex h-8 w-8 items-center justify-center rounded-full border border-[#7DD3FC]/30 bg-[#14243D]/80">
              <ArrowDown
                className={`h-4 w-4 text-[#7DD3FC] ${reducedMotion ? "" : "animate-bounce"}`}
              />
            </span>
          </a>
        </section>

        {/* ================================================================= */}
        {/* SCENE 2A — TITANIUM & SAPPHIRE HALVES SEPARATE                    */}
        {/* ================================================================= */}
        <section
          id="scene-inside"
          className="mx-auto flex min-h-[95vh] max-w-7xl items-center px-4 py-20 sm:px-6 lg:px-8"
        >
          <div
            data-s2-card
            className="pointer-events-auto max-w-md rounded-3xl border border-[#7DD3FC]/20 bg-[#080D19]/78 p-7 shadow-[0_24px_60px_rgba(0,0,0,0.48)] backdrop-blur-xl sm:p-9"
          >
            <p className="font-mono text-xs font-semibold tracking-wider text-[#7DD3FC]">
              01 · PRECISION SEPARATION
            </p>
            <h2 className="font-display mt-3 text-3xl leading-tight font-bold text-[#F8FAFC]">
              Titanium engineering meets sapphire clarity.
            </h2>
            <p className="mt-3.5 text-sm leading-relaxed text-[#E2E8F0]/85 sm:text-base">
              As you scroll, the dark titanium barrel and translucent sapphire crystal dome part
              smoothly along the illuminated collar ring, releasing luminous clinical spheres from
              within.
            </p>
          </div>
        </section>

        {/* ================================================================= */}
        {/* SCENE 2B — HEALTHCARE CROSS PARTICLE FORMATION                    */}
        {/* ================================================================= */}
        <section
          id="scene-cross"
          className="mx-auto flex min-h-[95vh] max-w-7xl items-center justify-end px-4 py-20 sm:px-6 lg:px-8"
        >
          <div
            data-s2-card
            className={`pointer-events-auto w-full max-w-lg rounded-3xl border p-7 backdrop-blur-xl transition-colors duration-500 sm:p-9 ${
              isPearlStage
                ? "border-slate-200/90 bg-white/90 text-[#0F172A] shadow-[0_24px_60px_rgba(15,23,42,0.12)]"
                : "border-[#7DD3FC]/25 bg-[#0E192D]/82 text-[#F8FAFC] shadow-[0_24px_60px_rgba(0,0,0,0.45)]"
            }`}
          >
            <p
              className={`font-mono text-xs font-semibold tracking-wider ${
                isPearlStage ? "text-[#2563EB]" : "text-[#7DD3FC]"
              }`}
            >
              02 · MEDISERVE CLINICAL CROSS
            </p>
            <h2 className="font-display mt-2.5 text-2xl leading-snug font-bold sm:text-3xl">
              Accountability assembled at every layer.
            </h2>

            <div className="mt-6 space-y-3.5">
              {[
                {
                  title: "Pharmacist Approval Before Payment",
                  desc: "Rx orders remain strictly gated until a licensed pharmacist verifies your prescription.",
                },
                {
                  title: "FEFO Expiring Batch Reservations",
                  desc: "Row-locked non-expired inventory guarantees fresh formulations without overselling.",
                },
                {
                  title: "Private Encrypted Prescriptions",
                  desc: "Documents live outside public storage behind strict role-checked streaming.",
                },
              ].map((item) => (
                <div
                  key={item.title}
                  className={`flex items-start gap-3 rounded-2xl border p-4 transition-colors duration-500 ${
                    isPearlStage
                      ? "border-slate-200 bg-[#F8FAFC]"
                      : "border-[#7DD3FC]/15 bg-[#14243D]/60"
                  }`}
                >
                  <CheckCircle2
                    className={`mt-0.5 h-5 w-5 shrink-0 ${
                      isPearlStage ? "text-[#2563EB]" : "text-[#7DD3FC]"
                    }`}
                  />
                  <div>
                    <h3 className="font-display text-sm font-semibold">{item.title}</h3>
                    <p
                      className={`mt-1 text-xs leading-relaxed ${
                        isPearlStage ? "text-slate-600" : "text-[#E2E8F0]/80"
                      }`}
                    >
                      {item.desc}
                    </p>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* ================================================================= */}
        {/* SCENE 2C — BRIGHT PEARL WHITE HEALTHCARE FINALE                   */}
        {/* ================================================================= */}
        <section
          id="scene-finale"
          className="mx-auto flex min-h-[82vh] max-w-7xl items-center justify-start px-4 py-20 sm:px-6 lg:px-8"
        >
          <div
            data-s2-card
            className="pointer-events-auto w-full max-w-xl rounded-[32px] border border-slate-200/90 bg-white/95 p-7 text-left text-[#0F172A] shadow-[0_30px_80px_-24px_rgba(15,23,42,0.16)] backdrop-blur-2xl sm:p-10"
          >
            <p className="font-mono text-xs font-semibold tracking-wider text-[#2563EB]">
              PEARL WHITE CLINICAL FINALE · SCENES 01–02 COMPLETE
            </p>
            <h2 className="font-display mt-3 text-3xl font-bold tracking-tight text-[#0F172A] sm:text-4xl">
              The future of care. Within your reach.
            </h2>
            <p className="mt-3 max-w-lg text-sm leading-relaxed text-slate-600 sm:text-base">
              Scroll back up to watch the Healthcare Cross return inside and re-seal the Sapphire
              Crystal capsule, or explore the Demo Marketplace and auth flows below.
            </p>

            <div className="mt-6 grid grid-cols-1 gap-2.5 text-left sm:grid-cols-2">
              {upcomingScenes.map((scene) => (
                <div
                  key={scene.id}
                  className="rounded-2xl border border-slate-200/80 bg-[#F1F5F9]/85 px-4 py-3"
                >
                  <p className="font-mono text-[10px] font-semibold text-[#2563EB]">
                    SCENE 0{scene.order} · QUEUED
                  </p>
                  <p className="mt-0.5 text-xs font-semibold text-[#0F172A]">{scene.title}</p>
                </div>
              ))}
            </div>

            <div className="mt-8 flex flex-wrap items-center justify-start gap-3">
              <Link
                href="/shop"
                className="inline-flex h-12 items-center gap-2 rounded-full bg-[#2563EB] px-6 text-sm font-semibold text-white shadow-[0_10px_28px_rgba(37,99,235,0.3)] transition-colors hover:bg-[#1D4ED8]"
              >
                <span>Preview Demo Marketplace (/shop)</span>
                <ArrowRight className="h-4 w-4" />
              </Link>
              <Link
                href="/login"
                className="inline-flex h-12 items-center gap-2 rounded-full border border-slate-300 bg-white px-6 text-sm font-semibold text-[#0F172A] transition-colors hover:border-[#2563EB] hover:text-[#2563EB]"
              >
                <span>Login</span>
              </Link>
              <Link
                href="/register"
                className="inline-flex h-12 items-center gap-2 rounded-full border border-slate-200 bg-[#F1F5F9] px-6 text-sm font-semibold text-slate-700 transition-colors hover:bg-slate-200/70"
              >
                <span>Get Started</span>
              </Link>
            </div>
          </div>
        </section>
      </main>
    </div>
  );
}
