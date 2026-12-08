"use client";

import * as React from "react";
import { useFrame, useThree } from "@react-three/fiber";
import * as THREE from "three";
import {
  createCapsuleBandTexture,
  createSoftContactShadowTexture,
  createStudioEnvironment,
} from "@/lib/webgl";

export interface SceneScrollState {
  progress: number;
  dragYaw: number;
  dragPitch: number;
  invalidate?: () => void;
}

interface ParticleSeed {
  homePos: THREE.Vector3;
  targetPos: THREE.Vector3;
  phase: number;
  scale: number;
  colorHex: string;
}

function createUpperCapGeometry(radialSegments: number): THREE.LatheGeometry {
  const points: THREE.Vector2[] = [];
  const r = 0.72;
  const domeSteps = 18;

  // Top hemispherical dome
  for (let i = 0; i <= domeSteps; i++) {
    const theta = (i / domeSteps) * (Math.PI / 2);
    const x = Math.sin(theta) * r;
    const y = 0.72 + Math.cos(theta) * r;
    points.push(new THREE.Vector2(x, y));
  }

  // Straight outer skirt down to locking band
  points.push(new THREE.Vector2(r, 0.34));
  // Subtle pharmaceutical locking groove
  points.push(new THREE.Vector2(r * 0.965, 0.28));
  points.push(new THREE.Vector2(r * 0.965, 0.21));
  points.push(new THREE.Vector2(r, 0.16));
  // Rounded beveled bottom lip
  points.push(new THREE.Vector2(r, 0.02));
  points.push(new THREE.Vector2(r * 0.96, 0.0));
  points.push(new THREE.Vector2(r * 0.92, 0.03));
  // Inner hollow wall up into dome
  points.push(new THREE.Vector2(r * 0.92, 0.7));
  for (let i = domeSteps; i >= 0; i--) {
    const theta = (i / domeSteps) * (Math.PI / 2);
    const x = Math.sin(theta) * (r * 0.92);
    const y = 0.7 + Math.cos(theta) * (r * 0.92);
    points.push(new THREE.Vector2(x, y));
  }

  return new THREE.LatheGeometry(points, radialSegments);
}

function createLowerBodyGeometry(radialSegments: number): THREE.LatheGeometry {
  const points: THREE.Vector2[] = [];
  const rOuter = 0.675;
  const rInner = 0.615;
  const domeSteps = 18;

  // Inner cavity floor
  for (let i = 0; i <= domeSteps; i++) {
    const theta = (i / domeSteps) * (Math.PI / 2);
    const x = Math.sin(theta) * rInner;
    const y = -0.68 - Math.cos(theta) * rInner;
    points.push(new THREE.Vector2(x, y));
  }
  points.push(new THREE.Vector2(rInner, 0.1));
  // Top stepped snap-fit rim
  points.push(new THREE.Vector2(rOuter * 0.94, 0.12));
  points.push(new THREE.Vector2(rOuter * 0.94, 0.02));
  points.push(new THREE.Vector2(rOuter, -0.04));
  // Outer porcelain body wall down to base dome
  points.push(new THREE.Vector2(rOuter, -0.68));
  for (let i = domeSteps; i >= 0; i--) {
    const theta = (i / domeSteps) * (Math.PI / 2);
    const x = Math.sin(theta) * rOuter;
    const y = -0.68 - Math.cos(theta) * rOuter;
    points.push(new THREE.Vector2(x, y));
  }

  return new THREE.LatheGeometry(points, radialSegments);
}

