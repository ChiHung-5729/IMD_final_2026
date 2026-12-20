import * as THREE from 'three';
import { getSharedGeometry, getToonResources } from './toonSystem';

let cachedFlowerMaterials = null;
let cachedBubbleTextures = null;

function createHandDrawnFlowerTexture(drawFn) {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 640;
  const ctx = canvas.getContext('2d');
  ctx.clearRect(0, 0, canvas.width, canvas.height);

  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  drawFn(ctx, canvas.width, canvas.height);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  return tex;
}

function pencilHash(n) {
  const s = Math.sin(n * 127.1 + 311.7) * 43758.5453123;
  return s - Math.floor(s);
}

function sampleQuad(x0, y0, cx, cy, x1, y1, steps = 28) {
  const pts = [];
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const mt = 1 - t;
    pts.push([
      mt * mt * x0 + 2 * mt * t * cx + t * t * x1,
      mt * mt * y0 + 2 * mt * t * cy + t * t * y1,
    ]);
  }
  return pts;
}

function sampleCubic(x0, y0, c1x, c1y, c2x, c2y, x1, y1, steps = 34) {
  const pts = [];
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const mt = 1 - t;
    pts.push([
      mt ** 3 * x0 + 3 * mt * mt * t * c1x + 3 * mt * t * t * c2x + t ** 3 * x1,
      mt ** 3 * y0 + 3 * mt * mt * t * c1y + 3 * mt * t * t * c2y + t ** 3 * y1,
    ]);
  }
  return pts;
}

function sampleArc(cx, cy, r, startA, endA, steps = 28) {
  const pts = [];
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const a = startA + (endA - startA) * t;
    pts.push([cx + Math.cos(a) * r, cy + Math.sin(a) * r]);
  }
  return pts;
}

