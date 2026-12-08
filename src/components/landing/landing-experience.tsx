"use client";

import * as React from "react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { useGSAP } from "@gsap/react";
import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import { ArrowDown, ArrowRight } from "lucide-react";
import type { SceneScrollState } from "@/components/landing/mediserve-3d-rig";
import { getActiveSapphireScene } from "@/components/landing/story-config";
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
        gsap.set("[data-scene-copy]", { opacity: 1, y: 0, clearProps: "transform" });
        return () => {
          window.removeEventListener("scroll", syncScrollProgress);
        };
      }

      gsap.fromTo(
        "[data-s1-reveal]",
        { opacity: 0, y: 16 },
        { opacity: 1, y: 0, duration: 0.7, stagger: 0.09, ease: "power3.out" }
      );

      gsap.utils.toArray<HTMLElement>("[data-scene-copy]").forEach((el) => {
        gsap.fromTo(
          el,
          { opacity: 0.75, y: 14 },
          {
            opacity: 1,
            y: 0,
            duration: 0.35,
            ease: "power2.out",
            scrollTrigger: {
              trigger: el,
              start: "top 92%",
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

  // Smooth transition to bright Pearl White header & editorial contrast in Scene 05 (80-100%)
  const progressNormalized = scrollPercent / 100;
  const isPearlStage = scrollPercent >= 80;
  const activeScene = getActiveSapphireScene(progressNormalized);

  return (
    <div
      ref={rootRef}
      className={`relative min-h-screen transition-colors duration-300 selection:bg-[#2563EB]/25 ${
        isPearlStage ? "bg-[#F8FAFC] text-[#0F172A]" : "bg-[#060B16] text-[#F8FAFC]"
      }`}
    >
      {/* Persistent Full-Viewport WebGL Stage */}
      <div className="fixed inset-0 z-0">
        <Hero3DCanvas
          scrollRef={scrollRef}
          reducedMotion={reducedMotion}
          forceFallback={forceFallback}
        />
        {/* Subtle edge-scrim on dark scenes for floating text legibility; bright studio fade in Scene 05 */}
        <div
          aria-hidden="true"
          className={`pointer-events-none absolute inset-0 transition-opacity duration-500 ${
            isPearlStage
              ? "bg-gradient-to-r from-[#F8FAFC]/82 via-[#F8FAFC]/20 to-transparent"
              : "bg-gradient-to-t from-[#060B16]/72 via-transparent to-[#060B16]/25 lg:bg-gradient-to-r lg:from-[#060B16]/72 lg:via-[#060B16]/15 lg:to-transparent"
          }`}
        />
      </div>

      {/* Minimal Floating Top Navigation Bar */}
      <header
        className={`fixed top-0 right-0 left-0 z-30 backdrop-blur-md transition-colors duration-300 ${
          isPearlStage
            ? "border-b border-slate-200/70 bg-white/75 text-[#0F172A]"
            : "border-b border-white/[0.06] bg-[#060B16]/45 text-[#F8FAFC]"
        }`}
      >
        <div className="mx-auto flex h-16 max-w-7xl items-center justify-between gap-3 px-4 sm:px-6 lg:h-[68px] lg:px-8">
          <Link
            href="/"
            className="flex items-center gap-2.5 rounded-xl focus-visible:ring-2 focus-visible:ring-[#7DD3FC] focus-visible:outline-none"
          >
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#2563EB] text-white shadow-[0_6px_18px_rgba(37,99,235,0.35)]">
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
                0{activeScene.index} · {activeScene.label}
              </span>
            </div>
          </Link>

          <nav
            aria-label="Storytelling navigation"
            className={`hidden items-center gap-6 text-xs font-semibold md:flex ${
              isPearlStage ? "text-slate-600" : "text-[#E2E8F0]/80"
            }`}
          >
            <a href="#scene-emergence" className="transition-colors hover:text-[#7DD3FC]">
              Emergence
            </a>
            <a href="#scene-levitation" className="transition-colors hover:text-[#7DD3FC]">
              Levitation
            </a>
            <a href="#scene-transformation" className="transition-colors hover:text-[#7DD3FC]">
              Separation
            </a>
            <a href="#scene-formation" className="transition-colors hover:text-[#7DD3FC]">
              Cross
            </a>
            <Link href="/shop" className="transition-colors hover:text-[#7DD3FC]">
              Marketplace
            </Link>
          </nav>

          <div className="flex items-center gap-2 sm:gap-2.5">
            <Link
              href="/login"
              className={`inline-flex h-10 items-center rounded-full border px-4 text-xs font-semibold transition-colors ${
                isPearlStage
                  ? "border-slate-300 bg-white/90 text-[#0F172A] hover:border-[#2563EB] hover:text-[#2563EB]"
                  : "border-white/20 bg-white/5 text-[#F8FAFC] hover:border-[#7DD3FC]"
              }`}
            >
              Login
            </Link>
            <Link
              href="/register"
              className="inline-flex h-10 items-center gap-1.5 rounded-full bg-[#2563EB] px-4 text-xs font-semibold text-white shadow-[0_6px_20px_rgba(37,99,235,0.4)] transition-colors hover:bg-[#1D4ED8]"
            >
              <span>Get Started</span>
              <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </div>
        </div>

        {/* Continuous Scroll Progress Hairline */}
        <div
          className={isPearlStage ? "h-[2px] w-full bg-slate-200" : "h-[2px] w-full bg-white/10"}
        >
          <div
            data-testid="scroll-progress-bar"
            className="h-full bg-gradient-to-r from-[#2563EB] to-[#7DD3FC] transition-[width] duration-75"
            style={{ width: `${scrollPercent}%` }}
          />
        </div>
      </header>

      {/* ================================================================= */}
      {/* 5-SCENE CONTINUOUS SCROLL TRACK (pointer-events-none over 3D stage)*/}
      {/* ================================================================= */}
      <main className="pointer-events-none relative z-10">
        {/* SCENE 01 — EMERGENCE (0–15%) */}
        <section
          id="scene-emergence"
          className="relative mx-auto flex min-h-[82vh] max-w-7xl flex-col justify-end px-5 pt-24 pb-10 sm:px-8 lg:justify-center lg:px-12"
        >
          <div className="pointer-events-auto max-w-md">
            <p
              data-s1-reveal
              className="font-mono text-[11px] font-semibold tracking-[0.2em] text-[#7DD3FC] uppercase"
            >
              01 · SAPPHIRE CRYSTAL SERIES
            </p>
            <h1
              data-s1-reveal
              className="font-display mt-3 text-4xl leading-[1.04] font-bold tracking-tight text-[#F8FAFC] drop-shadow-[0_4px_24px_rgba(6,11,22,0.85)] sm:text-5xl lg:text-[3.85rem]"
            >
              Care. <span className="text-[#7DD3FC]">Reimagined.</span>
            </h1>
            <p
              data-s1-reveal
              className="mt-4 max-w-sm text-sm leading-relaxed text-[#E2E8F0]/90 drop-shadow-[0_2px_12px_rgba(6,11,22,0.85)] sm:text-base"
            >
              Clinical pharmacy precision designed around clarity, verified safety, and seamless
              doorstep delivery.
            </p>

            <div data-s1-reveal className="mt-6 flex flex-wrap items-center gap-3">
              <Link
                href="/register"
                className="inline-flex h-11 items-center gap-2 rounded-full bg-[#2563EB] px-6 text-sm font-semibold text-white shadow-[0_8px_24px_rgba(37,99,235,0.42)] transition-colors hover:bg-[#1D4ED8]"
              >
                <span>Get Started</span>
                <ArrowRight className="h-4 w-4" />
              </Link>
              <Link
                href="/login"
                className="inline-flex h-11 items-center rounded-full border border-white/25 bg-[#060B16]/45 px-5 text-sm font-semibold text-[#F8FAFC] backdrop-blur-md transition-colors hover:border-[#7DD3FC]"
              >
                Login
              </Link>
            </div>
          </div>

          <a
            href="#scene-levitation"
            aria-label="Scroll to explore the 3D capsule"
            className="pointer-events-auto mt-8 inline-flex items-center gap-2.5 self-start text-xs font-semibold text-[#E2E8F0]/80 transition-colors hover:text-[#7DD3FC] lg:mt-14"
          >
            <span className="flex h-7 w-7 items-center justify-center rounded-full border border-[#7DD3FC]/35 bg-[#060B16]/50">
              <ArrowDown
                className={`h-3.5 w-3.5 text-[#7DD3FC] ${reducedMotion ? "" : "animate-bounce"}`}
              />
            </span>
            <span>Scroll to reveal</span>
          </a>
        </section>

        {/* SCENE 02 — LEVITATION (15–35%) */}
        <section
          id="scene-levitation"
          className="mx-auto flex min-h-[92vh] max-w-7xl items-end px-5 py-16 sm:px-8 lg:items-center lg:px-12"
        >
          <div data-scene-copy className="max-w-sm">
            <p className="font-mono text-[11px] font-semibold tracking-[0.2em] text-[#7DD3FC] uppercase">
              02 · ELEVATED CLARITY
            </p>
            <h2 className="font-display mt-2.5 text-3xl leading-tight font-bold text-[#F8FAFC] drop-shadow-[0_4px_24px_rgba(6,11,22,0.9)]">
              Protected from the inside out.
            </h2>
            <p className="mt-3 text-sm leading-relaxed text-[#E2E8F0]/85 drop-shadow-[0_2px_12px_rgba(6,11,22,0.9)] sm:text-base">
              Brushed titanium precision and crystal-clear visibility ensure every dose stays sealed
              and authentic until it reaches you.
            </p>
          </div>
        </section>

        {/* SCENE 03 — TRANSFORMATION (35–60%) */}
        <section
          id="scene-transformation"
          className="mx-auto flex min-h-[100vh] max-w-7xl items-end px-5 py-16 sm:px-8 lg:items-center lg:px-12"
        >
          <div data-scene-copy className="max-w-sm">
            <p className="font-mono text-[11px] font-semibold tracking-[0.2em] text-[#7DD3FC] uppercase">
              03 · ENGINEERED SEPARATION
            </p>
            <h2 className="font-display mt-2.5 text-3xl leading-tight font-bold text-[#F8FAFC] drop-shadow-[0_4px_24px_rgba(6,11,22,0.9)]">
              Verified safety at every stage.
            </h2>
            <p className="mt-3 text-sm leading-relaxed text-[#E2E8F0]/85 drop-shadow-[0_2px_12px_rgba(6,11,22,0.9)] sm:text-base">
              Licensed pharmacists review prescriptions before dispatch, backed by trusted batch
              tracking and transparent care.
            </p>
          </div>
        </section>

        {/* SCENE 04 — FORMATION (60–80%) */}
        <section
          id="scene-formation"
          className="mx-auto flex min-h-[85vh] max-w-7xl items-end px-5 py-16 sm:px-8 lg:items-center lg:px-12"
        >
          <div data-scene-copy className="max-w-sm">
            <p className="font-mono text-[11px] font-semibold tracking-[0.2em] text-[#7DD3FC] uppercase">
              04 · MEDISERVE CLINICAL STANDARD
            </p>
            <h2 className="font-display mt-2.5 text-3xl leading-tight font-bold text-[#F8FAFC] drop-shadow-[0_4px_24px_rgba(6,11,22,0.9)]">
              Built around your care.
            </h2>
            <p className="mt-3 text-sm leading-relaxed text-[#E2E8F0]/85 drop-shadow-[0_2px_12px_rgba(6,11,22,0.9)] sm:text-base">
              Seamless guidance from licensed pharmacists to verified doorstep delivery with private
              prescription care.
            </p>
          </div>
        </section>

        {/* SCENE 05 — HEALTHCARE REVEAL (80–100%) */}
        <section
          id="scene-reveal"
          className="mx-auto flex min-h-[100vh] max-w-7xl items-end px-5 py-16 sm:px-8 lg:items-center lg:px-12"
        >
          <div data-scene-copy className="pointer-events-auto max-w-md pb-4 lg:pb-0">
            <p className="font-mono text-[11px] font-semibold tracking-[0.2em] text-[#2563EB] uppercase">
              05 · HEALTHCARE REVEAL
            </p>
            <h2 className="font-display mt-2.5 text-4xl leading-[1.08] font-bold tracking-tight text-[#0F172A] sm:text-5xl">
              Better care. <span className="text-[#2563EB]">Closer to you.</span>
            </h2>
            <p className="mt-4 text-sm leading-relaxed text-slate-600 sm:text-base">
              Authentic medicines, clinical oversight, and verified pharmacy packs delivered cleanly
              to your doorstep.
            </p>

            <div className="mt-7 flex flex-wrap items-center gap-3">
              <Link
                href="/register"
                className="inline-flex h-12 items-center gap-2 rounded-full bg-[#2563EB] px-6 text-sm font-semibold text-white shadow-[0_10px_28px_rgba(37,99,235,0.3)] transition-colors hover:bg-[#1D4ED8]"
              >
                <span>Get Started</span>
                <ArrowRight className="h-4 w-4" />
              </Link>
              <Link
                href="/login"
                className="inline-flex h-12 items-center rounded-full border border-slate-300 bg-white/90 px-6 text-sm font-semibold text-[#0F172A] transition-colors hover:border-[#2563EB] hover:text-[#2563EB]"
              >
                Login
              </Link>
              <Link
                href="/shop"
                className="inline-flex h-10 items-center px-2 text-xs font-semibold text-[#2563EB] underline-offset-4 hover:underline"
              >
                Explore Demo Marketplace
              </Link>
            </div>
          </div>
        </section>
      </main>
    </div>
  );
}
