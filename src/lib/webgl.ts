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
 * Generates a soft Gaussian circular gradient texture so studio reflections produce
 * smooth curved specular ribbons on glass & titanium rather than hard rectangular boxes.
 */
function createSoftStudioDiscTexture(
  innerHex: string,
  outerHex = "rgba(8,13,25,0)"
): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d");

  if (ctx) {
    ctx.clearRect(0, 0, size, size);
    const g = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
    g.addColorStop(0, innerHex);
    g.addColorStop(0.35, innerHex);
    g.addColorStop(1, outerHex);
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, size, size);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Equirectangular gradient sky dome + curved Gaussian rim lights baked once into PMREM.
 * Eliminates harsh square reflections on sapphire crystal and titanium curves.
 */
export function createSapphireStudioEnvironment(
  renderer: THREE.WebGLRenderer
): THREE.WebGLRenderTarget {
  const pmrem = new THREE.PMREMGenerator(renderer);
  pmrem.compileEquirectangularShader();

  const studioScene = new THREE.Scene();
  studioScene.background = new THREE.Color("#091326");

  // Smooth gradient studio sky sphere
  const skyCanvas = document.createElement("canvas");
  skyCanvas.width = 512;
  skyCanvas.height = 256;
  const sCtx = skyCanvas.getContext("2d");
  if (sCtx) {
    const skyGrad = sCtx.createLinearGradient(0, 0, 0, 256);
    skyGrad.addColorStop(0, "#1E3A5F");
    skyGrad.addColorStop(0.45, "#0B162C");
    skyGrad.addColorStop(0.75, "#112240");
    skyGrad.addColorStop(1, "#060B16");
    sCtx.fillStyle = skyGrad;
    sCtx.fillRect(0, 0, 512, 256);
  }
  const skyTex = new THREE.CanvasTexture(skyCanvas);
  skyTex.colorSpace = THREE.SRGBColorSpace;
  const skyGeo = new THREE.SphereGeometry(20, 24, 16);
  const skyMat = new THREE.MeshBasicMaterial({ map: skyTex, side: THREE.BackSide });
  studioScene.add(new THREE.Mesh(skyGeo, skyMat));

  // Curved soft-edge Gaussian discs & elongated specular ribbons
  const whiteDisc = createSoftStudioDiscTexture("rgba(248, 250, 252, 1)");
  const iceDisc = createSoftStudioDiscTexture("rgba(125, 211, 252, 1)");
  const sapphireDisc = createSoftStudioDiscTexture("rgba(37, 99, 235, 1)");
  const silverDisc = createSoftStudioDiscTexture("rgba(226, 232, 240, 0.85)");

  const planeGeo = new THREE.PlaneGeometry(1, 1);

  const addSoftEmitter = (
    map: THREE.CanvasTexture,
    intensity: number,
    pos: [number, number, number],
    rot: [number, number, number],
    scale: [number, number, number]
  ) => {
    const mat = new THREE.MeshBasicMaterial({
      map,
      color: new THREE.Color("#FFFFFF").multiplyScalar(intensity),
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
    });
    const mesh = new THREE.Mesh(planeGeo, mat);
    mesh.position.set(...pos);
    mesh.rotation.set(...rot);
    mesh.scale.set(...scale);
    studioScene.add(mesh);
  };

  // Long thin curved-look overhead rim ribbon (creates sleek Apple-like edge streak, zero blockiness)
  addSoftEmitter(whiteDisc, 2.8, [0, 9.5, 2.5], [Math.PI / 2.2, 0, 0.2], [18, 3.2, 1]);
  // Left Ice-Blue rim wrap
  addSoftEmitter(iceDisc, 2.6, [-8.5, 2.0, 2.5], [0, Math.PI / 2.3, 0], [11, 4.5, 1]);
  // Right Sapphire rim wrap
  addSoftEmitter(sapphireDisc, 2.7, [8.5, 1.5, -1.0], [0, -Math.PI / 2.2, 0], [12, 4.8, 1]);
  // Soft low pearl-silver floor bounce
  addSoftEmitter(silverDisc, 1.35, [0, -7.5, 3.5], [-Math.PI / 2.4, 0, 0], [14, 7.5, 1]);

  const envRT = pmrem.fromScene(studioScene, 0.045);

  skyGeo.dispose();
  skyTex.dispose();
  planeGeo.dispose();
  whiteDisc.dispose();
  iceDisc.dispose();
  sapphireDisc.dispose();
  silverDisc.dispose();
  studioScene.traverse((obj) => {
    if (obj instanceof THREE.Mesh && obj.material instanceof THREE.Material) {
      obj.material.dispose();
    }
  });
  pmrem.dispose();

  return envRT;
}

