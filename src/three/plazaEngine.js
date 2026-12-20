import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { OutlineEffect } from 'three/examples/jsm/effects/OutlineEffect.js';
import {
  INK_HEX,
  OUTLINE_COLOR,
  createHalftoneShadowMaterial,
  setHalftonePixelRatio,
  updateRobotMaterialColor,
  updateRobotNightFactor,
  updateRobotOutlineScale,
} from './toonSystem';
import { createRobotVisual } from './robotModels';
import { createSketchFlowerGarden } from './sketchFlowers';
import { createDraftingFloorOverlay, createPlazaMicroEffects } from './plazaEffects';

const PLAZA_HALF_SIZE = 11.5;
const WALK_BOUND = 9.4;

const DEFAULT_CAM_POS = new THREE.Vector3(16.0, 16.0, 16.0);
const DEFAULT_CAM_TARGET = new THREE.Vector3(0, 0.4, 0);

function randomInRange(min, max) {
  return min + Math.random() * (max - min);
}

function normalizeAngle(angle) {
  while (angle > Math.PI) angle -= Math.PI * 2;
  while (angle < -Math.PI) angle += Math.PI * 2;
  return angle;
}

function lerpAngle(current, target, t) {
  const diff = normalizeAngle(target - current);
  return current + diff * t;
}

/**
 * 高效能 3D 展示廣場引擎：
 * - 零每幀垃圾回收分配（複用暫存向量）
 * - 分頁隱藏自動暫停渲染（Page Visibility API）
 * - 指標移動射線偵測節流（每幀最多偵測一次）
 * - 完整 dispose() 生命週期（相容 React Strict Mode）
 */
export class PlazaEngine {
  constructor(container, { onFocusChange, onOverlayUpdate } = {}) {
    this.container = container;
    this.onFocusChange = onFocusChange || null;
    this.onOverlayUpdate = onOverlayUpdate || null;

    this.robotAgents = new Map();
    this.robotOrder = [];
    this.focusedAgent = null;
    this.hoveredAgent = null;
    this.remoteFocusedIds = new Set();
    this.hasInitialSync = false;
    this.drawerOpen = false;
    this.isDisposed = false;
    this.rafId = null;

    // 日夜平滑過渡狀態（0 = 白天，1 = 夜間，過渡時長約 0.55 秒）
    this.nightFactor = 0;
    this.targetNightFactor = 0;
    this._themePalette = {
      bgDay: new THREE.Color('#9E9E9E'),
      bgNight: new THREE.Color('#1E1E20'),
      floorDay: new THREE.Color('#E5E5E5'),
      floorNight: new THREE.Color('#2C2C2F'),
      plinthDay: new THREE.Color('#C6C6C6'),
      plinthNight: new THREE.Color('#222225'),
      shadowDay: new THREE.Color(INK_HEX),
      shadowNight: new THREE.Color('#09090B'),
      ambDay: new THREE.Color('#FFFFFF'),
      ambNight: new THREE.Color('#D4D4D8'),
      dirDay: new THREE.Color('#FFFFFF'),
      dirNight: new THREE.Color('#F4F4F5'),
    };

    // 預先配置暫存物件，避免動畫迴圈內反覆配置記憶體
    this._tmpDir = new THREE.Vector3();
    this._tmpProj = new THREE.Vector3();
    this._tmpHoriz = new THREE.Vector3();
    this._tmpTargetPos = new THREE.Vector3();
    this._tmpTargetLook = new THREE.Vector3();
    this._pointerNDC = new THREE.Vector2();
    this._raycaster = new THREE.Raycaster();
    this._pointerDownPos = { x: 0, y: 0 };
    this._pendingMoveCoords = null;
    this._robotRootsCache = [];

    this.cameraTransition = {
      active: false,
      targetPos: new THREE.Vector3(),
      targetLookAt: new THREE.Vector3(),
    };

    this._initScene();
    this._initPlaza();
    this.garden = createSketchFlowerGarden();
    this.scene.add(this.garden.group);
    this.microEffects = createPlazaMicroEffects();
    this.scene.add(this.microEffects.group);
    this._bindEvents();

    this.clock = new THREE.Clock();
    this._startLoop();
  }

  _initScene() {
    const width = this.container.clientWidth || window.innerWidth;
    const height = this.container.clientHeight || window.innerHeight;

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color('#9E9E9E');

    this.camera = new THREE.PerspectiveCamera(32, width / height, 0.5, 140);
    this.camera.position.copy(DEFAULT_CAM_POS);

    this.renderer = new THREE.WebGLRenderer({
      antialias: true,
      powerPreference: 'high-performance',
    });
    const pixelRatio = Math.min(window.devicePixelRatio || 1, 2);
    this.renderer.setSize(width, height);
    this.renderer.setPixelRatio(pixelRatio);
    setHalftonePixelRatio(pixelRatio);
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.NoToneMapping;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.container.appendChild(this.renderer.domElement);

    this.outlineEffect = new OutlineEffect(this.renderer, {
      defaultThickness: 0.0052,
      defaultColor: OUTLINE_COLOR,
      defaultAlpha: 1.0,
      defaultKeepAlive: true,
    });

    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.target.copy(DEFAULT_CAM_TARGET);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.07;
    this.controls.minDistance = 4.8;
    this.controls.maxDistance = 36;
    this.controls.minPolarAngle = 0.3;
    this.controls.maxPolarAngle = Math.PI / 2 - 0.14;
    this.controls.enablePan = true;
    this.controls.panSpeed = 0.7;

    this._onControlsStart = () => {
      this.cameraTransition.active = false;
    };
    this.controls.addEventListener('start', this._onControlsStart);

    this.ambientLight = new THREE.AmbientLight(0xffffff, 0.56);
    this.scene.add(this.ambientLight);

    this.dirLight = new THREE.DirectionalLight(0xffffff, 1.65);
    this.dirLight.position.set(-6, 22, 16);
    this.dirLight.castShadow = true;
    this.dirLight.shadow.mapSize.set(2048, 2048);
    this.dirLight.shadow.camera.near = 4;
    this.dirLight.shadow.camera.far = 55;
    const shadowBound = 16;
    this.dirLight.shadow.camera.left = -shadowBound;
    this.dirLight.shadow.camera.right = shadowBound;
    this.dirLight.shadow.camera.top = shadowBound;
    this.dirLight.shadow.camera.bottom = -shadowBound;
    this.dirLight.shadow.bias = -0.0005;
    this.dirLight.shadow.radius = 3.2;
    this.scene.add(this.dirLight);
  }

