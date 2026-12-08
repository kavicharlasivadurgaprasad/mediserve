"use client";

import * as React from "react";
import { useFrame } from "@react-three/fiber";
import { Float } from "@react-three/drei/core/Float";
import * as THREE from "three";
import { createBottleLabelTexture } from "@/lib/webgl";

export interface SceneScrollState {
  progress: number;
  dragYaw: number;
  dragPitch: number;
}

interface CapsuleSpec {
  id: string;
  basePos: [number, number, number];
  rot: [number, number, number];
  scale: number;
  speed: number;
  accentColor: string;
}

const CAPSULE_SPECS: CapsuleSpec[] = [
  {
    id: "c1",
    basePos: [-2.2, 1.15, 0.7],
    rot: [0.6, 0.4, 0.3],
    scale: 0.9,
    speed: 1.1,
    accentColor: "#10B981",
  },
  {
    id: "c2",
    basePos: [2.15, 1.35, -0.4],
    rot: [-0.4, 0.9, 0.5],
    scale: 0.85,
    speed: 0.95,
    accentColor: "#6EE7B7",
  },
  {
    id: "c3",
    basePos: [-1.85, -0.95, 1.1],
    rot: [0.3, -0.6, 0.9],
    scale: 0.78,
    speed: 1.25,
    accentColor: "#34D399",
  },
  {
    id: "c4",
    basePos: [2.35, -0.8, 0.9],
    rot: [-0.7, 0.2, -0.4],
    scale: 0.82,
    speed: 1.0,
    accentColor: "#059669",
  },
  {
    id: "c5",
    basePos: [-0.95, 1.95, -1.2],
    rot: [0.9, 0.3, -0.6],
    scale: 0.68,
    speed: 0.85,
    accentColor: "#A7F3D0",
  },
  {
    id: "c6",
    basePos: [1.35, -1.45, -0.9],
    rot: [0.2, 1.1, 0.3],
    scale: 0.72,
    speed: 1.15,
    accentColor: "#10B981",
  },
  {
    id: "c7",
    basePos: [-2.85, 0.1, -1.4],
    rot: [-0.5, -0.3, 0.7],
    scale: 0.62,
    speed: 0.9,
    accentColor: "#6EE7B7",
  },
  {
    id: "c8",
    basePos: [2.9, 0.35, -1.3],
    rot: [0.4, -0.8, 0.2],
    scale: 0.64,
    speed: 1.05,
    accentColor: "#34D399",
  },
];

function TwoToneCapsule({
  spec,
  scrollRef,
  reducedMotion,
}: {
  spec: CapsuleSpec;
  scrollRef: React.RefObject<SceneScrollState>;
  reducedMotion: boolean;
}) {
  const groupRef = React.useRef<THREE.Group>(null);

  useFrame((state, delta) => {
    const g = groupRef.current;
    if (!g) return;
    const p = scrollRef.current?.progress ?? 0;

    // Expand capsules gently during middle chapters, orbit neatly near end
    const radialSpread = 1 + Math.sin(p * Math.PI) * 0.32;
    const t = reducedMotion ? 0 : state.clock.elapsedTime * spec.speed;
    const targetX = spec.basePos[0] * radialSpread + Math.sin(t * 0.7) * 0.14;
    const targetY = spec.basePos[1] + Math.cos(t * 0.9) * 0.16 - p * 0.15;
    const targetZ = spec.basePos[2] + Math.sin(t * 0.5) * 0.12;

    g.position.x = THREE.MathUtils.lerp(g.position.x, targetX, 0.08);
    g.position.y = THREE.MathUtils.lerp(g.position.y, targetY, 0.08);
    g.position.z = THREE.MathUtils.lerp(g.position.z, targetZ, 0.08);

    if (!reducedMotion) {
      g.rotation.x += delta * 0.28 * spec.speed;
      g.rotation.y += delta * 0.36 * spec.speed;
    }
  });

  return (
    <group ref={groupRef} position={spec.basePos} rotation={spec.rot} scale={spec.scale}>
      {/* Emerald / Mint Half */}
      <mesh position={[0, 0.13, 0]} castShadow>
        <capsuleGeometry args={[0.14, 0.18, 12, 24]} />
        <meshPhysicalMaterial
          color={spec.accentColor}
          roughness={0.22}
          metalness={0.08}
          clearcoat={0.8}
          clearcoatRoughness={0.18}
        />
      </mesh>
      {/* Silver / Pearl Half */}
      <mesh position={[0, -0.11, 0]} castShadow>
        <capsuleGeometry args={[0.136, 0.17, 12, 24]} />
        <meshPhysicalMaterial
          color="#E2E8F0"
          roughness={0.18}
          metalness={0.18}
          clearcoat={0.9}
          clearcoatRoughness={0.12}
        />
      </mesh>
    </group>
  );
}

