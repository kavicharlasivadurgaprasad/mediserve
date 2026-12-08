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
 * Lightweight baked PMREM studio environment tuned for polished dark sapphire titanium
 * and transparent sapphire crystal glass (single bake on mount, Ryzen 3 3250U friendly).
 */
export function createSapphireStudioEnvironment(
  renderer: THREE.WebGLRenderer
): THREE.WebGLRenderTarget {
  const pmrem = new THREE.PMREMGenerator(renderer);
  pmrem.compileEquirectangularShader();

  const studioScene = new THREE.Scene();
  studioScene.background = new THREE.Color("#0D1B33");

  const geo = new THREE.PlaneGeometry(1, 1);

  const addLightCard = (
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

  // Overhead cool-white keynote ridge softbox
  addLightCard("#F8FAFC", 3.4, [0, 8, 1.5], [Math.PI / 2, 0, 0], [13, 9, 1]);
  // Left Ice Blue specular reflection strip
  addLightCard("#7DD3FC", 2.9, [-7, 2.5, 3.5], [0, Math.PI / 2.5, 0], [8, 9, 1]);
  // Right Sapphire Blue deep crystal rim strip
  addLightCard("#2563EB", 2.8, [7, 2.5, -1.5], [0, -Math.PI / 2.4, 0], [9, 8, 1]);
  // Front-low Titanium Silver fill so metallic surface never clips pure black
  addLightCard("#E2E8F0", 1.7, [0, -5, 5], [-Math.PI / 3, 0, 0], [14, 7, 1]);

  const envRT = pmrem.fromScene(studioScene, 0.035);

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
 * Brushed-titanium MediServe branding texture applied subtly onto the metallic capsule half.
 */
export function createTitaniumBrandTexture(): THREE.CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = 1024;
  canvas.height = 512;
  const ctx = canvas.getContext("2d");

  if (ctx) {
    ctx.clearRect(0, 0, canvas.width, canvas.height);

    // Precision silver-ice accent hairlines near upper collar seam
    ctx.fillStyle = "rgba(125, 211, 252, 0.58)";
    ctx.fillRect(0, 46, canvas.width, 3);
    ctx.fillStyle = "rgba(226, 232, 240, 0.44)";
    ctx.fillRect(0, 56, canvas.width, 2);

    // Centered etched MediServe crest & wordmark on front face (x = 512)
    const cx = 512;
    const cy = 248;

    // Etched medical cross emblem
    ctx.strokeStyle = "#7DD3FC";
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.roundRect(cx - 140, cy - 26, 48, 48, 12);
    ctx.stroke();

    ctx.strokeStyle = "#F8FAFC";
    ctx.lineWidth = 6;
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.moveTo(cx - 116, cy - 13);
    ctx.lineTo(cx - 116, cy + 9);
    ctx.moveTo(cx - 127, cy - 2);
    ctx.lineTo(cx - 105, cy - 2);
    ctx.stroke();

    // Titanium Silver MediServe wordmark
    ctx.fillStyle = "#F8FAFC";
    ctx.font = "700 42px sans-serif";
    ctx.textAlign = "left";
    ctx.textBaseline = "middle";
    ctx.fillText("MediServe", cx - 76, cy - 2);

    // Subtle micro clinical spec below wordmark
    ctx.fillStyle = "#7DD3FC";
    ctx.font = "600 16px monospace";
    ctx.textAlign = "center";
    ctx.fillText("SAPPHIRE CLINICAL SERIES · RX VERIFIED", cx, cy + 54);
  }

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  texture.needsUpdate = true;
  return texture;
}

/**
 * Soft radial floor shadow beneath the circular platform.
 */
export function createSoftContactShadowTexture(): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d");

  if (ctx) {
    const g = ctx.createRadialGradient(size / 2, size / 2, 14, size / 2, size / 2, size / 2);
    g.addColorStop(0, "rgba(2, 6, 23, 0.55)");
    g.addColorStop(0.5, "rgba(37, 99, 235, 0.14)");
    g.addColorStop(0.85, "rgba(15, 23, 42, 0.03)");
    g.addColorStop(1, "rgba(0, 0, 0, 0)");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, size, size);
  }

  const texture = new THREE.CanvasTexture(canvas);
  texture.needsUpdate = true;
  return texture;
}
