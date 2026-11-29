import * as THREE from 'three';
import { MaterialLibrary } from './materials';
import { SharedWorldGeometries } from './models';
import { createChunkRng, getBiomeValue, getTerrainHeight } from './noise';
import { PalSpeciesId } from './types';

export const CHUNK_SIZE = 28;
const TERRAIN_SEGMENTS = 9; // Low-poly 9x9 grid = 162 tris per chunk
const NEAR_LOD_DIST = 38;
const MID_LOD_DIST = 72;
const MAX_FORWARD_CHUNKS = 3; // ~98m max horizon ahead of camera
const UNLOAD_BEHIND_DIST = 30; // Unload chunks behind camera beyond immediate underfoot tile

// Module-scope scratch math objects (Zero GC inside frame loop)
const _projScreenMatrix = new THREE.Matrix4();
const _frustum = new THREE.Frustum();
const _dummy = new THREE.Object3D();
const _color = new THREE.Color();
const _camForward = new THREE.Vector3();
const _toChunk = new THREE.Vector3();
const _chunkCenter = new THREE.Vector3();

export interface PalSpawnHint {
  id: string;
  species: PalSpeciesId;
  x: number;
  y: number;
  z: number;
}

export interface CrystalNode {
  id: string;
  x: number;
  y: number;
  z: number;
  collected: boolean;
  instanceIndex: number;
}

export interface ResourceNode {
  id: string;
  kind: 'wood' | 'stone';
  batch: 'pine' | 'oak' | 'rock';
  wx: number;
  wy: number;
  wz: number;
  lx: number;
  lz: number;
  rotX: number;
  rotY: number;
  rotZ: number;
  scaleX: number;
  scaleY: number;
  scaleZ: number;
  hp: number;
  depleted: boolean;
  instanceIndex: number;
  chunkKey: string;
}

export interface ResourceHitResult {
  kind: 'wood' | 'stone';
  amount: number;
  x: number;
  y: number;
  z: number;
  depleted: boolean;
}

interface TerrainChunk {
  key: string;
  cx: number;
  cz: number;
  centerX: number;
  centerZ: number;
  bounds: THREE.Box3;
  group: THREE.Group;
  terrainMesh: THREE.Mesh;
  nearGroup: THREE.Group;
  midGroup: THREE.Group;
  grassMesh: THREE.InstancedMesh | null;
  crystalMesh: THREE.InstancedMesh | null;
  pineTrunkNear: THREE.InstancedMesh | null;
  pineFoliageNear: THREE.InstancedMesh | null;
  pineTrunkMid: THREE.InstancedMesh | null;
  pineFoliageMid: THREE.InstancedMesh | null;
  oakTrunkNear: THREE.InstancedMesh | null;
  oakFoliageNear: THREE.InstancedMesh | null;
  oakTrunkMid: THREE.InstancedMesh | null;
  oakFoliageMid: THREE.InstancedMesh | null;
  rockNear: THREE.InstancedMesh | null;
  rockMid: THREE.InstancedMesh | null;
  crystals: CrystalNode[];
  resources: ResourceNode[];
  nearObjCount: number;
  midObjCount: number;
  lodState: 'near' | 'mid' | 'far';
  disposables: THREE.BufferGeometry[];
}

export interface ChunkStats {
  renderedChunks: number;
  culledChunks: number;
  nearLodObjects: number;
  midLodObjects: number;
}

export class ChunkManager {
  private readonly scene: THREE.Scene;
  private readonly mats: MaterialLibrary;
  private readonly geos: SharedWorldGeometries;
  private readonly chunks = new Map<string, TerrainChunk>();
  private readonly collectedCrystalIds = new Set<string>();
  private readonly depletedResourceIds = new Set<string>();
  private readonly spawnedPalChunks = new Set<string>();

  // Scratch sets to avoid allocation each frame
  private readonly desiredKeys = new Set<string>();

  constructor(scene: THREE.Scene, mats: MaterialLibrary, geos: SharedWorldGeometries) {
    this.scene = scene;
    this.mats = mats;
    this.geos = geos;
  }