  _initPlaza() {
    const plazaGroup = new THREE.Group();

    const floorGeo = new THREE.PlaneGeometry(PLAZA_HALF_SIZE * 2, PLAZA_HALF_SIZE * 2);
    this.floorMat = new THREE.MeshBasicMaterial({ color: '#E5E5E5' });
    this.floorMat.userData.outlineParameters = { visible: false };
    const floorMesh = new THREE.Mesh(floorGeo, this.floorMat);
    floorMesh.rotation.x = -Math.PI / 2;
    plazaGroup.add(floorMesh);

    const plinthHeight = 0.55;
    const plinthGeo = new THREE.BoxGeometry(
      PLAZA_HALF_SIZE * 2,
      plinthHeight,
      PLAZA_HALF_SIZE * 2
    );
    this.plinthMat = new THREE.MeshBasicMaterial({ color: '#C6C6C6' });
    this.plinthMat.userData.outlineParameters = { visible: false };
    const plinthMesh = new THREE.Mesh(plinthGeo, this.plinthMat);
    plinthMesh.position.y = -plinthHeight / 2 - 0.005;
    plazaGroup.add(plinthMesh);

    const setGridMatProps = (grid, initialOpacity) => {
      const mats = Array.isArray(grid.material) ? grid.material : [grid.material];
      mats.forEach((m) => {
        m.transparent = true;
        m.opacity = initialOpacity;
        m.userData.outlineParameters = { visible: false };
      });
    };

    this.gridDay = new THREE.GridHelper(PLAZA_HALF_SIZE * 2, 12, '#CFCFCF', '#D7D7D7');
    this.gridDay.position.y = 0.002;
    setGridMatProps(this.gridDay, 1);
    plazaGroup.add(this.gridDay);

    this.gridNight = new THREE.GridHelper(PLAZA_HALF_SIZE * 2, 12, '#3D3D42', '#343438');
    this.gridNight.position.y = 0.002;
    this.gridNight.visible = false;
    setGridMatProps(this.gridNight, 0);
    plazaGroup.add(this.gridNight);

    // 極淡的建築製圖／手帳刻度層（位於地板網格上方、網點投影下方）
    this.draftingOverlay = createDraftingFloorOverlay(PLAZA_HALF_SIZE);
    plazaGroup.add(this.draftingOverlay.mesh);

    this.shadowPlaneMat = createHalftoneShadowMaterial({
      color: INK_HEX,
      opacity: 0.56,
      dotSize: 4.0,
    });
    const shadowPlane = new THREE.Mesh(floorGeo, this.shadowPlaneMat);
    shadowPlane.rotation.x = -Math.PI / 2;
    shadowPlane.position.y = 0.004;
    shadowPlane.receiveShadow = true;
    plazaGroup.add(shadowPlane);

    this.scene.add(plazaGroup);
    this._plazaDisposables = [
      floorGeo,
      this.floorMat,
      plinthGeo,
      this.plinthMat,
      this.shadowPlaneMat,
    ];
  }

  _getEasedNightFactor() {
    const p = this.nightFactor;
    return p * p * (3 - 2 * p);
  }

  _applyNightFactor(t) {
    const pal = this._themePalette;
    this.scene.background.copy(pal.bgDay).lerp(pal.bgNight, t);
    this.floorMat.color.copy(pal.floorDay).lerp(pal.floorNight, t);
    this.plinthMat.color.copy(pal.plinthDay).lerp(pal.plinthNight, t);
    this.shadowPlaneMat.color.copy(pal.shadowDay).lerp(pal.shadowNight, t);
    this.shadowPlaneMat.opacity = THREE.MathUtils.lerp(0.56, 0.8, t);

    this.ambientLight.color.copy(pal.ambDay).lerp(pal.ambNight, t);
    this.ambientLight.intensity = THREE.MathUtils.lerp(0.56, 0.48, t);
    this.dirLight.color.copy(pal.dirDay).lerp(pal.dirNight, t);
    this.dirLight.intensity = THREE.MathUtils.lerp(1.65, 1.42, t);

    const setGridFade = (grid, alpha) => {
      grid.visible = alpha > 0.01;
      const mats = Array.isArray(grid.material) ? grid.material : [grid.material];
      for (let i = 0; i < mats.length; i++) mats[i].opacity = alpha;
    };
    setGridFade(this.gridDay, 1 - t);
    setGridFade(this.gridNight, t);

    this.draftingOverlay?.setNightFactor(t);
    this.garden?.setNightFactor(t);
    this.microEffects?.setNightFactor(t);

    for (const agent of this.robotAgents.values()) {
      updateRobotNightFactor(agent.materials, t);
    }
  }

  _updateThemeTransition(dt) {
    if (Math.abs(this.nightFactor - this.targetNightFactor) < 0.0005) {
      if (this.nightFactor !== this.targetNightFactor) {
        this.nightFactor = this.targetNightFactor;
        this._applyNightFactor(this._getEasedNightFactor());
      }
      return;
    }
    // 約 0.55 秒平滑過渡（搭配 smoothstep 緩動）
    const step = dt / 0.55;
    if (this.nightFactor < this.targetNightFactor) {
      this.nightFactor = Math.min(this.targetNightFactor, this.nightFactor + step);
    } else {
      this.nightFactor = Math.max(this.targetNightFactor, this.nightFactor - step);
    }
    this._applyNightFactor(this._getEasedNightFactor());
  }

  /**
   * 切換白天／夜間模式（支援約 0.55 秒柔和漸變，初始化時可傳 immediate: true 立即套用）
   */
  setTheme(theme, { immediate = false } = {}) {
    this.targetNightFactor = theme === 'night' ? 1 : 0;
    if (immediate) {
      this.nightFactor = this.targetNightFactor;
      this._applyNightFactor(this._getEasedNightFactor());
    }
  }

