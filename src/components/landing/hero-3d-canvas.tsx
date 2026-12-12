"use client";

import * as React from "react";
import { Canvas } from "@react-three/fiber";
import { SapphireCapsuleRig, type SceneScrollState } from "@/components/landing/mediserve-3d-rig";
import { WebGLFallbackScene } from "@/components/landing/webgl-fallback";
import { detectWebGLSupport } from "@/lib/webgl";

class CanvasErrorBoundary extends React.Component<
  { children: React.ReactNode; fallback: React.ReactNode },
  { hasError: boolean }
> {
  constructor(props: { children: React.ReactNode; fallback: React.ReactNode }) {
    super(props);
    this.state = { hasError: false };
  }

  static getDerivedStateFromError(): { hasError: boolean } {
    return { hasError: true };
  }

  render() {
    if (this.state.hasError) {
      return this.props.fallback;
    }
    return this.props.children;
  }
}

export default function Hero3DCanvas({
  scrollRef,
  reducedMotion,
  forceFallback = false,
}: {
  scrollRef: React.RefObject<SceneScrollState>;
  reducedMotion: boolean;
  forceFallback?: boolean;
}) {
  const containerRef = React.useRef<HTMLDivElement>(null);
  const [webglReady] = React.useState<boolean>(() =>
    forceFallback ? false : detectWebGLSupport()
  );
  const [isMobile, setIsMobile] = React.useState(false);
  const [isVisible, setIsVisible] = React.useState(true);
  const [isTabActive, setIsTabActive] = React.useState(true);
  const [isDragging, setIsDragging] = React.useState(false);

  const dragStartRef = React.useRef<{ x: number; y: number; yaw: number; pitch: number } | null>(
    null
  );

  React.useEffect(() => {
    const checkMobile = () => setIsMobile(window.innerWidth < 768);
    checkMobile();
    window.addEventListener("resize", checkMobile);

    const handleVisibility = () => setIsTabActive(document.visibilityState === "visible");
    document.addEventListener("visibilitychange", handleVisibility);

    let observer: IntersectionObserver | null = null;
    if (containerRef.current && typeof IntersectionObserver !== "undefined") {
      observer = new IntersectionObserver(
        ([entry]) => {
          if (entry) setIsVisible(entry.isIntersecting);
        },
        { threshold: 0.05 }
      );
      observer.observe(containerRef.current);
    }

    return () => {
      window.removeEventListener("resize", checkMobile);
      document.removeEventListener("visibilitychange", handleVisibility);
      observer?.disconnect();
    };
  }, []);

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    setIsDragging(true);
    dragStartRef.current = {
      x: e.clientX,
      y: e.clientY,
      yaw: scrollRef.current?.dragYaw ?? 0,
      pitch: scrollRef.current?.dragPitch ?? 0,
    };
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!isDragging || !dragStartRef.current || !scrollRef.current) return;
    const dx = e.clientX - dragStartRef.current.x;
    const dy = e.clientY - dragStartRef.current.y;
    scrollRef.current.dragYaw = dragStartRef.current.yaw + dx * 0.008;
    scrollRef.current.dragPitch = dragStartRef.current.pitch + dy * 0.004;
    scrollRef.current.invalidate?.();
  };

  const handlePointerUp = () => {
    setIsDragging(false);
    dragStartRef.current = null;
  };

  if (!webglReady) {
    return (
      <div ref={containerRef} className="h-full w-full">
        <WebGLFallbackScene
          reason={forceFallback ? "Fallback Mode Active" : "WebGL Unavailable — Safe View"}
        />
      </div>
    );
  }

  const shouldRenderLoop = isVisible && isTabActive && !reducedMotion;

  return (
    <div
      ref={containerRef}
      data-testid="webgl-stage"
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
      onPointerLeave={handlePointerUp}
      style={{ touchAction: "pan-y" }}
      className={`h-full w-full select-none ${isDragging ? "cursor-grabbing" : "cursor-grab"}`}
    >
      <CanvasErrorBoundary fallback={<WebGLFallbackScene reason="WebGL Safe View" />}>
        <Canvas
          dpr={isMobile ? [1, 1.15] : [1, 1.25]}
          frameloop={shouldRenderLoop ? "always" : "demand"}
          camera={{ position: [-0.95, 0.34, 6.65], fov: 38, near: 0.1, far: 45 }}
          gl={{
            antialias: true,
            powerPreference: "high-performance",
            alpha: false,
            stencil: false,
          }}
          onCreated={(state) => {
            // Balanced crystal clarity tuned for low-power integrated GPUs and Ryzen 3 3250U
            state.gl.transmissionResolutionScale = isMobile ? 0.32 : 0.45;
            state.gl.toneMappingExposure = 1.08;
          }}
        >
          <SapphireCapsuleRig
            scrollRef={scrollRef}
            isMobile={isMobile}
            reducedMotion={reducedMotion}
          />
        </Canvas>
      </CanvasErrorBoundary>
    </div>
  );
}