  private getKey(cx: number, cz: number): string {
    return `${cx},${cz}`;
  }

  /**
   * Builds faceted vertex-colored low-poly terrain geometry for chunk (cx, cz).
   */
  private buildTerrainGeometry(cx: number, cz: number): {
    geometry: THREE.BufferGeometry;
    minY: number;
    maxY: number;
  } {
    const plane = new THREE.PlaneGeometry(
      CHUNK_SIZE,
      CHUNK_SIZE,
      TERRAIN_SEGMENTS,
      TERRAIN_SEGMENTS,
    );
    plane.rotateX(-Math.PI / 2);

    const nonIndexed = plane.toNonIndexed();
    plane.dispose();

    const pos = nonIndexed.attributes.position as THREE.BufferAttribute;
    const count = pos.count;
    const colors = new Float32Array(count * 3);

    const originX = cx * CHUNK_SIZE;
    const originZ = cz * CHUNK_SIZE;

    let minY = Infinity;
    let maxY = -Infinity;

    for (let i = 0; i < count; i++) {
      const lx = pos.getX(i);
      const lz = pos.getZ(i);
      const wx = originX + lx;
      const wz = originZ + lz;
      const wy = getTerrainHeight(wx, wz);

      pos.setY(i, wy);
      if (wy < minY) minY = wy;
      if (wy > maxY) maxY = wy;

      const biome = getBiomeValue(wx, wz);
      // Palworld sunlit color palette: warm sand low, emerald meadow mid, olive-moss highland
      if (wy < -0.6) {
        _color.setRGB(0.82, 0.75, 0.54); // Sunlit sand/shore
      } else if (wy > 6.8) {
        _color.setRGB(0.46, 0.58, 0.42); // Highland alpine turf
      } else {
        const gShift = biome * 0.08;
        _color.setRGB(0.36 + gShift * 0.5, 0.67 + gShift, 0.31 - gShift * 0.3);
      }

      colors[i * 3] = _color.r;
      colors[i * 3 + 1] = _color.g;
      colors[i * 3 + 2] = _color.b;
    }

    nonIndexed.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    nonIndexed.computeVertexNormals();
    nonIndexed.computeBoundingBox();
    nonIndexed.computeBoundingSphere();

    return { geometry: nonIndexed, minY, maxY };
  }

