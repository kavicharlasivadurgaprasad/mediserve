"use client";

import * as THREE from "three";

export function detectWebGLSupport(): boolean {
  if (typeof window === "undefined") return false;
  try {
    const canvas = document.createElement("canvas");
    const gl =
      canvas.getContext("webgl2", { failIfMajorPerformanceCaveat: false }) ||
      canvas.getContext("webgl") ||
      canvas.getContext("experimental-webgl");
    return Boolean(gl);
  } catch {
    return false;
  }
}

/**
 * Generates a lightweight baked PMREM studio softbox environment once on mount.
 * Gives physical materials authentic Apple-style white/sky-blue studio reflections
 * without per-frame reflection overhead (friendly to AMD Ryzen 3 3250U).
 */
export function createStudioEnvironment(renderer: THREE.WebGLRenderer): THREE.WebGLRenderTarget {
  const pmrem = new THREE.PMREMGenerator(renderer);
  pmrem.compileEquirectangularShader();

  const studioScene = new THREE.Scene();
  studioScene.background = new THREE.Color("#F1F5F9");

  const geo = new THREE.PlaneGeometry(1, 1);

  const addSoftbox = (
    color: string,
    intensity: number,
    pos: [number, number, number],
    rot: [number, number, number],
    scale: [number, number, number]
  ) => {
    const mat = new THREE.MeshBasicMaterial({
      color: new THREE.Color(color).multiplyScalar(intensity),
      side: THREE.DoubleSide,
    });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.set(...pos);
    mesh.rotation.set(...rot);
    mesh.scale.set(...scale);
    studioScene.add(mesh);
  };

  // Overhead Pearl White key softbox
  addSoftbox("#FFFFFF", 2.4, [0, 8, 1], [Math.PI / 2, 0, 0], [14, 10, 1]);
  // Left Soft Sky Blue fill strip
  addSoftbox("#BAE6FD", 1.9, [-7, 2.5, 3], [0, Math.PI / 2.6, 0], [8, 9, 1]);
  // Right crisp Ocean/Sky rim strip
  addSoftbox("#E0F2FE", 1.8, [7, 3, -2], [0, -Math.PI / 2.4, 0], [9, 8, 1]);
  // Bounce studio floor
  addSoftbox("#F8FAFC", 1.1, [0, -6, 0], [-Math.PI / 2, 0, 0], [18, 18, 1]);

  const envRT = pmrem.fromScene(studioScene, 0.04);

  geo.dispose();
  studioScene.traverse((obj) => {
    if (obj instanceof THREE.Mesh && obj.material instanceof THREE.Material) {
      obj.material.dispose();
    }
  });
  pmrem.dispose();

  return envRT;
}

/**
 * Soft radial contact shadow texture rendered onto a lightweight floor disc.
 */
export function createSoftContactShadowTexture(): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d");

  if (ctx) {
    const g = ctx.createRadialGradient(size / 2, size / 2, 12, size / 2, size / 2, size / 2);
    g.addColorStop(0, "rgba(15, 23, 42, 0.22)");
    g.addColorStop(0.45, "rgba(2, 132, 199, 0.08)");
    g.addColorStop(0.8, "rgba(148, 163, 184, 0.02)");
    g.addColorStop(1, "rgba(255, 255, 255, 0)");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, size, size);
  }

  const texture = new THREE.CanvasTexture(canvas);
  texture.needsUpdate = true;
  return texture;
}

/**
 * Crisp laser-etched collar band texture around the capsule seam.
 */
export function createCapsuleBandTexture(): THREE.CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = 1024;
  canvas.height = 128;
  const ctx = canvas.getContext("2d");

  if (ctx) {
    ctx.clearRect(0, 0, canvas.width, canvas.height);

    // Subtle frosted sky-blue band
    ctx.fillStyle = "rgba(186, 230, 253, 0.35)";
    ctx.fillRect(0, 26, canvas.width, 76);

    // Precision hairline borders
    ctx.fillStyle = "rgba(2, 132, 199, 0.65)";
    ctx.fillRect(0, 24, canvas.width, 3);
    ctx.fillRect(0, 101, canvas.width, 3);

    // Centered crisp brand mark
    ctx.fillStyle = "#0F172A";
    ctx.font = "700 28px sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText("MediServe  ·  CLINICAL PRECISION", canvas.width / 2, 64);
  }

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  texture.needsUpdate = true;
  return texture;
}