  setDrawerOpen(isOpen) {
    this.drawerOpen = isOpen;
    if (isOpen && this.focusedAgent) {
      this.clearFocus({ resetCamera: false });
    }
  }

  setRemoteFocusedIds(idSet) {
    this.remoteFocusedIds = idSet instanceof Set ? idSet : new Set();
  }

  _rebuildRobotRootsCache() {
    this._robotRootsCache.length = 0;
    for (const agent of this.robotAgents.values()) {
      this._robotRootsCache.push(agent.root);
    }
  }

  syncRobots(records) {
    const incomingIds = new Set(records.map((r) => r.id));
    this.robotOrder = records.map((r) => r.id);

    for (const [id, agent] of this.robotAgents.entries()) {
      if (!incomingIds.has(id)) {
        this._cancelGreeting(agent);
        if (this.focusedAgent === agent) this.clearFocus({ resetCamera: true });
        if (this.hoveredAgent === agent) this.hoveredAgent = null;
        this.scene.remove(agent.root);
        agent.materials.dispose();
        this.robotAgents.delete(id);
      }
    }

    for (const record of records) {
      const existing = this.robotAgents.get(record.id);
      if (!existing) {
        this._createRobotAgent(record, { dropFromSky: this.hasInitialSync });
      } else {
        if (existing.data.color !== record.color) {
          updateRobotMaterialColor(existing.materials, record.color);
        }
        existing.data = record;
      }
    }

    this.hasInitialSync = true;
    this._rebuildRobotRootsCache();

    // 若目前正聚焦某隻機器人且名單長度變更，同步更新巡展計數（例如 2 / 6）
    if (this.focusedAgent && this.onFocusChange) {
      this.onFocusChange(this.focusedAgent.data, this.getFocusMeta());
    }
  }

  _pickSpawnPosition() {
    for (let attempt = 0; attempt < 30; attempt++) {
      const x = randomInRange(-WALK_BOUND * 0.7, WALK_BOUND * 0.7);
      const z = randomInRange(-WALK_BOUND * 0.7, WALK_BOUND * 0.7);

      let clear = true;
      for (const other of this.robotAgents.values()) {
        const dx = other.root.position.x - x;
        const dz = other.root.position.z - z;
        if (dx * dx + dz * dz < 6.5) {
          clear = false;
          break;
        }
      }
      if (clear) {
        for (const obs of this.garden.obstacles) {
          const dx = obs.x - x;
          const dz = obs.z - z;
          if (dx * dx + dz * dz < (obs.radius + 1.1) ** 2) {
            clear = false;
            break;
          }
        }
      }
      if (clear) return new THREE.Vector3(x, 0, z);
    }
    return new THREE.Vector3(
      randomInRange(-WALK_BOUND * 0.6, WALK_BOUND * 0.6),
      0,
      randomInRange(-WALK_BOUND * 0.6, WALK_BOUND * 0.6)
    );
  }

  _pickWaypoint(fromPos, outVec = new THREE.Vector3()) {
    for (let i = 0; i < 12; i++) {
      const x = randomInRange(-WALK_BOUND, WALK_BOUND);
      const z = randomInRange(-WALK_BOUND, WALK_BOUND);
      if ((x - fromPos.x) ** 2 + (z - fromPos.z) ** 2 > 14) {
        return outVec.set(x, 0, z);
      }
    }
    return outVec.set(
      randomInRange(-WALK_BOUND * 0.7, WALK_BOUND * 0.7),
      0,
      randomInRange(-WALK_BOUND * 0.7, WALK_BOUND * 0.7)
    );
  }

  _createRobotAgent(record, { dropFromSky = false } = {}) {
    const visual = createRobotVisual(record.modelType, record.color, record.id);
    const spawn = this._pickSpawnPosition();
    const groundY = visual.baseHoverY || 0;

    visual.root.position.set(spawn.x, dropFromSky ? 8.2 : groundY, spawn.z);
    visual.root.rotation.y = randomInRange(-Math.PI, Math.PI);
    updateRobotNightFactor(visual.materials, this._getEasedNightFactor());
    this.scene.add(visual.root);

    const agent = {
      id: record.id,
      data: record,
      root: visual.root,
      parts: visual.parts,
      materials: visual.materials,
      height: visual.height,
      baseHoverY: groundY,

      state: dropFromSky ? 'dropping' : 'walking',
      velocityY: 0,
      squashTimer: 0,
      waypoint: this._pickWaypoint(spawn),
      speed: randomInRange(1.45, 1.95),
      idleTimer: 0,
      greetTimer: 0,
      greetCooldown: randomInRange(4.0, 10.5),
      greetPartner: null,
      trailTimer: randomInRange(0.15, 0.4),
      stepSide: 1,
      walkPhase: randomInRange(0, Math.PI * 2),
      currentScale: 1.0,
      targetScale: 1.0,
      focusTime: 0,
    };

    this.robotAgents.set(record.id, agent);
    return agent;
  }

  _cancelGreeting(agent) {
    if (!agent) return;
    const partner = agent.greetPartner;
    agent.greetPartner = null;
    if (agent.state === 'greeting') {
      agent.state = 'walking';
      this._pickWaypoint(agent.root.position, agent.waypoint);
    }
    if (partner && partner.greetPartner === agent) {
      partner.greetPartner = null;
      if (partner.state === 'greeting') {
        partner.state = 'walking';
        this._pickWaypoint(partner.root.position, partner.waypoint);
      }
    }
  }

