import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { PalSpeciesId } from './types';
import { SKY_HORIZON_COLOR, SKY_ZENITH_COLOR } from './materials';

export interface SharedWorldGeometries {
  pineTrunkNear: THREE.BufferGeometry;
  pineFoliageNear: THREE.BufferGeometry;
  pineTrunkMid: THREE.BufferGeometry;
  pineFoliageMid: THREE.BufferGeometry;
  oakTrunkNear: THREE.BufferGeometry;
  oakFoliageNear: THREE.BufferGeometry;
  oakFoliageMid: THREE.BufferGeometry;
  rockNear: THREE.BufferGeometry;
  rockMid: THREE.BufferGeometry;
  crystalCluster: THREE.BufferGeometry;
  grassTuft: THREE.BufferGeometry;
  contactShadowPlane: THREE.PlaneGeometry;
  dispose: () => void;
}

function toNonIndexedClean(geo: THREE.BufferGeometry): THREE.BufferGeometry {
  const g = geo.index ? geo.toNonIndexed() : geo.clone();
  g.deleteAttribute('uv');
  g.computeVertexNormals();
  return g;
}

export function createSharedWorldGeometries(): SharedWorldGeometries {
  // --- Pine Tree Near (Flared trunk + root base; 3-tier crisp foliage) ---
  const pBase = toNonIndexedClean(new THREE.CylinderGeometry(0.18, 0.34, 0.7, 6).translate(0, 0.35, 0));
  const pShaft = toNonIndexedClean(new THREE.CylinderGeometry(0.11, 0.19, 1.8, 6).translate(0, 1.55, 0));
  const pineTrunkNear = mergeGeometries([pBase, pShaft])!;
  pBase.dispose();
  pShaft.dispose();

  const pf1 = toNonIndexedClean(new THREE.ConeGeometry(1.35, 1.75, 6).translate(0, 2.35, 0));
  const pf2 = toNonIndexedClean(new THREE.ConeGeometry(1.05, 1.55, 6).translate(0, 3.25, 0));
  const pf3 = toNonIndexedClean(new THREE.ConeGeometry(0.68, 1.25, 6).translate(0, 4.1, 0));
  const pineFoliageNear = mergeGeometries([pf1, pf2, pf3])!;
  pf1.dispose();
  pf2.dispose();
  pf3.dispose();

  // --- Pine Tree Mid (Simplified 2-part LOD) ---
  const pineTrunkMid = toNonIndexedClean(new THREE.CylinderGeometry(0.12, 0.25, 2.2, 4).translate(0, 1.1, 0));
  const pineFoliageMid = toNonIndexedClean(new THREE.ConeGeometry(1.25, 3.1, 5).translate(0, 3.1, 0));

  // --- Oak Tree Near (Trunk + 2 branch stubs; 3-cluster low-poly canopy) ---
  const oBase = toNonIndexedClean(new THREE.CylinderGeometry(0.22, 0.38, 1.9, 6).translate(0, 0.95, 0));
  const oBranch1 = toNonIndexedClean(
    new THREE.CylinderGeometry(0.08, 0.14, 0.9, 5).rotateZ(0.65).translate(-0.35, 1.65, 0.1),
  );
  const oBranch2 = toNonIndexedClean(
    new THREE.CylinderGeometry(0.08, 0.13, 0.85, 5).rotateZ(-0.6).translate(0.32, 1.75, -0.1),
  );
  const oakTrunkNear = mergeGeometries([oBase, oBranch1, oBranch2])!;
  oBase.dispose();
  oBranch1.dispose();
  oBranch2.dispose();

  const oc1 = toNonIndexedClean(new THREE.IcosahedronGeometry(1.18, 0).translate(0, 2.75, 0));
  const oc2 = toNonIndexedClean(new THREE.IcosahedronGeometry(0.86, 0).translate(-0.78, 2.35, 0.35));
  const oc3 = toNonIndexedClean(new THREE.IcosahedronGeometry(0.82, 0).translate(0.75, 2.45, -0.3));
  const oakFoliageNear = mergeGeometries([oc1, oc2, oc3])!;
  oc1.dispose();
  oc2.dispose();
  oc3.dispose();

  const oakFoliageMid = toNonIndexedClean(new THREE.IcosahedronGeometry(1.38, 0).translate(0, 2.65, 0));

  // --- Rock Near (2 merged chipped boulders) & Rock Mid ---
  const rMain = toNonIndexedClean(
    new THREE.DodecahedronGeometry(0.95, 0).scale(1.15, 0.78, 0.95).translate(0, 0.45, 0),
  );
  const rSide = toNonIndexedClean(
    new THREE.DodecahedronGeometry(0.55, 0).scale(1.0, 0.85, 1.1).translate(0.65, 0.28, 0.35),
  );
  const rockNear = mergeGeometries([rMain, rSide])!;
  rMain.dispose();
  rSide.dispose();

  const rockMid = toNonIndexedClean(
    new THREE.OctahedronGeometry(0.95, 0).scale(1.15, 0.72, 1.0).translate(0, 0.4, 0),
  );

  // --- Paldium Crystal Cluster (3 angled prisms) ---
  const c1 = toNonIndexedClean(new THREE.ConeGeometry(0.2, 0.95, 5).rotateZ(0.18).translate(-0.15, 0.88, 0));
  const c2 = toNonIndexedClean(new THREE.ConeGeometry(0.16, 0.78, 5).rotateZ(-0.28).rotateX(0.18).translate(0.18, 0.78, 0.12));
  const c3 = toNonIndexedClean(new THREE.ConeGeometry(0.14, 0.65, 5).rotateX(-0.32).translate(0.02, 0.72, -0.18));
  const crystalCluster = mergeGeometries([c1, c2, c3])!;
  c1.dispose();
  c2.dispose();
  c3.dispose();

  // --- Grass Tuft (3 crossed tapered blades, ultra-light 6 triangles) ---
  const bladeShape = new THREE.Shape();
  bladeShape.moveTo(-0.08, 0);
  bladeShape.lineTo(0.08, 0);
  bladeShape.lineTo(0.015, 0.56);
  bladeShape.lineTo(-0.015, 0.56);
  bladeShape.closePath();

  const bBase = new THREE.ShapeGeometry(bladeShape, 1);
  const b1 = toNonIndexedClean(bBase.clone().rotateX(0.14).translate(0, 0, 0.05));
  const b2 = toNonIndexedClean(bBase.clone().rotateY((Math.PI * 2) / 3).rotateZ(0.18).translate(-0.06, 0, -0.04));
  const b3 = toNonIndexedClean(bBase.clone().rotateY((Math.PI * 4) / 3).rotateZ(-0.16).translate(0.06, 0, -0.04));
  bBase.dispose();
  const grassTuft = mergeGeometries([b1, b2, b3])!;
  b1.dispose();
  b2.dispose();
  b3.dispose();

  const contactShadowPlane = new THREE.PlaneGeometry(1.4, 1.4);
  contactShadowPlane.rotateX(-Math.PI / 2);

  return {
    pineTrunkNear,
    pineFoliageNear,
    pineTrunkMid,
    pineFoliageMid,
    oakTrunkNear,
    oakFoliageNear,
    oakFoliageMid,
    rockNear,
    rockMid,
    crystalCluster,
    grassTuft,
    contactShadowPlane,
    dispose: () => {
      pineTrunkNear.dispose();
      pineFoliageNear.dispose();
      pineTrunkMid.dispose();
      pineFoliageMid.dispose();
      oakTrunkNear.dispose();
      oakFoliageNear.dispose();
      oakFoliageMid.dispose();
      rockNear.dispose();
      rockMid.dispose();
      crystalCluster.dispose();
      grassTuft.dispose();
      contactShadowPlane.dispose();
    },
  };
}

