"use client";

import * as React from "react";
import { useFrame, useThree } from "@react-three/fiber";
import * as THREE from "three";
import { evaluateCameraKeyframes, smoothstep01 } from "@/components/landing/story-config";
import {
  createAtmosphericSapphireGlowTexture,
  createBrushedTitaniumBumpMap,
  createBrushedTitaniumRoughnessMap,
  createClinicalFloorGridTexture,
  createCrystalParticleGlowTexture,
  createSapphireStudioEnvironment,
  createSoftContactShadowTexture,
  createTitaniumBrandTexture,
} from "@/lib/webgl";

export interface SceneScrollState {
  progress: number;
  dragYaw: number;
  dragPitch: number;
  invalidate?: () => void;
}

interface ParticleSeed {
  homePos: THREE.Vector3;
  streamPos: THREE.Vector3;
  crossPos: THREE.Vector3;
  gatewayPos: THREE.Vector3;
  phase: number;
  scale: number;
  driftAmp: number;
  colorHex: string;
}

interface MoleculeClusterSpec {
  center: THREE.Vector3;
  streamCenter: THREE.Vector3;
  rotAxis: THREE.Vector3;
  tilt: THREE.Euler;
  radius: number;
  nodeCount: number;
  speed: number;
  phase: number;
}

/**
 * Brushed Titanium lower pharmaceutical shell with refined G1 dome curvature,
 * precision stepped telescoping inner neck, and machined inner chamber cavity.
 */