function HealthcareCrossEmblem({ reducedMotion }: { reducedMotion: boolean }) {
  const ref = React.useRef<THREE.Group>(null);
  useFrame((state) => {
    if (!ref.current || reducedMotion) return;
    ref.current.rotation.y = Math.sin(state.clock.elapsedTime * 0.6) * 0.35;
    ref.current.position.y = 1.48 + Math.sin(state.clock.elapsedTime * 1.1) * 0.08;
  });

  return (
    <group ref={ref} position={[-1.45, 1.48, 0.55]} rotation={[0.15, 0.4, -0.1]}>
      <mesh>
        <boxGeometry args={[0.42, 0.14, 0.12]} />
        <meshPhysicalMaterial
          color="#34D399"
          emissive="#065F46"
          emissiveIntensity={0.35}
          roughness={0.18}
          metalness={0.35}
          clearcoat={0.9}
        />
      </mesh>
      <mesh>
        <boxGeometry args={[0.14, 0.42, 0.12]} />
        <meshPhysicalMaterial
          color="#34D399"
          emissive="#065F46"
          emissiveIntensity={0.35}
          roughness={0.18}
          metalness={0.35}
          clearcoat={0.9}
        />
      </mesh>
    </group>
  );
}

export function MediServe3DRig({
  scrollRef,
  isMobile,
  reducedMotion,
}: {
  scrollRef: React.RefObject<SceneScrollState>;
  isMobile: boolean;
  reducedMotion: boolean;
}) {
  const rigRef = React.useRef<THREE.Group>(null);
  const bottleRef = React.useRef<THREE.Group>(null);
  const ring1Ref = React.useRef<THREE.Mesh>(null);
  const ring2Ref = React.useRef<THREE.Mesh>(null);

  const labelTexture = React.useMemo(() => createBottleLabelTexture(), []);

  React.useEffect(() => {
    return () => {
      labelTexture.dispose();
    };
  }, [labelTexture]);

  const capsules = React.useMemo(
    () => (isMobile ? CAPSULE_SPECS.slice(0, 5) : CAPSULE_SPECS),
    [isMobile]
  );

  useFrame((state, delta) => {
    const scroll = scrollRef.current;
    const p = scroll?.progress ?? 0;
    const dragYaw = scroll?.dragYaw ?? 0;
    const dragPitch = scroll?.dragPitch ?? 0;

    // 1. Scroll-driven cinematic camera composition across 5 chapters
    let targetCamX = isMobile ? 0 : -0.65;
    let targetCamY = 0.35;
    let targetCamZ = isMobile ? 7.2 : 5.8;
    let targetLookX = isMobile ? 0 : -0.95;

    if (p < 0.25) {
      // Intro -> Discovery transition
      const k = p / 0.25;
      targetCamX = THREE.MathUtils.lerp(isMobile ? 0 : -0.65, isMobile ? 0 : -1.05, k);
      targetCamY = THREE.MathUtils.lerp(0.35, 0.25, k);
      targetCamZ = THREE.MathUtils.lerp(isMobile ? 7.2 : 5.8, isMobile ? 6.6 : 5.2, k);
      targetLookX = THREE.MathUtils.lerp(isMobile ? 0 : -0.95, isMobile ? 0 : -0.55, k);
    } else if (p < 0.55) {
      // Discovery -> Pharmacist Label Spotlight
      const k = (p - 0.25) / 0.3;
      targetCamX = THREE.MathUtils.lerp(isMobile ? 0 : -1.05, isMobile ? 0 : 0.75, k);
      targetCamY = THREE.MathUtils.lerp(0.25, 0.42, k);
      targetCamZ = THREE.MathUtils.lerp(isMobile ? 6.6 : 5.2, isMobile ? 5.9 : 4.5, k);
      targetLookX = THREE.MathUtils.lerp(isMobile ? 0 : -0.55, isMobile ? 0 : 0.45, k);
    } else if (p < 0.82) {
      // Verification -> Doorstep Orbital Delivery
      const k = (p - 0.55) / 0.27;
      targetCamX = THREE.MathUtils.lerp(isMobile ? 0 : 0.75, isMobile ? 0 : -0.75, k);
      targetCamY = THREE.MathUtils.lerp(0.42, 0.95, k);
      targetCamZ = THREE.MathUtils.lerp(isMobile ? 5.9 : 4.5, isMobile ? 6.8 : 5.4, k);
      targetLookX = THREE.MathUtils.lerp(isMobile ? 0 : 0.45, isMobile ? 0 : -0.45, k);
    } else {
      // Delivery -> Final Get Started Showcase
      const k = (p - 0.82) / 0.18;
      targetCamX = THREE.MathUtils.lerp(isMobile ? 0 : -0.75, 0, k);
      targetCamY = THREE.MathUtils.lerp(0.95, 0.25, k);
      targetCamZ = THREE.MathUtils.lerp(isMobile ? 6.8 : 5.4, isMobile ? 6.8 : 5.6, k);
      targetLookX = THREE.MathUtils.lerp(isMobile ? 0 : -0.45, 0, k);
    }

    // Pointer parallax (subtle & smooth)
    const parallaxX = reducedMotion ? 0 : state.pointer.x * 0.35;
    const parallaxY = reducedMotion ? 0 : state.pointer.y * 0.22;

    state.camera.position.x = THREE.MathUtils.lerp(
      state.camera.position.x,
      targetCamX + parallaxX,
      0.06
    );
    state.camera.position.y = THREE.MathUtils.lerp(
      state.camera.position.y,
      targetCamY + parallaxY,
      0.06
    );
    state.camera.position.z = THREE.MathUtils.lerp(state.camera.position.z, targetCamZ, 0.06);
    state.camera.lookAt(targetLookX, 0.1, 0);

    // 2. Bottle slow rotation + scroll choreography + user drag rotation
    if (bottleRef.current) {
      const autoSpin = reducedMotion ? 0 : state.clock.elapsedTime * 0.22;
      const scrollSpin = p * Math.PI * 2.1;
      const desiredY = autoSpin + scrollSpin + dragYaw;
      const desiredX = THREE.MathUtils.clamp(dragPitch, -0.45, 0.45) + Math.sin(p * Math.PI) * 0.12;

      bottleRef.current.rotation.y = THREE.MathUtils.lerp(
        bottleRef.current.rotation.y,
        desiredY,
        0.12
      );
      bottleRef.current.rotation.x = THREE.MathUtils.lerp(
        bottleRef.current.rotation.x,
        desiredX,
        0.12
      );
    }

    // 3. Orbital rings slow precession
    if (!reducedMotion) {
      if (ring1Ref.current) ring1Ref.current.rotation.z += delta * 0.18;
      if (ring2Ref.current) ring2Ref.current.rotation.z -= delta * 0.12;
    }

    if (rigRef.current && !reducedMotion) {
      rigRef.current.position.y = Math.sin(state.clock.elapsedTime * 0.9) * 0.06;
    }
  });

  return (
    <>
      <color attach="background" args={["#031410"]} />
      <fog attach="fog" args={["#031410", 7.5, 16]} />

      {/* Studio Procedural Lighting (lightweight, zero external HDRI requests) */}
      <ambientLight intensity={0.62} color="#D1FAE5" />
      <hemisphereLight args={["#ECFDF5", "#02100C", 0.9]} />
      <directionalLight position={[4.5, 6, 4.5]} intensity={2.4} color="#FFFFFF" />
      <directionalLight position={[-4, 3, -3]} intensity={1.15} color="#A7F3D0" />
      <pointLight position={[-4, 2.5, 2.5]} intensity={2.8} color="#6EE7B7" distance={14} />
      <pointLight position={[3, -2, -2.5]} intensity={2.0} color="#10B981" distance={12} />

      <group ref={rigRef}>
        {/* Branded MediServe 3D Medicine Bottle */}
        <Float
          speed={reducedMotion ? 0 : 1.4}
          rotationIntensity={reducedMotion ? 0 : 0.06}
          floatIntensity={reducedMotion ? 0 : 0.22}
        >
          <group ref={bottleRef} position={[0, 0.15, 0]}>
            {/* Glass Bottle Body */}
            <mesh position={[0, -0.15, 0]} castShadow receiveShadow>
              <cylinderGeometry args={[0.66, 0.68, 1.56, 48]} />
              <meshPhysicalMaterial
                color="#093B2E"
                roughness={0.14}
                metalness={0.12}
                clearcoat={1}
                clearcoatRoughness={0.1}
                reflectivity={0.9}
              />
            </mesh>

            {/* Tapered Bottle Shoulder */}
            <mesh position={[0, 0.74, 0]} castShadow>
              <cylinderGeometry args={[0.38, 0.66, 0.24, 48]} />
              <meshPhysicalMaterial
                color="#093B2E"
                roughness={0.14}
                metalness={0.12}
                clearcoat={1}
                clearcoatRoughness={0.1}
              />
            </mesh>

            {/* Brushed Silver Neck Collar */}
            <mesh position={[0, 0.92, 0]} castShadow>
              <cylinderGeometry args={[0.39, 0.39, 0.12, 40]} />
              <meshStandardMaterial color="#CBD5E1" metalness={0.85} roughness={0.22} />
            </mesh>

            {/* Precision Dark Emerald Cap */}
            <mesh position={[0, 1.12, 0]} castShadow>
              <cylinderGeometry args={[0.42, 0.42, 0.32, 48]} />
              <meshPhysicalMaterial
                color="#064E3B"
                roughness={0.28}
                metalness={0.2}
                clearcoat={0.75}
              />
            </mesh>

            {/* Mint Ring Accent on Cap (horizontal watch-bezel collar) */}
            <mesh position={[0, 0.99, 0]} rotation={[Math.PI / 2, 0, 0]}>
              <torusGeometry args={[0.425, 0.018, 12, 48]} />
              <meshStandardMaterial
                color="#6EE7B7"
                emissive="#10B981"
                emissiveIntensity={0.7}
                roughness={0.2}
              />
            </mesh>

            {/* Wraparound Branded MediServe Label (front-facing toward camera) */}
            <mesh position={[0, -0.16, 0]} rotation={[0, -Math.PI * 0.5, 0]}>
              <cylinderGeometry args={[0.668, 0.678, 1.02, 48, 1, true]} />
              <meshStandardMaterial map={labelTexture} roughness={0.35} metalness={0.05} />
            </mesh>
          </group>
        </Float>

        {/* Sculpted 3D Healthcare Cross */}
        <HealthcareCrossEmblem reducedMotion={reducedMotion} />

        {/* Floating Two-Tone Capsules */}
        {capsules.map((spec) => (
          <TwoToneCapsule
            key={spec.id}
            spec={spec}
            scrollRef={scrollRef}
            reducedMotion={reducedMotion}
          />
        ))}

        {/* Precision Circular Display Platform & Orbital Rings */}
        <group position={[0, -1.28, 0]}>
          <mesh receiveShadow>
            <cylinderGeometry args={[1.62, 1.78, 0.14, 64]} />
            <meshPhysicalMaterial
              color="#07271F"
              roughness={0.22}
              metalness={0.45}
              clearcoat={0.6}
            />
          </mesh>
          <mesh position={[0, 0.08, 0]}>
            <cylinderGeometry args={[1.38, 1.46, 0.05, 64]} />
            <meshStandardMaterial color="#94A3B8" metalness={0.78} roughness={0.25} />
          </mesh>

          <mesh ref={ring1Ref} position={[0, 0.12, 0]} rotation={[Math.PI / 2, 0, 0]}>
            <torusGeometry args={[2.15, 0.016, 16, 96]} />
            <meshStandardMaterial
              color="#6EE7B7"
              emissive="#10B981"
              emissiveIntensity={0.65}
              roughness={0.25}
            />
          </mesh>

          <mesh ref={ring2Ref} position={[0, 0.42, 0]} rotation={[Math.PI / 2.35, 0.28, 0]}>
            <torusGeometry args={[2.65, 0.012, 16, 96]} />
            <meshStandardMaterial color="#94A3B8" metalness={0.7} roughness={0.3} />
          </mesh>
        </group>
      </group>
    </>
  );
}