  private createChunk(cx: number, cz: number): { chunk: TerrainChunk; palHints: PalSpawnHint[] } {
    const key = this.getKey(cx, cz);
    const centerX = cx * CHUNK_SIZE;
    const centerZ = cz * CHUNK_SIZE;
    const rng = createChunkRng(cx, cz);
    const disposables: THREE.BufferGeometry[] = [];

    const group = new THREE.Group();
    group.position.set(centerX, 0, centerZ);

    // 1. Terrain mesh
    const { geometry: terrainGeo, minY, maxY } = this.buildTerrainGeometry(cx, cz);
    disposables.push(terrainGeo);
    const terrainMesh = new THREE.Mesh(terrainGeo, this.mats.terrain);
    terrainMesh.receiveShadow = true;
    terrainMesh.castShadow = false;
    group.add(terrainMesh);

    const nearGroup = new THREE.Group();
    const midGroup = new THREE.Group();
    group.add(nearGroup, midGroup);

    // 2. Determine procedural props inside this chunk
    const pineMatrices: THREE.Matrix4[] = [];
    const pineColors: THREE.Color[] = [];
    const oakMatrices: THREE.Matrix4[] = [];
    const oakColors: THREE.Color[] = [];
    const rockMatrices: THREE.Matrix4[] = [];
    const rockColors: THREE.Color[] = [];
    const crystalMatrices: THREE.Matrix4[] = [];
    const crystals: CrystalNode[] = [];
    const resources: ResourceNode[] = [];
    const grassMatrices: THREE.Matrix4[] = [];
    const grassColors: THREE.Color[] = [];

    const half = CHUNK_SIZE * 0.46;
    const distFromOrigin = Math.hypot(centerX, centerZ);

    // Keep immediate spawn clearing easy to reach for Wood gathering
    const treeTarget = distFromOrigin < 20 ? 4 : 4 + Math.floor(rng() * 5);
    for (let i = 0; i < treeTarget; i++) {
      const lx = (rng() - 0.5) * 2 * half;
      const lz = (rng() - 0.5) * 2 * half;
      const wx = centerX + lx;
      const wz = centerZ + lz;
      // Leave small safe clearing right at player spawn (0,0)
      if (wx * wx + wz * wz < 22) continue;

      const resId = `${key}:tree:${i}`;
      const isDepleted = this.depletedResourceIds.has(resId);
      const wy = getTerrainHeight(wx, wz);
      const scale = 0.85 + rng() * 0.45;
      const rotY = rng() * Math.PI * 2;
      const scaleY = scale * (0.92 + rng() * 0.2);

      if (isDepleted) {
        _dummy.position.set(0, -9999, 0);
        _dummy.scale.setScalar(0.0001);
      } else {
        _dummy.position.set(lx, wy - 0.08, lz);
        _dummy.rotation.set(0, rotY, 0);
        _dummy.scale.set(scale, scaleY, scale);
      }
      _dummy.updateMatrix();

      const biome = getBiomeValue(wx, wz);
      if (biome > 0.05 || rng() > 0.52) {
        const idx = pineMatrices.length;
        pineMatrices.push(_dummy.matrix.clone());
        pineColors.push(new THREE.Color().setHSL(0.36 + (rng() - 0.5) * 0.05, 0.52, 0.34 + rng() * 0.12));
        resources.push({
          id: resId,
          kind: 'wood',
          batch: 'pine',
          wx,
          wy,
          wz,
          lx,
          lz,
          rotX: 0,
          rotY,
          rotZ: 0,
          scaleX: scale,
          scaleY,
          scaleZ: scale,
          hp: isDepleted ? 0 : 3,
          depleted: isDepleted,
          instanceIndex: idx,
          chunkKey: key,
        });
      } else {
        const idx = oakMatrices.length;
        oakMatrices.push(_dummy.matrix.clone());
        oakColors.push(new THREE.Color().setHSL(0.28 + (rng() - 0.5) * 0.06, 0.62, 0.42 + rng() * 0.12));
        resources.push({
          id: resId,
          kind: 'wood',
          batch: 'oak',
          wx,
          wy,
          wz,
          lx,
          lz,
          rotX: 0,
          rotY,
          rotZ: 0,
          scaleX: scale,
          scaleY,
          scaleZ: scale,
          hp: isDepleted ? 0 : 3,
          depleted: isDepleted,
          instanceIndex: idx,
          chunkKey: key,
        });
      }
    }

    // Rocks & Paldium crystal ore nodes
    const rockTarget = distFromOrigin < 20 ? 3 : 2 + Math.floor(rng() * 3);
    for (let i = 0; i < rockTarget; i++) {
      const lx = (rng() - 0.5) * 2 * half;
      const lz = (rng() - 0.5) * 2 * half;
      const wx = centerX + lx;
      const wz = centerZ + lz;
      if (wx * wx + wz * wz < 14) continue;

      const resId = `${key}:rock:${i}`;
      const isDepleted = this.depletedResourceIds.has(resId);
      const wy = getTerrainHeight(wx, wz);
      const scale = 0.72 + rng() * 0.65;
      const rx = (rng() - 0.5) * 0.25;
      const ry = rng() * Math.PI * 2;
      const rz = (rng() - 0.5) * 0.25;

      if (isDepleted) {
        _dummy.position.set(0, -9999, 0);
        _dummy.scale.setScalar(0.0001);
      } else {
        _dummy.position.set(lx, wy - 0.12, lz);
        _dummy.rotation.set(rx, ry, rz);
        _dummy.scale.setScalar(scale);
      }
      _dummy.updateMatrix();
      const rIdx = rockMatrices.length;
      rockMatrices.push(_dummy.matrix.clone());
      rockColors.push(new THREE.Color().setHSL(0.58, 0.08, 0.48 + rng() * 0.16));

      resources.push({
        id: resId,
        kind: 'stone',
        batch: 'rock',
        wx,
        wy,
        wz,
        lx,
        lz,
        rotX: rx,
        rotY: ry,
        rotZ: rz,
        scaleX: scale,
        scaleY: scale,
        scaleZ: scale,
        hp: isDepleted ? 0 : 3,
        depleted: isDepleted,
        instanceIndex: rIdx,
        chunkKey: key,
      });

      // 45% chance for rock to carry a collectible Paldium crystal cluster
      if (!isDepleted && rng() < 0.45) {
        const crystalId = `${key}:c${i}`;
        const collected = this.collectedCrystalIds.has(crystalId);
        if (!collected) {
          crystals.push({
            id: crystalId,
            x: wx,
            y: wy + 0.55 * scale,
            z: wz,
            collected: false,
            instanceIndex: crystalMatrices.length,
          });
          crystalMatrices.push(_dummy.matrix.clone());
        }
      }
    }

    // Grass tufts (Near LOD only — zero draw cost at mid/far!)
    const grassTarget = 26;
    for (let i = 0; i < grassTarget; i++) {
      const lx = (rng() - 0.5) * 2 * half;
      const lz = (rng() - 0.5) * 2 * half;
      const wx = centerX + lx;
      const wz = centerZ + lz;
      const wy = getTerrainHeight(wx, wz);
      if (wy < -0.5) continue; // Don't put grass on sand shore

      const s = 0.8 + rng() * 0.65;
      _dummy.position.set(lx, wy - 0.02, lz);
      _dummy.rotation.set(0, rng() * Math.PI * 2, 0);
      _dummy.scale.set(s, s * (0.85 + rng() * 0.45), s);
      _dummy.updateMatrix();
      grassMatrices.push(_dummy.matrix.clone());
      grassColors.push(new THREE.Color().setHSL(0.29 + (rng() - 0.5) * 0.05, 0.62, 0.45 + rng() * 0.15));
    }

    // Build Near & Mid InstancedMeshes
    let nearObjCount = 0;
    let midObjCount = 0;

    const addInstancedBatch = (
      parent: THREE.Group,
      geo: THREE.BufferGeometry,
      mat: THREE.Material,
      matrices: THREE.Matrix4[],
      colors: THREE.Color[] | null,
      castShadow: boolean,
    ): THREE.InstancedMesh | null => {
      if (matrices.length === 0) return null;
      const mesh = new THREE.InstancedMesh(geo, mat, matrices.length);
      mesh.castShadow = castShadow;
      mesh.receiveShadow = true;
      for (let i = 0; i < matrices.length; i++) {
        mesh.setMatrixAt(i, matrices[i]);
        if (colors) mesh.setColorAt(i, colors[i]);
      }
      mesh.instanceMatrix.needsUpdate = true;
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
      mesh.computeBoundingSphere();
      parent.add(mesh);
      return mesh;
    };

    // Near LOD objects
    const pineTrunkNear = addInstancedBatch(nearGroup, this.geos.pineTrunkNear, this.mats.trunk, pineMatrices, null, true);
    const pineFoliageNear = addInstancedBatch(nearGroup, this.geos.pineFoliageNear, this.mats.pineFoliage, pineMatrices, pineColors, true);
    const oakTrunkNear = addInstancedBatch(nearGroup, this.geos.oakTrunkNear, this.mats.trunk, oakMatrices, null, true);
    const oakFoliageNear = addInstancedBatch(nearGroup, this.geos.oakFoliageNear, this.mats.oakFoliage, oakMatrices, oakColors, true);
    const rockNear = addInstancedBatch(nearGroup, this.geos.rockNear, this.mats.rock, rockMatrices, rockColors, true);
    const crystalMesh = addInstancedBatch(nearGroup, this.geos.crystalCluster, this.mats.crystal, crystalMatrices, null, false);
    const grassMesh = addInstancedBatch(nearGroup, this.geos.grassTuft, this.mats.grass, grassMatrices, grassColors, false);
    nearObjCount = pineMatrices.length + oakMatrices.length + rockMatrices.length + grassMatrices.length;

    // Mid LOD simplified objects
    const pineTrunkMid = addInstancedBatch(midGroup, this.geos.pineTrunkMid, this.mats.trunk, pineMatrices, null, false);
    const pineFoliageMid = addInstancedBatch(midGroup, this.geos.pineFoliageMid, this.mats.pineFoliage, pineMatrices, pineColors, false);
    const oakTrunkMid = addInstancedBatch(midGroup, this.geos.pineTrunkMid, this.mats.trunk, oakMatrices, null, false);
    const oakFoliageMid = addInstancedBatch(midGroup, this.geos.oakFoliageMid, this.mats.oakFoliage, oakMatrices, oakColors, false);
    const rockMid = addInstancedBatch(midGroup, this.geos.rockMid, this.mats.rock, rockMatrices, rockColors, false);
    midObjCount = pineMatrices.length + oakMatrices.length + rockMatrices.length;

    midGroup.visible = false;
    this.scene.add(group);

    const bounds = new THREE.Box3(
      new THREE.Vector3(centerX - CHUNK_SIZE * 0.5, minY - 1, centerZ - CHUNK_SIZE * 0.5),
      new THREE.Vector3(centerX + CHUNK_SIZE * 0.5, maxY + 7.5, centerZ + CHUNK_SIZE * 0.5),
    );

    // Wild Pal spawn hints — strictly in the visible forward area ahead of the player
    const palHints: PalSpawnHint[] = [];
    if (!this.spawnedPalChunks.has(key)) {
      this.spawnedPalChunks.add(key);
      const palChance = distFromOrigin < 24 ? 1.0 : 0.78;
      if (rng() < palChance) {
        const count = distFromOrigin < 24 ? 2 : 1 + (rng() < 0.45 ? 1 : 0);
        const speciesPool: PalSpeciesId[] = ['lambpuff', 'sparkit', 'penglet', 'ignisaur'];
        for (let i = 0; i < count; i++) {
          const lx = (rng() - 0.5) * CHUNK_SIZE * 0.65;
          const lz = (rng() - 0.5) * CHUNK_SIZE * 0.65;
          const wx = centerX + lx;
          const wz = centerZ + lz;
          const wy = getTerrainHeight(wx, wz);

          // Check visible forward cone ahead of camera
          _toChunk.set(wx - _chunkCenter.x, 0, wz - _chunkCenter.z);
          const distFromCam = _toChunk.length();
          if (distFromCam > 4) {
            _toChunk.divideScalar(distFromCam);
            if (_toChunk.dot(_camForward) < 0.25) continue;
          }

          const sp = speciesPool[Math.floor(rng() * speciesPool.length)];
          palHints.push({
            id: `${key}:pal:${i}`,
            species: sp,
            x: wx,
            y: wy,
            z: wz,
          });
        }
      }
    }

    const chunk: TerrainChunk = {
      key,
      cx,
      cz,
      centerX,
      centerZ,
      bounds,
      group,
      terrainMesh,
      nearGroup,
      midGroup,
      grassMesh,
      crystalMesh,
      pineTrunkNear,
      pineFoliageNear,
      pineTrunkMid,
      pineFoliageMid,
      oakTrunkNear,
      oakFoliageNear,
      oakTrunkMid,
      oakFoliageMid,
      rockNear,
      rockMid,
      crystals,
      resources,
      nearObjCount,
      midObjCount,
      lodState: 'near',
      disposables,
    };

    return { chunk, palHints };
  }

