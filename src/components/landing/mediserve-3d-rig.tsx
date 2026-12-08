"use client";

import * as React from "react";
import { useFrame, useThree } from "@react-three/fiber";
import * as THREE from "three";
import { HealthcareRevealProducts } from "@/components/landing/healthcare-reveal-products";
import { evaluateCameraKeyframes, smoothstep01 } from "@/components/landing/story-config";
import {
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
  dissolvePos: THREE.Vector3;
  phase: number;
  scale: number;
  colorHex: string;
}

/**
 * Brushed Titanium lower half with genuine shell wall thickness and inner stepped collar seat.
 */
function createTitaniumHalfGeometry(radialSegments: number): THREE.LatheGeometry {
  const points: THREE.Vector2[] = [];
  const domeSteps = 22;
  const r = 0.72;
  const wall = 0.055;

  // Outer spherical bottom dome up to cylinder barrel
  for (let i = 0; i <= domeSteps; i++) {
    const theta = (i / domeSteps) * (Math.PI / 2);
    points.push(new THREE.Vector2(Math.sin(theta) * r, -0.66 - Math.cos(theta) * r));
  }
  // Cylindrical brushed barrel up to precision joining lip
  points.push(new THREE.Vector2(r, -0.055));
  points.push(new THREE.Vector2(r * 0.96, -0.01));
  // Inner machined wall thickness
  points.push(new THREE.Vector2(r - wall, 0.02));
  points.push(new THREE.Vector2(r - wall, -0.64));
  for (let i = domeSteps; i >= 0; i--) {
    const theta = (i / domeSteps) * (Math.PI / 2);
    points.push(
      new THREE.Vector2(Math.sin(theta) * (r - wall), -0.64 - Math.cos(theta) * (r - wall))
    );
  }

  return new THREE.LatheGeometry(points, radialSegments);
}

/**
 * Transparent Sapphire Crystal upper half with authentic wall thickness & polished beveled lip.
 */
function createCrystalHalfGeometry(radialSegments: number): THREE.LatheGeometry {
  const points: THREE.Vector2[] = [];
  const domeSteps = 22;
  const r = 0.724;
  const wall = 0.052;

  for (let i = 0; i <= domeSteps; i++) {
    const theta = (i / domeSteps) * (Math.PI / 2);
    points.push(new THREE.Vector2(Math.sin(theta) * r, 0.66 + Math.cos(theta) * r));
  }
  points.push(new THREE.Vector2(r, 0.05));
  points.push(new THREE.Vector2(r * 0.96, -0.008));
  points.push(new THREE.Vector2(r - wall, 0.018));
  points.push(new THREE.Vector2(r - wall, 0.65));
  for (let i = domeSteps; i >= 0; i--) {
    const theta = (i / domeSteps) * (Math.PI / 2);
    points.push(
      new THREE.Vector2(Math.sin(theta) * (r - wall), 0.65 + Math.cos(theta) * (r - wall))
    );
  }

  return new THREE.LatheGeometry(points, radialSegments);
}

/**
 * Multi-stage coordinates for luminous crystal facets & starlight points across Scenes 1–5.
 */
