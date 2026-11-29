import * as THREE from 'three';

export const SKY_HORIZON_COLOR = 0xa8d9ea;
export const SKY_ZENITH_COLOR = 0x4b93d6;

export interface MaterialLibrary {
  terrain: THREE.MeshStandardMaterial;
  trunk: THREE.MeshStandardMaterial;
  pineFoliage: THREE.MeshStandardMaterial;
  oakFoliage: THREE.MeshStandardMaterial;
  rock: THREE.MeshStandardMaterial;
  crystal: THREE.MeshStandardMaterial;
  grass: THREE.MeshStandardMaterial;
  contactShadow: THREE.MeshBasicMaterial;
  shadowTexture: THREE.CanvasTexture;
  dispose: () => void;
}

/**
 * Generates a soft radial contact shadow CanvasTexture with zero external assets.
 */
function createContactShadowTexture(): THREE.CanvasTexture {
  const size = 64;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const grad = ctx.createRadialGradient(
    size / 2,
    size / 2,
    size * 0.08,
    size / 2,
    size / 2,
    size * 0.48,
  );
  grad.addColorStop(0, 'rgba(15, 28, 36, 0.52)');
  grad.addColorStop(0.55, 'rgba(15, 28, 36, 0.22)');
  grad.addColorStop(1, 'rgba(15, 28, 36, 0.0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.needsUpdate = true;
  return texture;
}

export function createMaterialLibrary(): MaterialLibrary {
  const shadowTexture = createContactShadowTexture();

  const terrain = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.92,
    metalness: 0.02,
    flatShading: true,
  });

  const trunk = new THREE.MeshStandardMaterial({
    color: 0x6f4a32,
    roughness: 0.92,
    metalness: 0.04,
    flatShading: true,
  });

  const pineFoliage = new THREE.MeshStandardMaterial({
    color: 0xffffff, // Tinted per-instance via setColorAt
    roughness: 0.72,
    metalness: 0.02,
    flatShading: true,
  });

  const oakFoliage = new THREE.MeshStandardMaterial({
    color: 0xffffff, // Tinted per-instance via setColorAt
    roughness: 0.68,
    metalness: 0.02,
    flatShading: true,
  });

  const rock = new THREE.MeshStandardMaterial({
    color: 0xffffff, // Tinted per-instance
    roughness: 0.88,
    metalness: 0.08,
    flatShading: true,
  });

  const crystal = new THREE.MeshStandardMaterial({
    color: 0x4ef0ff,
    emissive: 0x1889b8,
    emissiveIntensity: 0.55,
    roughness: 0.22,
    metalness: 0.45,
    flatShading: true,
  });

  const grass = new THREE.MeshStandardMaterial({
    color: 0xffffff, // Tinted per-instance
    roughness: 0.78,
    metalness: 0.0,
    side: THREE.DoubleSide,
    flatShading: true,
  });

  const contactShadow = new THREE.MeshBasicMaterial({
    map: shadowTexture,
    transparent: true,
    depthWrite: false,
    opacity: 0.55,
  });

  return {
    terrain,
    trunk,
    pineFoliage,
    oakFoliage,
    rock,
    crystal,
    grass,
    contactShadow,
    shadowTexture,
    dispose: () => {
      terrain.dispose();
      trunk.dispose();
      pineFoliage.dispose();
      oakFoliage.dispose();
      rock.dispose();
      crystal.dispose();
      grass.dispose();
      contactShadow.dispose();
      shadowTexture.dispose();
    },
  };
}