  private disposeChunk(chunk: TerrainChunk) {
    this.scene.remove(chunk.group);
    chunk.disposables.forEach((g) => g.dispose());
    this.chunks.delete(chunk.key);
  }

  /**
   * Streams chunks ahead of camera view, unloads chunks behind/outside view,
   * and applies per-frame Frustum Culling + distance-based LOD switching.
   */
  public update(
    playerPos: THREE.Vector3,
    camera: THREE.PerspectiveCamera,
    outNewPals: PalSpawnHint[],
  ): ChunkStats {
    outNewPals.length = 0;

    // Update camera frustum from projectionMatrix * matrixWorldInverse
    camera.updateMatrixWorld();
    _projScreenMatrix.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    _frustum.setFromProjectionMatrix(_projScreenMatrix);

    camera.getWorldDirection(_camForward);
    _camForward.y = 0;
    if (_camForward.lengthSq() > 0.0001) _camForward.normalize();
    else _camForward.set(0, 0, -1);
    _chunkCenter.copy(camera.position);

    const playerCx = Math.round(playerPos.x / CHUNK_SIZE);
    const playerCz = Math.round(playerPos.z / CHUNK_SIZE);

    // 1. Determine desired chunks:
    // - Immediate 3x3 around player for instant turning & collision
    // - Forward cone up to MAX_FORWARD_CHUNKS ahead of active view direction
    this.desiredKeys.clear();

    for (let dx = -MAX_FORWARD_CHUNKS; dx <= MAX_FORWARD_CHUNKS; dx++) {
      for (let dz = -MAX_FORWARD_CHUNKS; dz <= MAX_FORWARD_CHUNKS; dz++) {
        const cx = playerCx + dx;
        const cz = playerCz + dz;
        const cheb = Math.max(Math.abs(dx), Math.abs(dz));

        if (cheb <= 1) {
          // Always keep immediate underfoot ring loaded
          this.desiredKeys.add(this.getKey(cx, cz));
          continue;
        }

        const chunkX = cx * CHUNK_SIZE;
        const chunkZ = cz * CHUNK_SIZE;
        _toChunk.set(chunkX - camera.position.x, 0, chunkZ - camera.position.z);
        const dist = _toChunk.length();
        if (dist > MAX_FORWARD_CHUNKS * CHUNK_SIZE + 14) continue;

        if (dist > 0.001) _toChunk.divideScalar(dist);
        const dot = _toChunk.dot(_camForward);

        // Load only chunks ahead / inside active wide FOV cone
        if (dot > 0.08 || dist < UNLOAD_BEHIND_DIST) {
          this.desiredKeys.add(this.getKey(cx, cz));
        }
      }
    }

    // 2. Unload chunks that fell behind or outside the desired view set
    for (const [key, chunk] of this.chunks) {
      if (!this.desiredKeys.has(key)) {
        this.disposeChunk(chunk);
      }
    }

    // 3. Stream in new chunks ahead (cap creations per frame to <= 2 for buttery mobile frame pacing)
    let createdThisFrame = 0;
    for (const key of this.desiredKeys) {
      if (!this.chunks.has(key)) {
        const [cxStr, czStr] = key.split(',');
        const { chunk, palHints } = this.createChunk(Number(cxStr), Number(czStr));
        this.chunks.set(key, chunk);
        for (let i = 0; i < palHints.length; i++) {
          outNewPals.push(palHints[i]);
        }
        createdThisFrame++;
        if (createdThisFrame >= 3 && this.chunks.size > 9) {
          break; // Smooth amortized streaming while moving
        }
      }
    }

    // 4. Strict per-frame Frustum Culling + Distance LOD switching
    let renderedChunks = 0;
    let culledChunks = 0;
    let nearLodObjects = 0;
    let midLodObjects = 0;

    for (const chunk of this.chunks.values()) {
      const inFrustum = _frustum.intersectsBox(chunk.bounds);
      const isUnderfoot =
        Math.abs(chunk.cx - playerCx) === 0 && Math.abs(chunk.cz - playerCz) === 0;

      if (!inFrustum && !isUnderfoot) {
        chunk.group.visible = false;
        culledChunks++;
        continue;
      }

      chunk.group.visible = true;
      renderedChunks++;

      _chunkCenter.set(chunk.centerX, playerPos.y, chunk.centerZ);
      const dist = _chunkCenter.distanceTo(camera.position);

      if (dist < NEAR_LOD_DIST) {
        chunk.lodState = 'near';
        chunk.nearGroup.visible = true;
        chunk.midGroup.visible = false;
        if (chunk.grassMesh) chunk.grassMesh.visible = true;
        nearLodObjects += chunk.nearObjCount;
      } else if (dist < MID_LOD_DIST) {
        chunk.lodState = 'mid';
        chunk.nearGroup.visible = false;
        chunk.midGroup.visible = true;
        if (chunk.grassMesh) chunk.grassMesh.visible = false;
        midLodObjects += chunk.midObjCount;
      } else {
        // Far distance: terrain fades into FogExp2, props hidden to maintain mobile FPS
        chunk.lodState = 'far';
        chunk.nearGroup.visible = false;
        chunk.midGroup.visible = false;
      }
    }

    return {
      renderedChunks,
      culledChunks,
      nearLodObjects,
      midLodObjects,
    };
  }