export interface PlayerRig {
  group: THREE.Group;
  bodyPivot: THREE.Group;
  leftArm: THREE.Object3D;
  rightArm: THREE.Object3D;
  leftLeg: THREE.Object3D;
  rightLeg: THREE.Object3D;
  weapon: THREE.Group;
  dispose: () => void;
}

export function createClubWeapon(): { group: THREE.Group; dispose: () => void } {
  const group = new THREE.Group();
  const woodMat = new THREE.MeshStandardMaterial({ color: 0x7a4e2d, roughness: 0.88, metalness: 0.04, flatShading: true });
  const gripMat = new THREE.MeshStandardMaterial({ color: 0x3b2a22, roughness: 0.92, metalness: 0.0, flatShading: true });
  const brassMat = new THREE.MeshStandardMaterial({ color: 0xf4c542, roughness: 0.28, metalness: 0.72, flatShading: true });
  const tipMat = new THREE.MeshStandardMaterial({ color: 0x52f7ff, emissive: 0x1aa8d8, emissiveIntensity: 0.65, roughness: 0.2, metalness: 0.35, flatShading: true });

  const shaftGeo = new THREE.CylinderGeometry(0.045, 0.032, 0.92, 6);
  const gripGeo = new THREE.CylinderGeometry(0.042, 0.042, 0.24, 6);
  const collarGeo = new THREE.CylinderGeometry(0.068, 0.056, 0.08, 6);
  const tipGeo = new THREE.OctahedronGeometry(0.11, 0);

  const shaft = new THREE.Mesh(shaftGeo, woodMat);
  shaft.position.y = 0.42;
  const grip = new THREE.Mesh(gripGeo, gripMat);
  grip.position.y = 0.1;
  const collar = new THREE.Mesh(collarGeo, brassMat);
  collar.position.y = 0.86;
  const tip = new THREE.Mesh(tipGeo, tipMat);
  tip.position.y = 0.98;

  group.add(shaft, grip, collar, tip);
  return {
    group,
    dispose: () => {
      shaftGeo.dispose();
      gripGeo.dispose();
      collarGeo.dispose();
      tipGeo.dispose();
      woodMat.dispose();
      gripMat.dispose();
      brassMat.dispose();
      tipMat.dispose();
    },
  };
}

/**
 * Composite 10+ part stylized low-poly Explorer Avatar pivoted at bottom-center.
 */
