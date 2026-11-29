import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { soundEngine } from './audio';
import { ChunkManager, PalSpawnHint } from './chunkManager';
import { createMaterialLibrary, MaterialLibrary, SKY_HORIZON_COLOR } from './materials';
import {
  CampfireHandle,
  createCampfireModel,
  createClubWeapon,
  createPalModel,
  createPalSphereModel,
  createPlayerModel,
  createSharedWorldGeometries,
  createSkyDome,
  createWorkbenchModel,
  PalModelHandle,
  PlayerRig,
  SharedWorldGeometries,
} from './models';
import { getTerrainHeight } from './noise';
import {
  BUILD_COSTS,
  BuildStructureType,
  CameraMode,
  FloatingNameplate,
  GamePhase,
  HudSnapshot,
  PAL_SPECIES,
  PalSpeciesId,
  PartySlot,
} from './types';

// Pre-allocated scratch math helpers (Zero GC inside tick loop)
const _moveDir = new THREE.Vector3();
const _forward = new THREE.Vector3();
const _right = new THREE.Vector3();
const _camTarget = new THREE.Vector3();
const _camIdeal = new THREE.Vector3();
const _aimDir = new THREE.Vector3();
const _vTmp = new THREE.Vector3();
const _projTmp = new THREE.Vector3();

const MAX_NAMEPLATES = 16;

interface WildPalEntity {
  id: string;
  species: PalSpeciesId;
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  yaw: number;
  targetYaw: number;
  wanderTimer: number;
  isMoving: boolean;
  animPhase: number;
  hp: number;
  maxHp: number;
  stunTimer: number;
  hitFlashTimer: number;
  model: PalModelHandle;
  state: 'wild' | 'capturing' | 'fleeing';
  captureTimer: number;
}

interface ActiveSphere {
  active: boolean;
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  model: { group: THREE.Group; glowMesh: THREE.Mesh; dispose: () => void };
  glowLight: THREE.PointLight;
  state: 'flying' | 'wobbling';
  wobbleTimer: number;
  wobbleStage: number;
  targetPal: WildPalEntity | null;
}

interface ParticleBurstItem {
  active: boolean;
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  life: number;
  maxLife: number;
  mesh: THREE.Mesh;
}

export class GameEngine {
  private readonly container: HTMLElement;
  private readonly onHudUpdate: (snapshot: HudSnapshot) => void;
  private readonly onNameplatesUpdate: (plates: FloatingNameplate[]) => void;

  private renderer!: THREE.WebGLRenderer;
  private scene!: THREE.Scene;
  private camera!: THREE.PerspectiveCamera;
  private keyLight!: THREE.DirectionalLight;
  private mats!: MaterialLibrary;
  private geos!: SharedWorldGeometries;
  private chunkManager!: ChunkManager;
  private playerRig!: PlayerRig;
  private fpWeapon!: { group: THREE.Group; dispose: () => void };
  private skyDome!: { mesh: THREE.Mesh; dispose: () => void };
  private envRenderTarget: THREE.WebGLRenderTarget | null = null;

  private isSoftwareGl = false;
  private frameId = 0;
  private disposed = false;
  private lastTime = performance.now();
  private fps = 60;
  private fpsFrameCount = 0;
  private fpsWindowStart = performance.now();

  // Game & Camera state
  private phase: GamePhase = 'title';
  private cameraMode: CameraMode = 'third';
  private camDist = 5.6;
  private camHeightOffset = 1.65;
  private yaw = 0;
  private pitch = -0.18;
  private titleOrbitAngle = 0;

  // Player physics & combat
  private playerPos = new THREE.Vector3(0, 1.5, 0);
  private playerVelY = 0;
  private playerFacingYaw = 0;
  private grounded = true;
  private coyoteTimer = 0;
  private jumpBufferTimer = 0;
  private walkCycle = 0;
  private throwAnimTimer = 0;
  private attackAnimTimer = 0;
  private attackCooldown = 0;
  private landSquash = 0;
  private hitstopTimer = 0;
  private shakeIntensity = 0;

  // Input state
  private readonly keys = new Set<string>();
  private joyX = 0;
  private joyY = 0;

  // Entities & Pooled VFX
  private readonly wildPals: WildPalEntity[] = [];
  private readonly palSpawnBuffer: PalSpawnHint[] = [];
  private forwardSpawnCooldown = 0;
  private nextWildUid = 1;
  private companionPal: {
    species: PalSpeciesId;
    pos: THREE.Vector3;
    yaw: number;
    animPhase: number;
    model: PalModelHandle;
    task: 'follow' | 'seeking' | 'to_resource' | 'gathering' | 'returning';
    targetResId: string | null;
    targetPos: THREE.Vector3;
    gatherTimer: number;
    carryingKind: 'wood' | 'stone' | null;
    carryingAmount: number;
  } | null = null;
  private readonly campfires: CampfireHandle[] = [];
  private readonly workbenches: { group: THREE.Group; dispose: () => void }[] = [];
  private lastBasePos: THREE.Vector3 | null = null;
  private activeSphere!: ActiveSphere;
  private readonly particles: ParticleBurstItem[] = [];
  private particleGeo!: THREE.OctahedronGeometry;
  private particleMat!: THREE.MeshBasicMaterial;

  // Pre-allocated nameplate projection buffer
  private readonly nameplates: FloatingNameplate[] = Array.from({ length: MAX_NAMEPLATES }, () => ({
    visible: false,
    x: 0,
    y: 0,
    name: '',
    hpRatio: 1,
    stunned: false,
    weakened: false,
    accentHex: '#FFFFFF',
  }));

  // Progression, Resources, Base & 3-Slot Party state
  private palsCaught = 0;
  private spheresRemaining = 14;
  private paldiumShards = 0;
  private wood = 0;
  private stone = 0;
  private campfiresBuilt = 0;
  private workbenchesBuilt = 0;
  private palSummoned = false;
  private readonly discovered = new Set<PalSpeciesId>();
  private readonly speciesCounts: Record<PalSpeciesId, number> = {
    lambpuff: 0,
    sparkit: 0,
    penglet: 0,
    ignisaur: 0,
  };
  private party: (PartySlot | null)[] = [null, null, null];
  private activePartyIndex = -1;
  private nextPartyReplaceIndex = 0;
  private hintBanner: HudSnapshot['hintBanner'] = null;
  private lastHudPush = 0;

  constructor(
    container: HTMLElement,
    onHudUpdate: (snapshot: HudSnapshot) => void,
    onNameplatesUpdate: (plates: FloatingNameplate[]) => void,
  ) {
    this.container = container;
    this.onHudUpdate = onHudUpdate;
    this.onNameplatesUpdate = onNameplatesUpdate;
    this.init();
  }