  /**
   * Checks if the player walks close to any Paldium crystal node and collects it.
   */
  public collectNearbyCrystal(playerPos: THREE.Vector3): boolean {
    const pcx = Math.round(playerPos.x / CHUNK_SIZE);
    const pcz = Math.round(playerPos.z / CHUNK_SIZE);

    for (let dx = -1; dx <= 1; dx++) {
      for (let dz = -1; dz <= 1; dz++) {
        const chunk = this.chunks.get(this.getKey(pcx + dx, pcz + dz));
        if (!chunk || !chunk.crystalMesh) continue;

        for (let i = 0; i < chunk.crystals.length; i++) {
          const c = chunk.crystals[i];
          if (c.collected) continue;
          const dSq =
            (c.x - playerPos.x) * (c.x - playerPos.x) +
            (c.z - playerPos.z) * (c.z - playerPos.z);
          if (dSq < 3.6) {
            c.collected = true;
            this.collectedCrystalIds.add(c.id);
            _dummy.position.set(0, -9999, 0);
            _dummy.scale.setScalar(0.0001);
            _dummy.updateMatrix();
            chunk.crystalMesh.setMatrixAt(c.instanceIndex, _dummy.matrix);
            chunk.crystalMesh.instanceMatrix.needsUpdate = true;
            return true;
          }
        }
      }
    }
    return false;
  }