export function createPlayerModel(contactShadowMat: THREE.MeshBasicMaterial): PlayerRig {
  const group = new THREE.Group();
  const bodyPivot = new THREE.Group();
  group.add(bodyPivot);

  const geos: THREE.BufferGeometry[] = [];
  const mats: THREE.Material[] = [];

  const trackGeo = <T extends THREE.BufferGeometry>(g: T): T => {
    geos.push(g);
    return g;
  };
  const trackMat = <T extends THREE.Material>(m: T): T => {
    mats.push(m);
    return m;
  };

  const tunicMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x2f88b8, roughness: 0.72, metalness: 0.04, flatShading: true }));
  const leatherMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x5c3c28, roughness: 0.88, metalness: 0.05, flatShading: true }));
  const brassMat = trackMat(new THREE.MeshStandardMaterial({ color: 0xf4c542, roughness: 0.25, metalness: 0.78, flatShading: true }));
  const skinMat = trackMat(new THREE.MeshStandardMaterial({ color: 0xf6cbb0, roughness: 0.76, metalness: 0.0, flatShading: true }));
  const scarfMat = trackMat(new THREE.MeshStandardMaterial({ color: 0xe65b45, roughness: 0.8, metalness: 0.02, flatShading: true }));
  const packMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x8f613f, roughness: 0.86, metalness: 0.05, flatShading: true }));
  const rollMat = trackMat(new THREE.MeshStandardMaterial({ color: 0xe3d8bd, roughness: 0.9, metalness: 0.0, flatShading: true }));
  const darkMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x222933, roughness: 0.55, metalness: 0.15, flatShading: true }));
  const orbGlowMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x3ef0ff, emissive: 0x1aa8d8, emissiveIntensity: 0.7, roughness: 0.2, metalness: 0.4 }));

  // Contact shadow
  const shadowGeo = trackGeo(new THREE.PlaneGeometry(1.15, 1.15));
  shadowGeo.rotateX(-Math.PI / 2);
  const shadow = new THREE.Mesh(shadowGeo, contactShadowMat);
  shadow.position.y = 0.03;
  group.add(shadow);

  // Legs + Boots (articulated pivots at hip y=0.62)
  const legGeo = trackGeo(new THREE.CylinderGeometry(0.11, 0.1, 0.42, 6));
  const bootGeo = trackGeo(new THREE.BoxGeometry(0.22, 0.18, 0.3));

  const leftLeg = new THREE.Group();
  leftLeg.position.set(-0.16, 0.62, 0);
  const lLegMesh = new THREE.Mesh(legGeo, darkMat);
  lLegMesh.position.y = -0.21;
  const lBoot = new THREE.Mesh(bootGeo, leatherMat);
  lBoot.position.set(0, -0.52, 0.04);
  leftLeg.add(lLegMesh, lBoot);

  const rightLeg = new THREE.Group();
  rightLeg.position.set(0.16, 0.62, 0);
  const rLegMesh = new THREE.Mesh(legGeo, darkMat);
  rLegMesh.position.y = -0.21;
  const rBoot = new THREE.Mesh(bootGeo, leatherMat);
  rBoot.position.set(0, -0.52, 0.04);
  rightLeg.add(rLegMesh, rBoot);
  bodyPivot.add(leftLeg, rightLeg);

  // Torso Tunic
  const torso = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.28, 0.32, 0.68, 7)), tunicMat);
  torso.position.y = 0.96;
  torso.castShadow = true;
  bodyPivot.add(torso);

  // Belt + Brass Buckle
  const belt = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.325, 0.33, 0.1, 7)), leatherMat);
  belt.position.y = 0.72;
  const buckle = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.14, 0.12, 0.08)), brassMat);
  buckle.position.set(0, 0.72, 0.31);
  bodyPivot.add(belt, buckle);

  // Scarf collar
  const scarf = new THREE.Mesh(trackGeo(new THREE.TorusGeometry(0.23, 0.075, 5, 8)), scarfMat);
  scarf.rotation.x = Math.PI / 2;
  scarf.position.y = 1.29;
  bodyPivot.add(scarf);

  // Explorer Backpack + Bedroll + Mini Pal Sphere Clip
  const backpack = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.42, 0.48, 0.24)), packMat);
  backpack.position.set(0, 1.0, -0.31);
  backpack.castShadow = true;
  const bedroll = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.09, 0.09, 0.48, 7)), rollMat);
  bedroll.rotation.z = Math.PI / 2;
  bedroll.position.set(0, 1.26, -0.32);
  const clipOrb = new THREE.Mesh(trackGeo(new THREE.IcosahedronGeometry(0.09, 0)), orbGlowMat);
  clipOrb.position.set(0.22, 0.85, -0.36);
  bodyPivot.add(backpack, bedroll, clipOrb);

  // Arms (pivoted at shoulder y=1.22)
  const armGeo = trackGeo(new THREE.CylinderGeometry(0.085, 0.075, 0.48, 6));
  const handGeo = trackGeo(new THREE.IcosahedronGeometry(0.09, 0));

  const leftArm = new THREE.Group();
  leftArm.position.set(-0.36, 1.22, 0);
  const lArmMesh = new THREE.Mesh(armGeo, tunicMat);
  lArmMesh.position.y = -0.22;
  const lHand = new THREE.Mesh(handGeo, skinMat);
  lHand.position.y = -0.48;
  leftArm.add(lArmMesh, lHand);

  const rightArm = new THREE.Group();
  rightArm.position.set(0.36, 1.22, 0);
  const rArmMesh = new THREE.Mesh(armGeo, tunicMat);
  rArmMesh.position.y = -0.22;
  const rHand = new THREE.Mesh(handGeo, skinMat);
  rHand.position.y = -0.48;
  const club = createClubWeapon();
  club.group.position.set(0, -0.48, 0.06);
  club.group.rotation.x = Math.PI / 2.2;
  rightArm.add(rArmMesh, rHand, club.group);
  bodyPivot.add(leftArm, rightArm);

  // Head + Explorer Cap + Goggles + Eyes
  const head = new THREE.Mesh(trackGeo(new THREE.IcosahedronGeometry(0.26, 1)), skinMat);
  head.position.y = 1.54;
  head.castShadow = true;
  bodyPivot.add(head);

  const capDome = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.2, 0.275, 0.2, 7)), scarfMat);
  capDome.position.set(0, 1.71, -0.02);
  const capBrim = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.38, 0.045, 0.24)), leatherMat);
  capBrim.position.set(0, 1.62, 0.2);
  capBrim.rotation.x = 0.14;
  const goggleBand = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.26, 0.26, 0.08, 8)), brassMat);
  goggleBand.position.set(0, 1.67, 0.02);
  bodyPivot.add(capDome, capBrim, goggleBand);

  const eyeGeo = trackGeo(new THREE.BoxGeometry(0.055, 0.065, 0.04));
  const lEye = new THREE.Mesh(eyeGeo, darkMat);
  lEye.position.set(-0.09, 1.54, 0.23);
  const rEye = new THREE.Mesh(eyeGeo, darkMat);
  rEye.position.set(0.09, 1.54, 0.23);
  bodyPivot.add(lEye, rEye);

  return {
    group,
    bodyPivot,
    leftArm,
    rightArm,
    leftLeg,
    rightLeg,
    weapon: club.group,
    dispose: () => {
      club.dispose();
      geos.forEach((g) => g.dispose());
      mats.forEach((m) => m.dispose());
    },
  };
}

export interface PalModelHandle {
  group: THREE.Group;
  bodyPivot: THREE.Group;
  headPivot: THREE.Group;
  tailPivot: THREE.Group | null;
  legs: THREE.Object3D[];
  flashMats: THREE.MeshStandardMaterial[];
  carryWood: THREE.Mesh;
  carryStone: THREE.Mesh;
  dispose: () => void;
}

/**
 * Composite 7-10 part procedural low-poly Pal creature pivoted at bottom-center.
 */