  _animateRobotPose(agent, mode, dt, elapsed, moveStep = 0, turnDelta = 0) {
    const { parts, data } = agent;
    const type = data.modelType;
    const lerpT = Math.min(1, dt * 7.5);

    if (type === 'wheeler') {
      if (mode === 'walking') {
        for (const w of parts.wheels) {
          w.rotation.x += moveStep / (parts.wheelRadius || 0.38);
        }
        parts.body.rotation.x = THREE.MathUtils.lerp(parts.body.rotation.x, 0.085, lerpT);
        parts.body.position.y = Math.abs(Math.sin(agent.walkPhase * 1.4)) * 0.028;
        parts.leftArm.rotation.x = Math.sin(agent.walkPhase) * 0.09;
        parts.rightArm.rotation.x = -Math.sin(agent.walkPhase) * 0.09;
        parts.antenna.rotation.x = -0.1 + Math.sin(agent.walkPhase * 2) * 0.06;
      } else if (mode === 'focused' || mode === 'greeting') {
        parts.body.rotation.x = THREE.MathUtils.lerp(parts.body.rotation.x, -0.05, lerpT);
        parts.body.position.y = Math.sin(agent.focusTime * 3.8) * 0.025;
        parts.leftArm.rotation.x = THREE.MathUtils.lerp(parts.leftArm.rotation.x, 0, lerpT);
        parts.rightArm.rotation.x = THREE.MathUtils.lerp(
          parts.rightArm.rotation.x,
          -0.55 + Math.sin(agent.focusTime * 6.8) * 0.24,
          lerpT
        );
        parts.antenna.rotation.z = Math.sin(agent.focusTime * 5.2) * 0.16;
      } else {
        parts.body.rotation.x = THREE.MathUtils.lerp(parts.body.rotation.x, 0, lerpT);
        parts.body.position.y = Math.sin(elapsed * 2.4 + agent.walkPhase) * 0.012;
        parts.leftArm.rotation.x = THREE.MathUtils.lerp(parts.leftArm.rotation.x, 0, lerpT);
        parts.rightArm.rotation.x = THREE.MathUtils.lerp(parts.rightArm.rotation.x, 0, lerpT);
        parts.antenna.rotation.x = THREE.MathUtils.lerp(parts.antenna.rotation.x, 0, lerpT);
      }
      return;
    }

    if (type === 'subfish') {
      const hoverSpeed = mode === 'walking' ? 3.2 : 2.3;
      const hoverAmp = mode === 'walking' ? 0.11 : 0.08;
      const wave = Math.sin(elapsed * hoverSpeed + agent.walkPhase);
      const waveVel = Math.cos(elapsed * hoverSpeed + agent.walkPhase);

      parts.body.position.y = 0.88 + wave * hoverAmp;
      parts.body.rotation.x = THREE.MathUtils.lerp(
        parts.body.rotation.x,
        -waveVel * 0.075,
        lerpT
      );

      if (mode === 'walking') {
        parts.tailFin.rotation.y = Math.sin(agent.walkPhase * 2.2) * 0.34;
        parts.body.rotation.z = THREE.MathUtils.lerp(
          parts.body.rotation.z,
          THREE.MathUtils.clamp(-turnDelta * 0.5, -0.25, 0.25),
          lerpT
        );
        parts.antenna.rotation.x = -0.12 + Math.sin(agent.walkPhase * 2.2) * 0.05;
      } else if (mode === 'focused' || mode === 'greeting') {
        parts.tailFin.rotation.y = Math.sin(agent.focusTime * 6.4) * 0.38;
        parts.body.rotation.z = THREE.MathUtils.lerp(
          parts.body.rotation.z,
          Math.sin(agent.focusTime * 3.2) * 0.09,
          lerpT
        );
        parts.antenna.rotation.x = Math.sin(agent.focusTime * 4.6) * 0.1;
      } else {
        parts.tailFin.rotation.y = Math.sin(elapsed * 2.4 + agent.walkPhase) * 0.16;
        parts.body.rotation.z = THREE.MathUtils.lerp(parts.body.rotation.z, 0, lerpT);
      }
      return;
    }

    if (type === 'canister') {
      if (mode === 'walking') {
        const s = Math.sin(agent.walkPhase * 1.4);
        const c = Math.cos(agent.walkPhase * 1.4);
        for (let idx = 0; idx < parts.legs.length; idx++) {
          const leg = parts.legs[idx];
          const pairSign = idx % 2 === 0 ? 1 : -1;
          const lift = Math.max(0, pairSign * c);
          leg.rotation.y = pairSign * s * 0.28;
          leg.rotation.x = -lift * 0.22;
        }
        parts.body.position.y = Math.abs(s) * 0.055;
        parts.body.rotation.z = c * 0.035;
        parts.leftArm.rotation.x = -s * 0.38;
        parts.rightArm.rotation.x = s * 0.38;
        parts.head.rotation.y = THREE.MathUtils.lerp(parts.head.rotation.y, 0, lerpT);
      } else if (mode === 'focused' || mode === 'greeting') {
        for (const leg of parts.legs) {
          leg.rotation.x = THREE.MathUtils.lerp(leg.rotation.x, 0, lerpT);
          leg.rotation.y = THREE.MathUtils.lerp(leg.rotation.y, 0, lerpT);
        }
        parts.body.position.y = Math.sin(agent.focusTime * 3.8) * 0.028;
        parts.body.rotation.z = THREE.MathUtils.lerp(parts.body.rotation.z, 0, lerpT);
        parts.leftArm.rotation.x = THREE.MathUtils.lerp(parts.leftArm.rotation.x, 0, lerpT);
        parts.rightArm.rotation.x = THREE.MathUtils.lerp(
          parts.rightArm.rotation.x,
          -1.95 + Math.sin(agent.focusTime * 6.8) * 0.28,
          lerpT
        );
        parts.head.rotation.y = Math.sin(agent.focusTime * 3.0) * 0.14;
      } else {
        for (const leg of parts.legs) {
          leg.rotation.x = THREE.MathUtils.lerp(leg.rotation.x, 0, lerpT);
          leg.rotation.y = THREE.MathUtils.lerp(leg.rotation.y, 0, lerpT);
        }
        parts.body.position.y = Math.sin(elapsed * 2.6 + agent.walkPhase) * 0.015;
        parts.body.rotation.z = THREE.MathUtils.lerp(parts.body.rotation.z, 0, lerpT);
        parts.leftArm.rotation.x = THREE.MathUtils.lerp(parts.leftArm.rotation.x, 0, lerpT);
        parts.rightArm.rotation.x = THREE.MathUtils.lerp(parts.rightArm.rotation.x, 0, lerpT);
        parts.head.rotation.y = Math.sin(elapsed * 1.3 + agent.walkPhase) * 0.26;
      }
      return;
    }

    // rabbit
    if (mode === 'walking') {
      const swing = Math.sin(agent.walkPhase * 1.25);
      const bounce = Math.abs(swing);
      parts.leftLeg.rotation.x = swing * 0.5;
      parts.rightLeg.rotation.x = -swing * 0.5;
      parts.leftArm.rotation.x = -swing * 0.42;
      parts.rightArm.rotation.x = swing * 0.42;
      parts.body.position.y = bounce * 0.065;
      parts.body.rotation.z = Math.cos(agent.walkPhase * 1.25) * 0.04;
      parts.head.rotation.y = THREE.MathUtils.lerp(parts.head.rotation.y, 0, lerpT);

      const earBob = Math.sin(agent.walkPhase * 2.5 - 0.6) * 0.16;
      parts.leftEar.rotation.x = -0.58 + earBob;
      parts.rightEar.rotation.x = -0.58 + earBob * 0.9;
    } else if (mode === 'focused' || mode === 'greeting') {
      parts.leftLeg.rotation.x = THREE.MathUtils.lerp(parts.leftLeg.rotation.x, 0, lerpT);
      parts.rightLeg.rotation.x = THREE.MathUtils.lerp(parts.rightLeg.rotation.x, 0, lerpT);
      parts.body.position.y = Math.sin(agent.focusTime * 4.2) * 0.03;
      parts.body.rotation.z = THREE.MathUtils.lerp(parts.body.rotation.z, 0, lerpT);
      parts.leftArm.rotation.x = THREE.MathUtils.lerp(parts.leftArm.rotation.x, 0, lerpT);
      parts.rightArm.rotation.x = THREE.MathUtils.lerp(
        parts.rightArm.rotation.x,
        -2.15 + Math.sin(agent.focusTime * 6.8) * 0.28,
        lerpT
      );
      parts.head.rotation.y = Math.sin(agent.focusTime * 2.8) * 0.12;
      parts.leftEar.rotation.x = -0.5 + Math.sin(agent.focusTime * 6.4) * 0.18;
      parts.rightEar.rotation.x = -0.5 + Math.sin(agent.focusTime * 6.4 + 0.85) * 0.18;
    } else {
      parts.leftLeg.rotation.x = THREE.MathUtils.lerp(parts.leftLeg.rotation.x, 0, lerpT);
      parts.rightLeg.rotation.x = THREE.MathUtils.lerp(parts.rightLeg.rotation.x, 0, lerpT);
      parts.leftArm.rotation.x = THREE.MathUtils.lerp(parts.leftArm.rotation.x, 0, lerpT);
      parts.rightArm.rotation.x = THREE.MathUtils.lerp(parts.rightArm.rotation.x, 0, lerpT);
      parts.body.position.y = Math.sin(elapsed * 2.5 + agent.walkPhase) * 0.015;
      parts.body.rotation.z = THREE.MathUtils.lerp(parts.body.rotation.z, 0, lerpT);
      parts.head.rotation.y = Math.sin(elapsed * 1.4 + agent.walkPhase) * 0.28;
      parts.leftEar.rotation.x = -0.58 + Math.sin(elapsed * 2.4 + agent.walkPhase) * 0.06;
      parts.rightEar.rotation.x = -0.58 + Math.sin(elapsed * 2.4 + agent.walkPhase + 0.4) * 0.06;
    }
  }

