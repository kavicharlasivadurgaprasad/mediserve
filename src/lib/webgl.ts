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
  studioScene.background = new THREE.Color("#0D1B36");

  // Smooth gradient studio sky sphere with bright upper silver-blue ceiling & slate floor bounce
  const skyCanvas = document.createElement("canvas");
  skyCanvas.width = 512;
  skyCanvas.height = 256;
  const sCtx = skyCanvas.getContext("2d");
  if (sCtx) {
    const skyGrad = sCtx.createLinearGradient(0, 0, 0, 256);
    skyGrad.addColorStop(0, "#2B4F82");
    skyGrad.addColorStop(0.35, "#152B4F");
    skyGrad.addColorStop(0.68, "#1A3561");
    skyGrad.addColorStop(0.88, "#10203D");
    skyGrad.addColorStop(1, "#0A1426");
    sCtx.fillStyle = skyGrad;
    sCtx.fillRect(0, 0, 512, 256);
  }
  const skyTex = new THREE.CanvasTexture(skyCanvas);
  skyTex.colorSpace = THREE.SRGBColorSpace;
  const skyGeo = new THREE.SphereGeometry(20, 24, 16);
  const skyMat = new THREE.MeshBasicMaterial({ map: skyTex, side: THREE.BackSide });
  studioScene.add(new THREE.Mesh(skyGeo, skyMat));

  // Curved soft-edge Gaussian discs & elongated specular ribbons for sleek metal + glass highlights
  const whiteDisc = createSoftStudioDiscTexture("rgba(248, 250, 252, 1)");
  const iceDisc = createSoftStudioDiscTexture("rgba(125, 211, 252, 1)");
  const sapphireDisc = createSoftStudioDiscTexture("rgba(37, 99, 235, 1)");
  const silverDisc = createSoftStudioDiscTexture("rgba(226, 232, 240, 0.95)");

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

  // Overhead sleek studio specular ribbon (clean edge reflection on upper glass dome)
  addSoftEmitter(whiteDisc, 3.2, [0, 9.2, 3.2], [Math.PI / 2.15, 0, 0.15], [19, 3.0, 1]);
  // Front-left angled silver softbox ribbon (sculpts brushed titanium bevels & front shoulder)
  addSoftEmitter(silverDisc, 2.4, [-6.5, 1.4, 6.2], [0.1, Math.PI / 4, 0], [5.2, 12.5, 1]);
  // Left Ice-Blue rim wrap
  addSoftEmitter(iceDisc, 2.9, [-8.5, 2.0, 1.8], [0, Math.PI / 2.25, 0], [11, 4.6, 1]);
  // Right Sapphire rim wrap
  addSoftEmitter(sapphireDisc, 3.1, [8.4, 1.6, -0.8], [0, -Math.PI / 2.18, 0], [12, 5.2, 1]);
  // Low pearl-silver horizon fill so bottom titanium dome catches brushed sheen rather than pure black
  addSoftEmitter(silverDisc, 1.95, [1.2, -6.8, 5.0], [-Math.PI / 2.3, 0, 0], [16, 8.5, 1]);

  const envRT = pmrem.fromScene(studioScene, 0.038);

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
    ctx.fillStyle = "rgb(138, 138, 138)";
    ctx.fillRect(0, 0, size, size);

    for (let y = 0; y < size; y += 1) {
      const band = Math.sin(y * 0.55) * 20 + Math.cos(y * 1.47) * 14 + Math.sin(y * 3.1) * 7;
      const v = Math.max(82, Math.min(205, Math.round(138 + band)));
      ctx.fillStyle = `rgb(${v}, ${v}, ${v})`;
      ctx.fillRect(0, y, size, 1);
    }
  }

  const texture = new THREE.CanvasTexture(canvas);
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.repeat.set(3, 3);
  texture.needsUpdate = true;
  return texture;
}