/**
 * Fine machined brushed-titanium roughness/albedo micro-grain so the metallic half
 * looks like anodized dark sapphire titanium rather than flat glossy plastic.
 */
export function createBrushedTitaniumRoughnessMap(): THREE.CanvasTexture {
  const size = 512;
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d");

  if (ctx) {
    ctx.fillStyle = "rgb(142, 142, 142)";
    ctx.fillRect(0, 0, size, size);

    for (let y = 0; y < size; y += 2) {
      const band = Math.sin(y * 0.42) * 18 + Math.cos(y * 1.13) * 12;
      const v = Math.max(90, Math.min(200, Math.round(142 + band)));
      ctx.fillStyle = `rgb(${v}, ${v}, ${v})`;
      ctx.fillRect(0, y, size, 1);
    }
  }

  const texture = new THREE.CanvasTexture(canvas);
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.repeat.set(2, 2);
  texture.needsUpdate = true;
  return texture;
}

/**
 * Subtle transparent laser-etched MediServe crest & micro-collar line for the titanium capsule half.
 */
export function createTitaniumBrandTexture(): THREE.CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = 1024;
  canvas.height = 512;
  const ctx = canvas.getContext("2d");

  if (ctx) {
    ctx.clearRect(0, 0, canvas.width, canvas.height);

    // Subtle anodized seam accent near collar
    ctx.fillStyle = "rgba(125, 211, 252, 0.42)";
    ctx.fillRect(0, 48, canvas.width, 2);
    ctx.fillStyle = "rgba(226, 232, 240, 0.28)";
    ctx.fillRect(0, 56, canvas.width, 2);

    const cx = 512;
    const cy = 248;

    // Minimalist etched healthcare cross mark
    ctx.strokeStyle = "rgba(125, 211, 252, 0.85)";
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.roundRect(cx - 134, cy - 22, 42, 42, 10);
    ctx.stroke();

    ctx.strokeStyle = "rgba(248, 250, 252, 0.9)";
    ctx.lineWidth = 5;
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.moveTo(cx - 113, cy - 11);
    ctx.lineTo(cx - 113, cy + 9);
    ctx.moveTo(cx - 123, cy - 1);
    ctx.lineTo(cx - 103, cy - 1);
    ctx.stroke();

    // Laser-etched MediServe wordmark
    ctx.fillStyle = "rgba(226, 232, 240, 0.92)";
    ctx.font = "600 38px sans-serif";
    ctx.textAlign = "left";
    ctx.textBaseline = "middle";
    ctx.fillText("MediServe", cx - 76, cy - 1);
  }

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  texture.needsUpdate = true;
  return texture;
}

/**
 * Radial luminous starlight sprite for crystal micro-particles & healthcare cross glow.
 */
