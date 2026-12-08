"use client";

import * as React from "react";
import { useFrame, useThree } from "@react-three/fiber";
import * as THREE from "three";
import {
  createSapphireStudioEnvironment,
  createSoftContactShadowTexture,
  createTitaniumBrandTexture,
} from "@/lib/webgl";

export interface SceneScrollState {
  progress: number;
  introProgress: number;
  dragYaw: number;
  dragPitch: number;
  invalidate?: () => void;
}

interface ParticleSeed {
  homePos: THREE.Vector3;
  haloPos: THREE.Vector3;
  crossPos: THREE.Vector3;
  phase: number;
  scale: number;
  colorHex: string;
}

/**
 * First Half: Polished Titanium with dark sapphire-blue metallic finish & stepped snap lip.
 */
function createTitaniumHalfGeometry(radialSegments: number): THREE.LatheGeometry {
  const points: THREE.Vector2[] = [];
  const rOuter = 0.675;
  const rInner = 0.61;
  const domeSteps = 20;

  // Inner cavity floor
  for (let i = 0; i <= domeSteps; i++) {
    const theta = (i / domeSteps) * (Math.PI / 2);
    points.push(new THREE.Vector2(Math.sin(theta) * rInner, -0.68 - Math.cos(theta) * rInner));
  }
  points.push(new THREE.Vector2(rInner, 0.14));
  // Precision stepped locking lip
  points.push(new THREE.Vector2(rOuter * 0.935, 0.16));
  points.push(new THREE.Vector2(rOuter * 0.935, 0.03));
  points.push(new THREE.Vector2(rOuter, -0.02));
  // Outer titanium barrel down to base hemisphere
  points.push(new THREE.Vector2(rOuter, -0.68));
  for (let i = domeSteps; i >= 0; i--) {
    const theta = (i / domeSteps) * (Math.PI / 2);
    points.push(new THREE.Vector2(Math.sin(theta) * rOuter, -0.68 - Math.cos(theta) * rOuter));
  }

  return new THREE.LatheGeometry(points, radialSegments);
}

/**
 * Second Half: Transparent Sapphire-Blue Crystal Glass Dome with realistic wall thickness.
 */
function createCrystalHalfGeometry(radialSegments: number): THREE.LatheGeometry {
  const points: THREE.Vector2[] = [];
  const r = 0.725;
  const domeSteps = 20;

  // Outer crystal dome
  for (let i = 0; i <= domeSteps; i++) {
    const theta = (i / domeSteps) * (Math.PI / 2);
    points.push(new THREE.Vector2(Math.sin(theta) * r, 0.68 + Math.cos(theta) * r));
  }
  // Outer skirt down to beveled crystal lip
  points.push(new THREE.Vector2(r, 0.14));
  points.push(new THREE.Vector2(r * 0.975, 0.09));
  points.push(new THREE.Vector2(r, 0.04));
  points.push(new THREE.Vector2(r * 0.96, -0.01));
  points.push(new THREE.Vector2(r * 0.915, 0.02));
  // Inner crystal wall back up into dome
  points.push(new THREE.Vector2(r * 0.915, 0.66));
  for (let i = domeSteps; i >= 0; i--) {
    const theta = (i / domeSteps) * (Math.PI / 2);
    points.push(
      new THREE.Vector2(Math.sin(theta) * (r * 0.915), 0.66 + Math.cos(theta) * (r * 0.915))
    );
  }

  return new THREE.LatheGeometry(points, radialSegments);
}

/**
 * Generates deterministic coordinates forming a 3D MediServe Healthcare Cross (+)
 * surrounded by an outer clinical orbital halo.
 */