function drawPencilStroke(
  ctx,
  pts,
  {
    minW = 1.1,
    maxW = 7.4,
    seed = 1,
    alpha = 0.9,
    jitter = 0.75,
    doublePass = true,
    taperStart = true,
    taperEnd = true,
  } = {}
) {
  if (pts.length < 2) return;

  for (let i = 0; i < pts.length - 1; i++) {
    const t = i / (pts.length - 1);
    const [x0, y0] = pts[i];
    const [x1, y1] = pts[i + 1];

    let envelope = 1.0;
    if (taperStart && taperEnd) {
      envelope = Math.pow(Math.sin(Math.PI * t), 0.65);
    } else if (taperStart) {
      envelope = Math.pow(Math.min(1, t * 2.2), 0.7);
    } else if (taperEnd) {
      envelope = Math.pow(Math.min(1, (1 - t) * 2.2), 0.7);
    }

    const wave = 0.58 + 0.42 * Math.sin(t * 9.5 + seed * 3.7);
    const grain = 0.82 + 0.36 * pencilHash(i * 1.7 + seed * 19.3);
    const pressure = Math.max(0, Math.min(1, envelope * wave));
    const width = (minW + (maxW - minW) * pressure) * grain;

    const jx0 = (pencilHash(i * 3.1 + seed) - 0.5) * jitter;
    const jy0 = (pencilHash(i * 3.1 + seed + 7) - 0.5) * jitter;
    const jx1 = (pencilHash((i + 1) * 3.1 + seed) - 0.5) * jitter;
    const jy1 = (pencilHash((i + 1) * 3.1 + seed + 7) - 0.5) * jitter;

    const segAlpha = alpha * (0.48 + 0.52 * pressure);
    // 以純白＋透明度繪製筆跡，交由材質 color 即時著色（白天深墨黑／夜間月光銀白，零重複貼圖開銷）
    ctx.strokeStyle = `rgba(255, 255, 255, ${segAlpha.toFixed(3)})`;
    ctx.lineWidth = width;
    ctx.beginPath();
    ctx.moveTo(x0 + jx0, y0 + jy0);
    ctx.lineTo(x1 + jx1, y1 + jy1);
    ctx.stroke();

    if (width > 2.2) {
      const speckCount = width > 4.6 ? 3 : 1;
      for (let g = 0; g < speckCount; g++) {
        const rx = (pencilHash(i * 11 + g * 5 + seed) - 0.5) * width * 1.35;
        const ry = (pencilHash(i * 13 + g * 9 + seed) - 0.5) * width * 1.35;
        const r = 0.7 + pencilHash(i * 7 + g + seed) * 1.1;
        const ga = segAlpha * (0.28 + 0.32 * pencilHash(i * 17 + g));
        ctx.fillStyle = `rgba(255, 255, 255, ${ga.toFixed(3)})`;
        ctx.beginPath();
        ctx.arc(x0 + rx, y0 + ry, r, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }

  if (doublePass) {
    const offX = (pencilHash(seed * 5.3) - 0.5) * 3.2;
    const offY = (pencilHash(seed * 5.3 + 11) - 0.5) * 3.2;
    for (let i = 0; i < pts.length - 1; i++) {
      const t = i / (pts.length - 1);
      if (pencilHash(i * 2.3 + seed * 13) < 0.16) continue;
      const [x0, y0] = pts[i];
      const [x1, y1] = pts[i + 1];
      const w = 0.8 + 1.5 * Math.sin(Math.PI * t);
      const a = alpha * 0.34 * (0.5 + 0.5 * pencilHash(i + seed));
      ctx.strokeStyle = `rgba(255, 255, 255, ${a.toFixed(3)})`;
      ctx.lineWidth = w;
      ctx.beginPath();
      ctx.moveTo(x0 + offX, y0 + offY);
      ctx.lineTo(x1 + offX, y1 + offY);
      ctx.stroke();
    }
  }
}

function drawPencilLeaf(ctx, x, y, angle, len, width, seed = 1) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(angle);

  const topEdge = sampleQuad(0, 0, len * 0.42, -width, len, -width * 0.05, 22);
  const botEdge = sampleQuad(len, -width * 0.05, len * 0.48, width * 0.96, 0, 0, 22);
  drawPencilStroke(ctx, topEdge, { minW: 1.0, maxW: 4.8, seed, doublePass: true });
  drawPencilStroke(ctx, botEdge, { minW: 1.3, maxW: 7.2, seed: seed + 3, doublePass: true });

  const vein = sampleQuad(len * 0.06, 0, len * 0.46, -width * 0.08, len * 0.86, -width * 0.03, 16);
  drawPencilStroke(ctx, vein, { minW: 0.9, maxW: 3.0, seed: seed + 7, doublePass: false });
  drawPencilStroke(ctx, [[len * 0.34, -width * 0.04], [len * 0.54, -width * 0.44]], {
    minW: 0.8,
    maxW: 2.1,
    seed: seed + 11,
    doublePass: false,
  });
  drawPencilStroke(ctx, [[len * 0.48, -width * 0.04], [len * 0.66, width * 0.38]], {
    minW: 0.8,
    maxW: 2.1,
    seed: seed + 13,
    doublePass: false,
  });

  ctx.restore();
}

function drawPencilStem(ctx, x0, y0, cx, cy, x1, y1, seed = 1) {
  const stemPts = sampleQuad(x0, y0, cx, cy, x1, y1, 32);
  drawPencilStroke(ctx, stemPts, {
    minW: 1.8,
    maxW: 7.8,
    seed,
    taperStart: false,
    taperEnd: true,
    doublePass: true,
  });

  const g1 = sampleQuad(x0 - 26, y0 + 2, x0, y0 - 4, x0 + 28, y0 + 3, 14);
  drawPencilStroke(ctx, g1, {
    minW: 0.8,
    maxW: 3.2,
    seed: seed + 29,
    alpha: 0.68,
    doublePass: false,
  });
  const g2 = sampleQuad(x0 - 16, y0 + 7, x0 + 2, y0 + 4, x0 + 18, y0 + 8, 10);
  drawPencilStroke(ctx, g2, {
    minW: 0.6,
    maxW: 2.0,
    seed: seed + 37,
    alpha: 0.45,
    doublePass: false,
  });
}

function getFlowerMaterials() {
  if (cachedFlowerMaterials) return cachedFlowerMaterials;

  const daisy = createHandDrawnFlowerTexture((ctx, w, h) => {
    const bx = w * 0.5;
    const by = h - 24;
    const fx = w * 0.47;
    const fy = h * 0.27;

    drawPencilStem(ctx, bx, by, w * 0.55, h * 0.62, fx, fy + 22, 1);
    drawPencilLeaf(ctx, w * 0.525, h * 0.68, -0.58, 98, 28, 2);
    drawPencilLeaf(ctx, w * 0.515, h * 0.77, -2.55, 84, 24, 5);

    ctx.save();
    ctx.translate(fx, fy);
    const petalCount = 13;
    for (let i = 0; i < petalCount; i++) {
      const a = (i / petalCount) * Math.PI * 2 + (i % 2) * 0.04;
      const plen = 84 + ((i * 19) % 18) - 8;
      const pw = 16 + (i % 3) * 2.2;
      ctx.save();
      ctx.rotate(a);

      const edgeA = sampleQuad(18, 0, plen * 0.56, -pw, plen, 0, 14);
      const edgeB = sampleQuad(plen, 0, plen * 0.56, pw, 18, 0, 14);
      drawPencilStroke(ctx, edgeA, { minW: 0.9, maxW: 3.8, seed: i * 3 + 1, doublePass: false });
      drawPencilStroke(ctx, edgeB, { minW: 1.2, maxW: 6.2, seed: i * 3 + 2, doublePass: true });

      drawPencilStroke(ctx, [[26, 0], [plen * 0.64, i % 2 ? 1.5 : -1.5]], {
        minW: 0.7,
        maxW: 1.9,
        seed: i * 5 + 9,
        alpha: 0.62,
        doublePass: false,
      });
      ctx.restore();
    }

    drawPencilStroke(ctx, sampleArc(0, 0, 23, 0, Math.PI * 2.08, 28), {
      minW: 1.5,
      maxW: 6.5,
      seed: 41,
      doublePass: true,
    });

    for (let i = 0; i < 16; i++) {
      const a = (i / 16) * Math.PI * 2 + pencilHash(i) * 0.3;
      const r = 6 + (i % 3) * 5.2;
      ctx.fillStyle = `rgba(255, 255, 255, ${(0.55 + pencilHash(i * 3) * 0.35).toFixed(2)})`;
      ctx.beginPath();
      ctx.arc(Math.cos(a) * r, Math.sin(a) * r, 1.4 + pencilHash(i * 7) * 1.8, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  });

  const rose = createHandDrawnFlowerTexture((ctx, w, h) => {
    const bx = w * 0.5;
    const by = h - 24;
    const fx = w * 0.48;
    const fy = h * 0.3;

    drawPencilStem(ctx, bx, by, w * 0.44, h * 0.65, fx, fy + 50, 11);
    drawPencilLeaf(ctx, w * 0.465, h * 0.58, -0.52, 92, 29, 12);
    drawPencilLeaf(ctx, w * 0.47, h * 0.72, -2.52, 86, 26, 15);
    drawPencilLeaf(ctx, w * 0.485, h * 0.81, -0.68, 66, 20, 18);

    ctx.save();
    ctx.translate(fx, fy);

    drawPencilStroke(ctx, sampleCubic(-58, 12, -74, -46, -24, -76, 12, -68, 28), {
      minW: 1.3,
      maxW: 6.2,
      seed: 21,
      doublePass: true,
    });
    drawPencilStroke(ctx, sampleCubic(8, -68, 64, -72, 80, -14, 58, 28, 28), {
      minW: 1.5,
      maxW: 7.8,
      seed: 22,
      doublePass: true,
    });
    drawPencilStroke(ctx, sampleCubic(58, 26, 46, 64, -40, 66, -58, 12, 28), {
      minW: 1.6,
      maxW: 7.4,
      seed: 23,
      doublePass: true,
    });

    drawPencilStroke(ctx, sampleCubic(-42, 6, -48, -32, 6, -52, 36, -24, 24), {
      minW: 1.1,
      maxW: 5.8,
      seed: 24,
      doublePass: true,
    });
    drawPencilStroke(ctx, sampleCubic(36, -24, 54, -4, 34, 38, -8, 36, 24), {
      minW: 1.4,
      maxW: 6.4,
      seed: 25,
      doublePass: true,
    });
    drawPencilStroke(ctx, sampleCubic(-26, -6, -24, -30, 18, -32, 24, -4, 22), {
      minW: 1.0,
      maxW: 5.0,
      seed: 26,
      doublePass: false,
    });
    drawPencilStroke(ctx, sampleCubic(24, -4, 26, 18, -8, 24, -18, 6, 22), {
      minW: 1.0,
      maxW: 5.2,
      seed: 27,
      doublePass: false,
    });
    drawPencilStroke(ctx, sampleCubic(-10, -4, -6, -18, 12, -12, 8, 4, 18), {
      minW: 1.0,
      maxW: 4.4,
      seed: 28,
      doublePass: false,
    });

    for (let i = -2; i <= 2; i++) {
      drawPencilStroke(ctx, [[i * 9, 44], [i * 6, 58]], {
        minW: 0.7,
        maxW: 2.2,
        seed: 31 + i,
        alpha: 0.58,
        doublePass: false,
      });
    }
    ctx.restore();
  });

  const tulip = createHandDrawnFlowerTexture((ctx, w, h) => {
    const bx = w * 0.5;
    const by = h - 24;
    const fx = w * 0.5;
    const fy = h * 0.34;

    drawPencilStem(ctx, bx, by, w * 0.54, h * 0.66, fx, fy + 48, 31);
    drawPencilLeaf(ctx, w * 0.52, h * 0.79, -1.18, 128, 26, 32);
    drawPencilLeaf(ctx, w * 0.51, h * 0.84, -2.02, 114, 24, 35);

    ctx.save();
    ctx.translate(fx, fy);

    drawPencilStroke(ctx, sampleQuad(-32, 12, -28, -64, 2, -74, 22), {
      minW: 1.0,
      maxW: 4.4,
      seed: 41,
      doublePass: false,
    });
    drawPencilStroke(ctx, sampleQuad(2, -74, 34, -62, 32, 12, 22), {
      minW: 1.0,
      maxW: 4.8,
      seed: 42,
      doublePass: false,
    });

    drawPencilStroke(ctx, sampleCubic(0, 48, -62, 36, -74, -28, -36, -58, 28), {
      minW: 1.4,
      maxW: 7.8,
      seed: 43,
      doublePass: true,
    });
    drawPencilStroke(ctx, sampleCubic(-36, -58, -12, -32, -8, 12, 0, 48, 24), {
      minW: 1.0,
      maxW: 4.6,
      seed: 44,
      doublePass: false,
    });

    drawPencilStroke(ctx, sampleCubic(0, 48, 64, 36, 72, -26, 38, -54, 28), {
      minW: 1.4,
      maxW: 7.4,
      seed: 45,
      doublePass: true,
    });
    drawPencilStroke(ctx, sampleCubic(38, -54, 10, -28, 6, 14, 0, 48, 24), {
      minW: 1.0,
      maxW: 4.8,
      seed: 46,
      doublePass: false,
    });

    for (const [x0, y0, cx, cy, x1, y1, s] of [
      [-36, -16, -24, 10, -10, 32, 47],
      [34, -12, 22, 12, 10, 32, 48],
      [-4, 18, -2, 32, 0, 44, 49],
    ]) {
      drawPencilStroke(ctx, sampleQuad(x0, y0, cx, cy, x1, y1, 14), {
        minW: 0.7,
        maxW: 2.3,
        seed: s,
        alpha: 0.62,
        doublePass: false,
      });
    }
    ctx.restore();
  });

  const gypsophila = createHandDrawnFlowerTexture((ctx, w, h) => {
    const bx = w * 0.5;
    const by = h - 24;

    drawPencilStem(ctx, bx, by, w * 0.48, h * 0.62, w * 0.46, h * 0.2, 51);

    const branches = [
      [w * 0.485, h * 0.7, w * 0.34, h * 0.54, w * 0.25, h * 0.48],
      [w * 0.48, h * 0.56, w * 0.62, h * 0.46, w * 0.72, h * 0.4],
      [w * 0.47, h * 0.44, w * 0.36, h * 0.32, w * 0.29, h * 0.27],
      [w * 0.465, h * 0.36, w * 0.58, h * 0.28, w * 0.64, h * 0.22],
      [w * 0.36, h * 0.55, w * 0.32, h * 0.42, w * 0.33, h * 0.37],
      [w * 0.6, h * 0.46, w * 0.62, h * 0.35, w * 0.67, h * 0.31],
    ];
    branches.forEach(([x0, y0, cx, cy, x1, y1], idx) => {
      drawPencilStroke(ctx, sampleQuad(x0, y0, cx, cy, x1, y1, 18), {
        minW: 0.9,
        maxW: 4.5,
        seed: 52 + idx,
        taperStart: false,
        taperEnd: true,
        doublePass: false,
      });
    });

    const blossoms = [
      [w * 0.46, h * 0.18, 16],
      [w * 0.41, h * 0.22, 13],
      [w * 0.52, h * 0.21, 13],
      [w * 0.29, h * 0.27, 15],
      [w * 0.24, h * 0.31, 11],
      [w * 0.34, h * 0.35, 13],
      [w * 0.64, h * 0.22, 15],
      [w * 0.69, h * 0.27, 12],
      [w * 0.67, h * 0.33, 14],
      [w * 0.73, h * 0.4, 15],
      [w * 0.66, h * 0.42, 11],
      [w * 0.25, h * 0.48, 15],
      [w * 0.3, h * 0.51, 12],
      [w * 0.22, h * 0.54, 11],
      [w * 0.56, h * 0.35, 12],
    ];

    blossoms.forEach(([x, y, r], bIdx) => {
      for (let i = 0; i < 5; i++) {
        const a = (i / 5) * Math.PI * 2 + bIdx * 0.4;
        const px = x + Math.cos(a) * r * 0.72;
        const py = y + Math.sin(a) * r * 0.72;
        const arcPts = sampleArc(px, py, r * 0.48, a - 1.5, a + 1.5, 8);
        drawPencilStroke(ctx, arcPts, {
          minW: 0.8,
          maxW: 3.4,
          seed: bIdx * 7 + i,
          alpha: 0.86,
          doublePass: false,
        });
      }
      ctx.fillStyle = 'rgba(255, 255, 255, 0.85)';
      ctx.beginPath();
      ctx.arc(x, y, 2.5, 0, Math.PI * 2);
      ctx.fill();
    });
  });

  const wildflower = createHandDrawnFlowerTexture((ctx, w, h) => {
    const bx = w * 0.5;
    const by = h - 24;
    const fx = w * 0.52;
    const fy = h * 0.29;

    drawPencilStem(ctx, bx, by, w * 0.46, h * 0.64, fx, fy + 26, 71);
    drawPencilLeaf(ctx, w * 0.48, h * 0.76, -1.1, 120, 24, 72);
    drawPencilLeaf(ctx, w * 0.485, h * 0.83, -2.18, 104, 22, 75);

    ctx.save();
    ctx.translate(fx, fy);
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * Math.PI * 2 - Math.PI / 2;
      ctx.save();
      ctx.rotate(a);

      const leftSide = sampleCubic(0, -14, -36, -24, -46, -74, -4, -92, 20);
      const rightSide = sampleCubic(-4, -92, 42, -82, 40, -24, 0, -14, 20);
      drawPencilStroke(ctx, leftSide, {
        minW: 1.0,
        maxW: 4.5,
        seed: 80 + i * 2,
        doublePass: false,
      });
      drawPencilStroke(ctx, rightSide, {
        minW: 1.3,
        maxW: 7.2,
        seed: 81 + i * 2,
        doublePass: true,
      });

      drawPencilStroke(ctx, [[0, -22], [2, -52]], {
        minW: 0.7,
        maxW: 2.1,
        seed: 95 + i,
        alpha: 0.6,
        doublePass: false,
      });
      drawPencilStroke(ctx, [[-8, -26], [-13, -44]], {
        minW: 0.6,
        maxW: 1.6,
        seed: 105 + i,
        alpha: 0.48,
        doublePass: false,
      });
      ctx.restore();
    }

    drawPencilStroke(ctx, sampleArc(0, 0, 17, 0, Math.PI * 2.06, 22), {
      minW: 1.3,
      maxW: 5.8,
      seed: 112,
      doublePass: true,
    });

    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2 + pencilHash(i + 5) * 0.3;
      const r = 5 + (i % 2) * 4.5;
      ctx.fillStyle = 'rgba(255, 255, 255, 0.82)';
      ctx.beginPath();
      ctx.arc(Math.cos(a) * r, Math.sin(a) * r, 1.5 + pencilHash(i) * 1.4, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  });

  const textures = { daisy, rose, tulip, gypsophila, wildflower };
  cachedFlowerMaterials = {};
  for (const [key, tex] of Object.entries(textures)) {
    const mat = new THREE.MeshBasicMaterial({
      map: tex,
      color: '#202024',
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    mat.userData.outlineParameters = { visible: false };
    cachedFlowerMaterials[key] = mat;
  }
  return cachedFlowerMaterials;
}

/**
 * 繪製 3 款與花朵同風格的「完全鏤空鉛筆素描泡泡」紋理（粗細手壓圓框＋手繪小高光弧與點）
 */
function getBubbleTextures() {
  if (cachedBubbleTextures) return cachedBubbleTextures;

  const variants = [
    { seed: 201, radius: 44, hiStart: Math.PI * 1.1, hiEnd: Math.PI * 1.48 },
    { seed: 217, radius: 42, hiStart: Math.PI * 1.05, hiEnd: Math.PI * 1.42 },
    { seed: 233, radius: 45, hiStart: Math.PI * 1.15, hiEnd: Math.PI * 1.52 },
  ];

  cachedBubbleTextures = variants.map((v) => {
    const canvas = document.createElement('canvas');
    canvas.width = 128;
    canvas.height = 128;
    const ctx = canvas.getContext('2d');
    ctx.clearRect(0, 0, 128, 128);
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    const cx = 64;
    const cy = 64;

    // 上半圓（輕提細筆）與下半圓（壓重略粗），呈現手繪鉛筆泡泡的輕盈與立體感
    const upperArc = sampleArc(cx, cy, v.radius, Math.PI * 0.96, Math.PI * 2.06, 20);
    const lowerArc = sampleArc(cx, cy, v.radius, -0.06, Math.PI * 1.04, 20);

    drawPencilStroke(ctx, upperArc, {
      minW: 1.0,
      maxW: 3.4,
      seed: v.seed,
      alpha: 0.86,
      jitter: 0.65,
      doublePass: false,
    });
    drawPencilStroke(ctx, lowerArc, {
      minW: 1.3,
      maxW: 5.4,
      seed: v.seed + 5,
      alpha: 0.92,
      jitter: 0.7,
      doublePass: true,
    });

    // 泡泡左上角內側的可愛鉛筆高光小弧線＋小圓點
    const hiArc = sampleArc(cx, cy, v.radius * 0.68, v.hiStart, v.hiEnd, 12);
    drawPencilStroke(ctx, hiArc, {
      minW: 0.9,
      maxW: 3.1,
      seed: v.seed + 11,
      alpha: 0.78,
      jitter: 0.45,
      doublePass: false,
    });

    const dotAngle = v.hiEnd + 0.24;
    const dx = cx + Math.cos(dotAngle) * v.radius * 0.68;
    const dy = cy + Math.sin(dotAngle) * v.radius * 0.68;
    ctx.fillStyle = 'rgba(255, 255, 255, 0.8)';
    ctx.beginPath();
    ctx.arc(dx, dy, 2.2, 0, Math.PI * 2);
    ctx.fill();

    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = 4;
    tex.needsUpdate = true;
    return tex;
  });

  return cachedBubbleTextures;
}

/**
 * 建置全場景鉛筆素描花叢與水底上浮鉛筆泡泡系統（物件池＋共用幾何體，零每幀配置）
 */
export function createSketchFlowerGarden() {
  const gardenGroup = new THREE.Group();
  const flowerMaterials = getFlowerMaterials();
  const bubbleTextures = getBubbleTextures();
  const animatedFlowers = [];
  const flowerObstacles = [];

  // 共用單一單位平面（寬 0.8、高 1.0，底部對齊 y = 0），透過 mesh.scale 自由縮放
  const unitCardGeo = getSharedGeometry('fl:unitCard', () => {
    const g = new THREE.PlaneGeometry(512 / 640, 1.0);
    g.translate(0, 0.5, 0);
    return g;
  });

  const unitBubbleGeo = getSharedGeometry('fl:unitBubble', () => new THREE.PlaneGeometry(1, 1));

  const FLOWER_SCALE = 1.5;

  const clusterSpecs = [
    { x: -8.6, z: -7.8, stems: [{ type: 'daisy', h: 1.15, dx: 0, dz: 0 }, { type: 'gypsophila', h: 0.92, dx: 0.42, dz: 0.24 }, { type: 'wildflower', h: 0.72, dx: -0.34, dz: 0.3 }] },
    { x: 8.4, z: -8.2, stems: [{ type: 'rose', h: 1.08, dx: 0, dz: 0 }, { type: 'tulip', h: 0.85, dx: -0.44, dz: 0.26 }] },
    { x: -8.8, z: 7.4, stems: [{ type: 'tulip', h: 1.05, dx: 0, dz: 0 }, { type: 'daisy', h: 1.2, dx: 0.38, dz: -0.28 }, { type: 'gypsophila', h: 0.78, dx: -0.32, dz: -0.2 }] },
    { x: 8.6, z: 7.9, stems: [{ type: 'wildflower', h: 1.1, dx: 0, dz: 0 }, { type: 'rose', h: 0.84, dx: -0.38, dz: -0.24 }] },
    { x: -9.5, z: -0.8, stems: [{ type: 'gypsophila', h: 1.06, dx: 0, dz: 0 }, { type: 'daisy', h: 0.88, dx: 0.34, dz: 0.35 }] },
    { x: 9.4, z: 0.9, stems: [{ type: 'daisy', h: 1.12, dx: 0, dz: 0 }, { type: 'tulip', h: 0.82, dx: -0.32, dz: -0.32 }] },
    { x: -1.4, z: -9.2, stems: [{ type: 'rose', h: 1.02, dx: 0, dz: 0 }, { type: 'wildflower', h: 0.76, dx: 0.4, dz: 0.22 }] },
    { x: 2.2, z: 9.1, stems: [{ type: 'wildflower', h: 0.96, dx: 0, dz: 0 }, { type: 'gypsophila', h: 1.1, dx: -0.36, dz: -0.2 }] },
    { x: -5.4, z: 8.8, stems: [{ type: 'daisy', h: 0.88, dx: 0, dz: 0 }, { type: 'rose', h: 0.72, dx: 0.34, dz: -0.18 }] },
    { x: 5.6, z: -8.9, stems: [{ type: 'gypsophila', h: 0.98, dx: 0, dz: 0 }, { type: 'wildflower', h: 0.75, dx: -0.3, dz: 0.24 }] },
    { x: -4.8, z: -4.2, stems: [{ type: 'wildflower', h: 0.88, dx: 0, dz: 0 }, { type: 'gypsophila', h: 0.72, dx: 0.34, dz: 0.22 }] },
    { x: 4.9, z: 4.4, stems: [{ type: 'daisy', h: 0.92, dx: 0, dz: 0 }, { type: 'tulip', h: 0.74, dx: -0.32, dz: 0.24 }] },
  ];

  clusterSpecs.forEach((cluster, cIdx) => {
    flowerObstacles.push({ x: cluster.x, z: cluster.z, radius: 0.95 });

    cluster.stems.forEach((s, sIdx) => {
      const root = new THREE.Group();
      root.position.set(cluster.x + s.dx * 1.35, 0, cluster.z + s.dz * 1.35);

      const swayPivot = new THREE.Group();
      root.add(swayPivot);

      const scaledH = s.h * FLOWER_SCALE;
      const flipSign = (cIdx + sIdx) % 2 === 1 ? -1 : 1;
      const card = new THREE.Mesh(unitCardGeo, flowerMaterials[s.type] || flowerMaterials.daisy);
      card.scale.set(scaledH * flipSign, scaledH, 1);
      swayPivot.add(card);

      gardenGroup.add(root);
      animatedFlowers.push({
        root,
        swayPivot,
        blossomY: scaledH * 0.72,
        phase: cIdx * 0.95 + sIdx * 1.45,
        speed: 1.35 + ((cIdx + sIdx) % 3) * 0.25,
        amp: 0.036 + s.h * 0.012,
      });
    });
  });

  // --- 水底上浮鉛筆泡泡物件池（固定 28 顆循環複用，夜間附帶微弱月光感） ---
  const { nightGlowTex } = getToonResources();
  const BUBBLE_POOL_SIZE = 28;
  const bubbles = [];
  const bubbleDisposables = [];
  const dayStrokeColor = new THREE.Color('#202024');
  const nightFlowerColor = new THREE.Color('#E4E4E7');
  const nightBubbleColor = new THREE.Color('#DCEAF4');
  let currentNightFactor = 0;

  for (let i = 0; i < BUBBLE_POOL_SIZE; i++) {
    const mat = new THREE.MeshBasicMaterial({
      map: bubbleTextures[i % bubbleTextures.length],
      color: dayStrokeColor.clone(),
      transparent: true,
      opacity: 0,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    mat.userData.outlineParameters = { visible: false };
    bubbleDisposables.push(mat);

    const haloMat = new THREE.MeshBasicMaterial({
      map: nightGlowTex,
      color: new THREE.Color('#C4E0FA'),
      transparent: true,
      opacity: 0,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
    });
    haloMat.userData.outlineParameters = { visible: false };
    bubbleDisposables.push(haloMat);

    const holder = new THREE.Group();
    const haloMesh = new THREE.Mesh(unitBubbleGeo, haloMat);
    haloMesh.scale.setScalar(1.95);
    haloMesh.position.z = -0.01;
    const mesh = new THREE.Mesh(unitBubbleGeo, mat);
    holder.add(haloMesh, mesh);
    holder.visible = false;
    gardenGroup.add(holder);

    bubbles.push({
      mesh: holder,
      mat,
      haloMat,
      active: false,
      age: 0,
      lifetime: 3.5,
      originX: 0,
      originY: 0,
      originZ: 0,
      riseSpeed: 0.5,
      wobbleAmp: 0.14,
      wobbleFreq: 2.2,
      wobblePhase: 0,
      squishPhase: 0,
      targetSize: 0.22,
      maxOpacity: 0.85,
    });
  }

  function spawnBubbleFromFlower(flower, initialAge = 0) {
    let slot = null;
    for (let i = 0; i < bubbles.length; i++) {
      if (!bubbles[i].active) {
        slot = bubbles[i];
        break;
      }
    }
    if (!slot) return false;

    const jitterX = (Math.random() - 0.5) * 0.28;
    const jitterZ = (Math.random() - 0.5) * 0.28;
    const size = 0.13 + Math.random() * 0.22;

    slot.active = true;
    slot.age = initialAge;
    slot.lifetime = 3.0 + Math.random() * 2.2;
    slot.originX = flower.root.position.x + jitterX;
    slot.originY = flower.blossomY + (Math.random() - 0.3) * 0.16;
    slot.originZ = flower.root.position.z + jitterZ;
    // 小泡泡浮得略慢、大泡泡浮力稍強，呈現真實水底氣泡節奏
    slot.riseSpeed = 0.36 + size * 0.95 + Math.random() * 0.16;
    slot.wobbleAmp = 0.1 + Math.random() * 0.14;
    slot.wobbleFreq = 1.8 + Math.random() * 1.4;
    slot.wobblePhase = Math.random() * Math.PI * 2;
    slot.squishPhase = Math.random() * Math.PI * 2;
    slot.targetSize = size;
    slot.maxOpacity = 0.72 + Math.random() * 0.22;
    slot.mesh.visible = true;
    return true;
  }

  // 頁面剛開啟時預先在空中散佈幾顆上浮中的泡泡，立刻展現水底夢幻氛圍
  for (let i = 0; i < 6; i++) {
    const f = animatedFlowers[(i * 4) % animatedFlowers.length];
    spawnBubbleFromFlower(f, 0.4 + Math.random() * 2.0);
  }

  let nextBurstTimer = 0.45;
  let queuedBurstFlower = null;
  let queuedBurstCount = 0;
  let queuedSubTimer = 0;

  function update(dt, elapsed, camera) {
    const cx = camera.position.x;
    const cz = camera.position.z;

    // 1. 更新鉛筆花朵立牌朝向與微風搖曳
    for (let i = 0; i < animatedFlowers.length; i++) {
      const f = animatedFlowers[i];
      f.root.rotation.y = Math.atan2(cx - f.root.position.x, cz - f.root.position.z);
      f.swayPivot.rotation.z = Math.sin(elapsed * f.speed + f.phase) * f.amp;
    }

    // 2. 不定時從花朵吐出一顆或一小串（2~3 顆）水底泡泡
    nextBurstTimer -= dt;
    if (nextBurstTimer <= 0) {
      const f = animatedFlowers[Math.floor(Math.random() * animatedFlowers.length)];
      spawnBubbleFromFlower(f, 0);
      // 45% 機率連吐 1~2 顆小氣泡形成一串上浮感
      if (Math.random() < 0.45) {
        queuedBurstFlower = f;
        queuedBurstCount = Math.random() < 0.5 ? 1 : 2;
        queuedSubTimer = 0.18 + Math.random() * 0.16;
      }
      nextBurstTimer = 0.55 + Math.random() * 0.95;
    }

    if (queuedBurstCount > 0 && queuedBurstFlower) {
      queuedSubTimer -= dt;
      if (queuedSubTimer <= 0) {
        spawnBubbleFromFlower(queuedBurstFlower, 0);
        queuedBurstCount -= 1;
        queuedSubTimer = 0.16 + Math.random() * 0.16;
      }
    }

    // 3. 更新所有活躍泡泡的水底擺盪上浮、微彈伸縮與淡入／啵破淡出
    for (let i = 0; i < bubbles.length; i++) {
      const b = bubbles[i];
      if (!b.active) continue;

      b.age += dt;
      if (b.age >= b.lifetime) {
        b.active = false;
        b.mesh.visible = false;
        continue;
      }

      const progress = b.age / b.lifetime;
      // 柔和的水平波浪搖擺（模擬水中上升氣泡軌跡）
      const wobbleX = Math.sin(b.age * b.wobbleFreq + b.wobblePhase) * b.wobbleAmp;
      const wobbleZ = Math.cos(b.age * b.wobbleFreq * 0.82 + b.wobblePhase) * (b.wobbleAmp * 0.85);
      const y = b.originY + b.age * b.riseSpeed;

      b.mesh.position.set(b.originX + wobbleX, y, b.originZ + wobbleZ);
      // 完整面向鏡頭四元數，確保 45° 俯視時手繪圓形泡泡永遠飽滿不壓扁
      b.mesh.quaternion.copy(camera.quaternion);

      // 生命週期縮放與透明度（冒出時漸大、飄浮中微幅呼吸彈性、末段微漲消散）
      let sizeEnvelope = 1.0;
      let opacity = b.maxOpacity;
      if (progress < 0.12) {
        const t = progress / 0.12;
        sizeEnvelope = 0.25 + 0.75 * t;
        opacity = b.maxOpacity * t;
      } else if (progress > 0.84) {
        const t = (progress - 0.84) / 0.16;
        sizeEnvelope = 1.0 + t * 0.18;
        opacity = b.maxOpacity * (1 - t);
      }

      const squish = Math.sin(b.age * 5.2 + b.squishPhase) * 0.075;
      const baseScale = b.targetSize * sizeEnvelope;
      b.mesh.scale.set(baseScale * (1 + squish), baseScale * (1 - squish), 1);
      b.mat.opacity = opacity;
      b.haloMat.opacity = currentNightFactor * 0.36 * opacity;
    }
  }

  function setNightFactor(t) {
    currentNightFactor = t;
    for (const mat of Object.values(flowerMaterials)) {
      mat.color.copy(dayStrokeColor).lerp(nightFlowerColor, t);
    }
    for (let i = 0; i < bubbles.length; i++) {
      bubbles[i].mat.color.copy(dayStrokeColor).lerp(nightBubbleColor, t);
    }
  }

  function setTheme(isDark) {
    setNightFactor(isDark ? 1 : 0);
  }

  function dispose() {
    for (let i = 0; i < bubbleDisposables.length; i++) {
      bubbleDisposables[i].dispose();
    }
  }

  return { group: gardenGroup, obstacles: flowerObstacles, update, setTheme, setNightFactor, dispose };
}