  _updateRobotAgents(dt, elapsed) {
    for (const agent of this.robotAgents.values()) {
      const { root } = agent;

      agent.targetScale = agent.state === 'focused' ? 1.5 : 1.0;
      agent.currentScale = THREE.MathUtils.lerp(
        agent.currentScale,
        agent.targetScale,
        Math.min(1, dt * 7)
      );

      if (agent.squashTimer > 0) {
        agent.squashTimer = Math.max(0, agent.squashTimer - dt);
        const t = agent.squashTimer / 0.28;
        const bounce = Math.sin(t * Math.PI) * 0.16;
        root.scale.set(
          agent.currentScale * (1 + bounce * 0.7),
          agent.currentScale * (1 - bounce),
          agent.currentScale * (1 + bounce * 0.7)
        );
      } else {
        root.scale.setScalar(agent.currentScale);
      }

      if (agent.state === 'dropping') {
        agent.velocityY -= 26 * dt;
        root.position.y += agent.velocityY * dt;
        if (root.position.y <= agent.baseHoverY) {
          root.position.y = agent.baseHoverY;
          agent.velocityY = 0;
          agent.squashTimer = agent.data.modelType === 'subfish' ? 0 : 0.28;
          agent.state = 'walking';
          this._pickWaypoint(root.position, agent.waypoint);
        }
        continue;
      }

      if (agent.greetCooldown > 0) {
        agent.greetCooldown = Math.max(0, agent.greetCooldown - dt);
      }

      if (agent.state === 'focused') {
        agent.focusTime += dt;
        const faceAngle = Math.atan2(
          this.camera.position.x - root.position.x,
          this.camera.position.z - root.position.z
        );
        root.rotation.y = lerpAngle(root.rotation.y, faceAngle, Math.min(1, dt * 8));
        this._animateRobotPose(agent, 'focused', dt, elapsed);
        continue;
      }

      // 相遇打招呼小劇場：面向彼此、揮手／搖耳朵／擺尾鰭，結束後各自繼續散步
      if (agent.state === 'greeting') {
        const partner = agent.greetPartner;
        if (!partner || partner.state !== 'greeting') {
          this._cancelGreeting(agent);
          continue;
        }
        agent.focusTime += dt;
        agent.greetTimer -= dt;
        const faceAngle = Math.atan2(
          partner.root.position.x - root.position.x,
          partner.root.position.z - root.position.z
        );
        root.rotation.y = lerpAngle(root.rotation.y, faceAngle, Math.min(1, dt * 7.5));
        this._animateRobotPose(agent, 'greeting', dt, elapsed);

        if (agent.greetTimer <= 0) {
          this._cancelGreeting(agent);
        }
        continue;
      }

      if (agent.state === 'idle') {
        agent.idleTimer -= dt;
        this._animateRobotPose(agent, 'idle', dt, elapsed);

        if (this.focusedAgent) {
          const distToFocused = root.position.distanceTo(this.focusedAgent.root.position);
          if (distToFocused < 3.6) agent.idleTimer = 0;
        }

        if (agent.idleTimer <= 0) {
          agent.state = 'walking';
          this._pickWaypoint(root.position, agent.waypoint);
        }
        continue;
      }

      this._tmpDir.set(
        agent.waypoint.x - root.position.x,
        0,
        agent.waypoint.z - root.position.z
      );
      const distToWaypoint = this._tmpDir.length();

      if (distToWaypoint < 0.75) {
        agent.state = 'idle';
        agent.idleTimer = randomInRange(1.0, 2.4);
        continue;
      }

      this._tmpDir.normalize();
      let steerX = this._tmpDir.x;
      let steerZ = this._tmpDir.z;

      let startedGreeting = false;
      for (const other of this.robotAgents.values()) {
        if (other === agent || other.state === 'dropping') continue;
        const dx = root.position.x - other.root.position.x;
        const dz = root.position.z - other.root.position.z;
        const distSq = dx * dx + dz * dz;
        const avoidRadius = other.state === 'focused' ? 3.8 : 2.35;

        // 兩隻散步中的機器人走近時，偶爾停下互相打招呼並冒出手繪鉛筆符號
        if (
          !startedGreeting &&
          other.state === 'walking' &&
          agent.greetCooldown <= 0 &&
          other.greetCooldown <= 0 &&
          distSq > 1.75 * 1.75 &&
          distSq < 2.85 * 2.85 &&
          Math.random() < dt * 2.4
        ) {
          const duration = randomInRange(1.95, 2.35);
          const cooldown = randomInRange(14, 24);
          agent.state = 'greeting';
          other.state = 'greeting';
          agent.greetPartner = other;
          other.greetPartner = agent;
          agent.greetTimer = duration;
          other.greetTimer = duration;
          agent.greetCooldown = cooldown;
          other.greetCooldown = cooldown;
          agent.focusTime = 0;
          other.focusTime = 0;

          const g1 = Math.floor(Math.random() * 4);
          const g2 = (g1 + 1 + Math.floor(Math.random() * 3)) % 4;
          this.microEffects.spawnGreetingGlyph(agent, g1, 0);
          this.microEffects.spawnGreetingGlyph(other, g2, 0.28);
          startedGreeting = true;
          break;
        }

        if (distSq > 0.0001 && distSq < avoidRadius * avoidRadius) {
          const dist = Math.sqrt(distSq);
          const strength =
            ((avoidRadius - dist) / avoidRadius) * (other.state === 'focused' ? 2.6 : 1.9);
          steerX += (dx / dist) * strength;
          steerZ += (dz / dist) * strength;
        }
      }
      if (startedGreeting) continue;

      const obstacles = this.garden.obstacles;
      for (let i = 0; i < obstacles.length; i++) {
        const obs = obstacles[i];
        const dx = root.position.x - obs.x;
        const dz = root.position.z - obs.z;
        const distSq = dx * dx + dz * dz;
        const avoidR = obs.radius + 0.95;
        if (distSq > 0.0001 && distSq < avoidR * avoidR) {
          const dist = Math.sqrt(distSq);
          const strength = ((avoidR - dist) / avoidR) * 1.75;
          steerX += (dx / dist) * strength;
          steerZ += (dz / dist) * strength;
        }
      }

      const edgeMargin = 1.6;
      if (root.position.x > WALK_BOUND - edgeMargin) {
        steerX -= (root.position.x - (WALK_BOUND - edgeMargin)) * 1.4;
      } else if (root.position.x < -WALK_BOUND + edgeMargin) {
        steerX -= (root.position.x - (-WALK_BOUND + edgeMargin)) * 1.4;
      }
      if (root.position.z > WALK_BOUND - edgeMargin) {
        steerZ -= (root.position.z - (WALK_BOUND - edgeMargin)) * 1.4;
      } else if (root.position.z < -WALK_BOUND + edgeMargin) {
        steerZ -= (root.position.z - (-WALK_BOUND + edgeMargin)) * 1.4;
      }

      const steerLen = Math.hypot(steerX, steerZ);
      if (steerLen > 0.001) {
        steerX /= steerLen;
        steerZ /= steerLen;
      }

      const desiredAngle = Math.atan2(steerX, steerZ);
      const turnDelta = normalizeAngle(desiredAngle - root.rotation.y);
      root.rotation.y = lerpAngle(root.rotation.y, desiredAngle, Math.min(1, dt * 4.8));

      const speedFactor = THREE.MathUtils.clamp(1 - Math.abs(turnDelta) * 0.35, 0.35, 1);
      const moveStep = agent.speed * speedFactor * dt;

      root.position.x = THREE.MathUtils.clamp(
        root.position.x + Math.sin(root.rotation.y) * moveStep,
        -WALK_BOUND,
        WALK_BOUND
      );
      root.position.z = THREE.MathUtils.clamp(
        root.position.z + Math.cos(root.rotation.y) * moveStep,
        -WALK_BOUND,
        WALK_BOUND
      );

      agent.walkPhase += dt * agent.speed * 4.5;
      this._animateRobotPose(agent, 'walking', dt, elapsed, moveStep, turnDelta);

      // 移動微痕跡：探勘車輪痕／監聽機雙足腳印／採集兵四足點痕／潛艇尾流小氣泡
      agent.trailTimer -= dt;
      if (agent.trailTimer <= 0 && moveStep > 0.004) {
        const headingSin = Math.sin(root.rotation.y);
        const headingCos = Math.cos(root.rotation.y);
        if (agent.data.modelType === 'wheeler') {
          this.microEffects.spawnWheelTrack(root.position.x, root.position.z, root.rotation.y);
          agent.trailTimer = 0.24;
        } else if (agent.data.modelType === 'subfish') {
          this.microEffects.spawnTailBubble(
            root.position.x - headingSin * 0.85,
            root.position.y + agent.parts.body.position.y - 0.04,
            root.position.z - headingCos * 0.85
          );
          agent.trailTimer = randomInRange(0.38, 0.62);
        } else if (agent.data.modelType === 'rabbit') {
          agent.stepSide *= -1;
          this.microEffects.spawnRabbitFootprint(
            root.position.x - headingSin * 0.06,
            root.position.z - headingCos * 0.06,
            root.rotation.y,
            agent.stepSide
          );
          if (Math.random() < 0.65) {
            this.microEffects.spawnFootDust(
              root.position.x - headingSin * 0.14,
              root.position.z - headingCos * 0.14
            );
          }
          agent.trailTimer = 0.28;
        } else {
          // canister（採集兵）：四隻細腳對角交替點地留下鉛筆點痕＋輕微小塵圈
          agent.stepSide *= -1;
          this.microEffects.spawnCanisterFootprint(
            root.position.x,
            root.position.z,
            root.rotation.y,
            agent.stepSide
          );
          if (Math.random() < 0.6) {
            this.microEffects.spawnFootDust(
              root.position.x - headingSin * 0.14,
              root.position.z - headingCos * 0.14
            );
          }
          agent.trailTimer = 0.3;
        }
      }
    }
  }