/**
 * Fine circumferential anisotropic micro-grooves for tactile brushed titanium reflections.
 */
export function createBrushedTitaniumBumpMap(): THREE.CanvasTexture {
  const size = 512;
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d");

  if (ctx) {
    ctx.fillStyle = "rgb(128, 128, 128)";
    ctx.fillRect(0, 0, size, size);

    for (let y = 0; y < size; y += 1) {
      const micro = Math.sin(y * 1.8) * 18 + Math.cos(y * 4.3) * 10;
      const v = Math.max(85, Math.min(175, Math.round(128 + micro)));
      ctx.fillStyle = `rgb(${v}, ${v}, ${v})`;
      ctx.fillRect(0, y, size, 1);
    }
  }

  const texture = new THREE.CanvasTexture(canvas);
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.repeat.set(3, 4);
  texture.needsUpdate = true;
  return texture;
}

/**
 * Proportionally matched 8:1 cylindrical texture with subtle laser-etched MediServe emblem,
 * hairline machined seam grooves, and micro-precision markings on the titanium half.
 */
export function createTitaniumBrandTexture(): THREE.CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = 2048;
  canvas.height = 256;
  const ctx = canvas.getContext("2d");

  if (ctx) {
    ctx.clearRect(0, 0, canvas.width, canvas.height);

    // Precision machined hairline groove & subtle cyan reflection rim near collar
    ctx.fillStyle = "rgba(186, 230, 253, 0.42)";
    ctx.fillRect(0, 18, canvas.width, 2);
    ctx.fillStyle = "rgba(226, 232, 240, 0.22)";
    ctx.fillRect(0, 24, canvas.width, 1);
    ctx.fillStyle = "rgba(148, 163, 184, 0.16)";
    ctx.fillRect(0, 224, canvas.width, 1);

    // Subtle precision micro-ticks along upper barrel edge
    ctx.fillStyle = "rgba(186, 230, 253, 0.25)";
    for (let x = 64; x < canvas.width; x += 48) {
      const tickH = x % 192 === 0 ? 10 : 5;
      ctx.fillRect(x, 28, 1.5, tickH);
    }

    const cx = 1024;
    const cy = 128;

    // Etched rounded clinical cross emblem (drawn in 1:1 pixel ratio matching 8:1 cylinder UV)
    ctx.strokeStyle = "rgba(125, 211, 252, 0.86)";
    ctx.lineWidth = 3.5;
    ctx.beginPath();
    ctx.roundRect(cx - 165, cy - 21, 42, 42, 10);
    ctx.stroke();

    ctx.strokeStyle = "rgba(248, 250, 252, 0.92)";
    ctx.lineWidth = 4.5;
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.moveTo(cx - 144, cy - 10);
    ctx.lineTo(cx - 144, cy + 10);
    ctx.moveTo(cx - 154, cy);
    ctx.lineTo(cx - 134, cy);
    ctx.stroke();

    // Subtle laser-etched MediServe wordmark
    ctx.fillStyle = "rgba(226, 232, 240, 0.9)";
    ctx.font = "600 42px sans-serif";
    ctx.textAlign = "left";
    ctx.textBaseline = "middle";
    ctx.fillText("MediServe", cx - 106, cy + 1);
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
 * Restrained radial sapphire-blue atmospheric glow backdrop for Scene 01 capsule aura
 * and Scene 05 Sapphire Gateway inner illumination (never harsh neon or flat white).
 */
export function createAtmosphericSapphireGlowTexture(): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d");

  if (ctx) {
    ctx.clearRect(0, 0, size, size);
    const g = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
    g.addColorStop(0, "rgba(125, 211, 252, 0.42)");
    g.addColorStop(0.28, "rgba(37, 99, 235, 0.28)");
    g.addColorStop(0.62, "rgba(30, 64, 175, 0.11)");
    g.addColorStop(1, "rgba(8, 13, 25, 0)");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, size, size);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}