export function createPalModel(
  species: PalSpeciesId,
  contactShadowMat: THREE.MeshBasicMaterial,
): PalModelHandle {
  const group = new THREE.Group();
  const bodyPivot = new THREE.Group();
  group.add(bodyPivot);

  const geos: THREE.BufferGeometry[] = [];
  const mats: THREE.Material[] = [];
  const tGeo = <T extends THREE.BufferGeometry>(g: T): T => {
    geos.push(g);
    return g;
  };
  const tMat = <T extends THREE.Material>(m: T): T => {
    mats.push(m);
    return m;
  };

  const shadowGeo = tGeo(new THREE.PlaneGeometry(1.25, 1.25));
  shadowGeo.rotateX(-Math.PI / 2);
  const shadow = new THREE.Mesh(shadowGeo, contactShadowMat);
  shadow.position.y = 0.03;
  group.add(shadow);

  const eyeMat = tMat(new THREE.MeshStandardMaterial({ color: 0x191d24, roughness: 0.25, metalness: 0.15 }));
  const eyeGeo = tGeo(new THREE.BoxGeometry(0.065, 0.08, 0.04));

  const headPivot = new THREE.Group();
  bodyPivot.add(headPivot);
  let tailPivot: THREE.Group | null = null;
  const legs: THREE.Object3D[] = [];
  const flashMats: THREE.MeshStandardMaterial[] = [];

  if (species === 'lambpuff') {
    const woolMat = tMat(new THREE.MeshStandardMaterial({ color: 0xf7f1e3, roughness: 0.94, metalness: 0.0, flatShading: true }));
    const faceMat = tMat(new THREE.MeshStandardMaterial({ color: 0x453a49, roughness: 0.65, metalness: 0.05, flatShading: true }));
    const hornMat = tMat(new THREE.MeshStandardMaterial({ color: 0xf2b84b, roughness: 0.35, metalness: 0.4, flatShading: true }));
    const cheekMat = tMat(new THREE.MeshStandardMaterial({ color: 0xff8f9b, roughness: 0.75 }));
    flashMats.push(woolMat, faceMat);

    const wool1 = new THREE.Mesh(tGeo(new THREE.IcosahedronGeometry(0.52, 0)), woolMat);
    wool1.position.set(0, 0.62, 0);
    wool1.castShadow = true;
    const wool2 = new THREE.Mesh(tGeo(new THREE.IcosahedronGeometry(0.42, 0)), woolMat);
    wool2.position.set(0, 0.58, -0.28);
    tailPivot = new THREE.Group();
    tailPivot.position.set(0, 0.68, -0.52);
    const tail = new THREE.Mesh(tGeo(new THREE.IcosahedronGeometry(0.18, 0)), woolMat);
    tail.position.z = -0.08;
    tailPivot.add(tail);
    bodyPivot.add(wool1, wool2, tailPivot);

    // 4 articulated hooves pivoted at hip
    const hoofGeo = tGeo(new THREE.CylinderGeometry(0.075, 0.065, 0.26, 5));
    [
      [-0.22, 0.26, 0.18],
      [0.22, 0.26, 0.18],
      [-0.2, 0.26, -0.24],
      [0.2, 0.26, -0.24],
    ].forEach(([x, y, z]) => {
      const legPivot = new THREE.Group();
      legPivot.position.set(x, y, z);
      const h = new THREE.Mesh(hoofGeo, faceMat);
      h.position.y = -0.13;
      legPivot.add(h);
      bodyPivot.add(legPivot);
      legs.push(legPivot);
    });

    // Head + horns + cheeks + eyes
    headPivot.position.set(0, 0.72, 0.44);
    const head = new THREE.Mesh(tGeo(new THREE.IcosahedronGeometry(0.27, 0)), faceMat);
    const hornGeo = tGeo(new THREE.TorusGeometry(0.14, 0.045, 5, 8, Math.PI * 1.15));
    const lHorn = new THREE.Mesh(hornGeo, hornMat);
    lHorn.position.set(-0.22, 0.16, -0.04);
    lHorn.rotation.y = Math.PI / 2;
    const rHorn = new THREE.Mesh(hornGeo, hornMat);
    rHorn.position.set(0.22, 0.16, -0.04);
    rHorn.rotation.y = -Math.PI / 2;

    const lEye = new THREE.Mesh(eyeGeo, eyeMat);
    lEye.position.set(-0.11, 0.04, 0.23);
    const rEye = new THREE.Mesh(eyeGeo, eyeMat);
    rEye.position.set(0.11, 0.04, 0.23);

    const cheekGeo = tGeo(new THREE.BoxGeometry(0.07, 0.045, 0.03));
    const lCheek = new THREE.Mesh(cheekGeo, cheekMat);
    lCheek.position.set(-0.15, -0.05, 0.22);
    const rCheek = new THREE.Mesh(cheekGeo, cheekMat);
    rCheek.position.set(0.15, -0.05, 0.22);
    headPivot.add(head, lHorn, rHorn, lEye, rEye, lCheek, rCheek);
  } else if (species === 'sparkit') {
    const furMat = tMat(new THREE.MeshStandardMaterial({ color: 0x3ed183, roughness: 0.76, metalness: 0.02, flatShading: true }));
    const bellyMat = tMat(new THREE.MeshStandardMaterial({ color: 0xfff0c2, roughness: 0.82, metalness: 0.0, flatShading: true }));
    const crestMat = tMat(new THREE.MeshStandardMaterial({ color: 0xffc83d, emissive: 0xb87600, emissiveIntensity: 0.35, roughness: 0.28, metalness: 0.45, flatShading: true }));
    const leafTipMat = tMat(new THREE.MeshStandardMaterial({ color: 0x1e8f55, roughness: 0.7, flatShading: true }));
    flashMats.push(furMat, bellyMat);

    const body = new THREE.Mesh(tGeo(new THREE.CylinderGeometry(0.24, 0.3, 0.62, 6)), furMat);
    body.rotation.x = Math.PI / 2.4;
    body.position.set(0, 0.44, 0);
    body.castShadow = true;
    const chest = new THREE.Mesh(tGeo(new THREE.IcosahedronGeometry(0.24, 0)), bellyMat);
    chest.position.set(0, 0.46, 0.2);
    const gem = new THREE.Mesh(tGeo(new THREE.OctahedronGeometry(0.09, 0)), crestMat);
    gem.position.set(0, 0.5, 0.42);
    bodyPivot.add(body, chest, gem);

    const pawGeo = tGeo(new THREE.CylinderGeometry(0.07, 0.055, 0.28, 5));
    [
      [-0.18, 0.28, 0.2],
      [0.18, 0.28, 0.2],
      [-0.18, 0.28, -0.22],
      [0.18, 0.28, -0.22],
    ].forEach(([x, y, z]) => {
      const legPivot = new THREE.Group();
      legPivot.position.set(x, y, z);
      const p = new THREE.Mesh(pawGeo, furMat);
      p.position.y = -0.14;
      legPivot.add(p);
      bodyPivot.add(legPivot);
      legs.push(legPivot);
    });

    headPivot.position.set(0, 0.72, 0.34);
    const head = new THREE.Mesh(tGeo(new THREE.IcosahedronGeometry(0.28, 0)), furMat);
    const earGeo = tGeo(new THREE.ConeGeometry(0.1, 0.32, 4));
    const lEar = new THREE.Mesh(earGeo, leafTipMat);
    lEar.position.set(-0.18, 0.26, -0.04);
    lEar.rotation.z = 0.32;
    const rEar = new THREE.Mesh(earGeo, leafTipMat);
    rEar.position.set(0.18, 0.26, -0.04);
    rEar.rotation.z = -0.32;

    const snout = new THREE.Mesh(tGeo(new THREE.ConeGeometry(0.11, 0.2, 5)), bellyMat);
    snout.rotation.x = Math.PI / 2;
    snout.position.set(0, -0.05, 0.24);

    const lEye = new THREE.Mesh(eyeGeo, eyeMat);
    lEye.position.set(-0.12, 0.04, 0.22);
    const rEye = new THREE.Mesh(eyeGeo, eyeMat);
    rEye.position.set(0.12, 0.04, 0.22);
    headPivot.add(head, lEar, rEar, snout, lEye, rEye);

    tailPivot = new THREE.Group();
    tailPivot.position.set(0, 0.5, -0.34);
    const tail1 = new THREE.Mesh(tGeo(new THREE.ConeGeometry(0.18, 0.45, 5)), furMat);
    tail1.position.set(0, 0.08, -0.12);
    tail1.rotation.x = -0.85;
    const tailTip = new THREE.Mesh(tGeo(new THREE.IcosahedronGeometry(0.14, 0)), crestMat);
    tailTip.position.set(0, 0.25, -0.3);
    tailPivot.add(tail1, tailTip);
    bodyPivot.add(tailPivot);
  } else if (species === 'penglet') {
    const coatMat = tMat(new THREE.MeshStandardMaterial({ color: 0x2c7be5, roughness: 0.62, metalness: 0.06, flatShading: true }));
    const bellyMat = tMat(new THREE.MeshStandardMaterial({ color: 0xf4f8fc, roughness: 0.8, metalness: 0.0, flatShading: true }));
    const beakMat = tMat(new THREE.MeshStandardMaterial({ color: 0xffa826, roughness: 0.4, metalness: 0.15, flatShading: true }));
    const iceMat = tMat(new THREE.MeshStandardMaterial({ color: 0x8ef2ff, roughness: 0.2, metalness: 0.35, flatShading: true }));
    flashMats.push(coatMat, bellyMat);

    const torso = new THREE.Mesh(tGeo(new THREE.CylinderGeometry(0.28, 0.38, 0.75, 7)), coatMat);
    torso.position.set(0, 0.5, 0);
    torso.castShadow = true;
    const belly = new THREE.Mesh(tGeo(new THREE.IcosahedronGeometry(0.31, 0)), bellyMat);
    belly.scale.set(0.9, 1.15, 0.65);
    belly.position.set(0, 0.46, 0.16);
    bodyPivot.add(torso, belly);

    headPivot.position.set(0, 0.96, 0.04);
    const head = new THREE.Mesh(tGeo(new THREE.IcosahedronGeometry(0.3, 0)), coatMat);
    const beak = new THREE.Mesh(tGeo(new THREE.ConeGeometry(0.09, 0.22, 4)), beakMat);
    beak.rotation.x = Math.PI / 2;
    beak.position.set(0, -0.03, 0.31);
    const crest = new THREE.Mesh(tGeo(new THREE.ConeGeometry(0.09, 0.24, 4)), iceMat);
    crest.position.set(0, 0.32, -0.02);
    const lEye = new THREE.Mesh(eyeGeo, eyeMat);
    lEye.position.set(-0.12, 0.04, 0.24);
    const rEye = new THREE.Mesh(eyeGeo, eyeMat);
    rEye.position.set(0.12, 0.04, 0.24);
    headPivot.add(head, beak, crest, lEye, rEye);

    const flipperGeo = tGeo(new THREE.BoxGeometry(0.08, 0.4, 0.18));
    const lFlip = new THREE.Mesh(flipperGeo, coatMat);
    lFlip.position.set(-0.37, 0.55, 0.02);
    lFlip.rotation.z = 0.28;
    const rFlip = new THREE.Mesh(flipperGeo, coatMat);
    rFlip.position.set(0.37, 0.55, 0.02);
    rFlip.rotation.z = -0.28;
    bodyPivot.add(lFlip, rFlip);

    const footGeo = tGeo(new THREE.BoxGeometry(0.16, 0.08, 0.24));
    const lFootPivot = new THREE.Group();
    lFootPivot.position.set(-0.16, 0.12, 0.06);
    const lFoot = new THREE.Mesh(footGeo, beakMat);
    lFoot.position.set(0, -0.08, 0.06);
    lFootPivot.add(lFoot);

    const rFootPivot = new THREE.Group();
    rFootPivot.position.set(0.16, 0.12, 0.06);
    const rFoot = new THREE.Mesh(footGeo, beakMat);
    rFoot.position.set(0, -0.08, 0.06);
    rFootPivot.add(rFoot);

    bodyPivot.add(lFootPivot, rFootPivot);
    legs.push(lFootPivot, rFootPivot, lFlip, rFlip);
  } else {
    const scaleMat = tMat(new THREE.MeshStandardMaterial({ color: 0xe6483b, roughness: 0.68, metalness: 0.06, flatShading: true }));
    const bellyMat = tMat(new THREE.MeshStandardMaterial({ color: 0xfad28a, roughness: 0.8, metalness: 0.0, flatShading: true }));
    const flameMat = tMat(new THREE.MeshStandardMaterial({ color: 0xffb32c, emissive: 0xff4b14, emissiveIntensity: 0.8, roughness: 0.22, metalness: 0.2, flatShading: true }));
    flashMats.push(scaleMat, bellyMat);

    const torso = new THREE.Mesh(tGeo(new THREE.CylinderGeometry(0.26, 0.34, 0.65, 6)), scaleMat);
    torso.position.set(0, 0.48, 0);
    torso.rotation.x = 0.2;
    torso.castShadow = true;
    const belly = new THREE.Mesh(tGeo(new THREE.BoxGeometry(0.32, 0.48, 0.18)), bellyMat);
    belly.position.set(0, 0.45, 0.21);
    bodyPivot.add(torso, belly);

    headPivot.position.set(0, 0.92, 0.16);
    const head = new THREE.Mesh(tGeo(new THREE.IcosahedronGeometry(0.28, 0)), scaleMat);
    const snout = new THREE.Mesh(tGeo(new THREE.BoxGeometry(0.24, 0.18, 0.24)), scaleMat);
    snout.position.set(0, -0.04, 0.22);
    const lEye = new THREE.Mesh(eyeGeo, eyeMat);
    lEye.position.set(-0.13, 0.04, 0.22);
    const rEye = new THREE.Mesh(eyeGeo, eyeMat);
    rEye.position.set(0.13, 0.04, 0.22);
    headPivot.add(head, snout, lEye, rEye);

    const spikeGeo = tGeo(new THREE.ConeGeometry(0.07, 0.19, 4));
    [
      [0, 1.16, 0.02],
      [0, 0.86, -0.22],
      [0, 0.64, -0.34],
    ].forEach(([x, y, z]) => {
      const sp = new THREE.Mesh(spikeGeo, flameMat);
      sp.position.set(x, y, z);
      sp.rotation.x = -0.45;
      bodyPivot.add(sp);
    });

    const legGeo = tGeo(new THREE.CylinderGeometry(0.1, 0.08, 0.28, 5));
    const lLegPivot = new THREE.Group();
    lLegPivot.position.set(-0.2, 0.28, 0.05);
    const lLeg = new THREE.Mesh(legGeo, scaleMat);
    lLeg.position.y = -0.14;
    lLegPivot.add(lLeg);

    const rLegPivot = new THREE.Group();
    rLegPivot.position.set(0.2, 0.28, 0.05);
    const rLeg = new THREE.Mesh(legGeo, scaleMat);
    rLeg.position.y = -0.14;
    rLegPivot.add(rLeg);

    bodyPivot.add(lLegPivot, rLegPivot);
    legs.push(lLegPivot, rLegPivot);

    tailPivot = new THREE.Group();
    tailPivot.position.set(0, 0.34, -0.28);
    const tail = new THREE.Mesh(tGeo(new THREE.ConeGeometry(0.16, 0.55, 5)), scaleMat);
    tail.position.z = -0.16;
    tail.rotation.x = -Math.PI / 2.4;
    const tailFlame = new THREE.Mesh(tGeo(new THREE.OctahedronGeometry(0.16, 0)), flameMat);
    tailFlame.position.set(0, 0.12, -0.44);
    tailPivot.add(tail, tailFlame);
    bodyPivot.add(tailPivot);
  }

  // Carried resource bundles (shown when summoned Pal gathers & returns Wood/Stone)
  const carryWoodMat = tMat(new THREE.MeshStandardMaterial({ color: 0x7c4f2d, roughness: 0.88, flatShading: true }));
  const carryStoneMat = tMat(new THREE.MeshStandardMaterial({ color: 0x8994a0, roughness: 0.85, metalness: 0.1, flatShading: true }));
  const carryWood = new THREE.Mesh(tGeo(new THREE.CylinderGeometry(0.11, 0.11, 0.48, 6)).rotateZ(Math.PI / 2), carryWoodMat);
  carryWood.position.set(0, 1.32, 0.14);
  carryWood.visible = false;
  const carryStone = new THREE.Mesh(tGeo(new THREE.DodecahedronGeometry(0.2, 0)), carryStoneMat);
  carryStone.position.set(0, 1.32, 0.14);
  carryStone.visible = false;
  bodyPivot.add(carryWood, carryStone);

  return {
    group,
    bodyPivot,
    headPivot,
    tailPivot,
    legs,
    flashMats,
    carryWood,
    carryStone,
    dispose: () => {
      geos.forEach((g) => g.dispose());
      mats.forEach((m) => m.dispose());
    },
  };
}