export function MediServeConceptDRig({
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
  const upperCapRef = React.useRef<THREE.Group>(null);
  const lowerBodyRef = React.useRef<THREE.Group>(null);
  const platformRef = React.useRef<THREE.Group>(null);
  const particlesRef = React.useRef<THREE.InstancedMesh>(null);

  const radialSegments = isMobile ? 36 : 56;
  const particleCount = isMobile ? 48 : 96;

  // Bake lightweight studio PMREM reflections once on mount and attach declaratively
  const envRT = React.useMemo(() => createStudioEnvironment(gl), [gl]);

  React.useEffect(() => {
    return () => {
      envRT.dispose();
    };
  }, [envRT]);

  const { capGeo, bodyGeo, bandTexture, shadowTexture } = React.useMemo(() => {
    return {
      capGeo: createUpperCapGeometry(radialSegments),
      bodyGeo: createLowerBodyGeometry(radialSegments),
      bandTexture: createCapsuleBandTexture(),
      shadowTexture: createSoftContactShadowTexture(),
    };
  }, [radialSegments]);

  React.useEffect(() => {
    return () => {
      capGeo.dispose();
      bodyGeo.dispose();
      bandTexture.dispose();
      shadowTexture.dispose();
    };
  }, [capGeo, bodyGeo, bandTexture, shadowTexture]);

  // Deterministic particle choreography seeds (blue & white clinical micro-spheres)
  const particleSeeds = React.useMemo<ParticleSeed[]>(() => {
    const palette = ["#0284C7", "#38BDF8", "#BAE6FD", "#FFFFFF", "#FFFFFF"];
    const seeds: ParticleSeed[] = [];

    for (let i = 0; i < particleCount; i++) {
      const t = i / particleCount;
      // Packed inside capsule interior at Scene 1
      const goldenAngle = i * 2.39996;
      const radial = 0.14 + ((i * 37) % 100) / 310;
      const yHome = -0.62 + t * 1.22;
      const homePos = new THREE.Vector3(
        Math.cos(goldenAngle) * radial,
        yHome,
        Math.sin(goldenAngle) * radial
      );

      // Scene 2: Choreographed horizontal double-helix & orbital wave between open halves
      const streamSign = i % 2 === 0 ? 1 : -1;
      const waveAngle = t * Math.PI * 4.5;
      const waveRadius = 0.42 + (i % 5) * 0.14;
      const targetPos = new THREE.Vector3(
        Math.cos(waveAngle) * waveRadius * 0.72,
        -0.95 + t * 1.9,
        Math.sin(waveAngle) * waveRadius * streamSign
      );

      seeds.push({
        homePos,
        targetPos,
        phase: i * 0.41,
        scale: 0.042 + (i % 4) * 0.012,
        colorHex: palette[i % palette.length]!,
      });
    }
    return seeds;
  }, [particleCount]);

  // Initialize InstancedMesh colors once
  React.useEffect(() => {
    const mesh = particlesRef.current;
    if (!mesh) return;
    const color = new THREE.Color();
    particleSeeds.forEach((seed, i) => {
      color.set(seed.colorHex);
      mesh.setColorAt(i, color);
    });
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  }, [particleSeeds]);

  const dummyRef = React.useRef<THREE.Object3D | null>(null);
  const vecRef = React.useRef<THREE.Vector3 | null>(null);

  useFrame((state) => {
    const scroll = scrollRef.current;
    const rawProgress = scroll?.progress ?? 0;
    // Reduced-motion defaults to a crisp open preview on scroll without oscillation
    const p = THREE.MathUtils.clamp(rawProgress, 0, 1);
    const dragYaw = scroll?.dragYaw ?? 0;
    const dragPitch = scroll?.dragPitch ?? 0;
    const elapsed = reducedMotion ? 0 : state.clock.elapsedTime;

    // 1. Coordinated Camera Approach & Perspective Shift (Scene 1 -> Scene 2)
    // Scene 1: Upright studio hero framing right of editorial typography on desktop,
    // and framed cleanly in the upper studio area above the card on mobile.
    const s1CamX = isMobile ? 0 : -0.82;
    const s1CamY = isMobile ? 0.15 : 0.48;
    const s1CamZ = isMobile ? 8.6 : 5.75;
    const s1LookX = isMobile ? 0 : -0.92;
    const s1LookY = isMobile ? -0.95 : 0.05;

    // Scene 2: Smooth approach, subtle orbital pan as capsule opens horizontally
    const pCam = THREE.MathUtils.smoothstep(p, 0.05, 0.85);
    const s2CamX = isMobile ? 0 : 0.42;
    const s2CamY = isMobile ? 0.25 : 0.28;
    const s2CamZ = isMobile ? 6.8 : 4.65;
    const s2LookX = isMobile ? 0 : -0.35;
    const s2LookY = isMobile ? -0.45 : 0.05;

    const parallaxX = reducedMotion ? 0 : state.pointer.x * 0.24;
    const parallaxY = reducedMotion ? 0 : state.pointer.y * 0.14;

    const targetCamX = THREE.MathUtils.lerp(s1CamX, s2CamX, pCam) + parallaxX;
    const targetCamY = THREE.MathUtils.lerp(s1CamY, s2CamY, pCam) + parallaxY;
    const targetCamZ = THREE.MathUtils.lerp(s1CamZ, s2CamZ, pCam);

    state.camera.position.x = THREE.MathUtils.lerp(state.camera.position.x, targetCamX, 0.08);
    state.camera.position.y = THREE.MathUtils.lerp(state.camera.position.y, targetCamY, 0.08);
    state.camera.position.z = THREE.MathUtils.lerp(state.camera.position.z, targetCamZ, 0.08);

    const lookX = THREE.MathUtils.lerp(s1LookX, s2LookX, pCam);
    const lookY = THREE.MathUtils.lerp(s1LookY, s2LookY, pCam);
    state.camera.lookAt(lookX, lookY, 0);

    // 2. Capsule Rotation from Hero Tilt -> Horizontal Composition (Scene 1 -> Scene 2)
    const capsule = capsuleGroupRef.current;
    if (capsule) {
      const rotProgress = THREE.MathUtils.smoothstep(p, 0.05, 0.36);
      const baseTiltZ = THREE.MathUtils.lerp(-0.24, -Math.PI / 2, rotProgress);
      const gentleSpinY = reducedMotion ? 0.2 : Math.sin(elapsed * 0.45) * 0.18 + elapsed * 0.12;
      const targetRotY = gentleSpinY + dragYaw;
      const targetRotX = THREE.MathUtils.clamp(dragPitch, -0.45, 0.45) + rotProgress * 0.16;

      capsule.rotation.z = THREE.MathUtils.lerp(capsule.rotation.z, baseTiltZ, 0.12);
      capsule.rotation.y = THREE.MathUtils.lerp(capsule.rotation.y, targetRotY, 0.12);
      capsule.rotation.x = THREE.MathUtils.lerp(capsule.rotation.x, targetRotX, 0.12);

      const floatY = reducedMotion ? 0 : Math.sin(elapsed * 1.1) * 0.055 * (1 - rotProgress * 0.4);
      const sceneYOffset = THREE.MathUtils.lerp(isMobile ? 0.38 : 0.18, 0.06, rotProgress);
      capsule.position.y = THREE.MathUtils.lerp(capsule.position.y, sceneYOffset + floatY, 0.12);
    }

    // 3. Reversible Capsule Half Separation (Scene 2: 14% -> 58% scroll)
    const splitProgress = THREE.MathUtils.smoothstep(p, 0.14, 0.58);
    const separation = splitProgress * 1.18;

    if (upperCapRef.current) {
      upperCapRef.current.position.y = THREE.MathUtils.lerp(
        upperCapRef.current.position.y,
        separation,
        0.12
      );
    }
    if (lowerBodyRef.current) {
      lowerBodyRef.current.position.y = THREE.MathUtils.lerp(
        lowerBodyRef.current.position.y,
        -separation,
        0.12
      );
    }

    // 4. Platform gently recedes as capsule enters horizontal zero-gravity Scene 2
    if (platformRef.current) {
      const platformHide = THREE.MathUtils.smoothstep(p, 0.1, 0.42);
      platformRef.current.position.y = THREE.MathUtils.lerp(-1.42, -3.2, platformHide);
      const s = THREE.MathUtils.lerp(1, 0.72, platformHide);
      platformRef.current.scale.setScalar(s);
    }

    // 5. Choreographed Blue & White Particles (1 draw call via InstancedMesh)
    const particles = particlesRef.current;
    if (particles) {
      if (!dummyRef.current) dummyRef.current = new THREE.Object3D();
      if (!vecRef.current) vecRef.current = new THREE.Vector3();
      const dummy = dummyRef.current;
      const vec = vecRef.current;
      const bloom = THREE.MathUtils.smoothstep(p, 0.16, 0.65);

      for (let i = 0; i < particleSeeds.length; i++) {
        const seed = particleSeeds[i]!;
        vec.lerpVectors(seed.homePos, seed.targetPos, bloom);

        if (!reducedMotion) {
          const amp = 0.015 + bloom * 0.045;
          vec.x += Math.sin(elapsed * 1.3 + seed.phase) * amp;
          vec.z += Math.cos(elapsed * 1.1 + seed.phase) * amp;
        }

        dummy.position.copy(vec);
        const s = seed.scale * (0.85 + bloom * 0.35);
        dummy.scale.setScalar(s);
        dummy.updateMatrix();
        particles.setMatrixAt(i, dummy.matrix);
      }
      particles.instanceMatrix.needsUpdate = true;
    }
  });

  return (
    <>
      <primitive object={envRT.texture} attach="environment" />
      <color attach="background" args={["#F8FAFC"]} />
      <fog attach="fog" args={["#F8FAFC", 11, 24]} />

      {/* Apple-Inspired Bright Studio Lighting */}
      <ambientLight intensity={0.85} color="#FFFFFF" />
      <hemisphereLight args={["#FFFFFF", "#E2E8F0", 0.75]} />
      <directionalLight position={[4.5, 7, 5]} intensity={1.75} color="#FFFFFF" />
      <directionalLight position={[-5, 3, 2]} intensity={0.9} color="#BAE6FD" />
      <pointLight position={[2.5, -1.5, 3.5]} intensity={1.1} color="#E0F2FE" distance={12} />

      {/* Precision Pharmaceutical Capsule Assembly */}
      <group ref={capsuleGroupRef} position={[0, 0.18, 0]} rotation={[0, 0, -0.24]}>
        {/* Upper Half: Frosted Translucent Sky-Blue Glass Cap */}
        <group ref={upperCapRef}>
          <mesh geometry={capGeo}>
            <meshPhysicalMaterial
              color="#7DD3FC"
              transparent
              opacity={0.62}
              roughness={0.09}
              metalness={0.04}
              clearcoat={1}
              clearcoatRoughness={0.06}
              reflectivity={0.95}
              envMapIntensity={1.65}
              depthWrite={false}
              side={THREE.DoubleSide}
            />
          </mesh>

          {/* Laser-etched Ocean Blue collar band */}
          <mesh position={[0, 0.24, 0]}>
            <cylinderGeometry args={[0.724, 0.724, 0.16, radialSegments, 1, true]} />
            <meshStandardMaterial
              map={bandTexture}
              transparent
              roughness={0.25}
              metalness={0.1}
              depthWrite={false}
            />
          </mesh>
        </group>

        {/* Lower Half: Polished Pearl Ceramic Body */}
        <group ref={lowerBodyRef}>
          <mesh geometry={bodyGeo}>
            <meshPhysicalMaterial
              color="#FFFFFF"
              roughness={0.14}
              metalness={0.03}
              clearcoat={0.95}
              clearcoatRoughness={0.09}
              envMapIntensity={1.3}
            />
          </mesh>
        </group>

        {/* Choreographed Blue & White Clinical Particles */}
        <instancedMesh ref={particlesRef} args={[undefined, undefined, particleCount]}>
          <sphereGeometry args={[1, 14, 12]} />
          <meshPhysicalMaterial
            roughness={0.12}
            metalness={0.08}
            clearcoat={0.95}
            clearcoatRoughness={0.08}
            envMapIntensity={1.4}
          />
        </instancedMesh>
      </group>

      {/* Stepped Cloud-White & Brushed-Silver Display Platform */}
      <group ref={platformRef} position={[0, -1.42, 0]}>
        {/* Soft studio floor contact shadow */}
        <mesh position={[0, -0.11, 0]} rotation={[-Math.PI / 2, 0, 0]}>
          <planeGeometry args={[4.8, 4.8]} />
          <meshBasicMaterial map={shadowTexture} transparent depthWrite={false} />
        </mesh>

        {/* Outer matte Cloud White plinth */}
        <mesh position={[0, -0.04, 0]}>
          <cylinderGeometry args={[1.65, 1.78, 0.14, radialSegments]} />
          <meshPhysicalMaterial
            color="#F1F5F9"
            roughness={0.32}
            metalness={0.08}
            clearcoat={0.45}
          />
        </mesh>

        {/* Inner brushed silver/pearl inset disc */}
        <mesh position={[0, 0.04, 0]}>
          <cylinderGeometry args={[1.36, 1.42, 0.05, radialSegments]} />
          <meshPhysicalMaterial color="#FFFFFF" roughness={0.18} metalness={0.16} clearcoat={0.8} />
        </mesh>

        {/* Precision Ocean Blue hairline ring */}
        <mesh position={[0, 0.068, 0]} rotation={[Math.PI / 2, 0, 0]}>
          <torusGeometry args={[1.38, 0.014, 12, radialSegments]} />
          <meshStandardMaterial color="#0284C7" roughness={0.22} metalness={0.35} />
        </mesh>
      </group>
    </>
  );
}
