import * as THREE from 'three';
import { getSharedGeometry, getToonResources } from './toonSystem';

let cachedEffectTextures = null;

function hash01(n) {
  const s = Math.sin(n * 127.1 + 311.7) * 43758.5453123;
  return s - Math.floor(s);
}

/**
 * 與 sketchFlowers 相同風格的有機鉛筆筆跡繪製函式（純白＋透明度，由材質 color 即時著色）
 */
function drawSketchPath(
  ctx,
  pts,
  { minW = 2.0, maxW = 5.4, seed = 1, alpha = 0.9, jitter = 0.9 } = {}
) {
  if (pts.length < 2) return;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  for (let i = 0; i < pts.length - 1; i++) {
    const t = i / (pts.length - 1);
    const [x0, y0] = pts[i];
    const [x1, y1] = pts[i + 1];
    const env = Math.pow(Math.sin(Math.PI * t), 0.55);
    const grain = 0.8 + 0.4 * hash01(i * 3.1 + seed * 17.3);
    const w = (minW + (maxW - minW) * env) * grain;
    const jx0 = (hash01(i * 5.7 + seed) - 0.5) * jitter;
    const jy0 = (hash01(i * 5.7 + seed + 9) - 0.5) * jitter;
    const jx1 = (hash01((i + 1) * 5.7 + seed) - 0.5) * jitter;
    const jy1 = (hash01((i + 1) * 5.7 + seed + 9) - 0.5) * jitter;

    ctx.strokeStyle = `rgba(255, 255, 255, ${(alpha * (0.55 + 0.45 * env)).toFixed(3)})`;
    ctx.lineWidth = w;
    ctx.beginPath();
    ctx.moveTo(x0 + jx0, y0 + jy0);
    ctx.lineTo(x1 + jx1, y1 + jy1);
    ctx.stroke();
  }
}

function sampleCirclePts(cx, cy, r, startA, endA, steps = 22) {
  const pts = [];
  for (let i = 0; i <= steps; i++) {
    const a = startA + ((endA - startA) * i) / steps;
    pts.push([cx + Math.cos(a) * r, cy + Math.sin(a) * r]);
  }
  return pts;
}

function makeCanvasTex(width, height, drawFn) {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  ctx.clearRect(0, 0, width, height);
  drawFn(ctx, width, height);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  return tex;
}

