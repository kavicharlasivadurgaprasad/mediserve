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
 * Generates an offline, high-DPI procedural label texture for the 3D MediServe bottle.
 */
export function createBottleLabelTexture(): THREE.CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = 1024;
  canvas.height = 512;
  const ctx = canvas.getContext("2d");

  if (ctx) {
    // Crisp clinical off-white wrap label
    ctx.fillStyle = "#F8FAF9";
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    // Top & bottom deep emerald clinical bands
    ctx.fillStyle = "#064E3B";
    ctx.fillRect(0, 0, canvas.width, 74);
    ctx.fillStyle = "#059669";
    ctx.fillRect(0, 74, canvas.width, 10);
    ctx.fillRect(0, canvas.height - 26, canvas.width, 26);

    // Centered clinical mark (front face around x=512, compact width so full text reads cleanly)
    const cx = 512;

    // Cross badge
    ctx.fillStyle = "#10B981";
    ctx.beginPath();
    ctx.roundRect(cx - 120, 140, 48, 48, 12);
    ctx.fill();

    ctx.strokeStyle = "#FFFFFF";
    ctx.lineWidth = 6;
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.moveTo(cx - 96, 152);
    ctx.lineTo(cx - 96, 176);
    ctx.moveTo(cx - 108, 164);
    ctx.lineTo(cx - 84, 164);
    ctx.stroke();

    // Brand wordmark
    ctx.fillStyle = "#0F172A";
    ctx.font = "700 40px sans-serif";
    ctx.fillText("MediServe", cx - 60, 176);

    // Subtitle
    ctx.fillStyle = "#047857";
    ctx.font = "600 17px sans-serif";
    ctx.fillText("CLINICAL CARE · FEFO VERIFIED", cx - 120, 224);

    // Divider
    ctx.fillStyle = "#CBD5E1";
    ctx.fillRect(cx - 120, 250, 240, 2);

    // Product metadata
    ctx.fillStyle = "#334155";
    ctx.font = "600 20px sans-serif";
    ctx.fillText("RX GATE APPROVED", cx - 120, 294);

    ctx.fillStyle = "#64748B";
    ctx.font = "500 16px monospace";
    ctx.fillText("BATCH MS-2409 · 15-25°C", cx - 120, 328);

    // Mint verification pill
    ctx.fillStyle = "#D1FAE5";
    ctx.beginPath();
    ctx.roundRect(cx - 120, 362, 168, 36, 18);
    ctx.fill();

    ctx.fillStyle = "#065F46";
    ctx.font = "700 15px sans-serif";
    ctx.fillText("PHARMACIST SEALED", cx - 106, 385);

    // Clean barcode block on the right side
    ctx.fillStyle = "#0F172A";
    for (let i = 0; i < 10; i++) {
      const w = i % 3 === 0 ? 5 : 2;
      ctx.fillRect(cx + 62 + i * 7, 358, w, 44);
    }
  }

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  texture.needsUpdate = true;
  return texture;
}