function createTitaniumHalfGeometry(radialSegments: number): THREE.LatheGeometry {
  const points: THREE.Vector2[] = [];
  const domeSteps = 32;
  const r = 0.72;
  const wall = 0.056;

  // Smooth rounded pharmaceutical lower dome up to cylindrical sleeve
  for (let i = 0; i <= domeSteps; i++) {
    const theta = (i / domeSteps) * (Math.PI / 2);
    points.push(new THREE.Vector2(Math.sin(theta) * r, -0.66 - Math.cos(theta) * r));
  }
  // Cylindrical brushed barrel with precision chamfer shoulder & recessed seam seat
  points.push(new THREE.Vector2(r, -0.052));
  points.push(new THREE.Vector2(r * 0.985, -0.02));
  points.push(new THREE.Vector2(r * 0.955, -0.008));
  // Precision telescoping inner sleeve lip visible when halves separate in Scene 03
  points.push(new THREE.Vector2(r - 0.036, 0.025));
  points.push(new THREE.Vector2(r - 0.044, 0.068));
  points.push(new THREE.Vector2(r - wall, 0.068));
  // Machined inner chamber step & hemispherical inner cavity
  points.push(new THREE.Vector2(r - wall, -0.22));
  points.push(new THREE.Vector2(r - wall - 0.03, -0.25));
  points.push(new THREE.Vector2(r - wall - 0.03, -0.62));
  for (let i = domeSteps; i >= 0; i--) {
    const theta = (i / domeSteps) * (Math.PI / 2);
    const ir = r - wall - 0.03;
    points.push(new THREE.Vector2(Math.sin(theta) * ir, -0.62 - Math.cos(theta) * ir));
  }

  const geo = new THREE.LatheGeometry(points, radialSegments);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Transparent Sapphire Crystal upper shell with refined pharmaceutical dome curvature,
 * clean beveled lip overhang, and balanced optical thickness for sharp internal refraction.
 */
function createCrystalHalfGeometry(radialSegments: number): THREE.LatheGeometry {
  const points: THREE.Vector2[] = [];
  const domeSteps = 32;
  const r = 0.726;
  const wall = 0.044;

  for (let i = 0; i <= domeSteps; i++) {
    const theta = (i / domeSteps) * (Math.PI / 2);
    points.push(new THREE.Vector2(Math.sin(theta) * r, 0.66 + Math.cos(theta) * r));
  }
  points.push(new THREE.Vector2(r, 0.045));
  points.push(new THREE.Vector2(r * 0.992, 0.008));
  points.push(new THREE.Vector2(r * 0.972, -0.006));
  points.push(new THREE.Vector2(r - wall, 0.014));
  points.push(new THREE.Vector2(r - wall, 0.65));
  for (let i = domeSteps; i >= 0; i--) {
    const theta = (i / domeSteps) * (Math.PI / 2);
    points.push(
      new THREE.Vector2(Math.sin(theta) * (r - wall), 0.65 + Math.cos(theta) * (r - wall))
    );
  }

  const geo = new THREE.LatheGeometry(points, radialSegments);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Builds layered multi-stage pharmaceutical granule targets (Pearl-white sustained-release beads,
 * sapphire crystal microgranules, and luminous cyan starlight points) across Scenes 1–5.
 */
function buildMolecularCapsuleParticles(
  pearlCount: number,
  sapphireCount: number,
  glowCount: number
): {
  pearls: ParticleSeed[];
  sapphires: ParticleSeed[];
  glowPositions: Float32Array;
  glowColors: Float32Array;
  glowTargets: { home: number[]; stream: number[]; cross: number[]; gateway: number[] };
} {
  const makeLayer = (
    count: number,
    palette: string[],
    seedOffset: number,
    scaleMin: number,
    scaleSpan: number,
    radMin: number,
    radMaxSpan: number
  ): ParticleSeed[] => {
    const out: ParticleSeed[] = [];
    for (let i = 0; i < count; i++) {
      const idx = i + seedOffset;
      const t = i / Math.max(1, count - 1);
      const phi = idx * 2.39996;
      const rad = radMin + (((idx * 47) % 100) / 100) * radMaxSpan;

      // Suspended neatly within transparent upper crystal chamber (0.14..1.16)
      const domeShrink = Math.sqrt(Math.max(0.18, 1 - Math.pow(Math.max(0, (t - 0.56) / 0.44), 2)));
      const homePos = new THREE.Vector3(
        Math.cos(phi) * rad * domeShrink,
        0.14 + t * 0.98,
        Math.sin(phi) * rad * domeShrink
      );

      // Coordinated organic flow stream during Scene 03 capsule separation
      const wave = (t - 0.5) * 2.22;
      const streamRad = 0.16 + Math.sin(t * Math.PI) * 0.54 + (idx % 4) * 0.08;
      const streamPos = new THREE.Vector3(
        Math.cos(phi * 1.25) * streamRad * 0.72,
        wave,
        Math.sin(phi * 1.25) * streamRad * 0.72
      );

      // Crisp 3D Healthcare Cross (+) + delicate trailing right droplets (Scene 04)
      let crossPos: THREE.Vector3;
      const crossCount = Math.floor(count * 0.86);
      if (i < crossCount) {
        const halfArm = Math.floor(crossCount / 2);
        const isVertical = i < halfArm;
        const local = isVertical ? i : i - halfArm;
        const lanes = 3;
        const lane = (local % lanes) - (lanes - 1) / 2;
        const step = Math.floor(local / lanes);
        const stepsPerLane = Math.max(2, Math.floor(halfArm / lanes));
        const along = (step / Math.max(1, stepsPerLane - 1) - 0.5) * 1.62;
        const perp = lane * 0.145;
        const zJit = (((idx * 11) % 7) - 3) * 0.036;
        crossPos = isVertical
          ? new THREE.Vector3(perp, along, zJit)
          : new THREE.Vector3(along, perp, zJit);
      } else {
        const driftIdx = i - crossCount;
        crossPos = new THREE.Vector3(
          1.15 + ((driftIdx * 37) % 100) / 55,
          -0.55 + ((driftIdx * 53) % 100) / 65,
          -0.4 + ((driftIdx * 19) % 100) / 110
        );
      }

      // Dual Concentric 3D Sapphire Gateway Rings (Scene 05)
      let gatewayPos: THREE.Vector3;
      const outerLimit = Math.floor(count * 0.65);
      const innerLimit = Math.floor(count * 0.9);
      if (i < outerLimit) {
        const ang = (i / Math.max(1, outerLimit)) * Math.PI * 2;
        const r = 1.44 + (((idx * 19) % 10) - 5) * 0.012;
        gatewayPos = new THREE.Vector3(
          Math.cos(ang) * r,
          Math.sin(ang) * r,
          Math.sin(ang * 2) * 0.08
        );
      } else if (i < innerLimit) {
        const j = i - outerLimit;
        const ang = (j / Math.max(1, innerLimit - outerLimit)) * Math.PI * 2;
        const r = 1.04 + (((idx * 13) % 8) - 4) * 0.01;
        gatewayPos = new THREE.Vector3(
          Math.cos(ang) * r,
          Math.sin(ang) * r,
          -0.06 + Math.cos(ang * 3) * 0.05
        );
      } else {
        const k = i - innerLimit;
        const ang = (k / Math.max(1, count - innerLimit)) * Math.PI * 2 + 0.4;
        const r = 1.78 + (k % 3) * 0.14;
        gatewayPos = new THREE.Vector3(Math.cos(ang) * r, Math.sin(ang) * r, -0.35);
      }

      out.push({
        homePos,
        streamPos,
        crossPos,
        gatewayPos,
        phase: idx * 0.47,
        scale: scaleMin + (((idx * 23) % 100) / 100) * scaleSpan,
        driftAmp: 0.012 + ((idx * 17) % 10) * 0.0014,
        colorHex: palette[idx % palette.length]!,
      });
    }
    return out;
  };

  const pearls = makeLayer(
    pearlCount,
    ["#F8FAFC", "#EFF6FF", "#E0F2FE", "#F1F5F9"],
    3,
    0.024,
    0.02,
    0.08,
    0.34
  );

  const sapphires = makeLayer(
    sapphireCount,
    ["#2563EB", "#38BDF8", "#60A5FA", "#7DD3FC"],
    101,
    0.02,
    0.022,
    0.1,
    0.35
  );

  // Subtle cyan luminous micro-dust layer (refined crispness inside dome, radiant Healthcare Cross in Scene 04)
  const glowPalette = ["#7DD3FC", "#38BDF8", "#E0F2FE", "#60A5FA", "#F8FAFC"];
  const glowPositions = new Float32Array(glowCount * 3);
  const glowColors = new Float32Array(glowCount * 3);
  const homeArr: number[] = [];
  const streamArr: number[] = [];
  const crossArr: number[] = [];
  const gatewayArr: number[] = [];
  const col = new THREE.Color();

  for (let i = 0; i < glowCount; i++) {
    const t = i / Math.max(1, glowCount - 1);
    const phi = i * 2.39996;
    const rad = 0.06 + ((i * 29) % 100) / 300;
    const domeShrink = Math.sqrt(Math.max(0.2, 1 - Math.pow(Math.max(0, (t - 0.56) / 0.44), 2)));

    // Inside upper sapphire crystal chamber
    homeArr.push(
      Math.cos(phi) * rad * domeShrink,
      0.1 + t * 1.02,
      Math.sin(phi) * rad * domeShrink
    );

    // Stream between split halves
    const wave = (t - 0.5) * 2.5;
    const sRad = 0.14 + Math.sin(t * Math.PI) * 0.62;
    streamArr.push(Math.cos(phi) * sRad * 0.78, wave, Math.sin(phi) * sRad * 0.78);

    // Tight high-density Healthcare Cross (+)
    const crossLimit = Math.floor(glowCount * 0.82);
    if (i < crossLimit) {
      const vertical = i % 2 === 0;
      const barPos = (((i * 73) % 1000) / 1000 - 0.5) * 1.78;
      const barWidth = (((i * 31) % 1000) / 1000 - 0.5) * 0.54;
      const z = (((i * 17) % 100) / 100 - 0.5) * 0.16;
      if (vertical) {
        crossArr.push(barWidth, barPos, z);
      } else {
        crossArr.push(barPos, barWidth, z);
      }
    } else {
      const k = i - crossLimit;
      crossArr.push(
        0.95 + ((k * 43) % 100) / 36,
        -0.8 + ((k * 61) % 100) / 52,
        -0.3 + ((k * 23) % 100) / 90
      );
    }

    // Concentric Sapphire Gateway rings (Scene 05)
    const gOuter = Math.floor(glowCount * 0.65);
    const gInner = Math.floor(glowCount * 0.9);
    if (i < gOuter) {
      const ang = (i / Math.max(1, gOuter)) * Math.PI * 2;
      const jitter = (((i * 23) % 20) - 10) * 0.008;
      gatewayArr.push(
        Math.cos(ang) * (1.44 + jitter),
        Math.sin(ang) * (1.44 + jitter),
        Math.sin(ang * 2) * 0.09
      );
    } else if (i < gInner) {
      const j = i - gOuter;
      const ang = (j / Math.max(1, gInner - gOuter)) * Math.PI * 2;
      const jitter = (((i * 19) % 16) - 8) * 0.007;
      gatewayArr.push(
        Math.cos(ang) * (1.04 + jitter),
        Math.sin(ang) * (1.04 + jitter),
        -0.05 + Math.cos(ang * 2) * 0.06
      );
    } else {
      const k = i - gInner;
      const ang = (k / Math.max(1, glowCount - gInner)) * Math.PI * 2 + 0.25;
      const r = 1.75 + (k % 4) * 0.16;
      gatewayArr.push(Math.cos(ang) * r, Math.sin(ang) * r, -0.45);
    }

    col.set(glowPalette[i % glowPalette.length]!);
    glowColors[i * 3] = col.r;
    glowColors[i * 3 + 1] = col.g;
    glowColors[i * 3 + 2] = col.b;
    glowPositions[i * 3] = homeArr[i * 3]!;
    glowPositions[i * 3 + 1] = homeArr[i * 3 + 1]!;
    glowPositions[i * 3 + 2] = homeArr[i * 3 + 2]!;
  }

  return {
    pearls,
    sapphires,
    glowPositions,
    glowColors,
    glowTargets: { home: homeArr, stream: streamArr, cross: crossArr, gateway: gatewayArr },
  };
}

/**
 * Generates compact 3D pharmaceutical molecular ring/chain specs suspended inside the crystal chamber.
 */
function buildMoleculeClusters(): MoleculeClusterSpec[] {
  return [
    {
      center: new THREE.Vector3(-0.18, 0.36, 0.13),
      streamCenter: new THREE.Vector3(-0.34, -0.24, 0.22),
      rotAxis: new THREE.Vector3(0.4, 0.9, 0.2).normalize(),
      tilt: new THREE.Euler(0.45, 0.2, 0.3),
      radius: 0.145,
      nodeCount: 6, // Hexagonal aromatic pharmaceutical ring
      speed: 0.38,
      phase: 0.0,
    },
    {
      center: new THREE.Vector3(0.19, 0.66, -0.08),
      streamCenter: new THREE.Vector3(0.32, 0.28, -0.14),
      rotAxis: new THREE.Vector3(-0.3, 0.8, 0.5).normalize(),
      tilt: new THREE.Euler(-0.55, 0.4, -0.25),
      radius: 0.135,
      nodeCount: 6,
      speed: -0.32,
      phase: 1.7,
    },
    {
      center: new THREE.Vector3(-0.04, 0.94, 0.05),
      streamCenter: new THREE.Vector3(-0.06, 0.62, 0.18),
      rotAxis: new THREE.Vector3(0.6, 0.5, -0.6).normalize(),
      tilt: new THREE.Euler(0.28, -0.6, 0.42),
      radius: 0.11,
      nodeCount: 4, // Compact diamond active functional cluster
      speed: 0.44,
      phase: 3.1,
    },
  ];
}

export function SapphireCapsuleRig({
  scrollRef,
  isMobile,
  reducedMotion,
}: {
  scrollRef: React.RefObject<SceneScrollState>;
  isMobile: boolean;
  reducedMotion: boolean;
}) {
  const { gl, invalidate } = useThree();

  React.useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.invalidate = invalidate;
    }
  }, [invalidate, scrollRef]);

  const capsuleGroupRef = React.useRef<THREE.Group>(null);
  const titaniumHalfRef = React.useRef<THREE.Group>(null);
  const crystalHalfRef = React.useRef<THREE.Group>(null);
  const collarGlowMatRef = React.useRef<THREE.MeshStandardMaterial>(null);
  const platformRef = React.useRef<THREE.Group>(null);
  const floorGridRef = React.useRef<THREE.Mesh>(null);
  const heroGlowRef = React.useRef<THREE.Mesh>(null);
  const gatewayGroupRef = React.useRef<THREE.Group>(null);
  const gatewayOuterMatRef = React.useRef<THREE.MeshPhysicalMaterial>(null);
  const gatewayInnerMatRef = React.useRef<THREE.MeshPhysicalMaterial>(null);
  const gatewayAuraRef = React.useRef<THREE.Mesh>(null);

  const particlesGroupRef = React.useRef<THREE.Group>(null);
  const pearlGranulesRef = React.useRef<THREE.InstancedMesh>(null);
  const sapphireGranulesRef = React.useRef<THREE.InstancedMesh>(null);
  const moleculeAtomsRef = React.useRef<THREE.InstancedMesh>(null);
  const moleculeBondsRef = React.useRef<THREE.InstancedMesh>(null);
  const glowPointsRef = React.useRef<THREE.Points>(null);

  const innerCoreLightRef = React.useRef<THREE.PointLight>(null);
  const sweepLightRef = React.useRef<THREE.PointLight>(null);
  const spotLightRef = React.useRef<THREE.SpotLight>(null);
  const rimWhiteLightRef = React.useRef<THREE.DirectionalLight>(null);
  const ambientLightRef = React.useRef<THREE.AmbientLight>(null);
  const hemiLightRef = React.useRef<THREE.HemisphereLight>(null);

  const sceneBgRef = React.useRef<THREE.Color>(null);
  const fogRef = React.useRef<THREE.Fog>(null);
  const bgColorRef = React.useRef<THREE.Color>(new THREE.Color("#060B16"));
  const dampedProgressRef = React.useRef<number>(0);

  const radialSegments = isMobile ? 36 : 56;
  const pearlCount = isMobile ? 24 : 46;
  const sapphireCount = isMobile ? 28 : 54;
  const glowCount = isMobile ? 96 : 196;

  const envRT = React.useMemo(() => createSapphireStudioEnvironment(gl), [gl]);

  const {
    titaniumGeo,
    crystalGeo,
    brushedMap,
    brushedBumpMap,
    brandTexture,
    shadowTexture,
    glowTexture,
    gridTexture,
    sapphireAuraTexture,
  } = React.useMemo(() => {
    return {
      titaniumGeo: createTitaniumHalfGeometry(radialSegments),
      crystalGeo: createCrystalHalfGeometry(radialSegments),
      brushedMap: createBrushedTitaniumRoughnessMap(),
      brushedBumpMap: createBrushedTitaniumBumpMap(),
      brandTexture: createTitaniumBrandTexture(),
      shadowTexture: createSoftContactShadowTexture(),
      glowTexture: createCrystalParticleGlowTexture(),
      gridTexture: createClinicalFloorGridTexture(),
      sapphireAuraTexture: createAtmosphericSapphireGlowTexture(),
    };
  }, [radialSegments]);

  React.useEffect(() => {
    return () => {
      envRT.dispose();
      titaniumGeo.dispose();
      crystalGeo.dispose();
      brushedMap.dispose();
      brushedBumpMap.dispose();
      brandTexture.dispose();
      shadowTexture.dispose();
      glowTexture.dispose();
      gridTexture.dispose();
      sapphireAuraTexture.dispose();
    };
  }, [
    envRT,
    titaniumGeo,
    crystalGeo,
    brushedMap,
    brushedBumpMap,
    brandTexture,
    shadowTexture,
    glowTexture,
    gridTexture,
    sapphireAuraTexture,
  ]);

  const particleData = React.useMemo(
    () => buildMolecularCapsuleParticles(pearlCount, sapphireCount, glowCount),
    [pearlCount, sapphireCount, glowCount]
  );

  const moleculeClusters = React.useMemo(() => buildMoleculeClusters(), []);
  const totalMoleculeNodes = React.useMemo(
    () => moleculeClusters.reduce((s, c) => s + c.nodeCount, 0),
    [moleculeClusters]
  );

  React.useEffect(() => {
    const c = new THREE.Color();
    const pearlMesh = pearlGranulesRef.current;
    if (pearlMesh) {
      particleData.pearls.forEach((f, idx) => {
        c.set(f.colorHex);
        pearlMesh.setColorAt(idx, c);
      });
      if (pearlMesh.instanceColor) pearlMesh.instanceColor.needsUpdate = true;
    }

    const sapMesh = sapphireGranulesRef.current;
    if (sapMesh) {
      particleData.sapphires.forEach((f, idx) => {
        c.set(f.colorHex);
        sapMesh.setColorAt(idx, c);
      });
      if (sapMesh.instanceColor) sapMesh.instanceColor.needsUpdate = true;
    }

    const atomMesh = moleculeAtomsRef.current;
    if (atomMesh) {
      for (let i = 0; i < totalMoleculeNodes; i++) {
        c.set(i % 2 === 0 ? "#F8FAFC" : "#38BDF8");
        atomMesh.setColorAt(i, c);
      }
      if (atomMesh.instanceColor) atomMesh.instanceColor.needsUpdate = true;
    }
  }, [particleData, totalMoleculeNodes]);

  // Pre-allocated scratch math objects so useFrame causes zero GC pauses
  const dummyRef = React.useRef<THREE.Object3D | null>(null);
  const vecRef = React.useRef<THREE.Vector3 | null>(null);
  const vecARef = React.useRef<THREE.Vector3 | null>(null);
  const vecBRef = React.useRef<THREE.Vector3 | null>(null);
  const dirRef = React.useRef<THREE.Vector3 | null>(null);
  const upRef = React.useRef<THREE.Vector3 | null>(null);
  const quatRef = React.useRef<THREE.Quaternion | null>(null);
  const eulerRef = React.useRef<THREE.Euler | null>(null);
  const centerVecRef = React.useRef<THREE.Vector3 | null>(null);

  const darkCol = React.useMemo(() => new THREE.Color("#060B16"), []);
  const navyCol = React.useMemo(() => new THREE.Color("#0E1D36"), []);
  const sapphireMistCol = React.useMemo(() => new THREE.Color("#D6E9F8"), []);

  useFrame((state, delta) => {
    const targetP = THREE.MathUtils.clamp(scrollRef.current?.progress ?? 0, 0, 1);
    const dragYaw = scrollRef.current?.dragYaw ?? 0;
    const dragPitch = scrollRef.current?.dragPitch ?? 0;
    const elapsed = reducedMotion ? 0 : state.clock.elapsedTime;

    // Smooth central scroll progress damping (reversible forward & backward without jumps)
    const stepDamp = reducedMotion ? 1 : 1 - Math.exp(-14 * Math.min(delta, 0.12));
    dampedProgressRef.current = THREE.MathUtils.lerp(dampedProgressRef.current, targetP, stepDamp);
    const p = dampedProgressRef.current;

    // -------------------------------------------------------------------------
    // 1. Environment Color & Studio Lighting Progression
    // (0.00-0.78 dark sapphire preserved; 0.78-1.00 smooth transition to Ice-Sapphire Mist)
    // -------------------------------------------------------------------------
    const gatewayBgT = smoothstep01(p, 0.78, 0.96);
    if (p < 0.78) {
      const midNavy = smoothstep01(p, 0.15, 0.65);
      bgColorRef.current.lerpColors(darkCol, navyCol, midNavy * 0.75);
    } else {
      bgColorRef.current.lerpColors(navyCol, sapphireMistCol, gatewayBgT);
    }
    if (sceneBgRef.current) sceneBgRef.current.copy(bgColorRef.current);
    if (fogRef.current) fogRef.current.color.copy(bgColorRef.current);

    const scene1T = 1 - smoothstep01(p, 0.05, 0.18);
    const splitPeakT = Math.sin(smoothstep01(p, 0.32, 0.62) * Math.PI);

    if (ambientLightRef.current) {
      ambientLightRef.current.intensity = THREE.MathUtils.lerp(
        0.5 + scene1T * 0.14,
        0.95,
        gatewayBgT
      );
    }
    if (hemiLightRef.current) {
      hemiLightRef.current.intensity = THREE.MathUtils.lerp(
        0.78 + scene1T * 0.22,
        1.08,
        gatewayBgT
      );
    }

    // Restrained atmospheric sapphire halo behind Scene 01 capsule
    if (heroGlowRef.current) {
      const glowVis = 1 - smoothstep01(p, 0.08, 0.22);
      heroGlowRef.current.visible = glowVis > 0.01;
      const mat = heroGlowRef.current.material as THREE.MeshBasicMaterial;
      mat.opacity = 0.85 * glowVis;
    }

    // Scene 01 & Scene 02 Cinematic Light Sweep across Brushed Titanium & Sapphire Crystal
    if (sweepLightRef.current) {
      const sweepT = smoothstep01(p, 0.0, 0.16);
      const idleSweep = reducedMotion ? 0 : Math.sin(elapsed * 0.45) * 0.35 * (1 - splitPeakT);
      sweepLightRef.current.position.x = THREE.MathUtils.lerp(-2.9, 3.2, sweepT) + idleSweep;
      sweepLightRef.current.position.y = THREE.MathUtils.lerp(-0.55, 1.75, sweepT);
      sweepLightRef.current.intensity =
        p < 0.22
          ? 3.1 + Math.sin(sweepT * Math.PI) * 3.1
          : THREE.MathUtils.lerp(2.6, 1.25, gatewayBgT);
    }
    if (spotLightRef.current) {
      spotLightRef.current.intensity = THREE.MathUtils.lerp(
        3.45 + scene1T * 0.65,
        2.55,
        gatewayBgT
      );
    }
    if (rimWhiteLightRef.current) {
      rimWhiteLightRef.current.intensity = THREE.MathUtils.lerp(1.45, 0.9, gatewayBgT);
    }

    // -------------------------------------------------------------------------
    // 2. Explicit 5-Scene Camera Keyframes + Subtly Tapered Pointer Parallax
    // -------------------------------------------------------------------------
    const keyframePose = evaluateCameraKeyframes(p, isMobile);
    const parallaxScale =
      (reducedMotion ? 0 : 1) * (1 - smoothstep01(p, 0.4, 0.9)) * (p < 0.05 ? 0.25 : 1);
    const parallaxX = state.pointer.x * 0.18 * parallaxScale;
    const parallaxY = state.pointer.y * 0.1 * parallaxScale;

    state.camera.position.set(
      keyframePose.position[0] + parallaxX,
      keyframePose.position[1] + parallaxY,
      keyframePose.position[2]
    );
    state.camera.lookAt(keyframePose.target[0], keyframePose.target[1], keyframePose.target[2]);
    if (
      state.camera instanceof THREE.PerspectiveCamera &&
      Math.abs(state.camera.fov - keyframePose.fov) > 0.05
    ) {
      state.camera.fov = keyframePose.fov;
      state.camera.updateProjectionMatrix();
    }

    // -------------------------------------------------------------------------
    // 3. Capsule Pose, Levitation (0.15-0.35), Exploded Separation (0.35-0.60), Exit (0.60-0.80)
    // -------------------------------------------------------------------------
    const capsule = capsuleGroupRef.current;
    const emergenceTilt = smoothstep01(p, 0.0, 0.15);
    const levitateT = smoothstep01(p, 0.15, 0.32);
    const transformT = smoothstep01(p, 0.32, 0.52);
    const exitT = smoothstep01(p, 0.58, 0.69);
    const dragFade = 1 - smoothstep01(p, 0.18, 0.42);

    const tiltScene1 = THREE.MathUtils.lerp(-0.58, -0.32, emergenceTilt);
    const tiltScene2 = THREE.MathUtils.lerp(tiltScene1, -0.26, levitateT);
    const tiltScene3 = THREE.MathUtils.lerp(tiltScene2, -0.98, transformT);

    // Subtle organic levitation hover when active without breaking scroll continuity
    const gentleHover =
      reducedMotion || exitT > 0.5 ? 0 : Math.sin(elapsed * 1.15) * 0.032 * (1 - exitT);

    const baseHeight = isMobile ? 0.28 : 0.12;
    const capPosY =
      THREE.MathUtils.lerp(-0.18, baseHeight + 0.28, levitateT) + gentleHover - exitT * 0.25;

    if (capsule) {
      capsule.visible = exitT < 0.99;
      capsule.position.y = capPosY;
      capsule.rotation.z = tiltScene3;
      capsule.rotation.y =
        THREE.MathUtils.lerp(0.18, 0.52, levitateT) * (1 - transformT) +
        dragYaw * dragFade +
        (reducedMotion ? 0 : Math.sin(elapsed * 0.38) * 0.06 * (1 - transformT));
      capsule.rotation.x =
        THREE.MathUtils.clamp(dragPitch * dragFade, -0.4, 0.4) + transformT * 0.12;
      const capScale = 1 - smoothstep01(p, 0.6, 0.72) * 0.35;
      capsule.scale.setScalar(Math.max(0.01, capScale));
    }

    // Independent Halves Longitudinal Separation + Machined Titanium Joining Collar Seated Cleanly on Lower Shell
    const splitDist = smoothstep01(p, 0.32, 0.56) * 1.55 + exitT * 3.8;
    if (crystalHalfRef.current) {
      crystalHalfRef.current.position.y = splitDist;
    }
    if (titaniumHalfRef.current) {
      titaniumHalfRef.current.position.y = -splitDist;
    }
    if (collarGlowMatRef.current) {
      const collarHighlight = 0.78 + emergenceTilt * 0.35 + splitPeakT * 0.65;
      const collarFade = 1 - smoothstep01(p, 0.54, 0.68);
      collarGlowMatRef.current.opacity = collarFade;
      collarGlowMatRef.current.emissiveIntensity = collarHighlight * collarFade;
    }

    // -------------------------------------------------------------------------
    // 4. Circular Display Platform (Scene 02: 0.15-0.35) & Clinical Floor Grid (Scene 04: 0.60-0.80)
    // -------------------------------------------------------------------------
    if (platformRef.current) {
      const platAppear = smoothstep01(p, 0.1, 0.24);
      const platHide = smoothstep01(p, 0.34, 0.48);
      const platVis = platAppear * (1 - platHide);
      platformRef.current.visible = platVis > 0.02;
      platformRef.current.position.y =
        THREE.MathUtils.lerp(-2.4, -1.28, platAppear) - platHide * 1.6;
      platformRef.current.scale.setScalar(0.8 + platVis * 0.2);
    }

    if (floorGridRef.current) {
      const gridIn = smoothstep01(p, 0.58, 0.7);
      const gridOut = smoothstep01(p, 0.78, 0.88);
      const gridOpacity = gridIn * (1 - gridOut);
      floorGridRef.current.visible = gridOpacity > 0.01;
      const mat = floorGridRef.current.material as THREE.MeshBasicMaterial;
      mat.opacity = gridOpacity * 0.75;
    }

    // -------------------------------------------------------------------------
    // 5. Internal Soft Illumination, Microgranules & 3D Molecular Structures
    // -------------------------------------------------------------------------
    const streamT = smoothstep01(p, 0.36, 0.56);
    const crossT = smoothstep01(p, 0.58, 0.72);
    const gatewayT = smoothstep01(p, 0.78, 0.94);
    const arcSwirl = Math.sin(gatewayT * Math.PI) * 0.65;

    if (particlesGroupRef.current) {
      const crossAlign = smoothstep01(p, 0.56, 0.7);
      particlesGroupRef.current.position.y = THREE.MathUtils.lerp(capPosY, 0.18, crossAlign);
      particlesGroupRef.current.rotation.z = THREE.MathUtils.lerp(tiltScene3, 0, crossAlign);
      particlesGroupRef.current.rotation.y = THREE.MathUtils.lerp(
        dragYaw * dragFade * 0.4,
        0,
        crossAlign
      );
    }

    // Soft internal illumination emerges cleanly inside Scene 01 & peaks during Scene 03 reveal
    if (innerCoreLightRef.current) {
      const emergeLight = smoothstep01(p, 0.0, 0.14);
      const coreFadeOut = 1 - smoothstep01(p, 0.58, 0.74);
      innerCoreLightRef.current.intensity =
        (0.55 + emergeLight * 0.85 + splitPeakT * 0.95) * coreFadeOut;
    }

    // Allocate scratch math once
    if (!dummyRef.current) dummyRef.current = new THREE.Object3D();
    if (!vecRef.current) vecRef.current = new THREE.Vector3();
    if (!vecARef.current) vecARef.current = new THREE.Vector3();
    if (!vecBRef.current) vecBRef.current = new THREE.Vector3();
    if (!dirRef.current) dirRef.current = new THREE.Vector3();
    if (!upRef.current) upRef.current = new THREE.Vector3(0, 1, 0);
    if (!quatRef.current) quatRef.current = new THREE.Quaternion();
    if (!eulerRef.current) eulerRef.current = new THREE.Euler();
    if (!centerVecRef.current) centerVecRef.current = new THREE.Vector3();

    const dummy = dummyRef.current;
    const vec = vecRef.current;
    const microDriftFade = (1 - crossT) * (reducedMotion ? 0 : 1);

    const updateGranuleLayer = (mesh: THREE.InstancedMesh | null, list: ParticleSeed[]) => {
      if (!mesh) return;
      for (let i = 0; i < list.length; i++) {
        const s = list[i]!;
        if (gatewayT > 0.001) {
          vec.lerpVectors(s.crossPos, s.gatewayPos, gatewayT);
          const cA = Math.cos(arcSwirl);
          const sA = Math.sin(arcSwirl);
          const rx = vec.x * cA - vec.y * sA;
          const ry = vec.x * sA + vec.y * cA;
          vec.x = rx;
          vec.y = ry;
        } else if (crossT > 0.001) {
          vec.lerpVectors(s.streamPos, s.crossPos, crossT);
        } else {
          vec.lerpVectors(s.homePos, s.streamPos, streamT);
          if (microDriftFade > 0.01) {
            vec.x += Math.sin(elapsed * 0.95 + s.phase) * s.driftAmp * microDriftFade;
            vec.y += Math.cos(elapsed * 0.82 + s.phase * 1.2) * s.driftAmp * microDriftFade;
            vec.z += Math.sin(elapsed * 0.74 + s.phase * 0.7) * s.driftAmp * microDriftFade;
          }
        }

        dummy.position.copy(vec);
        dummy.rotation.set(s.phase + p * 3.0 + elapsed * 0.15, s.phase * 0.7 + p * 2.2, 0);
        dummy.scale.setScalar(
          s.scale * (0.92 + streamT * 0.22 + crossT * 0.12) * (1 - gatewayT * 0.16)
        );
        dummy.updateMatrix();
        mesh.setMatrixAt(i, dummy.matrix);
      }
      mesh.instanceMatrix.needsUpdate = true;
    };

    // Layer A: Pearl-white pharmaceutical microgranules
    updateGranuleLayer(pearlGranulesRef.current, particleData.pearls);
    // Layer B: Sapphire-blue faceted crystal microgranules
    updateGranuleLayer(sapphireGranulesRef.current, particleData.sapphires);

    // Layer C: Suspended 3D Molecular Ring Structures inside chamber (gracefully dissolve before Cross locks)
    const atomMesh = moleculeAtomsRef.current;
    const bondMesh = moleculeBondsRef.current;
    if (atomMesh && bondMesh) {
      const molVis = 1 - smoothstep01(p, 0.5, 0.63);
      atomMesh.visible = molVis > 0.01;
      bondMesh.visible = molVis > 0.01;

      if (molVis > 0.01) {
        const vecA = vecARef.current;
        const vecB = vecBRef.current;
        const dir = dirRef.current;
        const quat = quatRef.current;
        const euler = eulerRef.current;
        const centerVec = centerVecRef.current;
        const upVec = upRef.current;

        let atomIdx = 0;
        let bondIdx = 0;

        for (let m = 0; m < moleculeClusters.length; m++) {
          const spec = moleculeClusters[m]!;
          centerVec.lerpVectors(spec.center, spec.streamCenter, streamT);
          if (!reducedMotion) {
            centerVec.y += Math.sin(elapsed * 0.75 + spec.phase) * 0.022;
          }
          euler.set(
            spec.tilt.x + elapsed * spec.speed * 0.45 + streamT * 0.4,
            spec.tilt.y + elapsed * spec.speed + p * 1.4,
            spec.tilt.z
          );

          for (let n = 0; n < spec.nodeCount; n++) {
            const angA = (n / spec.nodeCount) * Math.PI * 2;
            const angB = ((n + 1) / spec.nodeCount) * Math.PI * 2;

            vecA
              .set(
                Math.cos(angA) * spec.radius,
                Math.sin(angA) * spec.radius * 0.88,
                (n % 2) * 0.025
              )
              .applyEuler(euler)
              .add(centerVec);

            vecB
              .set(
                Math.cos(angB) * spec.radius,
                Math.sin(angB) * spec.radius * 0.88,
                ((n + 1) % 2) * 0.025
              )
              .applyEuler(euler)
              .add(centerVec);

            // Atom sphere
            dummy.position.copy(vecA);
            dummy.quaternion.identity();
            dummy.scale.setScalar((n % 2 === 0 ? 0.022 : 0.017) * molVis);
            dummy.updateMatrix();
            atomMesh.setMatrixAt(atomIdx++, dummy.matrix);

            // Metallic covalent bond cylinder spanning Atom A -> Atom B
            dir.subVectors(vecB, vecA);
            const len = dir.length();
            if (len > 0.001) {
              dir.normalize();
              quat.setFromUnitVectors(upVec, dir);
              dummy.position.copy(vecA).addScaledVector(dir, len * 0.5);
              dummy.quaternion.copy(quat);
              dummy.scale.set(0.005 * molVis, len, 0.005 * molVis);
              dummy.updateMatrix();
              bondMesh.setMatrixAt(bondIdx++, dummy.matrix);
            }
          }
        }
        atomMesh.instanceMatrix.needsUpdate = true;
        bondMesh.instanceMatrix.needsUpdate = true;
      }
    }

    // Layer D: Subtle Cyan Luminous Starlight Points
    const glowPts = glowPointsRef.current;
    if (glowPts) {
      const posAttr = glowPts.geometry.getAttribute("position") as THREE.BufferAttribute;
      const arr = posAttr.array as Float32Array;
      const { home, stream, cross, gateway } = particleData.glowTargets;
      const cA = Math.cos(arcSwirl);
      const sA = Math.sin(arcSwirl);

      for (let i = 0; i < glowCount; i++) {
        const i3 = i * 3;
        let x: number;
        let y: number;
        let z: number;

        if (gatewayT > 0.001) {
          const lx = THREE.MathUtils.lerp(cross[i3]!, gateway[i3]!, gatewayT);
          const ly = THREE.MathUtils.lerp(cross[i3 + 1]!, gateway[i3 + 1]!, gatewayT);
          x = lx * cA - ly * sA;
          y = lx * sA + ly * cA;
          z = THREE.MathUtils.lerp(cross[i3 + 2]!, gateway[i3 + 2]!, gatewayT);
        } else if (crossT > 0.001) {
          x = THREE.MathUtils.lerp(stream[i3]!, cross[i3]!, crossT);
          y = THREE.MathUtils.lerp(stream[i3 + 1]!, cross[i3 + 1]!, crossT);
          z = THREE.MathUtils.lerp(stream[i3 + 2]!, cross[i3 + 2]!, crossT);
        } else {
          x = THREE.MathUtils.lerp(home[i3]!, stream[i3]!, streamT);
          y = THREE.MathUtils.lerp(home[i3 + 1]!, stream[i3 + 1]!, streamT);
          z = THREE.MathUtils.lerp(home[i3 + 2]!, stream[i3 + 2]!, streamT);
          if (microDriftFade > 0.01) {
            x += Math.sin(elapsed * 0.8 + i * 0.3) * 0.008 * microDriftFade;
            y += Math.cos(elapsed * 0.7 + i * 0.2) * 0.008 * microDriftFade;
          }
        }

        arr[i3] = x;
        arr[i3 + 1] = y;
        arr[i3 + 2] = z;
      }
      posAttr.needsUpdate = true;

      const ptsMat = glowPts.material as THREE.PointsMaterial;
      // Crisp small luminous dust inside glass dome -> brighter Healthcare Cross particles in Scene 04
      ptsMat.size = THREE.MathUtils.lerp(0.072, 0.145, crossT) * (1 - gatewayT * 0.18);
      ptsMat.opacity = THREE.MathUtils.lerp(0.55, 0.92, crossT) * (1 - gatewayT * 0.28);
    }

    // -------------------------------------------------------------------------
    // 6. Scene 05: Sapphire Gateway Concentric 3D Rings & Inner Aura (0.80 - 1.00)
    // -------------------------------------------------------------------------
    const gwGroup = gatewayGroupRef.current;
    if (gwGroup) {
      const gwIn = smoothstep01(p, 0.82, 0.96);
      gwGroup.visible = gwIn > 0.01;
      gwGroup.scale.setScalar(THREE.MathUtils.lerp(0.72, 1.0, gwIn));
      gwGroup.rotation.y = THREE.MathUtils.lerp(-0.28, 0.08, gwIn);
      if (gatewayOuterMatRef.current) {
        gatewayOuterMatRef.current.opacity = gwIn * 0.95;
      }
      if (gatewayInnerMatRef.current) {
        gatewayInnerMatRef.current.opacity = gwIn * 0.88;
      }
      if (gatewayAuraRef.current) {
        const auraMat = gatewayAuraRef.current.material as THREE.MeshBasicMaterial;
        auraMat.opacity = gwIn * 0.72;
      }
    }
  });

  return (
    <>
      <primitive object={envRT.texture} attach="environment" />
      <color ref={sceneBgRef} attach="background" args={["#060B16"]} />
      <fog ref={fogRef} attach="fog" args={["#060B16", 11, 24]} />

      {/* Studio Lighting: Soft Key Spotlight, Titanium Silver Front Rim, Sapphire Back Rim & Scene 01 Sweep */}
      <ambientLight ref={ambientLightRef} intensity={0.5} color="#BAE6FD" />
      <hemisphereLight ref={hemiLightRef} args={["#BAE6FD", "#0A1426", 0.78]} />
      <spotLight
        ref={spotLightRef}
        position={[3.8, 6.2, 4.8]}
        angle={0.52}
        penumbra={0.92}
        intensity={3.45}
        color="#F8FAFC"
      />
      {/* Crisp white-silver front-left fill sculpting brushed titanium texture & engraved emblem */}
      <directionalLight
        ref={rimWhiteLightRef}
        position={[-3.8, 1.8, 4.2]}
        intensity={1.45}
        color="#E2E8F0"
      />
      {/* Deep cobalt rim light separating capsule silhouette cleanly */}
      <directionalLight position={[-4.6, 2.2, -2.8]} intensity={1.55} color="#2563EB" />
      <pointLight
        ref={sweepLightRef}
        position={[-2.9, -0.55, 2.8]}
        intensity={3.1}
        color="#7DD3FC"
        distance={9.5}
      />

      {/* Scene 01: Restrained Atmospheric Sapphire Glow Behind Capsule */}
      <mesh ref={heroGlowRef} position={[0.1, 0.04, -1.7]}>
        <planeGeometry args={[5.4, 5.4]} />
        <meshBasicMaterial
          map={sapphireAuraTexture}
          transparent
          opacity={0.85}
          depthWrite={false}
        />
      </mesh>

      {/* Independent Two-Half Precision Sapphire Molecular Capsule */}
      <group ref={capsuleGroupRef} position={[0, -0.18, 0]} rotation={[0, 0.18, -0.58]}>
        {/* Lower Half: Machined Brushed Titanium + Seated Precision Joining Collar */}
        <group ref={titaniumHalfRef}>
          <mesh geometry={titaniumGeo}>
            <meshPhysicalMaterial
              color="#435E88"
              metalness={0.86}
              roughness={0.34}
              roughnessMap={brushedMap}
              bumpMap={brushedBumpMap}
              bumpScale={0.0045}
              clearcoat={0.24}
              clearcoatRoughness={0.28}
              envMapIntensity={1.65}
            />
          </mesh>

          {/* Inner machined sapphire core floor inside cavity (visible in Scene 03 separation) */}
          <mesh position={[0, -0.22, 0]} rotation={[-Math.PI / 2, 0, 0]}>
            <circleGeometry args={[0.635, radialSegments]} />
            <meshPhysicalMaterial
              color="#0F274A"
              metalness={0.72}
              roughness={0.24}
              clearcoat={0.65}
              envMapIntensity={1.4}
            />
          </mesh>

          {/* Subtle Laser-Etched MediServe Branding proportioned cleanly 8:1 */}
          <mesh position={[0, -0.34, 0]} rotation={[0, Math.PI * 0.9, 0]}>
            <cylinderGeometry args={[0.722, 0.722, 0.56, radialSegments, 1, true]} />
            <meshPhysicalMaterial
              map={brandTexture}
              transparent
              depthWrite={false}
              metalness={0.5}
              roughness={0.22}
              envMapIntensity={1.45}
            />
          </mesh>

          {/* Seated Machined Silver-Titanium Bezel + Thin Illuminated Cyan Optical Ring */}
          <mesh position={[0, 0.004, 0]} rotation={[Math.PI / 2, 0, 0]}>
            <torusGeometry args={[0.718, 0.014, 14, radialSegments]} />
            <meshPhysicalMaterial
              color="#E2E8F0"
              metalness={0.94}
              roughness={0.16}
              clearcoat={0.6}
              envMapIntensity={1.75}
            />
          </mesh>
          <mesh position={[0, 0.024, 0]} rotation={[Math.PI / 2, 0, 0]}>
            <torusGeometry args={[0.686, 0.008, 12, radialSegments]} />
            <meshStandardMaterial
              ref={collarGlowMatRef}
              color="#E0F2FE"
              emissive="#38BDF8"
              emissiveIntensity={0.85}
              metalness={0.75}
              roughness={0.14}
              transparent
              opacity={1}
            />
          </mesh>
        </group>

        {/* Upper Half: Optical Sapphire Crystal Glass Dome */}
        <group ref={crystalHalfRef}>
          <mesh geometry={crystalGeo}>
            {isMobile ? (
              <meshPhysicalMaterial
                color="#3B82F6"
                transparent
                opacity={0.24}
                roughness={0.035}
                metalness={0.02}
                clearcoat={1}
                clearcoatRoughness={0.025}
                ior={1.56}
                envMapIntensity={1.9}
                depthWrite={false}
                side={THREE.DoubleSide}
              />
            ) : (
              <meshPhysicalMaterial
                color="#93C5FD"
                attenuationColor="#1E40AF"
                attenuationDistance={1.75}
                transmission={0.9}
                thickness={0.38}
                ior={1.56}
                roughness={0.032}
                metalness={0}
                clearcoat={1}
                clearcoatRoughness={0.025}
                specularIntensity={1}
                specularColor="#FFFFFF"
                envMapIntensity={1.9}
              />
            )}
          </mesh>
        </group>
      </group>

      {/* Layered Internal Pharmaceutical Contents -> Healthcare Cross (+) -> Gateway */}
      <group ref={particlesGroupRef} position={[0, -0.18, 0]}>
        {/* Controlled internal illumination inside upper sapphire crystal chamber */}
        <pointLight
          ref={innerCoreLightRef}
          position={[0, 0.48, 0.06]}
          intensity={1.15}
          color="#7DD3FC"
          distance={3.5}
          decay={2}
        />

        {/* Layer A: Pearl-White Sustained-Release Pharmaceutical Microgranules */}
        <instancedMesh ref={pearlGranulesRef} args={[undefined, undefined, pearlCount]}>
          <icosahedronGeometry args={[1, 1]} />
          <meshPhysicalMaterial
            roughness={0.22}
            metalness={0.06}
            clearcoat={0.88}
            clearcoatRoughness={0.12}
            emissive="#BAE6FD"
            emissiveIntensity={0.14}
            envMapIntensity={1.45}
          />
        </instancedMesh>

        {/* Layer B: Sapphire-Blue Crystal Microgranules */}
        <instancedMesh ref={sapphireGranulesRef} args={[undefined, undefined, sapphireCount]}>
          <octahedronGeometry args={[1, 1]} />
          <meshPhysicalMaterial
            roughness={0.12}
            metalness={0.25}
            clearcoat={1}
            clearcoatRoughness={0.05}
            emissive="#38BDF8"
            emissiveIntensity={0.38}
            envMapIntensity={1.65}
          />
        </instancedMesh>

        {/* Layer C: Compact 3D Molecular Structures (Atoms + Covalent Bonds) */}
        <instancedMesh ref={moleculeAtomsRef} args={[undefined, undefined, totalMoleculeNodes]}>
          <sphereGeometry args={[1, 12, 12]} />
          <meshPhysicalMaterial
            roughness={0.15}
            metalness={0.3}
            clearcoat={0.9}
            emissive="#7DD3FC"
            emissiveIntensity={0.35}
            envMapIntensity={1.55}
          />
        </instancedMesh>
        <instancedMesh ref={moleculeBondsRef} args={[undefined, undefined, totalMoleculeNodes]}>
          <cylinderGeometry args={[1, 1, 1, 8]} />
          <meshStandardMaterial
            color="#BAE6FD"
            metalness={0.82}
            roughness={0.2}
            emissive="#38BDF8"
            emissiveIntensity={0.28}
          />
        </instancedMesh>

        {/* Layer D: Subtle Cyan Luminous Dust & Healthcare Cross Starlight */}
        <points ref={glowPointsRef}>
          <bufferGeometry>
            <bufferAttribute attach="attributes-position" args={[particleData.glowPositions, 3]} />
            <bufferAttribute attach="attributes-color" args={[particleData.glowColors, 3]} />
          </bufferGeometry>
          <pointsMaterial
            map={glowTexture}
            size={0.072}
            vertexColors
            transparent
            opacity={0.62}
            blending={THREE.AdditiveBlending}
            depthWrite={false}
            sizeAttenuation
          />
        </points>
      </group>

      {/* Scene 02: Illuminated Circular Display Platform & Concentric Rings */}
      <group ref={platformRef} position={[0, -2.4, 0]} visible={false}>
        <mesh position={[0, 0.01, 0]} rotation={[-Math.PI / 2, 0, 0]}>
          <circleGeometry args={[2.15, radialSegments]} />
          <meshStandardMaterial map={shadowTexture} transparent opacity={0.82} depthWrite={false} />
        </mesh>
        <mesh position={[0, -0.06, 0]}>
          <cylinderGeometry args={[1.65, 1.85, 0.1, radialSegments]} />
          <meshPhysicalMaterial
            color="#0B1528"
            metalness={0.78}
            roughness={0.28}
            clearcoat={0.5}
            envMapIntensity={1.25}
          />
        </mesh>
        <mesh position={[0, -0.004, 0]} rotation={[-Math.PI / 2, 0, 0]}>
          <ringGeometry args={[1.05, 1.09, radialSegments]} />
          <meshBasicMaterial color="#7DD3FC" transparent opacity={0.72} />
        </mesh>
        <mesh position={[0, -0.005, 0]} rotation={[-Math.PI / 2, 0, 0]}>
          <ringGeometry args={[1.38, 1.43, radialSegments]} />
          <meshBasicMaterial color="#2563EB" transparent opacity={0.62} />
        </mesh>
        <mesh position={[0, -0.006, 0]} rotation={[-Math.PI / 2, 0, 0]}>
          <ringGeometry args={[1.66, 1.7, radialSegments]} />
          <meshBasicMaterial color="#7DD3FC" transparent opacity={0.38} />
        </mesh>
      </group>

      {/* Scene 04: Clinical Sapphire Grid Floor beneath Healthcare Cross */}
      <mesh
        ref={floorGridRef}
        position={[0, -1.15, 0]}
        rotation={[-Math.PI / 2, 0, 0]}
        visible={false}
      >
        <planeGeometry args={[7.2, 7.2]} />
        <meshBasicMaterial map={gridTexture} transparent opacity={0} depthWrite={false} />
      </mesh>

      {/* Scene 05: Cinematic Sapphire Gateway Concentric 3D Rings */}
      <group ref={gatewayGroupRef} position={[0, 0.18, 0]} visible={false}>
        <mesh ref={gatewayAuraRef} position={[0, 0, -0.25]}>
          <planeGeometry args={[3.9, 3.9]} />
          <meshBasicMaterial map={sapphireAuraTexture} transparent opacity={0} depthWrite={false} />
        </mesh>

        <mesh>
          <torusGeometry args={[1.44, 0.032, 20, radialSegments * 2]} />
          <meshPhysicalMaterial
            ref={gatewayOuterMatRef}
            color="#1E40AF"
            emissive="#2563EB"
            emissiveIntensity={0.42}
            metalness={0.78}
            roughness={0.16}
            clearcoat={1}
            clearcoatRoughness={0.08}
            transparent
            opacity={0}
            envMapIntensity={1.65}
          />
        </mesh>

        <mesh position={[0, 0, -0.05]}>
          <torusGeometry args={[1.04, 0.015, 16, radialSegments * 2]} />
          <meshPhysicalMaterial
            ref={gatewayInnerMatRef}
            color="#CBD5E1"
            emissive="#7DD3FC"
            emissiveIntensity={0.5}
            metalness={0.9}
            roughness={0.18}
            transparent
            opacity={0}
            envMapIntensity={1.5}
          />
        </mesh>

        <mesh position={[0, -1.78, 0]} rotation={[-Math.PI / 2, 0, 0]}>
          <circleGeometry args={[1.95, radialSegments]} />
          <meshBasicMaterial map={shadowTexture} transparent opacity={0.32} depthWrite={false} />
        </mesh>
      </group>
    </>
  );
}