function getEffectTextures() {
  if (cachedEffectTextures) return cachedEffectTextures;

  // 1. 雙輪車手繪鉛筆虛線胎痕（雙道平行短筆觸）
  const wheelTrack = makeCanvasTex(128, 128, (ctx) => {
    for (const sideX of [24, 104]) {
      drawSketchPath(
        ctx,
        [
          [sideX - 2, 16],
          [sideX + 1, 52],
          [sideX - 1, 96],
          [sideX + 1, 114],
        ],
        { minW: 4.5, maxW: 8.5, seed: sideX, alpha: 0.72, jitter: 1.4 }
      );
      // 橫向極淡輪紋刻痕
      for (const ty of [30, 58, 86]) {
        drawSketchPath(
          ctx,
          [
            [sideX - 10, ty - 2],
            [sideX, ty],
            [sideX + 10, ty + 2],
          ],
          { minW: 2.2, maxW: 3.6, seed: sideX + ty, alpha: 0.55, jitter: 0.9 }
        );
      }
    }
  });

  // 1b. 監聽機（長耳兔）單腳手繪鉛筆小腳印（左右交替踏出）
  const rabbitPrint = makeCanvasTex(128, 128, (ctx) => {
    // 扁平圓角小腳掌輪廓（上方寬、腳跟略窄）
    drawSketchPath(
      ctx,
      [
        [44, 28],
        [84, 28],
        [90, 56],
        [82, 98],
        [46, 98],
        [38, 56],
        [44, 28],
      ],
      { minW: 4.0, maxW: 7.5, seed: 61, alpha: 0.85, jitter: 1.4 }
    );
    // 腳底兩道極簡機械防滑橫紋
    drawSketchPath(
      ctx,
      [
        [48, 52],
        [80, 52],
      ],
      { minW: 2.6, maxW: 4.5, seed: 65, alpha: 0.7, jitter: 1.0 }
    );
    drawSketchPath(
      ctx,
      [
        [50, 74],
        [78, 74],
      ],
      { minW: 2.6, maxW: 4.5, seed: 69, alpha: 0.7, jitter: 1.0 }
    );
  });

  // 1c. 採集兵（四足罐頭）對角雙細足手繪鉛筆落點痕跡
  const canisterPrint = makeCanvasTex(128, 128, (ctx) => {
    for (const [px, py, s] of [
      [34, 34, 71],
      [94, 94, 79],
    ]) {
      // 尖足點地小實心圓點＋微細放射短筆觸
      drawSketchPath(ctx, sampleCirclePts(px, py, 9.5, 0, Math.PI * 2.1, 14), {
        minW: 4.2,
        maxW: 8.2,
        seed: s,
        alpha: 0.9,
        jitter: 1.1,
      });
      drawSketchPath(
        ctx,
        [
          [px - 14, py - 2],
          [px + 14, py + 2],
        ],
        { minW: 2.0, maxW: 3.6, seed: s + 3, alpha: 0.62, jitter: 0.9 }
      );
      drawSketchPath(
        ctx,
        [
          [px - 2, py - 14],
          [px + 2, py + 14],
        ],
        { minW: 2.0, maxW: 3.6, seed: s + 5, alpha: 0.62, jitter: 0.9 }
      );
    }
  });

  // 2. 四足罐頭／長耳兔腳邊手繪小塵圈（兩三筆輕盈鉛筆弧圈）
  const footDust = makeCanvasTex(128, 128, (ctx) => {
    drawSketchPath(ctx, sampleCirclePts(54, 68, 22, 0.3, Math.PI * 1.85, 20), {
      minW: 2.4,
      maxW: 5.5,
      seed: 11,
      alpha: 0.85,
      jitter: 1.5,
    });
    drawSketchPath(ctx, sampleCirclePts(82, 54, 14, -0.5, Math.PI * 1.4, 16), {
      minW: 2.0,
      maxW: 4.5,
      seed: 23,
      alpha: 0.75,
      jitter: 1.3,
    });
    drawSketchPath(ctx, sampleCirclePts(42, 46, 9, 0.2, Math.PI * 1.6, 12), {
      minW: 1.8,
      maxW: 3.6,
      seed: 37,
      alpha: 0.65,
      jitter: 1.1,
    });
  });

  // 3. 飛魚潛艇尾流細小鉛筆氣泡
  const tailBubble = makeCanvasTex(128, 128, (ctx) => {
    drawSketchPath(ctx, sampleCirclePts(64, 64, 38, 0.1, Math.PI * 2.04, 28), {
      minW: 2.6,
      maxW: 6.2,
      seed: 41,
      alpha: 0.92,
      jitter: 1.4,
    });
    // 左上角手繪反光彎月弧
    drawSketchPath(ctx, sampleCirclePts(64, 64, 24, -Math.PI * 0.82, -Math.PI * 0.38, 10), {
      minW: 2.4,
      maxW: 4.8,
      seed: 49,
      alpha: 0.85,
      jitter: 0.8,
    });
  });

  // 4. 機器人相遇打招呼手繪鉛筆小符號（♪、!、···、✦）
  const greetNote = makeCanvasTex(192, 192, (ctx) => {
    // 音符頭（實心帶鉛筆感）
    drawSketchPath(ctx, sampleCirclePts(76, 134, 18, 0, Math.PI * 2.1, 20), {
      minW: 4.5,
      maxW: 9.0,
      seed: 101,
      alpha: 0.95,
      jitter: 1.4,
    });
    // 音符桿
    drawSketchPath(
      ctx,
      [
        [94, 132],
        [95, 92],
        [97, 50],
      ],
      { minW: 4.5, maxW: 8.2, seed: 103, alpha: 0.95, jitter: 1.3 }
    );
    // 音符飄逸旗尾
    drawSketchPath(
      ctx,
      [
        [97, 50],
        [124, 58],
        [140, 78],
        [130, 102],
      ],
      { minW: 4.0, maxW: 7.8, seed: 107, alpha: 0.92, jitter: 1.4 }
    );
    // 旁側兩道小律動短筆觸
    drawSketchPath(
      ctx,
      [
        [44, 64],
        [56, 72],
      ],
      { minW: 2.6, maxW: 4.6, seed: 109, alpha: 0.72, jitter: 1.0 }
    );
    drawSketchPath(
      ctx,
      [
        [142, 42],
        [152, 34],
      ],
      { minW: 2.6, maxW: 4.6, seed: 113, alpha: 0.72, jitter: 1.0 }
    );
  });

  const greetExclaim = makeCanvasTex(192, 192, (ctx) => {
    // 驚嘆號上筆畫（上粗下細）
    drawSketchPath(
      ctx,
      [
        [94, 38],
        [96, 74],
        [95, 114],
      ],
      { minW: 6.5, maxW: 12.5, seed: 201, alpha: 0.96, jitter: 1.5 }
    );
    // 下方圓點
    drawSketchPath(ctx, sampleCirclePts(96, 144, 9, 0, Math.PI * 2.1, 14), {
      minW: 5.0,
      maxW: 9.0,
      seed: 203,
      alpha: 0.96,
      jitter: 1.1,
    });
    // 兩側可愛小閃線
    drawSketchPath(
      ctx,
      [
        [56, 56],
        [68, 66],
      ],
      { minW: 3.0, maxW: 5.2, seed: 207, alpha: 0.78, jitter: 1.1 }
    );
    drawSketchPath(
      ctx,
      [
        [136, 54],
        [124, 66],
      ],
      { minW: 3.0, maxW: 5.2, seed: 209, alpha: 0.78, jitter: 1.1 }
    );
  });

  const greetDots = makeCanvasTex(192, 192, (ctx) => {
    // 輕盈手繪雲朵／對話小圈
    const oval = [];
    for (let i = 0; i <= 32; i++) {
      const a = (i / 32) * Math.PI * 2;
      oval.push([96 + Math.cos(a) * 62, 92 + Math.sin(a) * 42]);
    }
    drawSketchPath(ctx, oval, { minW: 3.0, maxW: 6.2, seed: 301, alpha: 0.85, jitter: 1.6 });
    // 下方小對話尖角
    drawSketchPath(
      ctx,
      [
        [82, 134],
        [72, 154],
        [96, 136],
      ],
      { minW: 3.0, maxW: 5.6, seed: 305, alpha: 0.85, jitter: 1.2 }
    );
    // 中央三顆鉛筆圓點
    for (const dx of [66, 96, 126]) {
      drawSketchPath(ctx, sampleCirclePts(dx, 92, 7.5, 0, Math.PI * 2.1, 12), {
        minW: 4.5,
        maxW: 8.5,
        seed: 310 + dx,
        alpha: 0.95,
        jitter: 1.0,
      });
    }
  });

  const greetSpark = makeCanvasTex(192, 192, (ctx) => {
    // 手繪四芒星 ✦
    drawSketchPath(
      ctx,
      [
        [96, 34],
        [104, 84],
        [154, 96],
        [104, 108],
        [96, 158],
        [88, 108],
        [38, 96],
        [88, 84],
        [96, 34],
      ],
      { minW: 3.4, maxW: 7.4, seed: 401, alpha: 0.95, jitter: 1.5 }
    );
    // 角落附帶一顆迷你小星點
    drawSketchPath(
      ctx,
      [
        [140, 44],
        [140, 62],
      ],
      { minW: 2.6, maxW: 4.8, seed: 407, alpha: 0.8, jitter: 0.9 }
    );
    drawSketchPath(
      ctx,
      [
        [131, 53],
        [149, 53],
      ],
      { minW: 2.6, maxW: 4.8, seed: 409, alpha: 0.8, jitter: 0.9 }
    );
  });

  cachedEffectTextures = {
    wheelTrack,
    rabbitPrint,
    canisterPrint,
    footDust,
    tailBubble,
    greetGlyphs: [greetNote, greetExclaim, greetDots, greetSpark],
  };
  return cachedEffectTextures;
}

