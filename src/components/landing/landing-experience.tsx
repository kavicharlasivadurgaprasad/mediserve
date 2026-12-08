"use client";

import * as React from "react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { useGSAP } from "@gsap/react";
import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import { motion } from "motion/react";
import { ArrowDown, ArrowRight } from "lucide-react";
import type { SceneScrollState } from "@/components/landing/mediserve-3d-rig";
import { WebGLFallbackScene } from "@/components/landing/webgl-fallback";

gsap.registerPlugin(useGSAP, ScrollTrigger);

const Hero3DCanvas = dynamic(() => import("@/components/landing/hero-3d-canvas"), {
  ssr: false,
  loading: () => <WebGLFallbackScene reason="Loading MediServe..." />,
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
  const isPearlStage = scrollPercent >= 80;

  return (
    <div
      ref={rootRef}
      className={`relative min-h-screen transition-colors duration-500 selection:bg-[#2563EB]/25 ${
        isPearlStage ? "bg-[#EEF4F8] text-[#0F172A]" : "bg-[#060B16] text-[#F8FAFC]"
      }`}
    >
      {/* Persistent Full-Viewport WebGL Stage */}
      <div className="fixed inset-0 z-0">
        <Hero3DCanvas
          scrollRef={scrollRef}
          reducedMotion={reducedMotion}
          forceFallback={forceFallback}
        />
        {/* Subtle edge-scrim on dark scenes; calm Sapphire-Cloud Pearl mist in Scene 05 */}
        <div
          aria-hidden="true"
          className={`pointer-events-none absolute inset-0 transition-opacity duration-500 ${
            isPearlStage
              ? "bg-[radial-gradient(ellipse_at_72%_48%,rgba(125,211,252,0.14),rgba(238,244,248,0.62)_52%,rgba(248,250,252,0.9)_100%)]"
              : "bg-gradient-to-t from-[#060B16]/72 via-transparent to-[#060B16]/25 lg:bg-gradient-to-r lg:from-[#060B16]/72 lg:via-[#060B16]/15 lg:to-transparent"
          }`}
        />
      </div>

      {/* Minimal Floating Top Navigation Bar */}
      <header
        className={`fixed top-0 right-0 left-0 z-30 backdrop-blur-md transition-colors duration-300 ${
          isPearlStage
            ? "border-b border-[#94A3B8]/25 bg-[#EEF4F8]/75 text-[#0F172A]"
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
                Healthcare at Your Doorstep
              </span>
            </div>
          </Link>

          <nav
            aria-label="Primary navigation"
            className={`hidden items-center gap-6 text-xs font-semibold md:flex ${
              isPearlStage ? "text-slate-600" : "text-[#E2E8F0]/80"
            }`}
          >
            <a href="#scene-emergence" className="transition-colors hover:text-[#7DD3FC]">
              Home
            </a>
            <a href="#scene-levitation" className="transition-colors hover:text-[#7DD3FC]">
              About Us
            </a>
            <a href="#scene-transformation" className="transition-colors hover:text-[#7DD3FC]">
              Services
            </a>
            <a href="#scene-formation" className="transition-colors hover:text-[#7DD3FC]">
              How It Works
            </a>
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
        {/* SCENE 01 — HOME (0–15%) */}
        <section
          id="scene-emergence"
          className="relative mx-auto flex min-h-[82vh] max-w-7xl flex-col justify-end px-5 pt-24 pb-10 sm:px-8 lg:justify-center lg:px-12"
        >
          <div className="pointer-events-auto max-w-md">
            <p
              data-s1-reveal
              className="font-mono text-[11px] font-semibold tracking-[0.2em] text-[#7DD3FC] uppercase"
            >
              MEDISERVE · HEALTHCARE AT YOUR DOORSTEP
            </p>
            <h1
              data-s1-reveal
              className="font-display mt-3 text-4xl leading-[1.04] font-bold tracking-tight text-[#F8FAFC] drop-shadow-[0_4px_24px_rgba(6,11,22,0.85)] sm:text-5xl lg:text-[3.6rem]"
            >
              Your health. <span className="text-[#7DD3FC]">Our priority.</span>
            </h1>
            <p
              data-s1-reveal
              className="mt-4 max-w-sm text-sm leading-relaxed text-[#E2E8F0]/90 drop-shadow-[0_2px_12px_rgba(6,11,22,0.85)] sm:text-base"
            >
              Access medicines and everyday healthcare essentials from the comfort of your home.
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
            aria-label="Scroll to learn how MediServe works"
            className="pointer-events-auto mt-8 inline-flex items-center gap-2.5 self-start text-xs font-semibold text-[#E2E8F0]/80 transition-colors hover:text-[#7DD3FC] lg:mt-14"
          >
            <span className="flex h-7 w-7 items-center justify-center rounded-full border border-[#7DD3FC]/35 bg-[#060B16]/50">
              <ArrowDown
                className={`h-3.5 w-3.5 text-[#7DD3FC] ${reducedMotion ? "" : "animate-bounce"}`}
              />
            </span>
            <span>Scroll to explore</span>
          </a>
        </section>

        {/* SCENE 02 — ABOUT US (15–35%) */}
        <section
          id="scene-levitation"
          className="mx-auto flex min-h-[92vh] max-w-7xl items-end px-5 py-16 sm:px-8 lg:items-center lg:px-12"
        >
          <div data-scene-copy className="max-w-sm">
            <p className="font-mono text-[11px] font-semibold tracking-[0.2em] text-[#7DD3FC] uppercase">
              ABOUT US
            </p>
            <h2 className="font-display mt-2.5 text-3xl leading-tight font-bold text-[#F8FAFC] drop-shadow-[0_4px_24px_rgba(6,11,22,0.9)]">
              Healthcare at your fingertips.
            </h2>
            <p className="mt-3 text-sm leading-relaxed text-[#E2E8F0]/85 drop-shadow-[0_2px_12px_rgba(6,11,22,0.9)] sm:text-base">
              Discover medicines and wellness products through a simple, convenient shopping
              experience.
            </p>
          </div>
        </section>

        {/* SCENE 03 — SERVICES (35–60%) */}
        <section
          id="scene-transformation"
          className="mx-auto flex min-h-[100vh] max-w-7xl items-end px-5 py-16 sm:px-8 lg:items-center lg:px-12"
        >
          <div data-scene-copy className="max-w-sm">
            <p className="font-mono text-[11px] font-semibold tracking-[0.2em] text-[#7DD3FC] uppercase">
              SERVICES
            </p>
            <h2 className="font-display mt-2.5 text-3xl leading-tight font-bold text-[#F8FAFC] drop-shadow-[0_4px_24px_rgba(6,11,22,0.9)]">
              Care with confidence.
            </h2>
            <p className="mt-3 text-sm leading-relaxed text-[#E2E8F0]/85 drop-shadow-[0_2px_12px_rgba(6,11,22,0.9)] sm:text-base">
              Upload prescriptions and request pharmacist verification for prescription-required
              medicines.
            </p>
          </div>
        </section>

        {/* SCENE 04 — HOW IT WORKS (60–80%) */}
        <section
          id="scene-formation"
          className="mx-auto flex min-h-[85vh] max-w-7xl items-end px-5 py-16 sm:px-8 lg:items-center lg:px-12"
        >
          <div data-scene-copy className="max-w-sm">
            <p className="font-mono text-[11px] font-semibold tracking-[0.2em] text-[#7DD3FC] uppercase">
              HOW IT WORKS
            </p>
            <h2 className="font-display mt-2.5 text-3xl leading-tight font-bold text-[#F8FAFC] drop-shadow-[0_4px_24px_rgba(6,11,22,0.9)]">
              Designed around your care.
            </h2>
            <p className="mt-3 text-sm leading-relaxed text-[#E2E8F0]/85 drop-shadow-[0_2px_12px_rgba(6,11,22,0.9)] sm:text-base">
              From prescription review to order tracking, experience a more connected healthcare
              journey.
            </p>
          </div>
        </section>

        {/* SCENE 05 — BETTER CARE DELIVERED (80–100%) */}
        <section
          id="scene-reveal"
          className="mx-auto flex min-h-[100vh] max-w-7xl items-end px-5 py-16 sm:px-8 lg:items-center lg:px-12"
        >
          <div data-scene-copy className="pointer-events-auto max-w-lg pb-4 lg:pb-0">
            <div className="inline-flex items-center gap-2.5 rounded-full border border-[#7DD3FC]/45 bg-[#DFF4FF]/80 px-3.5 py-1.5 backdrop-blur-md">
              <span className="flex h-5 w-5 items-center justify-center rounded-md bg-[#2563EB] text-white">
                <svg
                  viewBox="0 0 24 24"
                  className="h-3.5 w-3.5"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2.8"
                  strokeLinecap="round"
                  aria-hidden="true"
                >
                  <path d="M12 5v14M5 12h14" />
                </svg>
              </span>
              <span className="font-mono text-[11px] font-semibold tracking-[0.14em] text-[#2563EB] uppercase">
                MediServe · Healthcare at Your Doorstep
              </span>
            </div>

            <h2 className="font-display mt-4 text-3xl leading-[1.1] font-bold tracking-tight text-[#0F172A] sm:text-4xl lg:text-[2.75rem]">
              Better care. <span className="text-[#2563EB]">Delivered.</span>
            </h2>
            <p className="mt-4 max-w-md text-sm leading-relaxed text-slate-600 sm:text-base">
              Your journey towards convenient healthcare begins with MediServe.
            </p>

            <motion.div
              className="mt-7 flex flex-wrap items-center gap-3"
              initial={reducedMotion ? false : { opacity: 0.9, y: 8 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: false, amount: 0.4 }}
              transition={{ duration: 0.45, ease: "easeOut" }}
            >
              <motion.div
                whileHover={reducedMotion ? undefined : { scale: 1.03 }}
                whileTap={{ scale: 0.98 }}
              >
                <Link
                  href="/register"
                  className="inline-flex h-12 items-center gap-2 rounded-full bg-[#2563EB] px-6 text-sm font-semibold text-white shadow-[0_12px_28px_rgba(37,99,235,0.32)] transition-colors hover:bg-[#1D4ED8]"
                >
                  <span>Get Started</span>
                  <ArrowRight className="h-4 w-4" />
                </Link>
              </motion.div>
              <motion.div
                whileHover={reducedMotion ? undefined : { scale: 1.03 }}
                whileTap={{ scale: 0.98 }}
              >
                <Link
                  href="/login"
                  className="inline-flex h-12 items-center rounded-full border border-[#94A3B8]/50 bg-[#F8FAFC]/90 px-6 text-sm font-semibold text-[#0F172A] shadow-sm transition-colors hover:border-[#2563EB] hover:text-[#2563EB]"
                >
                  Login
                </Link>
              </motion.div>
              <Link
                href="/shop"
                className="inline-flex h-10 items-center px-2 text-xs font-semibold text-[#2563EB] underline-offset-4 hover:underline"
              >
                Preview Demo Store
              </Link>
            </motion.div>
            <p className="mt-3 text-[11px] text-slate-500">
              Demo preview uses sample medicine data; pharmacist review and authentication connect
              in backend milestones.
            </p>
          </div>
        </section>
      </main>
    </div>
  );
}