  private applyResourceVisual(chunk: TerrainChunk, res: ResourceNode) {
    if (res.depleted) {
      _dummy.position.set(0, -9999, 0);
      _dummy.scale.setScalar(0.0001);
    } else {
      const shrink = 0.8 + (res.hp / 3) * 0.2;
      _dummy.position.set(res.lx, res.wy - (res.kind === 'wood' ? 0.08 : 0.12), res.lz);
      _dummy.rotation.set(res.rotX, res.rotY, res.rotZ);
      _dummy.scale.set(res.scaleX * shrink, res.scaleY * shrink, res.scaleZ * shrink);
    }
    _dummy.updateMatrix();

    const updateBatch = (mesh: THREE.InstancedMesh | null) => {
      if (!mesh) return;
      mesh.setMatrixAt(res.instanceIndex, _dummy.matrix);
      mesh.instanceMatrix.needsUpdate = true;
    };

    if (res.batch === 'pine') {
      updateBatch(chunk.pineTrunkNear);
      updateBatch(chunk.pineFoliageNear);
      updateBatch(chunk.pineTrunkMid);
      updateBatch(chunk.pineFoliageMid);
    } else if (res.batch === 'oak') {
      updateBatch(chunk.oakTrunkNear);
      updateBatch(chunk.oakFoliageNear);
      updateBatch(chunk.oakTrunkMid);
      updateBatch(chunk.oakFoliageMid);
    } else {
      updateBatch(chunk.rockNear);
      updateBatch(chunk.rockMid);
    }
  }