  private detectSoftwareGl(): boolean {
    const probeCanvas = document.createElement('canvas');
    const gl = probeCanvas.getContext('webgl2');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param));
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  }

  private init() {
    this.isSoftwareGl = this.detectSoftwareGl();

    this.renderer = new THREE.WebGLRenderer({
      antialias: !this.isSoftwareGl,
      powerPreference: 'high-performance',
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.08;
    this.renderer.setPixelRatio(this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 1.75));
    this.renderer.setSize(
      this.container.clientWidth || window.innerWidth,
      this.container.clientHeight || window.innerHeight,
    );
    this.renderer.shadowMap.enabled = !this.isSoftwareGl;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;

    this.renderer.domElement.style.display = 'block';
    this.renderer.domElement.style.width = '100%';
    this.renderer.domElement.style.height = '100%';
    this.container.appendChild(this.renderer.domElement);

    // Scene & Atmospheric Horizon Fog
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(SKY_HORIZON_COLOR);
    this.scene.fog = new THREE.FogExp2(SKY_HORIZON_COLOR, 0.0135);

    const aspect =
      (this.container.clientWidth || window.innerWidth) /
      (this.container.clientHeight || window.innerHeight);
    this.camera = new THREE.PerspectiveCamera(64, aspect, 0.15, 320);
    this.scene.add(this.camera);

    // First-person held club weapon attached to camera
    this.fpWeapon = createClubWeapon();
    this.fpWeapon.group.position.set(0.42, -0.36, -0.56);
    this.fpWeapon.group.rotation.set(-0.35, -0.25, 0.25);
    this.fpWeapon.group.visible = false;
    this.camera.add(this.fpWeapon.group);

    // Studio Environment Map
    const pmremGenerator = new THREE.PMREMGenerator(this.renderer);
    const roomEnv = new RoomEnvironment();
    this.envRenderTarget = pmremGenerator.fromScene(roomEnv, 0.04);
    this.scene.environment = this.envRenderTarget.texture;
    roomEnv.dispose();
    pmremGenerator.dispose();

    // Warm Key Sun + Cool Hemisphere Fill
    const hemi = new THREE.HemisphereLight(0xaee6ff, 0x4d6b3c, 0.85);
    this.scene.add(hemi);

    this.keyLight = new THREE.DirectionalLight(0xfff1d6, 1.75);
    this.keyLight.position.set(28, 42, 22);
    this.keyLight.castShadow = !this.isSoftwareGl;
    this.keyLight.shadow.mapSize.width = 1024;
    this.keyLight.shadow.mapSize.height = 1024;
    const d = 26;
    this.keyLight.shadow.camera.left = -d;
    this.keyLight.shadow.camera.right = d;
    this.keyLight.shadow.camera.top = d;
    this.keyLight.shadow.camera.bottom = -d;
    this.keyLight.shadow.camera.near = 2;
    this.keyLight.shadow.camera.far = 95;
    this.keyLight.shadow.bias = -0.0005;
    this.keyLight.shadow.normalBias = 0.02;
    this.scene.add(this.keyLight);
    this.scene.add(this.keyLight.target);

    this.mats = createMaterialLibrary();
    this.geos = createSharedWorldGeometries();
    this.skyDome = createSkyDome();
    this.scene.add(this.skyDome.mesh);

    this.chunkManager = new ChunkManager(this.scene, this.mats, this.geos);

    // Player Explorer Rig
    this.playerRig = createPlayerModel(this.mats.contactShadow);
    const startY = getTerrainHeight(0, 0);
    this.playerPos.set(0, startY, 0);
    this.playerRig.group.position.copy(this.playerPos);
    this.scene.add(this.playerRig.group);

    // Glowing Capture Orb Pool
    const sphereModel = createPalSphereModel();
    sphereModel.group.visible = false;
    const glowLight = new THREE.PointLight(0x52f7ff, 2.2, 6.5, 2);
    sphereModel.group.add(glowLight);
    this.scene.add(sphereModel.group);

    this.activeSphere = {
      active: false,
      pos: new THREE.Vector3(),
      vel: new THREE.Vector3(),
      model: sphereModel,
      glowLight,
      state: 'flying',
      wobbleTimer: 0,
      wobbleStage: 0,
      targetPal: null,
    };

    // Pooled celebration / hit particles
    this.particleGeo = new THREE.OctahedronGeometry(0.14, 0);
    this.particleMat = new THREE.MeshBasicMaterial({ color: 0xffe46b });
    for (let i = 0; i < 18; i++) {
      const m = new THREE.Mesh(this.particleGeo, this.particleMat);
      m.visible = false;
      this.scene.add(m);
      this.particles.push({
        active: false,
        pos: new THREE.Vector3(),
        vel: new THREE.Vector3(),
        life: 0,
        maxLife: 0.65,
        mesh: m,
      });
    }

    // Initial chunks & visible forward Pals
    this.updateCameraTransform(0.016);
    this.chunkManager.update(this.playerPos, this.camera, this.palSpawnBuffer);
    this.spawnPalsFromHints(this.palSpawnBuffer);
    this.ensureForwardPals(4);

    if (!this.isSoftwareGl) {
      this.renderer.compile(this.scene, this.camera);
    }

    window.addEventListener('resize', this.handleResize);
    window.addEventListener('keydown', this.handleKeyDown);
    window.addEventListener('keyup', this.handleKeyUp);
    window.addEventListener('blur', this.handleWindowBlur);

    this.pushHud(true);
    this.lastTime = performance.now();
    this.tick();
  }

  private handleResize = () => {
    if (this.disposed) return;
    const w = this.container.clientWidth || window.innerWidth;
    const h = this.container.clientHeight || window.innerHeight;
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
    this.renderer.setPixelRatio(this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 1.75));
  };

  private handleKeyDown = (e: KeyboardEvent) => {
    this.keys.add(e.code);
    if (this.phase === 'playing') {
      if (e.code === 'Space') {
        this.triggerJump();
      } else if (e.code === 'KeyE' || e.code === 'KeyF') {
        this.throwPalSphere();
      } else if (e.code === 'KeyQ' || e.code === 'KeyJ') {
        this.triggerAttack();
      } else if (e.code === 'KeyR') {
        this.toggleSummonPal();
      }
    }
  };

  private handleKeyUp = (e: KeyboardEvent) => {
    this.keys.delete(e.code);
  };

  private handleWindowBlur = () => {
    this.keys.clear();
    this.joyX = 0;
    this.joyY = 0;
  };

  // --- Public Controls API for React HUD ---

  public setPhase(phase: GamePhase) {
    this.phase = phase;
    soundEngine.setAmbientWindActive(phase === 'playing');
    if (phase !== 'playing') {
      this.keys.clear();
      this.joyX = 0;
      this.joyY = 0;
    }
    this.pushHud(true);
  }

  public setJoystick(x: number, y: number) {
    this.joyX = THREE.MathUtils.clamp(x, -1, 1);
    this.joyY = THREE.MathUtils.clamp(y, -1, 1);
  }

  public addLookDelta(dx: number, dy: number) {
    if (this.phase !== 'playing') return;
    const sensitivity = 0.0052;
    this.yaw -= dx * sensitivity;
    this.pitch = THREE.MathUtils.clamp(this.pitch - dy * sensitivity, -0.78, 0.72);
  }

  public toggleCameraMode(): CameraMode {
    this.cameraMode = this.cameraMode === 'third' ? 'first' : 'third';
    soundEngine.playCameraToggle();
    return this.cameraMode;
  }

  public triggerJump() {
    if (this.phase !== 'playing') return;
    this.jumpBufferTimer = 0.14;
  }

  /**
   * Swings the player's low-poly club weapon to damage & stun nearby Pals in front.
   */
  public triggerAttack() {
    if (this.phase !== 'playing') return;
    if (this.attackCooldown > 0) return;

    this.attackCooldown = 0.34;
    this.attackAnimTimer = 0.28;
    soundEngine.playAttackSwing();

    // Determine forward attack direction from camera look
    this.camera.getWorldDirection(_aimDir);
    _aimDir.y = 0;
    if (_aimDir.lengthSq() > 0.0001) _aimDir.normalize();
    else _aimDir.set(0, 0, -1);

    // Face player toward swing direction in 3rd-person
    if (this.cameraMode === 'third') {
      this.playerFacingYaw = Math.atan2(_aimDir.x, _aimDir.z);
    }

    let hitAny = false;
    for (let i = 0; i < this.wildPals.length; i++) {
      const pal = this.wildPals[i];
      if (pal.state === 'capturing') continue;
      const dx = pal.pos.x - this.playerPos.x;
      const dz = pal.pos.z - this.playerPos.z;
      const dist = Math.hypot(dx, dz);
      if (dist > 4.4) continue;

      const dot = dist > 0.1 ? (dx * _aimDir.x + dz * _aimDir.z) / dist : 1;
      if (dot < 0.15 && dist > 1.3) continue;

      hitAny = true;
      pal.hp = Math.max(5, pal.hp - 40);
      pal.stunTimer = 5.0;
      pal.hitFlashTimer = 0.16;
      pal.isMoving = false;
      // Knockback impulse away from player
      const nx = dist > 0.01 ? dx / dist : _aimDir.x;
      const nz = dist > 0.01 ? dz / dist : _aimDir.z;
      pal.vel.set(nx * 7.5, 0, nz * 7.5);
      this.spawnBurstParticles(pal.pos, '#FFE17D');
    }

    if (hitAny) {
      this.hitstopTimer = 0.042;
      this.shakeIntensity = 0.14;
      soundEngine.playAttackHit();
    }

    // Harvest Wood (trees) or Stone (rocks) in front of the player
    const resHit = this.chunkManager.hitNearbyResource(this.playerPos, _aimDir, 4.0);
    if (resHit) {
      if (resHit.kind === 'wood') {
        this.wood += resHit.amount;
        soundEngine.playChopWood();
      } else {
        this.stone += resHit.amount;
        soundEngine.playMineStone();
      }
      _vTmp.set(resHit.x, resHit.y, resHit.z);
      this.spawnBurstParticles(_vTmp, resHit.kind === 'wood' ? '#D69E5C' : '#D5E1EC');
      if (!hitAny) {
        this.hitstopTimer = 0.036;
        this.shakeIntensity = 0.1;
      }
      this.pushHud(true);
    }
  }

  /**
   * Builds a low-poly Wooden Base Campfire or Crafting Workbench on the ground ahead of the player.
   */
  public buildStructure(type: BuildStructureType): boolean {
    if (this.phase !== 'playing') return false;
    const cost = BUILD_COSTS[type];
    if (this.wood < cost.wood || this.stone < cost.stone) {
      this.hintBanner = {
        title: 'Need More Resources',
        subtitle: `${cost.label} requires ${cost.wood} Wood & ${cost.stone} Stone. Hit trees & rocks!`,
        accentHex: '#FFB84D',
        timestamp: Date.now(),
      };
      soundEngine.playDeflect();
      this.pushHud(true);
      return false;
    }

    this.wood -= cost.wood;
    this.stone -= cost.stone;

    this.camera.getWorldDirection(_aimDir);
    _aimDir.y = 0;
    if (_aimDir.lengthSq() > 0.0001) _aimDir.normalize();
    else _aimDir.set(0, 0, -1);

    const bx = this.playerPos.x + _aimDir.x * 3.2;
    const bz = this.playerPos.z + _aimDir.z * 3.2;
    const by = getTerrainHeight(bx, bz);
    const faceYaw = Math.atan2(this.playerPos.x - bx, this.playerPos.z - bz);

    if (type === 'campfire') {
      const cf = createCampfireModel(this.mats.contactShadow);
      cf.group.position.set(bx, by, bz);
      cf.group.rotation.y = faceYaw;
      this.scene.add(cf.group);
      this.campfires.push(cf);
      this.campfiresBuilt += 1;
    } else {
      const wb = createWorkbenchModel(this.mats.contactShadow);
      wb.group.position.set(bx, by, bz);
      wb.group.rotation.y = faceYaw;
      this.scene.add(wb.group);
      this.workbenches.push(wb);
      this.workbenchesBuilt += 1;
    }

    if (!this.lastBasePos) this.lastBasePos = new THREE.Vector3();
    this.lastBasePos.set(bx, by, bz);

    soundEngine.playBuildStructure();
    _vTmp.set(bx, by + 0.6, bz);
    this.spawnBurstParticles(_vTmp, type === 'campfire' ? '#FF9A42' : '#FFE17D');
    this.hintBanner = {
      title: `${cost.label} Placed!`,
      subtitle: this.party.some(Boolean)
        ? 'Tap Summon Pal to assign your captured Pal to gather resources!'
        : 'Catch a Pal, then tap Summon Pal to gather Wood & Stone.',
      accentHex: '#7CEEFF',
      timestamp: Date.now(),
    };
    this.pushHud(true);
    return true;
  }

  /**
   * Deploys or recalls the player's captured Pal to autonomously gather Wood & Stone around the base.
   */
  public toggleSummonPal() {
    if (this.phase !== 'playing') return;

    if (this.activePartyIndex === -1 || !this.party[this.activePartyIndex]) {
      const firstFilled = this.party.findIndex((slot) => slot !== null);
      if (firstFilled !== -1) {
        this.selectPartySlot(firstFilled);
      }
    }

    if (!this.companionPal) {
      this.hintBanner = {
        title: 'Catch a Pal First!',
        subtitle: 'Weaken a wild Pal and throw an Orb before summoning it to work.',
        accentHex: '#FFB84D',
        timestamp: Date.now(),
      };
      soundEngine.playDeflect();
      this.pushHud(true);
      return;
    }

    this.palSummoned = !this.palSummoned;
    const comp = this.companionPal;
    comp.model.carryWood.visible = false;
    comp.model.carryStone.visible = false;
    comp.carryingKind = null;
    comp.carryingAmount = 0;
    comp.targetResId = null;

    if (this.palSummoned) {
      if (this.lastBasePos && comp.pos.distanceTo(this.lastBasePos) > 8) {
        const dx = this.lastBasePos.x + 1.5;
        const dz = this.lastBasePos.z + 1.4;
        comp.pos.set(dx, getTerrainHeight(dx, dz), dz);
        comp.model.group.position.copy(comp.pos);
      }
      comp.task = 'seeking';
      this.spawnBurstParticles(comp.pos, '#4CD98A');
      this.hintBanner = {
        title: `${PAL_SPECIES[comp.species].name} Summoned!`,
        subtitle: 'Gathering nearby Wood & Stone and delivering it to you.',
        accentHex: '#4CD98A',
        timestamp: Date.now(),
      };
    } else {
      comp.task = 'follow';
      this.hintBanner = {
        title: `${PAL_SPECIES[comp.species].name} Recalled`,
        subtitle: 'Following closely beside you.',
        accentHex: '#8FE4FF',
        timestamp: Date.now(),
      };
    }

    soundEngine.playCameraToggle();
    this.pushHud(true);
  }

  /**
   * Throws the glowing 3D capture sphere along camera aim with gentle assist.
   */
  public throwPalSphere() {
    if (this.phase !== 'playing') return;
    if (this.activeSphere.active) return;

    if (this.spheresRemaining <= 0) {
      this.spheresRemaining = 3;
    }

    this.spheresRemaining -= 1;
    this.throwAnimTimer = 0.32;
    soundEngine.playThrow();

    this.camera.getWorldDirection(_aimDir);
    const origin = _vTmp.copy(this.playerPos).addScaledVector(_aimDir, 0.7);
    origin.y = this.playerPos.y + (this.cameraMode === 'first' ? 1.45 : 1.55);

    // Smart aim assist toward closest visible Pal near center crosshair
    let assistTarget: WildPalEntity | null = null;
    let bestScore = 0.84;
    for (let i = 0; i < this.wildPals.length; i++) {
      const p = this.wildPals[i];
      if (p.state === 'capturing') continue;
      const dx = p.pos.x - origin.x;
      const dy = p.pos.y + 0.55 - origin.y;
      const dz = p.pos.z - origin.z;
      const dist = Math.hypot(dx, dy, dz);
      if (dist > 26 || dist < 0.5) continue;
      const dot = (dx * _aimDir.x + dy * _aimDir.y + dz * _aimDir.z) / dist;
      if (dot > bestScore) {
        bestScore = dot;
        assistTarget = p;
      }
    }

    const launchSpeed = 20;
    this.activeSphere.pos.copy(origin);
    if (assistTarget) {
      const dx = assistTarget.pos.x - origin.x;
      const dy = assistTarget.pos.y + 0.55 - origin.y;
      const dz = assistTarget.pos.z - origin.z;
      const dist = Math.hypot(dx, dy, dz);
      const flightTime = dist / launchSpeed;
      this.activeSphere.vel.set(
        dx / flightTime,
        dy / flightTime + 0.5 * 16.5 * flightTime,
        dz / flightTime,
      );
    } else {
      this.activeSphere.vel.copy(_aimDir).multiplyScalar(launchSpeed);
      this.activeSphere.vel.y += 4.2;
    }

    this.activeSphere.active = true;
    this.activeSphere.state = 'flying';
    this.activeSphere.targetPal = null;
    this.activeSphere.model.group.position.copy(this.activeSphere.pos);
    this.activeSphere.model.group.scale.setScalar(1);
    this.activeSphere.model.group.visible = true;
    this.pushHud(true);
  }

  public selectPartySlot(slotIndex: number) {
    const slot = this.party[slotIndex];
    if (!slot) return;
    this.activePartyIndex = slotIndex;
    this.spawnCompanionModel(slot.species);
    soundEngine.playCameraToggle();
    this.pushHud(true);
  }

  public setCompanion(species: PalSpeciesId) {
    if (!this.discovered.has(species)) return;
    const foundIdx = this.party.findIndex((s) => s && s.species === species);
    if (foundIdx !== -1) {
      this.activePartyIndex = foundIdx;
    }
    this.spawnCompanionModel(species);
    this.pushHud(true);
  }

  private spawnCompanionModel(species: PalSpeciesId) {
    if (this.companionPal) {
      this.scene.remove(this.companionPal.model.group);
      this.companionPal.model.dispose();
      this.companionPal = null;
    }
    const model = createPalModel(species, this.mats.contactShadow);
    const spawnPos = this.playerPos.clone().add(new THREE.Vector3(-1.8, 0, 1.5));
    spawnPos.y = getTerrainHeight(spawnPos.x, spawnPos.z);
    model.group.position.copy(spawnPos);
    model.group.scale.setScalar(0.88);
    this.scene.add(model.group);
    this.companionPal = {
      species,
      pos: spawnPos,
      yaw: this.playerFacingYaw,
      animPhase: 0,
      model,
      task: this.palSummoned ? 'seeking' : 'follow',
      targetResId: null,
      targetPos: new THREE.Vector3(),
      gatherTimer: 0,
      carryingKind: null,
      carryingAmount: 0,
    };
  }

  public resetWorld() {
    this.wildPals.forEach((p) => {
      this.scene.remove(p.model.group);
      p.model.dispose();
    });
    this.wildPals.length = 0;

    if (this.companionPal) {
      this.scene.remove(this.companionPal.model.group);
      this.companionPal.model.dispose();
      this.companionPal = null;
    }

    this.campfires.forEach((cf) => {
      this.scene.remove(cf.group);
      cf.dispose();
    });
    this.campfires.length = 0;

    this.workbenches.forEach((wb) => {
      this.scene.remove(wb.group);
      wb.dispose();
    });
    this.workbenches.length = 0;
    this.lastBasePos = null;

    this.activeSphere.active = false;
    this.activeSphere.model.group.visible = false;
    this.chunkManager.reset();

    this.playerPos.set(0, getTerrainHeight(0, 0), 0);
    this.playerVelY = 0;
    this.yaw = 0;
    this.pitch = -0.18;
    this.palsCaught = 0;
    this.spheresRemaining = 14;
    this.paldiumShards = 0;
    this.wood = 0;
    this.stone = 0;
    this.campfiresBuilt = 0;
    this.workbenchesBuilt = 0;
    this.palSummoned = false;
    this.discovered.clear();
    this.speciesCounts.lambpuff = 0;
    this.speciesCounts.sparkit = 0;
    this.speciesCounts.penglet = 0;
    this.speciesCounts.ignisaur = 0;
    this.party = [null, null, null];
    this.activePartyIndex = -1;
    this.nextPartyReplaceIndex = 0;
    this.hintBanner = null;

    this.updateCameraTransform(0.016);
    this.chunkManager.update(this.playerPos, this.camera, this.palSpawnBuffer);
    this.spawnPalsFromHints(this.palSpawnBuffer);
    this.ensureForwardPals(4);
    this.pushHud(true);
  }

  // --- Internal Simulation ---

  private spawnWildPal(id: string, species: PalSpeciesId, x: number, y: number, z: number) {
    if (this.wildPals.length >= 16) return;
    const model = createPalModel(species, this.mats.contactShadow);
    model.group.position.set(x, y, z);
    const yaw = Math.random() * Math.PI * 2;
    model.group.rotation.y = yaw;
    this.scene.add(model.group);

    this.wildPals.push({
      id,
      species,
      pos: new THREE.Vector3(x, y, z),
      vel: new THREE.Vector3(),
      yaw,
      targetYaw: yaw,
      wanderTimer: 1.0 + Math.random() * 2.2,
      isMoving: Math.random() > 0.35,
      animPhase: Math.random() * Math.PI * 2,
      hp: 100,
      maxHp: 100,
      stunTimer: 0,
      hitFlashTimer: 0,
      model,
      state: 'wild',
      captureTimer: 0,
    });
  }

  private spawnPalsFromHints(hints: PalSpawnHint[]) {
    for (let i = 0; i < hints.length; i++) {
      if (this.wildPals.length >= 16) break;
      const h = hints[i];
      _vTmp.set(h.x, h.y + 0.5, h.z);
      if (!this.chunkManager.isPointInFrustum(_vTmp, 2.0)) continue;
      this.spawnWildPal(h.id, h.species, h.x, h.y, h.z);
    }
  }

  /**
   * Dynamically spawns wild Pals strictly inside the visible area ahead of the player
   * whenever fewer than targetCount are currently visible ahead.
   */
  private ensureForwardPals(targetVisible = 5) {
    let visibleCount = 0;
    for (let i = 0; i < this.wildPals.length; i++) {
      if (this.wildPals[i].model.group.visible) visibleCount++;
    }
    if (visibleCount >= targetVisible || this.wildPals.length >= 16) return;

    this.camera.getWorldDirection(_forward);
    _forward.y = 0;
    if (_forward.lengthSq() < 0.0001) _forward.set(0, 0, -1);
    else _forward.normalize();

    const baseYaw = Math.atan2(_forward.x, _forward.z);
    const speciesPool: PalSpeciesId[] = ['lambpuff', 'sparkit', 'penglet', 'ignisaur'];
    const attempts = 4;

    for (let a = 0; a < attempts && visibleCount < targetVisible && this.wildPals.length < 16; a++) {
      const spread = (Math.random() - 0.5) * 0.72; // Inside active horizontal FOV
      const dist = 12 + Math.random() * 22;
      const angle = baseYaw + spread;
      const wx = this.playerPos.x + Math.sin(angle) * dist;
      const wz = this.playerPos.z + Math.cos(angle) * dist;
      const wy = getTerrainHeight(wx, wz);

      _vTmp.set(wx, wy + 0.6, wz);
      if (!this.chunkManager.isPointInFrustum(_vTmp, 1.5)) continue;

      const sp = speciesPool[Math.floor(Math.random() * speciesPool.length)];
      this.spawnWildPal(`dyn:${this.nextWildUid++}`, sp, wx, wy, wz);
      visibleCount++;
    }
  }

  private spawnBurstParticles(center: THREE.Vector3, hexColor: string) {
    this.particleMat.color.set(hexColor);
    for (let i = 0; i < this.particles.length; i++) {
      const p = this.particles[i];
      p.active = true;
      p.life = 0;
      p.maxLife = 0.48 + Math.random() * 0.25;
      p.pos.copy(center);
      p.pos.y += 0.45;
      const angle = (i / this.particles.length) * Math.PI * 2 + Math.random() * 0.3;
      const speed = 2.8 + Math.random() * 3.4;
      p.vel.set(Math.cos(angle) * speed, 3.2 + Math.random() * 3.0, Math.sin(angle) * speed);
      p.mesh.position.copy(p.pos);
      p.mesh.scale.setScalar(1);
      p.mesh.visible = true;
    }
  }

  private updateParticles(dt: number) {
    for (let i = 0; i < this.particles.length; i++) {
      const p = this.particles[i];
      if (!p.active) continue;
      p.life += dt;
      if (p.life >= p.maxLife) {
        p.active = false;
        p.mesh.visible = false;
        continue;
      }
      p.vel.y -= 11 * dt;
      p.pos.addScaledVector(p.vel, dt);
      p.mesh.position.copy(p.pos);
      p.mesh.rotation.x += dt * 7;
      p.mesh.rotation.y += dt * 5;
      const s = 1 - p.life / p.maxLife;
      p.mesh.scale.setScalar(Math.max(0.01, s));
    }
  }

  private updatePlayer(dt: number) {
    let inX = this.joyX;
    let inY = this.joyY;
    if (this.keys.has('KeyA') || this.keys.has('ArrowLeft')) inX -= 1;
    if (this.keys.has('KeyD') || this.keys.has('ArrowRight')) inX += 1;
    if (this.keys.has('KeyW') || this.keys.has('ArrowUp')) inY -= 1;
    if (this.keys.has('KeyS') || this.keys.has('ArrowDown')) inY += 1;

    const lenSq = inX * inX + inY * inY;
    if (lenSq > 1) {
      const inv = 1 / Math.sqrt(lenSq);
      inX *= inv;
      inY *= inv;
    }

    _forward.set(-Math.sin(this.yaw), 0, -Math.cos(this.yaw));
    _right.set(Math.cos(this.yaw), 0, -Math.sin(this.yaw));

    _moveDir.set(0, 0, 0);
    _moveDir.addScaledVector(_right, inX);
    _moveDir.addScaledVector(_forward, -inY);

    const moveMag = Math.min(1, Math.hypot(inX, inY));
    const sprintMult = this.keys.has('ShiftLeft') || this.keys.has('ShiftRight') ? 1.35 : 1.0;
    const moveSpeed = 9.2 * moveMag * sprintMult;

    if (moveMag > 0.04) {
      _moveDir.normalize();
      this.playerPos.x += _moveDir.x * moveSpeed * dt;
      this.playerPos.z += _moveDir.z * moveSpeed * dt;

      if (this.cameraMode === 'third' && this.attackAnimTimer <= 0) {
        const targetFacing = Math.atan2(_moveDir.x, _moveDir.z);
        let diff = targetFacing - this.playerFacingYaw;
        while (diff > Math.PI) diff -= Math.PI * 2;
        while (diff < -Math.PI) diff += Math.PI * 2;
        this.playerFacingYaw += diff * (1 - Math.exp(-12 * dt));
      } else if (this.cameraMode === 'first') {
        this.playerFacingYaw = this.yaw + Math.PI;
      }

      this.walkCycle += dt * 11 * moveMag * sprintMult;
      if (this.grounded) soundEngine.playStep();
    } else {
      this.walkCycle *= Math.exp(-10 * dt);
    }

    if (this.grounded) {
      this.coyoteTimer = 0.12;
    } else {
      this.coyoteTimer = Math.max(0, this.coyoteTimer - dt);
    }
    if (this.jumpBufferTimer > 0) {
      this.jumpBufferTimer -= dt;
      if (this.coyoteTimer > 0) {
        this.playerVelY = 8.6;
        this.grounded = false;
        this.coyoteTimer = 0;
        this.jumpBufferTimer = 0;
        this.landSquash = -0.18;
        soundEngine.playJump();
      }
    }

    this.playerVelY -= 22 * dt;
    this.playerPos.y += this.playerVelY * dt;
    const groundY = getTerrainHeight(this.playerPos.x, this.playerPos.z);

    if (this.playerPos.y <= groundY) {
      if (!this.grounded && this.playerVelY < -6) {
        this.landSquash = 0.22;
      }
      this.playerPos.y = groundY;
      this.playerVelY = 0;
      this.grounded = true;
    } else {
      this.grounded = false;
    }

    if (this.chunkManager.collectNearbyCrystal(this.playerPos)) {
      this.paldiumShards += 1;
      if (this.paldiumShards % 2 === 0) {
        this.spheresRemaining += 1;
      }
      soundEngine.playShardPickup();
      this.spawnBurstParticles(this.playerPos, '#4ef0ff');
      this.pushHud(true);
    }

    this.playerRig.group.position.copy(this.playerPos);
    this.playerRig.group.rotation.y = this.playerFacingYaw;

    this.landSquash = THREE.MathUtils.damp(this.landSquash, 0, 12, dt);
    const sy = 1 - this.landSquash;
    const sxz = 1 + this.landSquash * 0.5;
    this.playerRig.bodyPivot.scale.set(sxz, sy, sxz);

    const swing = Math.sin(this.walkCycle) * 0.65 * (moveMag > 0.05 ? 1 : 0);
    this.playerRig.leftLeg.rotation.x = swing;
    this.playerRig.rightLeg.rotation.x = -swing;
    this.playerRig.leftArm.rotation.x = -swing * 0.8;

    this.attackCooldown = Math.max(0, this.attackCooldown - dt);
    if (this.attackAnimTimer > 0) {
      this.attackAnimTimer -= dt;
      const p = 1 - this.attackAnimTimer / 0.28; // 0 -> 1
      const arc = Math.sin(p * Math.PI);
      this.playerRig.rightArm.rotation.x = -0.5 - arc * 1.95;
      this.playerRig.rightArm.rotation.z = -0.25 + arc * 0.6;
      // First-person weapon swing arc
      this.fpWeapon.group.position.set(0.42 - arc * 0.22, -0.36 + arc * 0.12, -0.56 - arc * 0.18);
      this.fpWeapon.group.rotation.set(-0.35 - arc * 1.35, -0.25 + arc * 0.7, 0.25 + arc * 0.6);
    } else if (this.throwAnimTimer > 0) {
      this.throwAnimTimer -= dt;
      this.playerRig.rightArm.rotation.x = -2.1 + (0.32 - this.throwAnimTimer) * 5.2;
      this.playerRig.rightArm.rotation.z = 0;
    } else {
      this.playerRig.rightArm.rotation.x = swing * 0.8;
      this.playerRig.rightArm.rotation.z = 0;
      this.fpWeapon.group.position.set(0.42, -0.36 + Math.sin(this.walkCycle) * 0.015, -0.56);
      this.fpWeapon.group.rotation.set(-0.35, -0.25, 0.25);
    }
  }

  private animatePalModel(
    model: PalModelHandle,
    animPhase: number,
    isMoving: boolean,
    isStunned: boolean,
    dt: number,
  ) {
    if (isStunned) {
      // Stunned dizzy sway
      model.bodyPivot.position.y = 0;
      model.bodyPivot.scale.set(1.06, 0.92, 1.06);
      model.bodyPivot.rotation.z = Math.sin(animPhase * 3.2) * 0.14;
      model.headPivot.rotation.z = Math.sin(animPhase * 4.2) * 0.26;
      model.headPivot.rotation.y = Math.cos(animPhase * 3.2) * 0.22;
      for (let l = 0; l < model.legs.length; l++) {
        model.legs[l].rotation.x = THREE.MathUtils.damp(model.legs[l].rotation.x, 0, 10, dt);
      }
      return;
    }

    if (isMoving) {
      // Walking / hopping animation with alternating leg swing
      const hopY = Math.abs(Math.sin(animPhase)) * 0.22;
      model.bodyPivot.position.y = hopY;
      model.bodyPivot.scale.set(1, 1, 1);
      model.bodyPivot.rotation.z = Math.sin(animPhase) * 0.08;
      model.headPivot.rotation.z = 0;
      model.headPivot.rotation.y = Math.sin(animPhase * 0.5) * 0.1;

      const stride = Math.sin(animPhase * 1.35) * 0.55;
      for (let l = 0; l < model.legs.length; l++) {
        const sign = l % 2 === 0 ? 1 : -1;
        model.legs[l].rotation.x = stride * sign;
      }
      if (model.tailPivot) {
        model.tailPivot.rotation.y = Math.sin(animPhase * 1.8) * 0.35;
      }
    } else {
      // Idle breathing & curious head look-around
      const breath = Math.sin(animPhase * 2.2) * 0.045;
      model.bodyPivot.position.y = 0;
      model.bodyPivot.scale.set(1 + breath * 0.5, 1 - breath, 1 + breath * 0.5);
      model.bodyPivot.rotation.z = THREE.MathUtils.damp(model.bodyPivot.rotation.z, 0, 8, dt);
      model.headPivot.rotation.z = THREE.MathUtils.damp(model.headPivot.rotation.z, 0, 8, dt);
      model.headPivot.rotation.y = Math.sin(animPhase * 1.1) * 0.24;

      for (let l = 0; l < model.legs.length; l++) {
        model.legs[l].rotation.x = THREE.MathUtils.damp(model.legs[l].rotation.x, 0, 10, dt);
      }
      if (model.tailPivot) {
        model.tailPivot.rotation.y = Math.sin(animPhase * 2.4) * 0.28;
      }
    }
  }

  private updatePals(dt: number) {
    this.camera.getWorldDirection(_forward);
    _forward.y = 0;
    if (_forward.lengthSq() > 0.0001) _forward.normalize();

    for (let i = this.wildPals.length - 1; i >= 0; i--) {
      const pal = this.wildPals[i];
      const dx = pal.pos.x - this.playerPos.x;
      const dz = pal.pos.z - this.playerPos.z;
      const dist = Math.hypot(dx, dz);

      // Unload Pals far away or well behind the player's view
      const dot = dist > 0.1 ? (dx * _forward.x + dz * _forward.z) / dist : 1;
      if (((dist > 64) || (dot < -0.28 && dist > 18)) && pal.state !== 'capturing') {
        this.scene.remove(pal.model.group);
        pal.model.dispose();
        this.wildPals.splice(i, 1);
        continue;
      }

      if (pal.state === 'capturing') {
        pal.captureTimer += dt;
        const shrink = Math.max(0.01, 1 - pal.captureTimer * 4.5);
        pal.model.bodyPivot.scale.setScalar(shrink);
        pal.model.group.rotation.y += dt * 14;
        continue;
      }

      // Hit flash visual feedback
      if (pal.hitFlashTimer > 0) {
        pal.hitFlashTimer -= dt;
        const flashOn = pal.hitFlashTimer > 0;
        for (let m = 0; m < pal.model.flashMats.length; m++) {
          pal.model.flashMats[m].emissive.setHex(flashOn ? 0xffffff : 0x000000);
          pal.model.flashMats[m].emissiveIntensity = flashOn ? 0.85 : 0;
        }
      }

      // Knockback decay
      if (pal.vel.lengthSq() > 0.01) {
        pal.pos.x += pal.vel.x * dt;
        pal.pos.z += pal.vel.z * dt;
        pal.vel.multiplyScalar(Math.exp(-10 * dt));
      }

      if (pal.stunTimer > 0) {
        pal.stunTimer = Math.max(0, pal.stunTimer - dt);
        pal.animPhase += dt * 3.0;
        pal.pos.y = getTerrainHeight(pal.pos.x, pal.pos.z);
        pal.model.group.position.copy(pal.pos);
        pal.model.group.visible = this.chunkManager.isPointInFrustum(pal.pos, 1.5);
        this.animatePalModel(pal.model, pal.animPhase, false, true, dt);
        continue;
      }

      // Alternate between Idle & Walking states
      pal.wanderTimer -= dt;
      if (pal.wanderTimer <= 0) {
        pal.isMoving = !pal.isMoving;
        pal.wanderTimer = pal.isMoving ? 2.0 + Math.random() * 2.5 : 1.1 + Math.random() * 1.8;
        if (pal.isMoving) {
          pal.targetYaw += (Math.random() - 0.5) * 2.4;
        }
      }

      let diff = pal.targetYaw - pal.yaw;
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      pal.yaw += diff * (1 - Math.exp(-5 * dt));

      if (pal.isMoving) {
        const speed = pal.state === 'fleeing' ? 4.2 : 1.9;
        pal.pos.x += Math.sin(pal.yaw) * speed * dt;
        pal.pos.z += Math.cos(pal.yaw) * speed * dt;
      }
      pal.pos.y = getTerrainHeight(pal.pos.x, pal.pos.z);
      pal.animPhase += dt * (pal.isMoving ? 6.8 : 1.6);

      pal.model.group.position.copy(pal.pos);
      pal.model.group.rotation.y = pal.yaw;
      pal.model.group.visible = this.chunkManager.isPointInFrustum(pal.pos, 1.5);
      this.animatePalModel(pal.model, pal.animPhase, pal.isMoving, false, dt);
    }

    // Periodically top-up visible ahead Pals while exploring
    this.forwardSpawnCooldown -= dt;
    if (this.forwardSpawnCooldown <= 0) {
      this.forwardSpawnCooldown = 0.6;
      this.ensureForwardPals(5);
    }

    // Companion Pal: either follows player or runs autonomous base resource-gathering loop
    if (this.companionPal) {
      const comp = this.companionPal;
      if (!this.palSummoned || comp.task === 'follow') {
        comp.model.carryWood.visible = false;
        comp.model.carryStone.visible = false;
        const targetX =
          this.playerPos.x - Math.cos(this.playerFacingYaw) * 1.75 - Math.sin(this.playerFacingYaw) * 1.2;
        const targetZ =
          this.playerPos.z + Math.sin(this.playerFacingYaw) * 1.75 - Math.cos(this.playerFacingYaw) * 1.2;
        const cdx = targetX - comp.pos.x;
        const cdz = targetZ - comp.pos.z;
        const d = Math.hypot(cdx, cdz);
        const moving = d > 0.4;

        if (d > 24) {
          comp.pos.set(targetX, getTerrainHeight(targetX, targetZ), targetZ);
        } else if (moving) {
          const followSpeed = Math.min(9.5, d * 3.8);
          comp.pos.x += (cdx / d) * followSpeed * dt;
          comp.pos.z += (cdz / d) * followSpeed * dt;
          comp.yaw = Math.atan2(cdx, cdz);
          comp.animPhase += dt * 9.5;
        } else {
          comp.animPhase += dt * 1.8;
        }
        comp.pos.y = getTerrainHeight(comp.pos.x, comp.pos.z);
        comp.model.group.position.copy(comp.pos);
        comp.model.group.rotation.y = comp.yaw;
        comp.model.group.visible = this.cameraMode === 'third' || d > 1.3;
        this.animatePalModel(comp.model, comp.animPhase, moving, false, dt);
      } else {
        let moving = false;
        if (comp.task === 'seeking') {
          const anchor = this.lastBasePos ?? this.playerPos;
          const res =
            this.chunkManager.findNearestResource(anchor, 36) ??
            this.chunkManager.findNearestResource(this.playerPos, 36);
          if (res) {
            comp.targetResId = res.id;
            comp.targetPos.set(res.wx, res.wy, res.wz);
            comp.task = 'to_resource';
          } else {
            comp.animPhase += dt * 2.0;
          }
        } else if (comp.task === 'to_resource') {
          const rdx = comp.targetPos.x - comp.pos.x;
          const rdz = comp.targetPos.z - comp.pos.z;
          const dist = Math.hypot(rdx, rdz);
          if (dist < 1.85) {
            comp.task = 'gathering';
            comp.gatherTimer = 1.05;
            comp.yaw = Math.atan2(rdx, rdz);
          } else {
            moving = true;
            const speed = 6.6;
            comp.pos.x += (rdx / dist) * speed * dt;
            comp.pos.z += (rdz / dist) * speed * dt;
            comp.yaw = Math.atan2(rdx, rdz);
            comp.animPhase += dt * 9.2;
          }
        } else if (comp.task === 'gathering') {
          comp.gatherTimer -= dt;
          comp.animPhase += dt * 11.5;
          if (comp.gatherTimer <= 0) {
            const hit = comp.targetResId
              ? this.chunkManager.harvestResourceById(comp.targetResId)
              : null;
            comp.targetResId = null;
            if (!hit) {
              comp.task = 'seeking';
            } else {
              _vTmp.set(hit.x, hit.y, hit.z);
              this.spawnBurstParticles(_vTmp, hit.kind === 'wood' ? '#D69E5C' : '#D5E1EC');
              if (hit.kind === 'wood') soundEngine.playChopWood();
              else soundEngine.playMineStone();
              comp.carryingKind = hit.kind;
              comp.carryingAmount = hit.amount;
              comp.model.carryWood.visible = hit.kind === 'wood';
              comp.model.carryStone.visible = hit.kind === 'stone';
              comp.task = 'returning';
            }
          }
        } else if (comp.task === 'returning') {
          const pdx = this.playerPos.x - comp.pos.x;
          const pdz = this.playerPos.z - comp.pos.z;
          const dist = Math.hypot(pdx, pdz);
          if (dist < 2.15) {
            if (comp.carryingKind === 'wood') {
              this.wood += comp.carryingAmount;
            } else if (comp.carryingKind === 'stone') {
              this.stone += comp.carryingAmount;
            }
            soundEngine.playDeliverResource();
            this.spawnBurstParticles(
              this.playerPos,
              comp.carryingKind === 'wood' ? '#FFE17D' : '#8FE4FF',
            );
            comp.carryingKind = null;
            comp.carryingAmount = 0;
            comp.model.carryWood.visible = false;
            comp.model.carryStone.visible = false;
            comp.task = 'seeking';
            this.pushHud(true);
          } else {
            moving = true;
            const speed = Math.min(10.0, 7.6 + dist * 0.12);
            comp.pos.x += (pdx / dist) * speed * dt;
            comp.pos.z += (pdz / dist) * speed * dt;
            comp.yaw = Math.atan2(pdx, pdz);
            comp.animPhase += dt * 10.0;
          }
        }

        comp.pos.y = getTerrainHeight(comp.pos.x, comp.pos.z);
        comp.model.group.position.copy(comp.pos);
        comp.model.group.rotation.y = comp.yaw;
        comp.model.group.visible =
          this.chunkManager.isPointInFrustum(comp.pos, 1.8) ||
          comp.pos.distanceTo(this.playerPos) < 10;
        this.animatePalModel(comp.model, comp.animPhase, moving, false, dt);
        if (comp.task === 'gathering') {
          comp.model.bodyPivot.position.y = Math.abs(Math.sin(comp.animPhase)) * 0.16;
        }
      }
    }
  }

  private addPalToParty(species: PalSpeciesId) {
    const emptyIdx = this.party.findIndex((s) => s === null);
    const targetIdx = emptyIdx !== -1 ? emptyIdx : this.nextPartyReplaceIndex;
    if (emptyIdx === -1) {
      this.nextPartyReplaceIndex = (this.nextPartyReplaceIndex + 1) % 3;
    }

    const level = 1 + Math.min(9, Math.floor(this.palsCaught / 2));
    this.party[targetIdx] = {
      uid: `party-${Date.now()}-${targetIdx}`,
      species,
      hp: 100,
      maxHp: 100,
      level,
    };

    if (this.activePartyIndex === -1 || !this.companionPal) {
      this.activePartyIndex = targetIdx;
      this.spawnCompanionModel(species);
    }
  }

  private updatePalSphere(dt: number) {
    const s = this.activeSphere;
    if (!s.active) return;

    // Pulse glowing aura while orb is active
    const glowPulse = 1 + Math.sin(performance.now() * 0.018) * 0.16;
    s.model.glowMesh.scale.setScalar(glowPulse);

    if (s.state === 'flying') {
      s.vel.y -= 16.5 * dt;
      s.pos.addScaledVector(s.vel, dt);
      s.model.group.position.copy(s.pos);
      s.model.group.rotation.x += dt * 12;
      s.model.group.rotation.z += dt * 7;

      // Check hit against wild Pals
      for (let i = 0; i < this.wildPals.length; i++) {
        const pal = this.wildPals[i];
        if (pal.state === 'capturing') continue;
        const dx = pal.pos.x - s.pos.x;
        const dy = pal.pos.y + 0.55 - s.pos.y;
        const dz = pal.pos.z - s.pos.z;
        if (dx * dx + dy * dy + dz * dz < 1.45 * 1.45) {
          const isWeakened = pal.hp <= pal.maxHp * 0.65 || pal.stunTimer > 0;

          if (!isWeakened) {
            // Deflect off healthy Pal so Attack/Stun weakens first!
            soundEngine.playDeflect();
            pal.hp = Math.max(55, pal.hp - 15);
            pal.hitFlashTimer = 0.14;
            pal.vel.set(-s.vel.x * 0.18, 0, -s.vel.z * 0.18);
            this.spawnBurstParticles(s.pos, '#FF8F6B');
            this.hintBanner = {
              title: 'Weaken It First!',
              subtitle: `Use Attack / Stun on ${PAL_SPECIES[pal.species].name} before throwing an Orb.`,
              accentHex: '#FFB84D',
              timestamp: Date.now(),
            };
            s.active = false;
            s.model.group.visible = false;
            this.pushHud(true);
            return;
          }

          // Weakened / Stunned Pal -> Trigger shaking capture animation!
          this.hitstopTimer = 0.045;
          this.shakeIntensity = 0.12;
          pal.state = 'capturing';
          pal.captureTimer = 0;
          s.state = 'wobbling';
          s.wobbleTimer = 0;
          s.wobbleStage = 0;
          s.targetPal = pal;
          s.pos.set(pal.pos.x, pal.pos.y + 0.25, pal.pos.z);
          s.model.group.position.copy(s.pos);
          s.model.group.rotation.set(0, this.yaw, 0);
          soundEngine.playWobble(0);
          this.spawnBurstParticles(s.pos, '#52f7ff');
          return;
        }
      }

      const groundY = getTerrainHeight(s.pos.x, s.pos.z) + 0.22;
      if (s.pos.y <= groundY) {
        s.active = false;
        s.model.group.visible = false;
        this.spawnBurstParticles(s.pos, '#d4e9f7');
      }
    } else if (s.state === 'wobbling') {
      s.wobbleTimer += dt;
      const stage = Math.floor(s.wobbleTimer / 0.42);
      if (stage > s.wobbleStage && stage < 3) {
        s.wobbleStage = stage;
        soundEngine.playWobble(stage);
      }

      // Dramatic shaking capture animation (3 crisp wobbles + vertical hop)
      s.model.group.rotation.z = Math.sin(s.wobbleTimer * 18.5) * 0.5;
      s.model.group.position.y = s.pos.y + Math.abs(Math.sin(s.wobbleTimer * 9.25)) * 0.12;

      if (s.wobbleTimer >= 1.28) {
        const pal = s.targetPal;
        if (pal) {
          const isNew = !this.discovered.has(pal.species);
          this.discovered.add(pal.species);
          this.speciesCounts[pal.species] += 1;
          this.palsCaught += 1;
          this.addPalToParty(pal.species);

          this.hintBanner = {
            title: isNew ? 'New Pal Registered!' : 'Added to Party!',
            subtitle: `${PAL_SPECIES[pal.species].name} joined your 3-slot party.`,
            accentHex: PAL_SPECIES[pal.species].accentHex,
            timestamp: Date.now(),
          };
          this.shakeIntensity = 0.16;
          soundEngine.playCaptureSuccess();
          this.spawnBurstParticles(s.pos, PAL_SPECIES[pal.species].accentHex);

          const idx = this.wildPals.indexOf(pal);
          if (idx !== -1) this.wildPals.splice(idx, 1);
          this.scene.remove(pal.model.group);
          pal.model.dispose();

          this.pushHud(true);
        }
        s.active = false;
        s.targetPal = null;
        s.model.group.visible = false;
      }
    }
  }

  private updateCameraTransform(dt: number) {
    if (this.phase === 'title') {
      this.titleOrbitAngle += dt * 0.16;
      const radius = 14;
      const cx = this.playerPos.x + Math.sin(this.titleOrbitAngle) * radius;
      const cz = this.playerPos.z + Math.cos(this.titleOrbitAngle) * radius;
      const cy = Math.max(getTerrainHeight(cx, cz) + 3.2, this.playerPos.y + 5.8);
      this.camera.position.set(cx, cy, cz);
      this.camera.lookAt(this.playerPos.x, this.playerPos.y + 1.4, this.playerPos.z);
      this.playerRig.group.visible = true;
      this.fpWeapon.group.visible = false;
      return;
    }

    const targetDist = this.cameraMode === 'third' ? 5.6 : 0.0;
    const targetHeight = this.cameraMode === 'third' ? 1.65 : 1.56;
    this.camDist = THREE.MathUtils.damp(this.camDist, targetDist, 10, dt);
    this.camHeightOffset = THREE.MathUtils.damp(this.camHeightOffset, targetHeight, 10, dt);

    const isFirstPerson = this.camDist <= 0.85;
    this.playerRig.group.visible = !isFirstPerson;
    this.fpWeapon.group.visible = isFirstPerson;

    _camTarget.set(this.playerPos.x, this.playerPos.y + this.camHeightOffset, this.playerPos.z);

    const cosP = Math.cos(this.pitch);
    const sinP = Math.sin(this.pitch);
    const dirX = Math.sin(this.yaw) * cosP;
    const dirY = -sinP;
    const dirZ = Math.cos(this.yaw) * cosP;

    _camIdeal.set(
      _camTarget.x + dirX * this.camDist,
      _camTarget.y + dirY * this.camDist,
      _camTarget.z + dirZ * this.camDist,
    );

    if (this.camDist > 0.4) {
      const groundAtCam = getTerrainHeight(_camIdeal.x, _camIdeal.z) + 0.55;
      if (_camIdeal.y < groundAtCam) {
        _camIdeal.y = groundAtCam;
      }
    }

    if (this.shakeIntensity > 0.001) {
      _camIdeal.x += (Math.random() - 0.5) * this.shakeIntensity;
      _camIdeal.y += (Math.random() - 0.5) * this.shakeIntensity;
      this.shakeIntensity = THREE.MathUtils.damp(this.shakeIntensity, 0, 14, dt);
    }

    this.camera.position.copy(_camIdeal);

    if (this.camDist < 0.25) {
      _vTmp.set(
        _camTarget.x - Math.sin(this.yaw) * cosP * 10,
        _camTarget.y + sinP * 10,
        _camTarget.z - Math.cos(this.yaw) * cosP * 10,
      );
      this.camera.lookAt(_vTmp);
    } else {
      _camTarget.y += 0.15;
      this.camera.lookAt(_camTarget);
    }
  }

  private projectNameplates() {
    if (this.phase !== 'playing') {
      for (let i = 0; i < MAX_NAMEPLATES; i++) {
        this.nameplates[i].visible = false;
      }
      this.onNameplatesUpdate(this.nameplates);
      return;
    }

    const w = this.container.clientWidth || window.innerWidth;
    const h = this.container.clientHeight || window.innerHeight;
    let slot = 0;

    for (let i = 0; i < this.wildPals.length && slot < MAX_NAMEPLATES; i++) {
      const pal = this.wildPals[i];
      if (!pal.model.group.visible || pal.state === 'capturing') continue;

      const dist = pal.pos.distanceTo(this.camera.position);
      if (dist > 34) continue;

      _projTmp.set(pal.pos.x, pal.pos.y + 1.55, pal.pos.z);
      _projTmp.project(this.camera);
      if (_projTmp.z > 1 || _projTmp.z < -1) continue;

      const sx = ((_projTmp.x + 1) * 0.5) * w;
      const sy = ((-_projTmp.y + 1) * 0.5) * h;
      if (sx < -60 || sx > w + 60 || sy < -40 || sy > h + 40) continue;

      const plate = this.nameplates[slot++];
      plate.visible = true;
      plate.x = sx;
      plate.y = sy;
      plate.name = PAL_SPECIES[pal.species].name;
      plate.hpRatio = pal.hp / pal.maxHp;
      plate.stunned = pal.stunTimer > 0;
      plate.weakened = pal.hp <= pal.maxHp * 0.65;
      plate.accentHex = PAL_SPECIES[pal.species].accentHex;
    }

    for (let i = slot; i < MAX_NAMEPLATES; i++) {
      this.nameplates[i].visible = false;
    }

    this.onNameplatesUpdate(this.nameplates);
  }

  private pushHud(force = false) {
    const now = performance.now();
    if (!force && now - this.lastHudPush < 200) return;
    this.lastHudPush = now;

    this.onHudUpdate({
      fps: this.fps,
      palsCaught: this.palsCaught,
      spheresRemaining: this.spheresRemaining,
      paldiumShards: this.paldiumShards,
      wood: this.wood,
      stone: this.stone,
      campfiresBuilt: this.campfiresBuilt,
      workbenchesBuilt: this.workbenchesBuilt,
      palSummoned: this.palSummoned,
      discoveredSpecies: Array.from(this.discovered),
      speciesCounts: { ...this.speciesCounts },
      party: [...this.party],
      activePartyIndex: this.activePartyIndex,
      companionSpecies: this.companionPal ? this.companionPal.species : null,
      hintBanner: this.hintBanner,
    });
  }

  private afterDraw(cb: () => void) {
    const gl = this.renderer.getContext() as WebGL2RenderingContext;
    const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    gl.flush();
    const poll = () => {
      if (this.disposed) return;
      const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
      if (state === gl.UNSIGNALED) {
        this.frameId = window.setTimeout(poll, 5);
      } else {
        if (sync) gl.deleteSync(sync);
        this.frameId = window.setTimeout(cb, 80);
      }
    };
    this.frameId = window.setTimeout(poll, 5);
  }

  private tick = () => {
    if (this.disposed) return;

    const now = performance.now();
    const rawDt = (now - this.lastTime) / 1000;
    this.lastTime = now;
    const dt = Math.min(rawDt, 0.05);

    this.fpsFrameCount += 1;
    const fpsElapsed = now - this.fpsWindowStart;
    if (fpsElapsed >= 500) {
      this.fps = Math.max(1, Math.round((this.fpsFrameCount * 1000) / fpsElapsed));
      this.fpsFrameCount = 0;
      this.fpsWindowStart = now;
    }

    if (this.hitstopTimer > 0) {
      this.hitstopTimer -= dt;
    } else if (this.phase === 'playing') {
      this.updatePlayer(dt);
      this.updatePals(dt);
      this.updatePalSphere(dt);
      this.updateParticles(dt);
    } else if (this.phase === 'title') {
      this.updatePals(dt * 0.65);
    }

    this.updateCameraTransform(dt);

    this.skyDome.mesh.position.copy(this.camera.position);
    this.keyLight.position.set(this.playerPos.x + 28, this.playerPos.y + 42, this.playerPos.z + 22);
    this.keyLight.target.position.copy(this.playerPos);

    this.chunkManager.update(this.playerPos, this.camera, this.palSpawnBuffer);
    if (this.palSpawnBuffer.length > 0) {
      this.spawnPalsFromHints(this.palSpawnBuffer);
    }

    if (this.campfires.length > 0) {
      const t = now * 0.008;
      for (let i = 0; i < this.campfires.length; i++) {
        const cf = this.campfires[i];
        const flicker = Math.sin(t + i * 1.7) * 0.14 + Math.cos(t * 1.9 + i) * 0.08;
        cf.outerFlame.scale.set(1 + flicker * 0.4, 1 + flicker, 1 - flicker * 0.35);
        cf.innerFlame.scale.set(1 - flicker * 0.3, 1 + flicker * 1.2, 1 + flicker * 0.3);
        cf.light.intensity = 2.6 + flicker * 1.8;
      }
    }

    this.projectNameplates();
    this.pushHud(false);
    this.renderer.render(this.scene, this.camera);

    if (this.isSoftwareGl) {
      this.afterDraw(this.tick);
    } else {
      this.frameId = requestAnimationFrame(this.tick);
    }
  };

  public dispose() {
    this.disposed = true;
    cancelAnimationFrame(this.frameId);
    clearTimeout(this.frameId);

    window.removeEventListener('resize', this.handleResize);
    window.removeEventListener('keydown', this.handleKeyDown);
    window.removeEventListener('keyup', this.handleKeyUp);
    window.removeEventListener('blur', this.handleWindowBlur);

    this.wildPals.forEach((p) => {
      this.scene.remove(p.model.group);
      p.model.dispose();
    });
    if (this.companionPal) {
      this.companionPal.model.dispose();
    }
    this.campfires.forEach((cf) => {
      this.scene.remove(cf.group);
      cf.dispose();
    });
    this.workbenches.forEach((wb) => {
      this.scene.remove(wb.group);
      wb.dispose();
    });
    this.fpWeapon.dispose();
    this.activeSphere.model.dispose();
    this.particleGeo.dispose();
    this.particleMat.dispose();
    this.playerRig.dispose();
    this.skyDome.dispose();
    this.chunkManager.dispose();
    this.geos.dispose();
    this.mats.dispose();
    if (this.envRenderTarget) this.envRenderTarget.dispose();

    this.renderer.dispose();
    if (this.renderer.domElement.parentElement === this.container) {
      this.container.removeChild(this.renderer.domElement);
    }
    soundEngine.setAmbientWindActive(false);
  }
}