  _pickRobotAtClientCoords(clientX, clientY) {
    const rect = this.renderer.domElement.getBoundingClientRect();
    this._pointerNDC.x = ((clientX - rect.left) / rect.width) * 2 - 1;
    this._pointerNDC.y = -((clientY - rect.top) / rect.height) * 2 + 1;

    this._raycaster.setFromCamera(this._pointerNDC, this.camera);
    const hits = this._raycaster.intersectObjects(this._robotRootsCache, true);
    for (let i = 0; i < hits.length; i++) {
      const robotId = hits[i].object?.userData?.robotId;
      if (robotId && this.robotAgents.has(robotId)) {
        return this.robotAgents.get(robotId);
      }
    }
    return null;
  }

  getFocusMeta() {
    if (!this.focusedAgent || this.robotOrder.length === 0) return null;
    const idx = this.robotOrder.indexOf(this.focusedAgent.id);
    return {
      index: idx >= 0 ? idx + 1 : 1,
      total: this.robotOrder.length,
    };
  }

  focusAdjacentRobot(delta) {
    if (this.robotOrder.length <= 1) return;
    const currentId = this.focusedAgent?.id;
    const currentIdx = currentId ? this.robotOrder.indexOf(currentId) : -1;
    const nextIdx =
      currentIdx >= 0
        ? (currentIdx + delta + this.robotOrder.length) % this.robotOrder.length
        : 0;
    const nextAgent = this.robotAgents.get(this.robotOrder[nextIdx]);
    if (nextAgent) {
      this.focusRobot(nextAgent);
    }
  }