  /**
   * Player melee swing harvesting against nearby trees (Wood) and rocks (Stone).
   */
  public hitNearbyResource(
    origin: THREE.Vector3,
    forwardDir: THREE.Vector3,
    range = 4.0,
  ): ResourceHitResult | null {
    const pcx = Math.round(origin.x / CHUNK_SIZE);
    const pcz = Math.round(origin.z / CHUNK_SIZE);

    let bestChunk: TerrainChunk | null = null;
    let bestRes: ResourceNode | null = null;
    let bestDist = range;

    for (let dx = -1; dx <= 1; dx++) {
      for (let dz = -1; dz <= 1; dz++) {
        const chunk = this.chunks.get(this.getKey(pcx + dx, pcz + dz));
        if (!chunk) continue;

        for (let i = 0; i < chunk.resources.length; i++) {
          const r = chunk.resources[i];
          if (r.depleted) continue;
          const rx = r.wx - origin.x;
          const rz = r.wz - origin.z;
          const d = Math.hypot(rx, rz);
          if (d > bestDist) continue;
          const dot = d > 0.1 ? (rx * forwardDir.x + rz * forwardDir.z) / d : 1;
          if (dot < 0.05 && d > 1.8) continue;
          bestDist = d;
          bestRes = r;
          bestChunk = chunk;
        }
      }
    }

    if (!bestRes || !bestChunk) return null;

    bestRes.hp -= 1;
    if (bestRes.hp <= 0) {
      bestRes.depleted = true;
      this.depletedResourceIds.add(bestRes.id);
    }
    this.applyResourceVisual(bestChunk, bestRes);

    return {
      kind: bestRes.kind,
      amount: bestRes.depleted ? 3 : 2,
      x: bestRes.wx,
      y: bestRes.wy + 0.9,
      z: bestRes.wz,
      depleted: bestRes.depleted,
    };
  }

