import * as THREE from 'three';

export interface ProceduralTextureSet {
  woodAlbedo: THREE.CanvasTexture;
  woodRoughness: THREE.CanvasTexture;
  contactShadow: THREE.CanvasTexture;
  dispose: () => void;
}

export function createProceduralTextures(maxAnisotropy = 4): ProceduralTextureSet {
  // 1. Natural Oak / Beech Wood Grain Albedo (SRGB)
  const woodCanvas = document.createElement('canvas');
  woodCanvas.width = 512;
  woodCanvas.height = 512;
  const wCtx = woodCanvas.getContext('2d')!;
  wCtx.fillStyle = '#E8D8BE';
  wCtx.fillRect(0, 0, 512, 512);

  for (let y = 0; y < 512; y += 2) {
    const wave = Math.sin(y * 0.045) * 10 + Math.cos(y * 0.12) * 4;
    const tone = 218 + Math.round(Math.sin(y * 0.09 + wave * 0.05) * 14);
    wCtx.fillStyle = `rgb(${tone}, ${tone - 18}, ${tone - 42})`;
    wCtx.fillRect(0, y, 512, 2);
  }

  for (let i = 0; i < 90; i += 1) {
    const x = (i * 57) % 512;
    const y = (i * 93) % 512;
    wCtx.strokeStyle = 'rgba(138, 102, 66, 0.14)';
    wCtx.lineWidth = 1.2;
    wCtx.beginPath();
    wCtx.moveTo(0, y);
    wCtx.bezierCurveTo(170, y + ((x % 14) - 7), 340, y - ((x % 12) - 6), 512, y);
    wCtx.stroke();
  }

  const woodAlbedo = new THREE.CanvasTexture(woodCanvas);
  woodAlbedo.colorSpace = THREE.SRGBColorSpace;
  woodAlbedo.wrapS = THREE.RepeatWrapping;
  woodAlbedo.wrapT = THREE.RepeatWrapping;
  woodAlbedo.anisotropy = maxAnisotropy;

  // 2. Linear Roughness / Satin Wood Grain Map (NoColorSpace)
  const roughCanvas = document.createElement('canvas');
  roughCanvas.width = 256;
  roughCanvas.height = 256;
  const rCtx = roughCanvas.getContext('2d')!;
  rCtx.fillStyle = '#B8B8B8';
  rCtx.fillRect(0, 0, 256, 256);

  for (let y = 0; y < 256; y += 2) {
    const v = 165 + Math.round(Math.sin(y * 0.18) * 28);
    rCtx.fillStyle = `rgb(${v}, ${v}, ${v})`;
    rCtx.fillRect(0, y, 256, 2);
  }

  const woodRoughness = new THREE.CanvasTexture(roughCanvas);
  woodRoughness.wrapS = THREE.RepeatWrapping;
  woodRoughness.wrapT = THREE.RepeatWrapping;
  woodRoughness.anisotropy = maxAnisotropy;

  // 3. Soft Radial Contact Shadow Texture
  const shadowCanvas = document.createElement('canvas');
  shadowCanvas.width = 256;
  shadowCanvas.height = 256;
  const sCtx = shadowCanvas.getContext('2d')!;
  const grad = sCtx.createRadialGradient(128, 128, 12, 128, 128, 124);
  grad.addColorStop(0, 'rgba(28, 25, 23, 0.48)');
  grad.addColorStop(0.5, 'rgba(28, 25, 23, 0.18)');
  grad.addColorStop(1, 'rgba(28, 25, 23, 0.0)');
  sCtx.fillStyle = grad;
  sCtx.fillRect(0, 0, 256, 256);

  const contactShadow = new THREE.CanvasTexture(shadowCanvas);
  contactShadow.colorSpace = THREE.SRGBColorSpace;

  return {
    woodAlbedo,
    woodRoughness,
    contactShadow,
    dispose: () => {
      woodAlbedo.dispose();
      woodRoughness.dispose();
      contactShadow.dispose();
    },
  };
}