  focusRobot(agent) {
    this._cancelGreeting(agent);
    if (this.focusedAgent && this.focusedAgent !== agent) {
      this.focusedAgent.state = 'walking';
      this._pickWaypoint(this.focusedAgent.root.position, this.focusedAgent.waypoint);
    }

    this.focusedAgent = agent;
    agent.state = 'focused';
    agent.focusTime = 0;

    const robotPos = agent.root.position;
    this._tmpHoriz.set(
      this.camera.position.x - this.controls.target.x,
      0,
      this.camera.position.z - this.controls.target.z
    );
    if (this._tmpHoriz.lengthSq() < 0.01) this._tmpHoriz.set(1, 0, 1);
    this._tmpHoriz.normalize();

    const isMobilePortrait = window.innerWidth <= 720;
    const camDist = isMobilePortrait ? 9.0 : 6.7;
    const camHeight = isMobilePortrait ? 4.45 : 3.85;
    // 桌機版微幅右移讓機器人與右側雙卡居中；手機直立版將機器人置於標題列與下方雙卡之間的最佳黃金位置
    const rightShift = isMobilePortrait ? 0 : 0.72;
    const rightX = this._tmpHoriz.z * rightShift;
    const rightZ = -this._tmpHoriz.x * rightShift;
    const lookY = isMobilePortrait ? 0.55 : 1.32;

    this._tmpTargetPos.set(
      robotPos.x + this._tmpHoriz.x * camDist + rightX,
      camHeight,
      robotPos.z + this._tmpHoriz.z * camDist + rightZ
    );
    this._tmpTargetLook.set(robotPos.x + rightX, lookY, robotPos.z + rightZ);
    this._startCameraTransition(this._tmpTargetPos, this._tmpTargetLook);

    if (this.onFocusChange) {
      this.onFocusChange(agent.data, this.getFocusMeta());
    }
  }

  clearFocus({ resetCamera = true } = {}) {
    if (this.focusedAgent) {
      this.focusedAgent.state = 'walking';
      this._pickWaypoint(this.focusedAgent.root.position, this.focusedAgent.waypoint);
      this.focusedAgent = null;
    }
    if (resetCamera) {
      this._startCameraTransition(DEFAULT_CAM_POS, DEFAULT_CAM_TARGET);
    }
    if (this.onFocusChange) {
      this.onFocusChange(null, null);
    }
  }

  resetCamera() {
    this.clearFocus({ resetCamera: true });
  }

  _startCameraTransition(pos, lookAt) {
    this.cameraTransition.active = true;
    this.cameraTransition.targetPos.copy(pos);
    this.cameraTransition.targetLookAt.copy(lookAt);
  }

  _projectToScreen(x, y, z) {
    this._tmpProj.set(x, y, z).project(this.camera);
    return {
      x: (this._tmpProj.x * 0.5 + 0.5) * window.innerWidth,
      y: (-this._tmpProj.y * 0.5 + 0.5) * window.innerHeight,
      behind: this._tmpProj.z > 1,
    };
  }