  /**
   * Finds the closest un-depleted tree or rock for a summoned worker Pal.
   */
  public findNearestResource(origin: THREE.Vector3, maxRadius = 34): ResourceNode | null {
    const pcx = Math.round(origin.x / CHUNK_SIZE);
    const pcz = Math.round(origin.z / CHUNK_SIZE);

    let best: ResourceNode | null = null;
    let bestDistSq = maxRadius * maxRadius;

    for (let dx = -2; dx <= 2; dx++) {
      for (let dz = -2; dz <= 2; dz++) {
        const chunk = this.chunks.get(this.getKey(pcx + dx, pcz + dz));
        if (!chunk) continue;

        for (let i = 0; i < chunk.resources.length; i++) {
          const r = chunk.resources[i];
          if (r.depleted) continue;
          const dSq = (r.wx - origin.x) * (r.wx - origin.x) + (r.wz - origin.z) * (r.wz - origin.z);
          if (dSq < bestDistSq) {
            bestDistSq = dSq;
            best = r;
          }
        }
      }
    }
    return best;
  }

  /**
   * Worker Pal gathers from a specific resource node.
   */
  public harvestResourceById(id: string): ResourceHitResult | null {
    for (const chunk of this.chunks.values()) {
      for (let i = 0; i < chunk.resources.length; i++) {
        const r = chunk.resources[i];
        if (r.id !== id || r.depleted) continue;
        r.hp -= 1;
        if (r.hp <= 0) {
          r.depleted = true;
          this.depletedResourceIds.add(r.id);
        }
        this.applyResourceVisual(chunk, r);
        return {
          kind: r.kind,
          amount: 2,
          x: r.wx,
          y: r.wy + 0.9,
          z: r.wz,
          depleted: r.depleted,
        };
      }
    }
    return null;
  }

  public isPointInFrustum(point: THREE.Vector3, radius = 1.2): boolean {
    _dummy.position.copy(point);
    const sphere = _frustum.planes;
    for (let i = 0; i < 6; i++) {
      if (sphere[i].distanceToPoint(point) < -radius) return false;
    }
    return true;
  }

  public reset() {
    for (const chunk of this.chunks.values()) {
      this.scene.remove(chunk.group);
      chunk.disposables.forEach((g) => g.dispose());
    }
    this.chunks.clear();
    this.collectedCrystalIds.clear();
    this.depletedResourceIds.clear();
    this.spawnedPalChunks.clear();
  }

  public dispose() {
    this.reset();
  }
}