/**
 * Composite 6-part glowing procedural Pal Sphere capture orb.
 */
export function createPalSphereModel(): { group: THREE.Group; glowMesh: THREE.Mesh; dispose: () => void } {
  const group = new THREE.Group();
  const geos: THREE.BufferGeometry[] = [];
  const mats: THREE.Material[] = [];

  const topMat = new THREE.MeshStandardMaterial({ color: 0x2679e6, emissive: 0x0e3b88, emissiveIntensity: 0.45, roughness: 0.22, metalness: 0.45, flatShading: true });
  const botMat = new THREE.MeshStandardMaterial({ color: 0xf4f7fb, emissive: 0x1c4a6b, emissiveIntensity: 0.25, roughness: 0.3, metalness: 0.15, flatShading: true });
  const bandMat = new THREE.MeshStandardMaterial({ color: 0x1b2330, roughness: 0.6, metalness: 0.5 });
  const coreMat = new THREE.MeshStandardMaterial({ color: 0x62f9ff, emissive: 0x33e5ff, emissiveIntensity: 1.8, roughness: 0.12, metalness: 0.2 });
  const auraMat = new THREE.MeshBasicMaterial({
    color: 0x52f7ff,
    transparent: true,
    opacity: 0.28,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  mats.push(topMat, botMat, bandMat, coreMat, auraMat);

  const topGeo = new THREE.SphereGeometry(0.24, 10, 6, 0, Math.PI * 2, 0, Math.PI / 2);
  const botGeo = new THREE.SphereGeometry(0.24, 10, 6, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2);
  const bandGeo = new THREE.CylinderGeometry(0.246, 0.246, 0.055, 10);
  const rimGeo = new THREE.CylinderGeometry(0.088, 0.088, 0.04, 8);
  rimGeo.rotateX(Math.PI / 2);
  const btnGeo = new THREE.IcosahedronGeometry(0.062, 0);
  const auraGeo = new THREE.IcosahedronGeometry(0.36, 1);
  geos.push(topGeo, botGeo, bandGeo, rimGeo, btnGeo, auraGeo);

  const topMesh = new THREE.Mesh(topGeo, topMat);
  const botMesh = new THREE.Mesh(botGeo, botMat);
  const bandMesh = new THREE.Mesh(bandGeo, bandMat);
  const rimMesh = new THREE.Mesh(rimGeo, bandMat);
  rimMesh.position.z = 0.23;
  const btnMesh = new THREE.Mesh(btnGeo, coreMat);
  btnMesh.position.z = 0.245;
  const glowMesh = new THREE.Mesh(auraGeo, auraMat);

  group.add(topMesh, botMesh, bandMesh, rimMesh, btnMesh, glowMesh);
  return {
    group,
    glowMesh,
    dispose: () => {
      geos.forEach((g) => g.dispose());
      mats.forEach((m) => m.dispose());
    },
  };
}

export interface CampfireHandle {
  group: THREE.Group;
  outerFlame: THREE.Mesh;
  innerFlame: THREE.Mesh;
  light: THREE.PointLight;
  dispose: () => void;
}

/**
 * Composite 11-part procedural low-poly Wooden Base Campfire pivoted bottom-center.
 */
export function createCampfireModel(contactShadowMat: THREE.MeshBasicMaterial): CampfireHandle {
  const group = new THREE.Group();
  const geos: THREE.BufferGeometry[] = [];
  const mats: THREE.Material[] = [];
  const tGeo = <T extends THREE.BufferGeometry>(g: T): T => {
    geos.push(g);
    return g;
  };
  const tMat = <T extends THREE.Material>(m: T): T => {
    mats.push(m);
    return m;
  };

  const shadowGeo = tGeo(new THREE.PlaneGeometry(2.1, 2.1));
  shadowGeo.rotateX(-Math.PI / 2);
  const shadow = new THREE.Mesh(shadowGeo, contactShadowMat);
  shadow.position.y = 0.03;
  group.add(shadow);

  const stoneMat = tMat(new THREE.MeshStandardMaterial({ color: 0x767f89, roughness: 0.9, metalness: 0.06, flatShading: true }));
  const logMat = tMat(new THREE.MeshStandardMaterial({ color: 0x623b22, roughness: 0.92, metalness: 0.02, flatShading: true }));
  const emberMat = tMat(new THREE.MeshStandardMaterial({ color: 0xff5414, emissive: 0xff3b00, emissiveIntensity: 1.35, roughness: 0.5, flatShading: true }));
  const outerFlameMat = tMat(new THREE.MeshStandardMaterial({ color: 0xff7e24, emissive: 0xff4e00, emissiveIntensity: 1.4, roughness: 0.3, flatShading: true }));
  const innerFlameMat = tMat(new THREE.MeshStandardMaterial({ color: 0xffe46b, emissive: 0xffbb24, emissiveIntensity: 1.8, roughness: 0.2, flatShading: true }));

  // Ring of 6 base stones
  const stoneGeo = tGeo(new THREE.DodecahedronGeometry(0.24, 0));
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    const s = new THREE.Mesh(stoneGeo, stoneMat);
    s.position.set(Math.cos(a) * 0.72, 0.14, Math.sin(a) * 0.72);
    s.scale.set(1.15, 0.72, 0.95);
    s.rotation.y = a;
    s.castShadow = true;
    s.receiveShadow = true;
    group.add(s);
  }

  // Ember bed
  const emberBed = new THREE.Mesh(tGeo(new THREE.CylinderGeometry(0.52, 0.58, 0.08, 7)), emberMat);
  emberBed.position.y = 0.06;
  group.add(emberBed);

  // 3 crossed firewood logs
  const logGeo = tGeo(new THREE.CylinderGeometry(0.09, 0.11, 1.15, 6));
  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * Math.PI * 2 + 0.3;
    const log = new THREE.Mesh(logGeo, logMat);
    log.position.set(Math.cos(a) * 0.18, 0.26, Math.sin(a) * 0.18);
    log.rotation.y = a;
    log.rotation.z = 1.08;
    log.castShadow = true;
    group.add(log);
  }

  // Multi-layered low-poly flame cones
  const outerFlame = new THREE.Mesh(tGeo(new THREE.ConeGeometry(0.36, 0.85, 5)), outerFlameMat);
  outerFlame.position.y = 0.54;
  const innerFlame = new THREE.Mesh(tGeo(new THREE.ConeGeometry(0.2, 0.55, 5)), innerFlameMat);
  innerFlame.position.y = 0.45;
  group.add(outerFlame, innerFlame);

  const light = new THREE.PointLight(0xff8e3c, 2.8, 12, 2);
  light.position.set(0, 0.85, 0);
  group.add(light);

  return {
    group,
    outerFlame,
    innerFlame,
    light,
    dispose: () => {
      geos.forEach((g) => g.dispose());
      mats.forEach((m) => m.dispose());
    },
  };
}