/**
 * 極淡的建築製圖／手帳刻度層（鋪於灰階廣場邊緣，不搶戲卻充滿精細質感）
 */
export function createDraftingFloorOverlay(plazaHalfSize) {
  const tex = makeCanvasTex(1024, 1024, (ctx, w, h) => {
    const pad = 34;
    const inner = w - pad * 2;
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.85)';
    ctx.fillStyle = 'rgba(255, 255, 255, 0.92)';
    ctx.lineCap = 'square';

    // 極細外框線
    ctx.lineWidth = 1.6;
    ctx.strokeRect(pad, pad, inner, inner);

    // 四角 L 形定位裁切線＋細十字準星
    const cornerLen = 28;
    const corners = [
      [pad, pad, 1, 1],
      [w - pad, pad, -1, 1],
      [pad, h - pad, 1, -1],
      [w - pad, h - pad, -1, -1],
    ];
    ctx.lineWidth = 2.6;
    for (const [cx, cy, sx, sy] of corners) {
      ctx.beginPath();
      ctx.moveTo(cx, cy + sy * cornerLen);
      ctx.lineTo(cx, cy);
      ctx.lineTo(cx + sx * cornerLen, cy);
      ctx.stroke();

      // 內縮十字對位標記
      const crossX = cx + sx * 42;
      const crossY = cy + sy * 42;
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(crossX - 9, crossY);
      ctx.lineTo(crossX + 9, crossY);
      ctx.moveTo(crossX, crossY - 9);
      ctx.lineTo(crossX, crossY + 9);
      ctx.stroke();
      ctx.lineWidth = 2.6;
    }

    // 四邊精細尺規刻度（每格對應展場約 0.5m）
    const ticks = 48;
    for (let i = 1; i < ticks; i++) {
      const ratio = i / ticks;
      const isMajor = i % 6 === 0;
      const tickLen = isMajor ? 14 : i % 2 === 0 ? 8 : 4.5;
      ctx.lineWidth = isMajor ? 1.8 : 1.1;
      const pos = pad + ratio * inner;

      ctx.beginPath();
      // 上邊與下邊
      ctx.moveTo(pos, pad);
      ctx.lineTo(pos, pad + tickLen);
      ctx.moveTo(pos, h - pad);
      ctx.lineTo(pos, h - pad - tickLen);
      // 左邊與右邊
      ctx.moveTo(pad, pos);
      ctx.lineTo(pad + tickLen, pos);
      ctx.moveTo(w - pad, pos);
      ctx.lineTo(w - pad - tickLen, pos);
      ctx.stroke();
    }

    // 中心點極淡十字對位標（呼應展場原點）
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(w / 2 - 14, h / 2);
    ctx.lineTo(w / 2 + 14, h / 2);
    ctx.moveTo(w / 2, h / 2 - 14);
    ctx.lineTo(w / 2, h / 2 + 14);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(w / 2, h / 2, 6, 0, Math.PI * 2);
    ctx.stroke();

    // 低調等寬製圖角落編號（SEC-01 ~ SEC-04）與標題刻字
    ctx.font = '700 17px "Space Grotesk", monospace';
    ctx.textBaseline = 'middle';
    ctx.textAlign = 'left';
    ctx.fillText('SEC-01', pad + 60, pad + 42);
    ctx.fillText('SEC-03', pad + 60, h - pad - 42);

    ctx.textAlign = 'right';
    ctx.fillText('SEC-02', w - pad - 60, pad + 42);
    ctx.fillText('SEC-04', w - pad - 60, h - pad - 42);

    // 底部中央與右側微字標註
    ctx.font = '600 14px "Space Grotesk", monospace';
    ctx.textAlign = 'center';
    ctx.fillText('PLAZA · 23×23M · SCALE 1:50', w / 2, h - pad - 24);
    ctx.fillText('A USEFUL TOOL · SHOWCASE', w / 2, pad + 24);

    // 東北角細小指北箭頭 N ↑
    const nx = w - pad - 74;
    const ny = pad + 82;
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(nx, ny + 14);
    ctx.lineTo(nx, ny - 14);
    ctx.moveTo(nx - 6, ny - 6);
    ctx.lineTo(nx, ny - 14);
    ctx.lineTo(nx + 6, ny - 6);
    ctx.stroke();
    ctx.font = '700 13px "Space Grotesk", monospace';
    ctx.fillText('N', nx, ny + 26);
  });

  const geo = new THREE.PlaneGeometry(plazaHalfSize * 2, plazaHalfSize * 2);
  const mat = new THREE.MeshBasicMaterial({
    map: tex,
    color: new THREE.Color('#4B4B52'),
    transparent: true,
    opacity: 0.24,
    depthWrite: false,
  });
  mat.userData.outlineParameters = { visible: false };

  const mesh = new THREE.Mesh(geo, mat);
  mesh.rotation.x = -Math.PI / 2;
  mesh.position.y = 0.003;

  const dayColor = new THREE.Color('#4B4B52');
  const nightColor = new THREE.Color('#C8CCD4');

  return {
    mesh,
    setNightFactor(t) {
      mat.color.copy(dayColor).lerp(nightColor, t);
      mat.opacity = THREE.MathUtils.lerp(0.24, 0.26, t);
    },
    dispose() {
      geo.dispose();
      mat.dispose();
      tex.dispose();
    },
  };
}

