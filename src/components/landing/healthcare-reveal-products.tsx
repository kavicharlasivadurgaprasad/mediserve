"use client";

import * as React from "react";
import * as THREE from "three";
import {
  createDeliveryBoxLogoTexture,
  createMedicineLabelTexture,
  createSoftContactShadowTexture,
} from "@/lib/webgl";

function createBottleLatheGeometry(segments: number): THREE.LatheGeometry {
  const pts: THREE.Vector2[] = [
    new THREE.Vector2(0, 0),
    new THREE.Vector2(0.32, 0),
    new THREE.Vector2(0.34, 0.04),
    new THREE.Vector2(0.34, 0.62),
    new THREE.Vector2(0.31, 0.72),
    new THREE.Vector2(0.18, 0.84),
    new THREE.Vector2(0.18, 0.96),
    new THREE.Vector2(0.15, 0.96),
    new THREE.Vector2(0.15, 0.83),
  ];
  return new THREE.LatheGeometry(pts, segments);
}

function createCapsuleHalfLathe(
  radius: number,
  length: number,
  segments: number
): THREE.LatheGeometry {
  const pts: THREE.Vector2[] = [];
  const steps = 10;
  pts.push(new THREE.Vector2(radius, 0));
  pts.push(new THREE.Vector2(radius, length));
  for (let i = 0; i <= steps; i++) {
    const t = (i / steps) * (Math.PI / 2);
    pts.push(new THREE.Vector2(Math.cos(t) * radius, length + Math.sin(t) * radius));
  }
  return new THREE.LatheGeometry(pts, segments);
}

interface FloatingCapsuleSpec {
  pos: [number, number, number];
  rot: [number, number, number];
  scale: number;
}

const FLOATING_CAPSULES: FloatingCapsuleSpec[] = [
  { pos: [-1.18, 1.08, -0.35], rot: [0.35, 0.4, -0.62], scale: 0.95 },
  { pos: [1.32, 0.92, -0.45], rot: [-0.25, -0.45, 0.78], scale: 0.88 },
  { pos: [0.92, 1.48, -0.85], rot: [0.42, 0.22, -1.12], scale: 0.72 },
  { pos: [-0.72, 1.56, -0.75], rot: [-0.18, 0.52, 0.46], scale: 0.68 },
];

/**
 * Scene 05 (80–100% scroll) 3D Healthcare Reveal Showcase:
 * Branded MediServe delivery parcel, clinical medicine bottle, pill carton/blister pack,
 * and floating sapphire-and-pearl capsules rising in a clean Pearl White studio stage.
 */