export function createCrystalParticleGlowTexture(): THREE.CanvasTexture {
  const size = 128;
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d");

  if (ctx) {
    const g = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
    g.addColorStop(0, "rgba(255, 255, 255, 1)");
    g.addColorStop(0.22, "rgba(186, 230, 253, 0.95)");
    g.addColorStop(0.5, "rgba(56, 189, 248, 0.42)");
    g.addColorStop(1, "rgba(37, 99, 235, 0)");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, size, size);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Subtle dark sapphire floor grid texture for Scene 04 (Healthcare Cross Formation).
 */
export function createClinicalFloorGridTexture(): THREE.CanvasTexture {
  const size = 512;
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d");

  if (ctx) {
    ctx.clearRect(0, 0, size, size);

    // Subtle radial sapphire floor pool
    const pool = ctx.createRadialGradient(size / 2, size / 2, 10, size / 2, size / 2, size / 2);
    pool.addColorStop(0, "rgba(37, 99, 235, 0.34)");
    pool.addColorStop(0.5, "rgba(14, 165, 233, 0.14)");
    pool.addColorStop(1, "rgba(8, 13, 25, 0)");
    ctx.fillStyle = pool;
    ctx.fillRect(0, 0, size, size);

    // Delicate clinical grid lines masked radially
    ctx.save();
    ctx.globalCompositeOperation = "source-atop";
    ctx.strokeStyle = "rgba(125, 211, 252, 0.32)";
    ctx.lineWidth = 1;
    const step = 32;
    for (let i = 0; i <= size; i += step) {
      ctx.beginPath();
      ctx.moveTo(i, 0);
      ctx.lineTo(i, size);
      ctx.stroke();

      ctx.beginPath();
      ctx.moveTo(0, i);
      ctx.lineTo(size, i);
      ctx.stroke();
    }
    ctx.restore();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Soft radial floor contact shadow beneath platform & Scene 05 healthcare showcase.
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

/**
 * Clean synthetic label texture for the 3D clinical medicine bottle in Scene 05.
 */
export function createMedicineLabelTexture(): THREE.CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = 512;
  canvas.height = 256;
  const ctx = canvas.getContext("2d");

  if (ctx) {
    ctx.fillStyle = "#F8FAFC";
    ctx.fillRect(0, 0, 512, 256);

    ctx.fillStyle = "#2563EB";
    ctx.fillRect(0, 0, 512, 42);

    ctx.fillStyle = "#FFFFFF";
    ctx.font = "700 20px sans-serif";
    ctx.fillText("MediServe Clinical", 28, 28);

    ctx.fillStyle = "#0F172A";
    ctx.font = "700 26px sans-serif";
    ctx.fillText("CardioShield 10mg", 28, 102);

    ctx.fillStyle = "#475569";
    ctx.font = "500 16px sans-serif";
    ctx.fillText("Pharmacist Verified · 30 Tablets", 28, 138);

    ctx.fillStyle = "#E2E8F0";
    ctx.fillRect(28, 168, 456, 2);

    ctx.fillStyle = "#0284C7";
    ctx.font = "600 14px monospace";
    ctx.fillText("SYNTHETIC DEMO · SEALED BATCH", 28, 206);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Clean branded face texture for the MediServe delivery parcel box in Scene 05.
 */
export function createDeliveryBoxLogoTexture(): THREE.CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext("2d");

  if (ctx) {
    ctx.fillStyle = "#F8FAFC";
    ctx.fillRect(0, 0, 512, 512);

    // Subtle architectural sapphire border
    ctx.strokeStyle = "#CBD5E1";
    ctx.lineWidth = 6;
    ctx.strokeRect(18, 18, 476, 476);

    // Top sapphire strip
    ctx.fillStyle = "#2563EB";
    ctx.fillRect(18, 18, 476, 68);

    ctx.fillStyle = "#F8FAFC";
    ctx.font = "600 18px monospace";
    ctx.fillText("PHARMACIST VERIFIED CARE", 42, 58);

    // Centered Blue Cross Badge
    ctx.fillStyle = "#2563EB";
    ctx.beginPath();
    ctx.roundRect(108, 198, 72, 72, 18);
    ctx.fill();

    ctx.fillStyle = "#FFFFFF";
    ctx.fillRect(138, 214, 12, 40);
    ctx.fillRect(124, 228, 40, 12);

    ctx.fillStyle = "#0F172A";
    ctx.font = "700 44px sans-serif";
    ctx.fillText("MediServe", 198, 248);

    ctx.fillStyle = "#64748B";
    ctx.font = "500 18px sans-serif";
    ctx.fillText("Healthcare at Your Doorstep", 108, 314);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  return tex;
}