function buildCrystalSeeds(
  count: number,
  glowCount: number
): {
  facets: ParticleSeed[];
  glowPositions: Float32Array;
  glowColors: Float32Array;
  glowTargets: { home: number[]; stream: number[]; cross: number[]; dissolve: number[] };
} {
  const palette = ["#38BDF8", "#7DD3FC", "#2563EB", "#E0F2FE", "#F8FAFC"];
  const facets: ParticleSeed[] = [];

  for (let i = 0; i < count; i++) {
    const t = i / Math.max(1, count - 1);
    const phi = i * 2.39996;
    const rad = 0.1 + ((i * 47) % 100) / 280;

    // 1. Inside upper sapphire chamber
    const homePos = new THREE.Vector3(Math.cos(phi) * rad, 0.08 + t * 0.95, Math.sin(phi) * rad);

    // 2. Curved flowing molecular stream during capsule separation (Scene 03)
    const wave = (t - 0.5) * 2.25;
    const streamRad = 0.18 + Math.sin(t * Math.PI) * 0.55 + (i % 4) * 0.09;
    const streamPos = new THREE.Vector3(
      Math.cos(phi * 1.3) * streamRad * 0.72,
      wave,
      Math.sin(phi * 1.3) * streamRad * 0.72
    );

    // 3. Dense radiant 3D Healthcare Cross (+) + subtle right-drifting trails (Scene 04)
    let crossPos: THREE.Vector3;
    const crossCount = Math.floor(count * 0.84);
    if (i < crossCount) {
      const halfArm = Math.floor(crossCount / 2);
      const isVertical = i < halfArm;
      const local = isVertical ? i : i - halfArm;
      const lanes = 4;
      const lane = (local % lanes) - (lanes - 1) / 2;
      const step = Math.floor(local / lanes);
      const stepsPerLane = Math.max(2, Math.floor(halfArm / lanes));
      const along = (step / Math.max(1, stepsPerLane - 1) - 0.5) * 1.65;
      const perp = lane * 0.125;
      const zJit = (((i * 11) % 7) - 3) * 0.042;
      crossPos = isVertical
        ? new THREE.Vector3(perp, along, zJit)
        : new THREE.Vector3(along, perp, zJit);
    } else {
      // Delicate ambient crystal droplets drifting softly on right side (Reference Image 1)
      const driftIdx = i - crossCount;
      crossPos = new THREE.Vector3(
        1.15 + ((driftIdx * 37) % 100) / 55,
        -0.55 + ((driftIdx * 53) % 100) / 65,
        -0.4 + ((driftIdx * 19) % 100) / 110
      );
    }

    // 4. Dissolved subtle Pearl White ambient shimmer (Scene 05)
    const dissolvePos = new THREE.Vector3(
      Math.cos(phi) * (1.8 + (i % 6) * 0.35),
      0.4 + Math.sin(phi * 1.7) * 1.25,
      -0.8 + ((i % 5) - 2) * 0.45
    );

    facets.push({
      homePos,
      streamPos,
      crossPos,
      dissolvePos,
      phase: i * 0.41,
      scale: 0.017 + ((i * 23) % 100) / 3400, // Small varied crystal shards (0.017..0.046)
      colorHex: palette[i % palette.length]!,
    });
  }

  // Dense luminous starlight glow sprite layer for crisp cross glow & molecular aura
  const glowPositions = new Float32Array(glowCount * 3);
  const glowColors = new Float32Array(glowCount * 3);
  const homeArr: number[] = [];
  const streamArr: number[] = [];
  const crossArr: number[] = [];
  const dissolveArr: number[] = [];
  const col = new THREE.Color();

  for (let i = 0; i < glowCount; i++) {
    const t = i / Math.max(1, glowCount - 1);
    const phi = i * 2.39996;
    const rad = 0.06 + ((i * 29) % 100) / 260;

    // Home inside sapphire dome
    homeArr.push(Math.cos(phi) * rad, -0.15 + t * 1.2, Math.sin(phi) * rad);

    // Stream between split halves
    const wave = (t - 0.5) * 2.55;
    const sRad = 0.14 + Math.sin(t * Math.PI) * 0.65;
    streamArr.push(Math.cos(phi) * sRad * 0.78, wave, Math.sin(phi) * sRad * 0.78);

    // Tight high-density Healthcare Cross (+) + scattered field particles (Reference Image 1)
    const crossLimit = Math.floor(glowCount * 0.8);
    if (i < crossLimit) {
      const vertical = i % 2 === 0;
      const barPos = (((i * 73) % 1000) / 1000 - 0.5) * 1.78;
      const barWidth = (((i * 31) % 1000) / 1000 - 0.5) * 0.56;
      const z = (((i * 17) % 100) / 100 - 0.5) * 0.18;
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

    // Wide gentle dissolve for Scene 05
    dissolveArr.push(
      Math.cos(phi) * (2.1 + (i % 5) * 0.4),
      0.35 + Math.sin(phi * 1.4) * 1.4,
      -1.1 + ((i % 7) - 3) * 0.35
    );

    col.set(palette[i % palette.length]!);
    glowColors[i * 3] = col.r;
    glowColors[i * 3 + 1] = col.g;
    glowColors[i * 3 + 2] = col.b;
    glowPositions[i * 3] = homeArr[i * 3]!;
    glowPositions[i * 3 + 1] = homeArr[i * 3 + 1]!;
    glowPositions[i * 3 + 2] = homeArr[i * 3 + 2]!;
  }

  return {
    facets,
    glowPositions,
    glowColors,
    glowTargets: { home: homeArr, stream: streamArr, cross: crossArr, dissolve: dissolveArr },
  };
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
  const collarGroupRef = React.useRef<THREE.Group>(null);
  const collarGlowMatRef = React.useRef<THREE.MeshStandardMaterial>(null);
  const platformRef = React.useRef<THREE.Group>(null);
  const floorGridRef = React.useRef<THREE.Mesh>(null);
  const productsGroupRef = React.useRef<THREE.Group>(null);

  const particlesGroupRef = React.useRef<THREE.Group>(null);
  const facetsRef = React.useRef<THREE.InstancedMesh>(null);
  const glowPointsRef = React.useRef<THREE.Points>(null);

  const sweepLightRef = React.useRef<THREE.PointLight>(null);
  const spotLightRef = React.useRef<THREE.SpotLight>(null);
  const ambientLightRef = React.useRef<THREE.AmbientLight>(null);
  const hemiLightRef = React.useRef<THREE.HemisphereLight>(null);

  const sceneBgRef = React.useRef<THREE.Color>(null);
  const fogRef = React.useRef<THREE.Fog>(null);
  const bgColorRef = React.useRef<THREE.Color>(new THREE.Color("#070C17"));
  const dampedProgressRef = React.useRef<number>(0);

  const radialSegments = isMobile ? 32 : 52;
  const facetCount = isMobile ? 56 : 112;
  const glowCount = isMobile ? 110 : 220;

  const envRT = React.useMemo(() => createSapphireStudioEnvironment(gl), [gl]);

  const {
    titaniumGeo,
    crystalGeo,
    brushedMap,
    brandTexture,
    shadowTexture,
    glowTexture,
    gridTexture,
  } = React.useMemo(() => {
    return {
      titaniumGeo: createTitaniumHalfGeometry(radialSegments),
      crystalGeo: createCrystalHalfGeometry(radialSegments),
      brushedMap: createBrushedTitaniumRoughnessMap(),
      brandTexture: createTitaniumBrandTexture(),
      shadowTexture: createSoftContactShadowTexture(),
      glowTexture: createCrystalParticleGlowTexture(),
      gridTexture: createClinicalFloorGridTexture(),
    };
  }, [radialSegments]);

  React.useEffect(() => {
    return () => {
      envRT.dispose();
      titaniumGeo.dispose();
      crystalGeo.dispose();
      brushedMap.dispose();
      brandTexture.dispose();
      shadowTexture.dispose();
      glowTexture.dispose();
      gridTexture.dispose();
    };
  }, [
    envRT,
    titaniumGeo,
    crystalGeo,
    brushedMap,
    brandTexture,
    shadowTexture,
    glowTexture,
    gridTexture,
  ]);

  const particleData = React.useMemo(
    () => buildCrystalSeeds(facetCount, glowCount),
    [facetCount, glowCount]
  );

  React.useEffect(() => {
    const mesh = facetsRef.current;
    if (!mesh) return;
    const c = new THREE.Color();
    particleData.facets.forEach((f, idx) => {
      c.set(f.colorHex);
      mesh.setColorAt(idx, c);
    });
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  }, [particleData]);

  const dummyRef = React.useRef<THREE.Object3D | null>(null);
  const vecRef = React.useRef<THREE.Vector3 | null>(null);
  const darkCol = React.useMemo(() => new THREE.Color("#060B16"), []);
  const navyCol = React.useMemo(() => new THREE.Color("#0E1D36"), []);
  const pearlCol = React.useMemo(() => new THREE.Color("#F8FAFC"), []);

  useFrame((state, delta) => {
    const targetP = THREE.MathUtils.clamp(scrollRef.current?.progress ?? 0, 0, 1);
    const dragYaw = scrollRef.current?.dragYaw ?? 0;
    const dragPitch = scrollRef.current?.dragPitch ?? 0;

    // Smooth central scroll progress damping (reversible forward & backward without jumps)
    const stepDamp = reducedMotion ? 1 : 1 - Math.exp(-14 * Math.min(delta, 0.12));
    dampedProgressRef.current = THREE.MathUtils.lerp(dampedProgressRef.current, targetP, stepDamp);
    const p = dampedProgressRef.current;

    // -------------------------------------------------------------------------
    // 1. Environment Color & Studio Lighting Progression (Midnight Navy -> Pearl White)
    // -------------------------------------------------------------------------
    const revealBgT = smoothstep01(p, 0.78, 0.92);
    if (p < 0.78) {
      const midNavy = smoothstep01(p, 0.15, 0.65);
      bgColorRef.current.lerpColors(darkCol, navyCol, midNavy * 0.75);
    } else {
      bgColorRef.current.lerpColors(navyCol, pearlCol, revealBgT);
    }
    if (sceneBgRef.current) sceneBgRef.current.copy(bgColorRef.current);
    if (fogRef.current) fogRef.current.color.copy(bgColorRef.current);

    // Brighten studio ambient fill cleanly when transitioning into Pearl White showcase
    if (ambientLightRef.current) {
      ambientLightRef.current.intensity = THREE.MathUtils.lerp(0.42, 1.05, revealBgT);
    }
    if (hemiLightRef.current) {
      hemiLightRef.current.intensity = THREE.MathUtils.lerp(0.65, 1.15, revealBgT);
    }

    // Scene 01 Light Sweep across Titanium & Sapphire Surface (0.00 -> 0.15)
    if (sweepLightRef.current) {
      const sweepT = smoothstep01(p, 0.0, 0.16);
      sweepLightRef.current.position.x = THREE.MathUtils.lerp(-2.8, 3.2, sweepT);
      sweepLightRef.current.position.y = THREE.MathUtils.lerp(-0.4, 1.8, sweepT);
      sweepLightRef.current.intensity =
        p < 0.22
          ? 2.4 + Math.sin(sweepT * Math.PI) * 3.0
          : THREE.MathUtils.lerp(2.4, 0.8, revealBgT);
    }
    if (spotLightRef.current) {
      spotLightRef.current.intensity = THREE.MathUtils.lerp(3.2, 2.4, revealBgT);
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

    // Pose angle: Sleek oblique -> upright levitation tilt -> horizontal/diagonal exploded view
    const tiltScene1 = THREE.MathUtils.lerp(-1.32, -0.32, emergenceTilt);
    const tiltScene2 = THREE.MathUtils.lerp(tiltScene1, -0.26, levitateT);
    const tiltScene3 = THREE.MathUtils.lerp(tiltScene2, -0.98, transformT);

    // Vertical levitation rise above platform
    const baseHeight = isMobile ? 0.28 : 0.12;
    const capPosY = THREE.MathUtils.lerp(-0.18, baseHeight + 0.28, levitateT) - exitT * 0.25;

    if (capsule) {
      capsule.visible = exitT < 0.99;
      capsule.position.y = capPosY;
      capsule.rotation.z = tiltScene3;
      capsule.rotation.y =
        THREE.MathUtils.lerp(0.18, 0.52, levitateT) * (1 - transformT) + dragYaw * dragFade;
      capsule.rotation.x =
        THREE.MathUtils.clamp(dragPitch * dragFade, -0.4, 0.4) + transformT * 0.12;
      const capScale = 1 - smoothstep01(p, 0.6, 0.72) * 0.35;
      capsule.scale.setScalar(Math.max(0.01, capScale));
    }

    // Independent Halves Longitudinal Separation + Exit away from Healthcare Cross
    const splitDist = smoothstep01(p, 0.32, 0.56) * 1.55 + exitT * 3.8;
    if (crystalHalfRef.current) {
      crystalHalfRef.current.position.y = splitDist;
    }
    if (titaniumHalfRef.current) {
      titaniumHalfRef.current.position.y = -splitDist;
    }
    if (collarGroupRef.current) {
      const collarFade = 1 - smoothstep01(p, 0.35, 0.48);
      collarGroupRef.current.visible = collarFade > 0.02;
      collarGroupRef.current.scale.setScalar(0.98 + (1 - collarFade) * 0.12);
    }
    if (collarGlowMatRef.current) {
      const collarFade = 1 - smoothstep01(p, 0.35, 0.48);
      collarGlowMatRef.current.opacity = collarFade;
      collarGlowMatRef.current.emissiveIntensity = (0.75 + emergenceTilt * 0.3) * collarFade;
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
    // 5. Luminous Crystal Facets & Additive Glow Particles (Inside -> Stream -> Cross -> Dissolve)
    // -------------------------------------------------------------------------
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

    const streamT = smoothstep01(p, 0.36, 0.56);
    const crossT = smoothstep01(p, 0.58, 0.74);
    const dissolveT = smoothstep01(p, 0.78, 0.94);

    // Update Instanced Octahedral Crystal Facets
    const facetsMesh = facetsRef.current;
    if (facetsMesh) {
      if (!dummyRef.current) dummyRef.current = new THREE.Object3D();
      if (!vecRef.current) vecRef.current = new THREE.Vector3();
      const dummy = dummyRef.current;
      const vec = vecRef.current;

      const facetAlphaScale = 1 - dissolveT * 0.55;
      for (let i = 0; i < particleData.facets.length; i++) {
        const s = particleData.facets[i]!;
        if (dissolveT > 0.001) {
          vec.lerpVectors(s.crossPos, s.dissolvePos, dissolveT);
        } else if (crossT > 0.001) {
          vec.lerpVectors(s.streamPos, s.crossPos, crossT);
        } else {
          vec.lerpVectors(s.homePos, s.streamPos, streamT);
        }

        dummy.position.copy(vec);
        dummy.rotation.set(s.phase + p * 3.0, s.phase * 0.7 + p * 2.2, 0);
        dummy.scale.setScalar(s.scale * (0.9 + streamT * 0.25 + crossT * 0.15) * facetAlphaScale);
        dummy.updateMatrix();
        facetsMesh.setMatrixAt(i, dummy.matrix);
      }
      facetsMesh.instanceMatrix.needsUpdate = true;
    }

    // Update Luminous Starlight Point Cloud (Healthcare Cross glow)
    const glowPts = glowPointsRef.current;
    if (glowPts) {
      const posAttr = glowPts.geometry.getAttribute("position") as THREE.BufferAttribute;
      const arr = posAttr.array as Float32Array;
      const { home, stream, cross, dissolve } = particleData.glowTargets;

      for (let i = 0; i < glowCount; i++) {
        const i3 = i * 3;
        let x: number;
        let y: number;
        let z: number;

        if (dissolveT > 0.001) {
          x = THREE.MathUtils.lerp(cross[i3]!, dissolve[i3]!, dissolveT);
          y = THREE.MathUtils.lerp(cross[i3 + 1]!, dissolve[i3 + 1]!, dissolveT);
          z = THREE.MathUtils.lerp(cross[i3 + 2]!, dissolve[i3 + 2]!, dissolveT);
        } else if (crossT > 0.001) {
          x = THREE.MathUtils.lerp(stream[i3]!, cross[i3]!, crossT);
          y = THREE.MathUtils.lerp(stream[i3 + 1]!, cross[i3 + 1]!, crossT);
          z = THREE.MathUtils.lerp(stream[i3 + 2]!, cross[i3 + 2]!, crossT);
        } else {
          x = THREE.MathUtils.lerp(home[i3]!, stream[i3]!, streamT);
          y = THREE.MathUtils.lerp(home[i3 + 1]!, stream[i3 + 1]!, streamT);
          z = THREE.MathUtils.lerp(home[i3 + 2]!, stream[i3 + 2]!, streamT);
        }

        arr[i3] = x;
        arr[i3 + 1] = y;
        arr[i3 + 2] = z;
      }
      posAttr.needsUpdate = true;

      const ptsMat = glowPts.material as THREE.PointsMaterial;
      ptsMat.size = THREE.MathUtils.lerp(0.11, 0.16, crossT) * (1 - dissolveT * 0.45);
      ptsMat.opacity = THREE.MathUtils.lerp(0.65, 0.95, crossT) * (1 - dissolveT * 0.72);
    }

    // -------------------------------------------------------------------------
    // 6. Scene 05: Healthcare Reveal Studio Products (0.80 - 1.00)
    // -------------------------------------------------------------------------
    const products = productsGroupRef.current;
    if (products) {
      const prodT = smoothstep01(p, 0.8, 0.94);
      products.visible = prodT > 0.01;
      products.position.y = THREE.MathUtils.lerp(-1.95, 0.04, prodT);
      products.scale.setScalar(Math.max(0.001, THREE.MathUtils.lerp(0.65, 1.0, prodT)));
      products.rotation.y = THREE.MathUtils.lerp(-0.32, 0.02, prodT);
    }
  });

  return (
    <>
      <primitive object={envRT.texture} attach="environment" />
      <color ref={sceneBgRef} attach="background" args={["#060B16"]} />
      <fog ref={fogRef} attach="fog" args={["#060B16", 11, 24]} />

      {/* Studio Lighting: Soft Key, Sapphire Rim, Controlled Fill & Scene 01 Sweep */}
      <ambientLight ref={ambientLightRef} intensity={0.42} color="#BAE6FD" />
      <hemisphereLight ref={hemiLightRef} args={["#7DD3FC", "#060B16", 0.65]} />
      <spotLight
        ref={spotLightRef}
        position={[3.8, 6.2, 4.8]}
        angle={0.5}
        penumbra={0.9}
        intensity={3.2}
        color="#F8FAFC"
      />
      <directionalLight position={[-4.5, 2.2, -2.5]} intensity={1.25} color="#2563EB" />
      <pointLight
        ref={sweepLightRef}
        position={[-2.8, -0.4, 2.8]}
        intensity={2.8}
        color="#7DD3FC"
        distance={9}
      />

      {/* Independent Two-Half Precision Capsule Assembly */}
      <group ref={capsuleGroupRef} position={[0, -0.18, 0]} rotation={[0, 0.18, -1.32]}>
        {/* First Half: Machined Brushed Titanium with Dark Sapphire Reflections */}
        <group ref={titaniumHalfRef}>
          <mesh geometry={titaniumGeo}>
            <meshPhysicalMaterial
              color="#162947"
              metalness={0.88}
              roughness={0.29}
              roughnessMap={brushedMap}
              clearcoat={0.35}
              clearcoatRoughness={0.28}
              envMapIntensity={1.55}
            />
          </mesh>

          {/* Subtle Laser-Etched MediServe Branding facing viewer */}
          <mesh position={[0, -0.34, 0]} rotation={[0, Math.PI * 0.92, 0]}>
            <cylinderGeometry args={[0.722, 0.722, 0.54, radialSegments, 1, true]} />
            <meshPhysicalMaterial
              map={brandTexture}
              transparent
              depthWrite={false}
              metalness={0.45}
              roughness={0.25}
              envMapIntensity={1.35}
            />
          </mesh>
        </group>

        {/* Second Half: Transparent Sapphire Crystal Glass */}
        <group ref={crystalHalfRef}>
          <mesh geometry={crystalGeo}>
            {isMobile ? (
              <meshPhysicalMaterial
                color="#60A5FA"
                transparent
                opacity={0.44}
                roughness={0.05}
                metalness={0.04}
                clearcoat={1}
                clearcoatRoughness={0.04}
                ior={1.54}
                envMapIntensity={1.75}
                depthWrite={false}
                side={THREE.DoubleSide}
              />
            ) : (
              <meshPhysicalMaterial
                color="#7CC4FA"
                attenuationColor="#1D4ED8"
                attenuationDistance={2.2}
                transmission={0.82}
                thickness={0.55}
                ior={1.54}
                roughness={0.05}
                metalness={0.02}
                clearcoat={1}
                clearcoatRoughness={0.04}
                envMapIntensity={1.65}
              />
            )}
          </mesh>
        </group>

        {/* Detailed Multi-Bevel Joining Collar & Subtle Sapphire Seam */}
        <group ref={collarGroupRef}>
          <mesh position={[0, 0, 0]} rotation={[Math.PI / 2, 0, 0]}>
            <torusGeometry args={[0.726, 0.022, 14, radialSegments]} />
            <meshPhysicalMaterial
              color="#CBD5E1"
              metalness={0.92}
              roughness={0.22}
              envMapIntensity={1.6}
            />
          </mesh>
          <mesh position={[0, 0.012, 0]} rotation={[Math.PI / 2, 0, 0]}>
            <torusGeometry args={[0.734, 0.008, 12, radialSegments]} />
            <meshStandardMaterial
              ref={collarGlowMatRef}
              color="#E0F2FE"
              emissive="#7DD3FC"
              emissiveIntensity={0.8}
              metalness={0.85}
              roughness={0.16}
              transparent
              opacity={1}
            />
          </mesh>
        </group>
      </group>

      {/* Luminous Crystal Facets & Glowing Dust -> Healthcare Cross (+) -> Pearl Dissolve */}
      <group ref={particlesGroupRef} position={[0, -0.18, 0]}>
        <instancedMesh ref={facetsRef} args={[undefined, undefined, facetCount]}>
          <octahedronGeometry args={[1, 0]} />
          <meshPhysicalMaterial
            roughness={0.14}
            metalness={0.28}
            clearcoat={1}
            clearcoatRoughness={0.06}
            emissive="#38BDF8"
            emissiveIntensity={0.48}
            envMapIntensity={1.6}
          />
        </instancedMesh>

        <points ref={glowPointsRef}>
          <bufferGeometry>
            <bufferAttribute attach="attributes-position" args={[particleData.glowPositions, 3]} />
            <bufferAttribute attach="attributes-color" args={[particleData.glowColors, 3]} />
          </bufferGeometry>
          <pointsMaterial
            map={glowTexture}
            size={0.12}
            vertexColors
            transparent
            opacity={0.75}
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

      {/* Scene 05: Healthcare Reveal Studio Product Showcase */}
      <HealthcareRevealProducts groupRef={productsGroupRef} isMobile={isMobile} />
    </>
  );
}