  _emitOverlayPositions() {
    if (!this.onOverlayUpdate) return;

    let hoverInfo = null;
    if (this.hoveredAgent && this.hoveredAgent !== this.focusedAgent && !this.drawerOpen) {
      const p = this.hoveredAgent.root.position;
      const anchorY = p.y + this.hoveredAgent.height * this.hoveredAgent.currentScale + 0.3;
      const scr = this._projectToScreen(p.x, anchorY, p.z);
      if (!scr.behind) {
        hoverInfo = { title: this.hoveredAgent.data.title, x: scr.x, y: scr.y };
      }
    }

    const remoteBadges = [];
    if (this.remoteFocusedIds.size > 0) {
      for (const robotId of this.remoteFocusedIds) {
        const agent = this.robotAgents.get(robotId);
        if (!agent || agent === this.focusedAgent) continue;
        const p = agent.root.position;
        const anchorY = p.y + agent.height * agent.currentScale + 0.38;
        const scr = this._projectToScreen(p.x, anchorY, p.z);
        if (!scr.behind) {
          remoteBadges.push({ id: robotId, x: scr.x, y: scr.y });
        }
      }
    }

    this.onOverlayUpdate({ hoverInfo, remoteBadges });
  }

  _bindEvents() {
    const dom = this.renderer.domElement;

    this._onPointerDown = (e) => {
      this._pointerDownPos.x = e.clientX;
      this._pointerDownPos.y = e.clientY;
    };

    // 節流射線偵測：pointermove 僅記錄座標，交由下一幀統一偵測一次
    this._onPointerMove = (e) => {
      this._pendingMoveCoords = { x: e.clientX, y: e.clientY };
    };

    this._onPointerUp = (e) => {
      const dx = e.clientX - this._pointerDownPos.x;
      const dy = e.clientY - this._pointerDownPos.y;
      if (dx * dx + dy * dy > 36) return;

      const hit = this._pickRobotAtClientCoords(e.clientX, e.clientY);
      if (hit) {
        this.focusRobot(hit);
      } else if (this.focusedAgent) {
        this.clearFocus({ resetCamera: true });
      }
    };

    this._onResize = () => {
      const w = this.container.clientWidth || window.innerWidth;
      const h = this.container.clientHeight || window.innerHeight;
      const pixelRatio = Math.min(window.devicePixelRatio || 1, 2);
      this.renderer.setPixelRatio(pixelRatio);
      setHalftonePixelRatio(pixelRatio);
      this.camera.aspect = w / h;
      this.camera.updateProjectionMatrix();
      this.outlineEffect.setSize(w, h);
    };

    // 分頁不可見時暫停渲染，節省 GPU/電量
    this._onVisibilityChange = () => {
      if (document.hidden) {
        this._stopLoop();
      } else if (!this.isDisposed) {
        this.clock.getDelta();
        this._startLoop();
      }
    };

    dom.addEventListener('pointerdown', this._onPointerDown);
    dom.addEventListener('pointermove', this._onPointerMove);
    dom.addEventListener('pointerup', this._onPointerUp);
    window.addEventListener('resize', this._onResize);
    document.addEventListener('visibilitychange', this._onVisibilityChange);
  }

  _updateRobotOutlinesByDistance() {
    const camPos = this.camera.position;
    const referenceDist = 14.0;
    for (const agent of this.robotAgents.values()) {
      const dist = camPos.distanceTo(agent.root.position);
      const scaleFactor = THREE.MathUtils.clamp(
        (referenceDist / Math.max(dist, 3.5)) * (0.75 + 0.25 * agent.currentScale),
        0.3,
        1.55
      );
      updateRobotOutlineScale(agent.materials, scaleFactor);
    }
  }

  _startLoop() {
    if (this.rafId !== null || this.isDisposed) return;
    const tick = () => {
      if (this.isDisposed) return;
      this.rafId = requestAnimationFrame(tick);

      const dt = Math.min(this.clock.getDelta(), 0.05);
      const elapsed = this.clock.elapsedTime;

      if (this._pendingMoveCoords) {
        const { x, y } = this._pendingMoveCoords;
        this._pendingMoveCoords = null;
        const hit = this._pickRobotAtClientCoords(x, y);
        this.hoveredAgent = hit;
        this.renderer.domElement.style.cursor = hit ? 'pointer' : 'grab';
      }

      this._updateThemeTransition(dt);
      this._updateRobotAgents(dt, elapsed);
      this.garden.update(dt, elapsed, this.camera);
      this.microEffects.update(dt, elapsed, this.camera);

      if (this.cameraTransition.active) {
        const t = Math.min(1, dt * 5.2);
        this.camera.position.lerp(this.cameraTransition.targetPos, t);
        this.controls.target.lerp(this.cameraTransition.targetLookAt, t);
        if (
          this.camera.position.distanceToSquared(this.cameraTransition.targetPos) < 0.002 &&
          this.controls.target.distanceToSquared(this.cameraTransition.targetLookAt) < 0.002
        ) {
          this.cameraTransition.active = false;
        }
      }

      this.controls.update();
      this._updateRobotOutlinesByDistance();
      this._emitOverlayPositions();
      this.outlineEffect.render(this.scene, this.camera);
    };
    this.rafId = requestAnimationFrame(tick);
  }

  _stopLoop() {
    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
  }

  dispose() {
    this.isDisposed = true;
    this._stopLoop();

    const dom = this.renderer.domElement;
    dom.removeEventListener('pointerdown', this._onPointerDown);
    dom.removeEventListener('pointermove', this._onPointerMove);
    dom.removeEventListener('pointerup', this._onPointerUp);
    window.removeEventListener('resize', this._onResize);
    document.removeEventListener('visibilitychange', this._onVisibilityChange);
    this.controls.removeEventListener('start', this._onControlsStart);
    this.controls.dispose();

    for (const agent of this.robotAgents.values()) {
      agent.materials.dispose();
    }
    this.robotAgents.clear();

    for (const d of this._plazaDisposables) {
      d.dispose();
    }
    this.draftingOverlay?.dispose();
    this.garden.dispose();
    this.microEffects?.dispose();

    this.renderer.dispose();
    if (dom.parentNode === this.container) {
      this.container.removeChild(dom);
    }
  }
}