/**
 * 廣場微互動手繪特效系統（零每幀配置物件池）：
 * - 雙輪車手繪鉛筆輪痕
 * - 四足罐頭／長耳兔腳邊鉛筆小塵圈
 * - 飛魚潛艇尾流鉛筆小氣泡（夜間帶微弱月光感）
 * - 機器人相遇打招呼手繪符號（♪、!、···、✦）
 */
export function createPlazaMicroEffects() {
  const textures = getEffectTextures();
  const { nightGlowTex } = getToonResources();
  const group = new THREE.Group();
  const disposables = [];

  const unitPlane = getSharedGeometry('fx:unitPlane', () => new THREE.PlaneGeometry(1, 1));
  const dayInk = new THREE.Color('#27272B');
  const nightInk = new THREE.Color('#E2E6EE');
  const nightBubbleInk = new THREE.Color('#DCEAF4');
  const currentInk = dayInk.clone();
  const currentBubbleInk = dayInk.clone();
  let currentNightFactor = 0;

  // 1. 地面行走痕跡物件池（共用 72 組：雙輪車輪痕／監聽機雙足腳印／採集兵四足點痕）
  const trackPool = [];
  for (let i = 0; i < 72; i++) {
    const mat = new THREE.MeshBasicMaterial({
      map: textures.wheelTrack,
      color: currentInk.clone(),
      transparent: true,
      opacity: 0,
      depthWrite: false,
    });
    mat.userData.outlineParameters = { visible: false };
    disposables.push(mat);

    const mesh = new THREE.Mesh(unitPlane, mat);
    mesh.rotation.x = -Math.PI / 2;
    mesh.visible = false;
    group.add(mesh);

    trackPool.push({
      mesh,
      mat,
      active: false,
      age: 0,
      lifetime: 3.2,
      baseAlphaDay: 0.28,
      baseAlphaNight: 0.24,
    });
  }

  // 2. 腳邊鉛筆小塵圈池（28 組）
  const dustPool = [];
  for (let i = 0; i < 28; i++) {
    const mat = new THREE.MeshBasicMaterial({
      map: textures.footDust,
      color: currentInk.clone(),
      transparent: true,
      opacity: 0,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    mat.userData.outlineParameters = { visible: false };
    disposables.push(mat);

    const mesh = new THREE.Mesh(unitPlane, mat);
    mesh.visible = false;
    group.add(mesh);

    dustPool.push({
      mesh,
      mat,
      active: false,
      age: 0,
      lifetime: 0.85,
      x: 0,
      y: 0.08,
      z: 0,
      vx: 0,
      vz: 0,
      baseSize: 0.24,
    });
  }

  // 3. 飛魚潛艇尾流鉛筆氣泡池（22 組，附夜間月光柔暈）
  const bubblePool = [];
  for (let i = 0; i < 22; i++) {
    const mat = new THREE.MeshBasicMaterial({
      map: textures.tailBubble,
      color: currentBubbleInk.clone(),
      transparent: true,
      opacity: 0,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    mat.userData.outlineParameters = { visible: false };
    disposables.push(mat);

    const haloMat = new THREE.MeshBasicMaterial({
      map: nightGlowTex,
      color: new THREE.Color('#B9DCFF'),
      transparent: true,
      opacity: 0,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
    });
    haloMat.userData.outlineParameters = { visible: false };
    disposables.push(haloMat);

    const holder = new THREE.Group();
    const mesh = new THREE.Mesh(unitPlane, mat);
    const halo = new THREE.Mesh(unitPlane, haloMat);
    halo.scale.setScalar(1.9);
    halo.position.z = -0.01;
    holder.add(halo, mesh);
    holder.visible = false;
    group.add(holder);

    bubblePool.push({
      holder,
      mat,
      haloMat,
      active: false,
      age: 0,
      lifetime: 1.75,
      x: 0,
      y: 0.7,
      z: 0,
      riseSpeed: 0.42,
      wobblePhase: 0,
      size: 0.14,
    });
  }

  // 4. 機器人相遇打招呼手繪符號池（12 組）
  const greetPool = [];
  for (let i = 0; i < 12; i++) {
    const mat = new THREE.MeshBasicMaterial({
      map: textures.greetGlyphs[i % textures.greetGlyphs.length],
      color: currentInk.clone(),
      transparent: true,
      opacity: 0,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    mat.userData.outlineParameters = { visible: false };
    disposables.push(mat);

    const mesh = new THREE.Mesh(unitPlane, mat);
    mesh.visible = false;
    group.add(mesh);

    greetPool.push({
      mesh,
      mat,
      active: false,
      agent: null,
      age: 0,
      delay: 0,
      lifetime: 1.85,
      bobPhase: 0,
    });
  }

  function allocGroundMarkSlot() {
    for (let i = 0; i < trackPool.length; i++) {
      if (!trackPool[i].active) return trackPool[i];
    }
    // 若池滿則覆用最舊一筆
    return trackPool.reduce((oldest, item) => (item.age > oldest.age ? item : oldest), trackPool[0]);
  }

  function spawnWheelTrack(x, z, yaw) {
    const slot = allocGroundMarkSlot();
    slot.active = true;
    slot.age = 0;
    slot.lifetime = 3.2;
    slot.baseAlphaDay = 0.28;
    slot.baseAlphaNight = 0.24;
    slot.mat.map = textures.wheelTrack;
    slot.mat.color.copy(currentInk);
    slot.mat.opacity = slot.baseAlphaDay;
    slot.mesh.position.set(x, 0.006, z);
    slot.mesh.rotation.set(-Math.PI / 2, 0, yaw);
    slot.mesh.scale.set(1.22, 0.48, 1);
    slot.mesh.visible = true;
  }

  function spawnRabbitFootprint(x, z, yaw, side = 1) {
    const slot = allocGroundMarkSlot();
    // 依行進方向往左／右側微偏，呈現雙腳交替前進的可愛小腳印
    const lateral = side * 0.16;
    const ox = Math.cos(yaw) * lateral;
    const oz = -Math.sin(yaw) * lateral;
    slot.active = true;
    slot.age = 0;
    slot.lifetime = 3.4;
    slot.baseAlphaDay = 0.34;
    slot.baseAlphaNight = 0.3;
    slot.mat.map = textures.rabbitPrint;
    slot.mat.color.copy(currentInk);
    slot.mat.opacity = slot.baseAlphaDay;
    slot.mesh.position.set(x + ox, 0.006, z + oz);
    slot.mesh.rotation.set(-Math.PI / 2, 0, yaw);
    slot.mesh.scale.set(0.24, 0.32, 1);
    slot.mesh.visible = true;
  }

  function spawnCanisterFootprint(x, z, yaw, pairSign = 1) {
    const slot = allocGroundMarkSlot();
    slot.active = true;
    slot.age = 0;
    slot.lifetime = 3.4;
    slot.baseAlphaDay = 0.36;
    slot.baseAlphaNight = 0.32;
    slot.mat.map = textures.canisterPrint;
    slot.mat.color.copy(currentInk);
    slot.mat.opacity = slot.baseAlphaDay;
    slot.mesh.position.set(x, 0.006, z);
    // 交替旋轉 90°，對應四隻細腳的對角雙足步態落點
    slot.mesh.rotation.set(-Math.PI / 2, 0, yaw + (pairSign > 0 ? 0 : Math.PI / 2));
    slot.mesh.scale.set(0.92, 0.92, 1);
    slot.mesh.visible = true;
  }

  function spawnFootDust(x, z) {
    let slot = null;
    for (let i = 0; i < dustPool.length; i++) {
      if (!dustPool[i].active) {
        slot = dustPool[i];
        break;
      }
    }
    if (!slot) return;
    slot.active = true;
    slot.age = 0;
    slot.lifetime = 0.72 + Math.random() * 0.28;
    slot.x = x + (Math.random() - 0.5) * 0.24;
    slot.y = 0.1;
    slot.z = z + (Math.random() - 0.5) * 0.24;
    slot.vx = (Math.random() - 0.5) * 0.25;
    slot.vz = (Math.random() - 0.5) * 0.25;
    slot.baseSize = 0.22 + Math.random() * 0.12;
    slot.mat.color.copy(currentInk);
    slot.mesh.visible = true;
  }

  function spawnTailBubble(x, y, z) {
    let slot = null;
    for (let i = 0; i < bubblePool.length; i++) {
      if (!bubblePool[i].active) {
        slot = bubblePool[i];
        break;
      }
    }
    if (!slot) return;
    slot.active = true;
    slot.age = 0;
    slot.lifetime = 1.45 + Math.random() * 0.75;
    slot.x = x + (Math.random() - 0.5) * 0.14;
    slot.y = y + (Math.random() - 0.5) * 0.08;
    slot.z = z + (Math.random() - 0.5) * 0.14;
    slot.riseSpeed = 0.36 + Math.random() * 0.22;
    slot.wobblePhase = Math.random() * Math.PI * 2;
    slot.size = 0.1 + Math.random() * 0.1;
    slot.mat.color.copy(currentBubbleInk);
    slot.holder.visible = true;
  }

  function spawnGreetingGlyph(agent, glyphIndex, delay = 0) {
    let slot = null;
    for (let i = 0; i < greetPool.length; i++) {
      if (!greetPool[i].active) {
        slot = greetPool[i];
        break;
      }
    }
    if (!slot) return;
    slot.active = true;
    slot.agent = agent;
    slot.age = 0;
    slot.delay = delay;
    slot.lifetime = 1.85;
    slot.bobPhase = Math.random() * Math.PI * 2;
    slot.mat.map = textures.greetGlyphs[glyphIndex % textures.greetGlyphs.length];
    slot.mat.color.copy(currentInk);
    slot.mat.opacity = 0;
    slot.mesh.visible = false;
  }

  function setNightFactor(t) {
    currentNightFactor = t;
    currentInk.copy(dayInk).lerp(nightInk, t);
    currentBubbleInk.copy(dayInk).lerp(nightBubbleInk, t);

    for (let i = 0; i < trackPool.length; i++) {
      trackPool[i].mat.color.copy(currentInk);
    }
    for (let i = 0; i < dustPool.length; i++) {
      dustPool[i].mat.color.copy(currentInk);
    }
    for (let i = 0; i < bubblePool.length; i++) {
      bubblePool[i].mat.color.copy(currentBubbleInk);
    }
    for (let i = 0; i < greetPool.length; i++) {
      greetPool[i].mat.color.copy(currentInk);
    }
  }

  function update(dt, elapsed, camera) {
    // 1. 地面輪痕／腳印緩慢淡出
    for (let i = 0; i < trackPool.length; i++) {
      const tr = trackPool[i];
      if (!tr.active) continue;
      tr.age += dt;
      if (tr.age >= tr.lifetime) {
        tr.active = false;
        tr.mesh.visible = false;
        continue;
      }
      const p = tr.age / tr.lifetime;
      const baseAlpha = THREE.MathUtils.lerp(tr.baseAlphaDay, tr.baseAlphaNight, currentNightFactor);
      tr.mat.opacity = baseAlpha * (1 - p * p);
    }

    // 2. 腳邊鉛筆小塵圈微漲淡出
    for (let i = 0; i < dustPool.length; i++) {
      const d = dustPool[i];
      if (!d.active) continue;
      d.age += dt;
      if (d.age >= d.lifetime) {
        d.active = false;
        d.mesh.visible = false;
        continue;
      }
      const p = d.age / d.lifetime;
      const s = d.baseSize * (0.55 + p * 0.95);
      d.mesh.position.set(d.x + d.vx * d.age, d.y + p * 0.16, d.z + d.vz * d.age);
      d.mesh.quaternion.copy(camera.quaternion);
      d.mesh.scale.set(s, s, 1);
      const fade = p < 0.2 ? p / 0.2 : 1 - (p - 0.2) / 0.8;
      d.mat.opacity = 0.44 * fade;
    }

    // 3. 飛魚潛艇尾流鉛筆小氣泡
    for (let i = 0; i < bubblePool.length; i++) {
      const b = bubblePool[i];
      if (!b.active) continue;
      b.age += dt;
      if (b.age >= b.lifetime) {
        b.active = false;
        b.holder.visible = false;
        continue;
      }
      const p = b.age / b.lifetime;
      const wx = Math.sin(b.age * 3.4 + b.wobblePhase) * 0.08;
      const wz = Math.cos(b.age * 2.8 + b.wobblePhase) * 0.08;
      b.holder.position.set(b.x + wx, b.y + b.age * b.riseSpeed, b.z + wz);
      b.holder.quaternion.copy(camera.quaternion);

      const env = p < 0.16 ? 0.35 + (p / 0.16) * 0.65 : p > 0.82 ? 1 + ((p - 0.82) / 0.18) * 0.15 : 1;
      const fade = p < 0.16 ? p / 0.16 : p > 0.78 ? 1 - (p - 0.78) / 0.22 : 1;
      const s = b.size * env;
      b.holder.scale.set(s, s, 1);
      b.mat.opacity = 0.78 * fade;
      b.haloMat.opacity = currentNightFactor * 0.36 * fade;
    }

    // 4. 機器人相遇打招呼手繪符號
    for (let i = 0; i < greetPool.length; i++) {
      const g = greetPool[i];
      if (!g.active) continue;
      if (!g.agent || g.agent.state === 'focused') {
        g.active = false;
        g.agent = null;
        g.mesh.visible = false;
        continue;
      }
      if (g.delay > 0) {
        g.delay -= dt;
        continue;
      }
      g.age += dt;
      if (g.age >= g.lifetime) {
        g.active = false;
        g.agent = null;
        g.mesh.visible = false;
        continue;
      }
      g.mesh.visible = true;
      const p = g.age / g.lifetime;
      const pos = g.agent.root.position;
      const headY = pos.y + g.agent.height * g.agent.currentScale + 0.34;
      const bob = Math.sin(elapsed * 5.2 + g.bobPhase) * 0.05;
      const rise = p > 0.72 ? ((p - 0.72) / 0.28) * 0.24 : 0;

      g.mesh.position.set(pos.x, headY + bob + rise, pos.z);
      g.mesh.quaternion.copy(camera.quaternion);

      // 彈出小節奏：前 18% 彈性放大，末段 28% 輕輕淡出
      let scale = 0.44;
      let alpha = 0.92;
      if (p < 0.18) {
        const t = p / 0.18;
        scale = 0.44 * (0.25 + 0.88 * Math.sin(t * Math.PI * 0.62));
        alpha = 0.92 * t;
      } else if (p > 0.72) {
        const t = (p - 0.72) / 0.28;
        scale = 0.44 * (1 + t * 0.1);
        alpha = 0.92 * (1 - t);
      }
      g.mesh.scale.set(scale, scale, 1);
      g.mat.opacity = alpha;
    }
  }

  function dispose() {
    for (let i = 0; i < disposables.length; i++) {
      disposables[i].dispose();
    }
  }

  return {
    group,
    spawnWheelTrack,
    spawnRabbitFootprint,
    spawnCanisterFootprint,
    spawnFootDust,
    spawnTailBubble,
    spawnGreetingGlyph,
    setNightFactor,
    update,
    dispose,
  };
}