function buildParticleSeeds(count: number): ParticleSeed[] {
  const palette = ["#2563EB", "#7DD3FC", "#F8FAFC", "#60A5FA", "#F8FAFC"];
  const seeds: ParticleSeed[] = [];

  const crossCount = Math.floor(count * 0.76);
  const ringCount = count - crossCount;
  const barSamples = Math.max(4, Math.floor(crossCount / 6));

  for (let i = 0; i < count; i++) {
    const t = i / count;
    const goldenAngle = i * 2.39996;
    const radial = 0.12 + ((i * 41) % 100) / 300;

    // 1. Interior core position inside sealed capsule
    const homePos = new THREE.Vector3(
      Math.cos(goldenAngle) * radial,
      -0.55 + t * 1.12,
      Math.sin(goldenAngle) * radial
    );

    // 2. Coordinated expanding halo emergence
    const haloAngle = t * Math.PI * 6;
    const haloRadius = 0.48 + (i % 5) * 0.16;
    const haloPos = new THREE.Vector3(
      Math.cos(haloAngle) * haloRadius * 0.9,
      Math.sin(haloAngle * 0.5) * 0.65,
      Math.sin(haloAngle) * haloRadius * 0.9
    );

    // 3. Crisp 3D MediServe Healthcare Cross (+) & outer orbital precision ring
    let crossPos: THREE.Vector3;
    if (i < crossCount) {
      const halfArm = Math.floor(crossCount / 2);
      const isVerticalArm = i < halfArm;
      const localIdx = isVerticalArm ? i : i - halfArm;
      const lane = (localIdx % 3) - 1; // -1, 0, +1 across bar thickness
      const stepAlong = Math.floor(localIdx / 3);
      const stepDenom = Math.max(1, barSamples - 1);
      const coord = (stepAlong / stepDenom - 0.5) * 1.44;
      const laneOffset = lane * 0.115;
      const depthLayer = (((i * 7) % 5) - 2) * 0.032;

      if (isVerticalArm) {
        crossPos = new THREE.Vector3(laneOffset, coord, depthLayer);
      } else {
        crossPos = new THREE.Vector3(coord, laneOffset, depthLayer);
      }
    } else {
      const rIdx = i - crossCount;
      const theta = (rIdx / Math.max(1, ringCount)) * Math.PI * 2;
      const radius = 1.06;
      crossPos = new THREE.Vector3(
        Math.cos(theta) * radius,
        Math.sin(theta) * radius,
        Math.sin(theta * 2) * 0.06
      );
    }

    seeds.push({
      homePos,
      haloPos,
      crossPos,
      phase: i * 0.37,
      scale: i < crossCount ? 0.048 + (i % 3) * 0.01 : 0.036,
      colorHex: palette[i % palette.length]!,
    });
  }

  return seeds;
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
  const centerRingRef = React.useRef<THREE.Mesh>(null);
  const platformRef = React.useRef<THREE.Group>(null);
  const particlesGroupRef = React.useRef<THREE.Group>(null);
  const particlesRef = React.useRef<THREE.InstancedMesh>(null);

  const spotLightRef = React.useRef<THREE.SpotLight>(null);
  const sweepLightRef = React.useRef<THREE.PointLight>(null);
  const bgColorRef = React.useRef<THREE.Color>(new THREE.Color("#080D19"));
  const fogRef = React.useRef<THREE.Fog>(null);
  const sceneBgRef = React.useRef<THREE.Color>(null);

  const radialSegments = isMobile ? 32 : 52;
  const particleCount = isMobile ? 52 : 100;

  const envRT = React.useMemo(() => createSapphireStudioEnvironment(gl), [gl]);

  const { titaniumGeo, crystalGeo, brandTexture, shadowTexture } = React.useMemo(() => {
    return {
      titaniumGeo: createTitaniumHalfGeometry(radialSegments),
      crystalGeo: createCrystalHalfGeometry(radialSegments),
      brandTexture: createTitaniumBrandTexture(),
      shadowTexture: createSoftContactShadowTexture(),
    };
  }, [radialSegments]);

  React.useEffect(() => {
    return () => {
      envRT.dispose();
      titaniumGeo.dispose();
      crystalGeo.dispose();
      brandTexture.dispose();
      shadowTexture.dispose();
    };
  }, [envRT, titaniumGeo, crystalGeo, brandTexture, shadowTexture]);

  const particleSeeds = React.useMemo(() => buildParticleSeeds(particleCount), [particleCount]);

  React.useEffect(() => {
    const mesh = particlesRef.current;
    if (!mesh) return;
    const c = new THREE.Color();
    particleSeeds.forEach((s, idx) => {
      c.set(s.colorHex);
      mesh.setColorAt(idx, c);
    });
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  }, [particleSeeds]);

  const dummyRef = React.useRef<THREE.Object3D | null>(null);
  const vecRef = React.useRef<THREE.Vector3 | null>(null);
  const darkCol = React.useMemo(() => new THREE.Color("#080D19"), []);
  const navyCol = React.useMemo(() => new THREE.Color("#14243D"), []);
  const pearlCol = React.useMemo(() => new THREE.Color("#F8FAFC"), []);

  useFrame((state, delta) => {
    const scroll = scrollRef.current;
    const p = THREE.MathUtils.clamp(scroll?.progress ?? 0, 0, 1);
    const intro = THREE.MathUtils.clamp(scroll?.introProgress ?? 1, 0, 1);
    const dragYaw = scroll?.dragYaw ?? 0;
    const dragPitch = scroll?.dragPitch ?? 0;
    const elapsed = reducedMotion ? 0 : state.clock.elapsedTime;
    const damp = reducedMotion ? 1 : 1 - Math.exp(-9 * Math.min(delta, 0.12));

    // 1. Opening Spotlight & Controlled Metallic Light Sweep
    if (spotLightRef.current) {
      spotLightRef.current.intensity = THREE.MathUtils.lerp(0.25, 3.2, intro);
    }
    if (sweepLightRef.current) {
      const sweepT = reducedMotion ? 0.5 : intro;
      sweepLightRef.current.position.x = THREE.MathUtils.lerp(-4.2, 3.6, sweepT);
      sweepLightRef.current.position.y = THREE.MathUtils.lerp(-1.2, 2.2, sweepT);
      sweepLightRef.current.intensity =
        intro < 0.98 ? Math.sin(sweepT * Math.PI) * 3.8 : 1.1 + Math.sin(elapsed * 0.7) * 0.25;
    }

    // 2. Smooth Dark Sapphire (#080D19) -> Deep Navy (#14243D) -> Pearl White (#F8FAFC) Environment Transition
    if (p < 0.58) {
      const k = THREE.MathUtils.smoothstep(p, 0.05, 0.58);
      bgColorRef.current.lerpColors(darkCol, navyCol, k * 0.85);
    } else {
      const k = THREE.MathUtils.smoothstep(p, 0.58, 0.94);
      bgColorRef.current.lerpColors(navyCol, pearlCol, k);
    }
    if (sceneBgRef.current) sceneBgRef.current.copy(bgColorRef.current);
    if (fogRef.current) fogRef.current.color.copy(bgColorRef.current);

    // 3. Coordinated Camera Approach, Orbit & Scene-Aligned Framing
    const camApproach = THREE.MathUtils.smoothstep(intro, 0.1, 1.0);
    const s1CamX = isMobile ? 0 : -0.88;
    const s1CamY = isMobile ? 0.25 : 0.42;
    const s1CamZ = THREE.MathUtils.lerp(isMobile ? 9.6 : 7.0, isMobile ? 8.3 : 5.6, camApproach);
    const s1LookX = isMobile ? 0 : -0.95;
    const s1LookY = isMobile ? -0.82 : 0.05;

    // Scene 2A (left card -> stage on right), Scene 2B (right card -> cross on left), Scene 2C (left finale -> stage on right)
    const crossStage = THREE.MathUtils.smoothstep(p, 0.42, 0.66);
    const finaleReturn = THREE.MathUtils.smoothstep(p, 0.72, 0.94);

    let targetCamX = s1CamX;
    let targetLookX = s1LookX;
    if (!isMobile) {
      const splitCamX = THREE.MathUtils.lerp(-0.88, -0.72, THREE.MathUtils.smoothstep(p, 0.1, 0.4));
      const splitLookX = THREE.MathUtils.lerp(
        -0.95,
        -0.88,
        THREE.MathUtils.smoothstep(p, 0.1, 0.4)
      );
      const crossCamX = 0.85;
      const crossLookX = 0.95;
      const finaleCamX = -0.82;
      const finaleLookX = -0.96;

      targetCamX = THREE.MathUtils.lerp(
        THREE.MathUtils.lerp(splitCamX, crossCamX, crossStage),
        finaleCamX,
        finaleReturn
      );
      targetLookX = THREE.MathUtils.lerp(
        THREE.MathUtils.lerp(splitLookX, crossLookX, crossStage),
        finaleLookX,
        finaleReturn
      );
    }

    const pCam = THREE.MathUtils.smoothstep(p, 0.05, 0.88);
    const targetCamY = THREE.MathUtils.lerp(s1CamY, isMobile ? 0.3 : 0.22, pCam);
    const targetCamZ = THREE.MathUtils.lerp(s1CamZ, isMobile ? 8.1 : 6.45, pCam);
    const targetLookY = THREE.MathUtils.lerp(s1LookY, isMobile ? -0.35 : 0.04, pCam);

    const parallaxX = reducedMotion ? 0 : state.pointer.x * 0.24;
    const parallaxY = reducedMotion ? 0 : state.pointer.y * 0.14;

    state.camera.position.x = THREE.MathUtils.lerp(
      state.camera.position.x,
      targetCamX + parallaxX,
      damp
    );
    state.camera.position.y = THREE.MathUtils.lerp(
      state.camera.position.y,
      targetCamY + parallaxY,
      damp
    );
    state.camera.position.z = THREE.MathUtils.lerp(state.camera.position.z, targetCamZ, damp);
    state.camera.lookAt(targetLookX, targetLookY, 0);

    // 4. Capsule Levitation & Horizontal Rotation Choreography
    const capsule = capsuleGroupRef.current;
    const levitate = THREE.MathUtils.smoothstep(intro, 0.2, 1.0);
    const rotProgress = THREE.MathUtils.smoothstep(p, 0.04, 0.32);
    const dragFade = 1 - THREE.MathUtils.smoothstep(p, 0.08, 0.35);
    const floatY = reducedMotion ? 0 : Math.sin(elapsed * 1.15) * 0.065 * (1 - rotProgress * 0.35);
    const capsuleY = THREE.MathUtils.lerp(-0.22, isMobile ? 0.35 : 0.2, levitate) + floatY;

    if (capsule) {
      capsule.position.y = THREE.MathUtils.lerp(capsule.position.y, capsuleY, damp);
      const baseTiltZ = THREE.MathUtils.lerp(-0.22, -Math.PI / 2, rotProgress);
      const gentleSpinY = reducedMotion ? 0 : Math.sin(elapsed * 0.42) * 0.1;
      capsule.rotation.z = THREE.MathUtils.lerp(capsule.rotation.z, baseTiltZ, damp);
      capsule.rotation.y = THREE.MathUtils.lerp(
        capsule.rotation.y,
        gentleSpinY + dragYaw * dragFade,
        damp
      );
      capsule.rotation.x = THREE.MathUtils.lerp(
        capsule.rotation.x,
        THREE.MathUtils.clamp(dragPitch * dragFade, -0.45, 0.45) + rotProgress * 0.08,
        damp
      );
    }

    // 5. Independent Halves Separation + Illuminated Center Ring Release
    const splitProgress = THREE.MathUtils.smoothstep(p, 0.12, 0.48);
    const separation = splitProgress * 1.92;

    if (crystalHalfRef.current) {
      crystalHalfRef.current.position.y = THREE.MathUtils.lerp(
        crystalHalfRef.current.position.y,
        separation,
        damp
      );
    }
    if (titaniumHalfRef.current) {
      titaniumHalfRef.current.position.y = THREE.MathUtils.lerp(
        titaniumHalfRef.current.position.y,
        -separation,
        damp
      );
    }
    if (centerRingRef.current) {
      const ringFade = 1 - THREE.MathUtils.smoothstep(p, 0.12, 0.3);
      centerRingRef.current.scale.setScalar(0.95 + ringFade * 0.05 + (1 - ringFade) * 0.18);
      const mat = centerRingRef.current.material as THREE.MeshStandardMaterial;
      mat.opacity = ringFade;
      mat.emissiveIntensity = (0.6 + Math.sin(elapsed * 2) * 0.2) * ringFade;
    }

    // 6. Display Platform gently descends once horizontal capsule transformation begins
    if (platformRef.current) {
      const platformHide = THREE.MathUtils.smoothstep(p, 0.08, 0.42);
      platformRef.current.position.y = THREE.MathUtils.lerp(-1.46, -3.5, platformHide);
      platformRef.current.scale.setScalar(THREE.MathUtils.lerp(1, 0.72, platformHide));
    }

    // 7. Particles Choreography: Capsule Core -> Orbital Halo -> Upright 3D Healthcare Cross (+)
    if (particlesGroupRef.current) {
      particlesGroupRef.current.position.y = capsule?.position.y ?? capsuleY;
      // Gently align with capsule early, then settle upright facing camera for the Healthcare Cross
      const crossAlign = THREE.MathUtils.smoothstep(p, 0.36, 0.68);
      const earlyTilt = THREE.MathUtils.lerp(-0.22, -Math.PI / 2, rotProgress);
      particlesGroupRef.current.rotation.z = THREE.MathUtils.lerp(earlyTilt, 0, crossAlign);
      particlesGroupRef.current.rotation.y = THREE.MathUtils.lerp(
        dragYaw * 0.5,
        reducedMotion ? 0 : Math.sin(elapsed * 0.5) * 0.12,
        crossAlign
      );
    }

    const particles = particlesRef.current;
    if (particles) {
      if (!dummyRef.current) dummyRef.current = new THREE.Object3D();
      if (!vecRef.current) vecRef.current = new THREE.Vector3();
      const dummy = dummyRef.current;
      const vec = vecRef.current;

      const emerge = THREE.MathUtils.smoothstep(p, 0.16, 0.45);
      const formCross = THREE.MathUtils.smoothstep(p, 0.38, 0.72);

      for (let i = 0; i < particleSeeds.length; i++) {
        const seed = particleSeeds[i]!;
        if (formCross <= 0.001) {
          vec.lerpVectors(seed.homePos, seed.haloPos, emerge);
        } else {
          vec.lerpVectors(seed.haloPos, seed.crossPos, formCross);
        }

        if (!reducedMotion) {
          const amp = 0.01 + emerge * 0.025 * (1 - formCross * 0.65);
          vec.x += Math.sin(elapsed * 1.4 + seed.phase) * amp;
          vec.y += Math.cos(elapsed * 1.2 + seed.phase) * amp;
        }

        dummy.position.copy(vec);
        const s = seed.scale * (0.85 + emerge * 0.25 + formCross * 0.15);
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
      <color ref={sceneBgRef} attach="background" args={["#080D19"]} />
      <fog ref={fogRef} attach="fog" args={["#080D19", 10, 22]} />

      {/* Atmospheric Sapphire Studio Lighting + Controlled Light Sweep */}
      <ambientLight intensity={0.45} color="#BAE6FD" />
      <hemisphereLight args={["#7DD3FC", "#080D19", 0.65]} />
      <spotLight
        ref={spotLightRef}
        position={[3.5, 6.5, 4.5]}
        angle={0.55}
        penumbra={0.85}
        intensity={3.0}
        color="#F8FAFC"
      />
      <directionalLight position={[-4.5, 2.5, -2]} intensity={1.1} color="#2563EB" />
      <pointLight
        ref={sweepLightRef}
        position={[-3.5, 0, 3.2]}
        intensity={2.4}
        color="#7DD3FC"
        distance={10}
      />

      {/* Independent Two-Half Pharmaceutical Capsule Assembly */}
      <group ref={capsuleGroupRef} position={[0, -0.1, 0]} rotation={[0, 0, -0.22]}>
        {/* First Half: Polished Titanium with Dark Sapphire-Blue Metallic Finish */}
        <group ref={titaniumHalfRef}>
          <mesh geometry={titaniumGeo}>
            <meshPhysicalMaterial
              color="#14243D"
              metalness={0.86}
              roughness={0.19}
              clearcoat={0.9}
              clearcoatRoughness={0.1}
              envMapIntensity={1.75}
            />
          </mesh>

          {/* Subtle MediServe Branding Etched on Metallic Surface */}
          <mesh position={[0, -0.34, 0]} rotation={[0, Math.PI * 0.92, 0]}>
            <cylinderGeometry args={[0.679, 0.679, 0.56, radialSegments, 1, true]} />
            <meshPhysicalMaterial
              map={brandTexture}
              transparent
              depthWrite={false}
              metalness={0.5}
              roughness={0.22}
              clearcoat={0.75}
              envMapIntensity={1.45}
            />
          </mesh>
        </group>

        {/* Second Half: Transparent Sapphire-Blue Crystal Glass */}
        <group ref={crystalHalfRef}>
          <mesh geometry={crystalGeo}>
            {isMobile ? (
              <meshPhysicalMaterial
                color="#3B82F6"
                transparent
                opacity={0.46}
                roughness={0.07}
                metalness={0.04}
                clearcoat={1}
                clearcoatRoughness={0.04}
                ior={1.52}
                envMapIntensity={1.85}
                depthWrite={false}
                side={THREE.DoubleSide}
              />
            ) : (
              <meshPhysicalMaterial
                color="#60A5FA"
                attenuationColor="#2563EB"
                attenuationDistance={1.9}
                transmission={0.84}
                thickness={0.62}
                ior={1.52}
                roughness={0.06}
                metalness={0.02}
                clearcoat={1}
                clearcoatRoughness={0.04}
                envMapIntensity={1.95}
              />
            )}
          </mesh>
        </group>

        {/* Center: Thin Illuminated Metallic Connection Ring */}
        <mesh ref={centerRingRef} position={[0, 0.0, 0]} rotation={[Math.PI / 2, 0, 0]}>
          <torusGeometry args={[0.728, 0.015, 16, radialSegments]} />
          <meshStandardMaterial
            color="#E2E8F0"
            emissive="#7DD3FC"
            emissiveIntensity={0.75}
            metalness={0.9}
            roughness={0.14}
            transparent
            opacity={1}
          />
        </mesh>
      </group>

      {/* Luminous Interior Particles -> Healthcare Cross Brand Formation */}
      <group ref={particlesGroupRef} position={[0, 0.15, 0]}>
        <instancedMesh ref={particlesRef} args={[undefined, undefined, particleCount]}>
          <sphereGeometry args={[1, 14, 12]} />
          <meshPhysicalMaterial
            roughness={0.12}
            metalness={0.08}
            clearcoat={1}
            clearcoatRoughness={0.06}
            emissive="#1D4ED8"
            emissiveIntensity={0.28}
            envMapIntensity={1.5}
          />
        </instancedMesh>
      </group>

      {/* Stepped Circular Display Platform with Illuminated Concentric Rings */}
      <group ref={platformRef} position={[0, -1.46, 0]}>
        <mesh position={[0, -0.11, 0]} rotation={[-Math.PI / 2, 0, 0]}>
          <planeGeometry args={[5.2, 5.2]} />
          <meshBasicMaterial map={shadowTexture} transparent depthWrite={false} />
        </mesh>

        {/* Outer Deep Navy Plinth */}
        <mesh position={[0, -0.04, 0]}>
          <cylinderGeometry args={[1.68, 1.84, 0.14, radialSegments]} />
          <meshPhysicalMaterial
            color="#0E1A2F"
            metalness={0.55}
            roughness={0.28}
            clearcoat={0.65}
            envMapIntensity={1.3}
          />
        </mesh>

        {/* Inner Brushed Titanium Mirror Plate */}
        <mesh position={[0, 0.04, 0]}>
          <cylinderGeometry args={[1.34, 1.4, 0.04, radialSegments]} />
          <meshPhysicalMaterial
            color="#1E293B"
            metalness={0.82}
            roughness={0.2}
            clearcoat={0.9}
            envMapIntensity={1.55}
          />
        </mesh>

        {/* Outer Concentric Sapphire Blue Ring */}
        <mesh position={[0, 0.055, 0]} rotation={[Math.PI / 2, 0, 0]}>
          <torusGeometry args={[1.56, 0.014, 12, radialSegments]} />
          <meshStandardMaterial
            color="#2563EB"
            emissive="#2563EB"
            emissiveIntensity={0.65}
            roughness={0.2}
          />
        </mesh>

        {/* Inner Concentric Ice Blue Hairline Ring */}
        <mesh position={[0, 0.065, 0]} rotation={[Math.PI / 2, 0, 0]}>
          <torusGeometry args={[1.28, 0.01, 12, radialSegments]} />
          <meshStandardMaterial
            color="#7DD3FC"
            emissive="#7DD3FC"
            emissiveIntensity={0.75}
            roughness={0.2}
          />
        </mesh>
      </group>
    </>
  );
}