export function HealthcareRevealProducts({
  groupRef,
  isMobile,
}: {
  groupRef: React.RefObject<THREE.Group | null>;
  isMobile: boolean;
}) {
  const radialSegs = isMobile ? 20 : 32;

  const { boxTexture, labelTexture, shadowTexture, bottleGeo, capHalfGeo } = React.useMemo(() => {
    return {
      boxTexture: createDeliveryBoxLogoTexture(),
      labelTexture: createMedicineLabelTexture(),
      shadowTexture: createSoftContactShadowTexture(),
      bottleGeo: createBottleLatheGeometry(radialSegs),
      capHalfGeo: createCapsuleHalfLathe(0.115, 0.14, isMobile ? 16 : 24),
    };
  }, [isMobile, radialSegs]);

  React.useEffect(() => {
    return () => {
      boxTexture.dispose();
      labelTexture.dispose();
      shadowTexture.dispose();
      bottleGeo.dispose();
      capHalfGeo.dispose();
    };
  }, [boxTexture, labelTexture, shadowTexture, bottleGeo, capHalfGeo]);

  return (
    <group ref={groupRef} position={[0, -2.5, 0]} scale={[0.001, 0.001, 0.001]} visible={false}>
      {/* Studio Plinth & Contact Shadow */}
      <mesh position={[0, -0.56, 0]} rotation={[-Math.PI / 2, 0, 0]}>
        <circleGeometry args={[2.1, radialSegs]} />
        <meshStandardMaterial map={shadowTexture} transparent opacity={0.35} depthWrite={false} />
      </mesh>
      <mesh position={[0, -0.62, 0]}>
        <cylinderGeometry args={[1.95, 2.02, 0.1, radialSegs]} />
        <meshPhysicalMaterial
          color="#FFFFFF"
          roughness={0.28}
          metalness={0.04}
          clearcoat={0.5}
          envMapIntensity={0.85}
        />
      </mesh>

      {/* 1. Branded MediServe Delivery Box (Center-Back Anchor) */}
      <group position={[0.18, 0.06, -0.22]} rotation={[0, -0.28, 0]}>
        <mesh>
          <boxGeometry args={[1.28, 1.24, 1.08]} />
          <meshPhysicalMaterial
            color="#F8FAFC"
            roughness={0.32}
            metalness={0.05}
            clearcoat={0.35}
            envMapIntensity={0.9}
          />
        </mesh>
        {/* Branded Front Label Plate */}
        <mesh position={[0, 0, 0.544]}>
          <planeGeometry args={[1.18, 1.14]} />
          <meshStandardMaterial map={boxTexture} roughness={0.35} metalness={0.05} />
        </mesh>
        {/* Top Sapphire Tamper-Evident Ribbon */}
        <mesh position={[0, 0.625, 0]}>
          <boxGeometry args={[1.3, 0.04, 0.24]} />
          <meshPhysicalMaterial color="#2563EB" roughness={0.24} metalness={0.12} clearcoat={0.6} />
        </mesh>
      </group>

      {/* 2. Translucent Sapphire Clinical Medicine Bottle + Brushed Titanium Cap (Front-Left) */}
      <group position={[-0.78, -0.56, 0.42]} rotation={[0, 0.25, 0]}>
        <mesh geometry={bottleGeo}>
          <meshPhysicalMaterial
            color="#1E3A8A"
            roughness={0.14}
            metalness={0.06}
            clearcoat={0.95}
            clearcoatRoughness={0.08}
            transparent
            opacity={0.88}
            envMapIntensity={1.35}
          />
        </mesh>
        {/* Brushed Titanium Screw Cap */}
        <mesh position={[0, 1.01, 0]}>
          <cylinderGeometry args={[0.21, 0.21, 0.19, radialSegs]} />
          <meshPhysicalMaterial
            color="#E2E8F0"
            metalness={0.82}
            roughness={0.26}
            clearcoat={0.5}
            envMapIntensity={1.25}
          />
        </mesh>
        {/* Wrap-around Clinical Label */}
        <mesh position={[0, 0.36, 0]} rotation={[0, -0.15, 0]}>
          <cylinderGeometry args={[0.344, 0.344, 0.44, radialSegs, 1, true, -1.35, 2.7]} />
          <meshStandardMaterial map={labelTexture} roughness={0.35} metalness={0.02} />
        </mesh>
      </group>

      {/* 3. Pharmaceutical Carton Package & Blister Pack (Front-Right) */}
      <group position={[0.98, -0.26, 0.48]} rotation={[0, -0.42, 0]}>
        {/* Outer Carton Box */}
        <mesh>
          <boxGeometry args={[0.72, 0.6, 0.32]} />
          <meshPhysicalMaterial color="#FFFFFF" roughness={0.28} metalness={0.04} clearcoat={0.4} />
        </mesh>
        <mesh position={[0, 0.16, 0.163]}>
          <planeGeometry args={[0.7, 0.2]} />
          <meshStandardMaterial color="#2563EB" roughness={0.3} />
        </mesh>
        <mesh position={[0, -0.08, 0.163]}>
          <planeGeometry args={[0.56, 0.18]} />
          <meshStandardMaterial color="#E2E8F0" roughness={0.4} />
        </mesh>

        {/* Angled Blister Card beside carton */}
        <group position={[0.24, -0.16, 0.34]} rotation={[-0.65, 0.15, 0.08]}>
          <mesh>
            <boxGeometry args={[0.56, 0.36, 0.024]} />
            <meshPhysicalMaterial color="#E2E8F0" metalness={0.68} roughness={0.28} />
          </mesh>
          {[-0.16, 0, 0.16].map((bx) =>
            [-0.08, 0.08].map((by) => (
              <mesh key={`${bx}-${by}`} position={[bx, by, 0.024]}>
                <sphereGeometry args={[0.046, 12, 10]} />
                <meshPhysicalMaterial
                  color="#38BDF8"
                  roughness={0.14}
                  clearcoat={0.9}
                  transparent
                  opacity={0.85}
                />
              </mesh>
            ))
          )}
        </group>
      </group>

      {/* 4. Floating Dual-Tone Sapphire & Pearl Capsules (matching reference studio bokeh) */}
      {FLOATING_CAPSULES.map((cap, idx) => (
        <group key={idx} position={cap.pos} rotation={cap.rot} scale={cap.scale}>
          {/* Sapphire Blue Half */}
          <mesh geometry={capHalfGeo} position={[0, 0.002, 0]}>
            <meshPhysicalMaterial
              color="#0284C7"
              roughness={0.12}
              metalness={0.06}
              clearcoat={1}
              clearcoatRoughness={0.06}
              envMapIntensity={1.45}
            />
          </mesh>
          {/* Pearl White Half */}
          <mesh geometry={capHalfGeo} rotation={[Math.PI, 0, 0]} position={[0, -0.002, 0]}>
            <meshPhysicalMaterial
              color="#F8FAFC"
              roughness={0.16}
              metalness={0.04}
              clearcoat={0.95}
              clearcoatRoughness={0.08}
              envMapIntensity={1.3}
            />
          </mesh>
        </group>
      ))}
    </group>
  );
}