/**
 * Composite 10-part procedural low-poly Crafting Workbench pivoted bottom-center.
 */
export function createWorkbenchModel(contactShadowMat: THREE.MeshBasicMaterial): { group: THREE.Group; dispose: () => void } {
  const group = new THREE.Group();
  const geos: THREE.BufferGeometry[] = [];
  const mats: THREE.Material[] = [];
  const tGeo = <T extends THREE.BufferGeometry>(g: T): T => {
    geos.push(g);
    return g;
  };
  const tMat = <T extends THREE.Material>(m: T): T => {
    mats.push(m);
    return m;
  };

  const shadowGeo = tGeo(new THREE.PlaneGeometry(2.6, 1.8));
  shadowGeo.rotateX(-Math.PI / 2);
  const shadow = new THREE.Mesh(shadowGeo, contactShadowMat);
  shadow.position.y = 0.03;
  group.add(shadow);

  const plankMat = tMat(new THREE.MeshStandardMaterial({ color: 0xa46d3f, roughness: 0.82, metalness: 0.02, flatShading: true }));
  const frameMat = tMat(new THREE.MeshStandardMaterial({ color: 0x6b4326, roughness: 0.9, metalness: 0.04, flatShading: true }));
  const ironMat = tMat(new THREE.MeshStandardMaterial({ color: 0x5c6773, roughness: 0.28, metalness: 0.78, flatShading: true }));
  const paperMat = tMat(new THREE.MeshStandardMaterial({ color: 0xf4ebd2, roughness: 0.75, flatShading: true }));
  const lanternMat = tMat(new THREE.MeshStandardMaterial({ color: 0x52f7ff, emissive: 0x22c8e8, emissiveIntensity: 1.2, roughness: 0.18, metalness: 0.3, flatShading: true }));

  // 4 sturdy timber legs
  const legGeo = tGeo(new THREE.BoxGeometry(0.14, 0.88, 0.14));
  [
    [-0.86, 0.44, -0.44],
    [0.86, 0.44, -0.44],
    [-0.86, 0.44, 0.44],
    [0.86, 0.44, 0.44],
  ].forEach(([x, y, z]) => {
    const leg = new THREE.Mesh(legGeo, frameMat);
    leg.position.set(x, y, z);
    leg.castShadow = true;
    leg.receiveShadow = true;
    group.add(leg);
  });

  // Lower shelf crossbar
  const shelf = new THREE.Mesh(tGeo(new THREE.BoxGeometry(1.75, 0.08, 0.78)), frameMat);
  shelf.position.set(0, 0.28, 0);
  shelf.receiveShadow = true;
  group.add(shelf);

  // Thick plank tabletop
  const top = new THREE.Mesh(tGeo(new THREE.BoxGeometry(2.05, 0.14, 1.15)), plankMat);
  top.position.set(0, 0.92, 0);
  top.castShadow = true;
  top.receiveShadow = true;
  group.add(top);

  // Mini iron anvil
  const anvilBase = new THREE.Mesh(tGeo(new THREE.BoxGeometry(0.32, 0.18, 0.22)), ironMat);
  anvilBase.position.set(-0.56, 1.08, 0.08);
  const anvilHorn = new THREE.Mesh(tGeo(new THREE.ConeGeometry(0.09, 0.24, 4)).rotateZ(Math.PI / 2), ironMat);
  anvilHorn.position.set(-0.78, 1.1, 0.08);
  group.add(anvilBase, anvilHorn);

  // Blueprint scroll + wooden mallet
  const scroll = new THREE.Mesh(tGeo(new THREE.BoxGeometry(0.56, 0.03, 0.42)), paperMat);
  scroll.position.set(0.1, 1.01, -0.08);
  scroll.rotation.y = 0.12;
  const malletHandle = new THREE.Mesh(tGeo(new THREE.CylinderGeometry(0.025, 0.025, 0.34, 5)).rotateZ(Math.PI / 2), frameMat);
  malletHandle.position.set(0.15, 1.03, 0.28);
  malletHandle.rotation.y = -0.35;
  const malletHead = new THREE.Mesh(tGeo(new THREE.BoxGeometry(0.1, 0.1, 0.18)), ironMat);
  malletHead.position.set(0.3, 1.05, 0.22);
  malletHead.rotation.y = -0.35;
  group.add(scroll, malletHandle, malletHead);

  // Glowing Paldium crafting crystal lantern
  const lanternBase = new THREE.Mesh(tGeo(new THREE.CylinderGeometry(0.12, 0.15, 0.08, 6)), ironMat);
  lanternBase.position.set(0.72, 1.03, -0.26);
  const crystal = new THREE.Mesh(tGeo(new THREE.OctahedronGeometry(0.14, 0)), lanternMat);
  crystal.position.set(0.72, 1.21, -0.26);
  group.add(lanternBase, crystal);

  return {
    group,
    dispose: () => {
      geos.forEach((g) => g.dispose());
      mats.forEach((m) => m.dispose());
    },
  };
}

/**
 * Procedural gradient sky dome matched cleanly to FogExp2 horizon color.
 */
export function createSkyDome(): { mesh: THREE.Mesh; dispose: () => void } {
  const geo = new THREE.SphereGeometry(260, 16, 12);
  const mat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
    uniforms: {
      topColor: { value: new THREE.Color(SKY_ZENITH_COLOR) },
      horizonColor: { value: new THREE.Color(SKY_HORIZON_COLOR) },
    },
    vertexShader: `
      varying vec3 vWorldPos;
      void main() {
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorldPos = wp.xyz;
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: `
      uniform vec3 topColor;
      uniform vec3 horizonColor;
      varying vec3 vWorldPos;
      void main() {
        float h = normalize(vWorldPos - cameraPosition).y;
        float t = pow(clamp(h, 0.0, 1.0), 0.65);
        gl_FragColor = vec4(mix(horizonColor, topColor, t), 1.0);
      }
    `,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.frustumCulled = false;
  return {
    mesh,
    dispose: () => {
      geo.dispose();
      mat.dispose();
    },
  };
}
