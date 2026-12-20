import * as THREE from 'three';

export const INK_HEX = '#18181B';
// OutlineEffect 會經過 sRGB gamma 編碼，線性值 [0.008, 0.008, 0.01] 輸出即為純粹深墨黑（#18181B）
export const OUTLINE_COLOR = [0.008, 0.008, 0.01];

let cachedResources = null;
const geometryPool = new Map();

const halftoneUniforms = {
  uPixelRatio: { value: 1.0 },
};

/**
 * 同步目前渲染器的 DevicePixelRatio，讓網點陰影在不同解析度螢幕下維持一致視覺密度
 */
export function setHalftonePixelRatio(pixelRatio) {
  halftoneUniforms.uPixelRatio.value = Math.max(1.0, pixelRatio || 1.0);
}

/**
 * 共用幾何體快取池（所有同款機器人共用 GPU BufferGeometry，大幅降低記憶體與建置開銷）
 */
export function getSharedGeometry(key, factory) {
  let geo = geometryPool.get(key);
  if (!geo) {
    geo = factory();
    geometryPool.set(key, geo);
  }
  return geo;
}

function createTwoStepToonGradientMap() {
  const data = new Uint8Array([
    18, 18, 18, 255,
    18, 18, 18, 255,
    255, 255, 255, 255,
    255, 255, 255, 255,
  ]);
  const texture = new THREE.DataTexture(data, 4, 1, THREE.RGBAFormat);
  texture.minFilter = THREE.NearestFilter;
  texture.magFilter = THREE.NearestFilter;
  texture.generateMipmaps = false;
  texture.needsUpdate = true;
  return texture;
}

function createCanvasInkTexture(width, height, drawFn) {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');

  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, width, height);

  ctx.strokeStyle = INK_HEX;
  ctx.fillStyle = INK_HEX;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  drawFn(ctx, width, height);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  return tex;
}

function createNightGlowTexture() {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  const cx = size / 2;
  const grad = ctx.createRadialGradient(cx, cx, 0, cx, cx, cx);
  grad.addColorStop(0, 'rgba(255, 255, 255, 1)');
  grad.addColorStop(0.28, 'rgba(255, 255, 255, 0.65)');
  grad.addColorStop(0.62, 'rgba(255, 255, 255, 0.16)');
  grad.addColorStop(1, 'rgba(255, 255, 255, 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function drawRivetRow(ctx, x1, y1, x2, y2, count, radius = 3.2) {
  for (let i = 0; i < count; i++) {
    const t = count === 1 ? 0.5 : i / (count - 1);
    const x = x1 + (x2 - x1) * t;
    const y = y1 + (y2 - y1) * t;
    ctx.beginPath();
    ctx.arc(x, y, radius, 0, Math.PI * 2);
    ctx.fill();
  }
}

/**
 * 惰性初始化瀏覽器端共用 Toon 貼圖與墨線材質（確保 Next.js SSR 安全且全域只建置一次）
 */
export function getToonResources() {
  if (cachedResources) return cachedResources;

  const gradientMap = createTwoStepToonGradientMap();
  const nightGlowTex = createNightGlowTexture();
  const inkLineMat = new THREE.LineBasicMaterial({ color: INK_HEX });
  const inkSolidMat = new THREE.MeshBasicMaterial({ color: INK_HEX });
  inkSolidMat.userData.outlineParameters = { visible: false };

  const panelTextures = {
    wheelerDome: createCanvasInkTexture(512, 256, (ctx, w, h) => {
      ctx.lineWidth = 4;
      for (const y of [h * 0.24, h * 0.52, h * 0.78]) {
        ctx.beginPath();
        ctx.moveTo(0, y);
        ctx.lineTo(w, y);
        ctx.stroke();
      }
      for (let i = 0; i < 4; i++) {
        const x = (w / 4) * i + w / 8;
        ctx.beginPath();
        ctx.moveTo(x, h * 0.14);
        ctx.lineTo(x, h * 0.85);
        ctx.stroke();
        drawRivetRow(ctx, x - 11, h * 0.3, x - 11, h * 0.72, 4, 3);
        drawRivetRow(ctx, x + 11, h * 0.3, x + 11, h * 0.72, 4, 3);
      }
      ctx.lineWidth = 3.5;
      ctx.strokeRect(w * 0.32, h * 0.57, w * 0.14, h * 0.15);
      ctx.strokeRect(w * 0.78, h * 0.57, w * 0.12, h * 0.15);
    }),

    wheelerWheel: createCanvasInkTexture(256, 256, (ctx, w, h) => {
      const cx = w / 2;
      const cy = h / 2;
      ctx.lineWidth = 6;
      ctx.beginPath();
      ctx.arc(cx, cy, 108, 0, Math.PI * 2);
      ctx.stroke();

      ctx.lineWidth = 4.5;
      ctx.beginPath();
      ctx.arc(cx, cy, 82, 0, Math.PI * 2);
      ctx.stroke();

      ctx.beginPath();
      ctx.arc(cx, cy, 32, 0, Math.PI * 2);
      ctx.stroke();

      ctx.lineWidth = 3.5;
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * Math.PI * 2;
        ctx.beginPath();
        ctx.moveTo(cx + Math.cos(a) * 32, cy + Math.sin(a) * 32);
        ctx.lineTo(cx + Math.cos(a) * 82, cy + Math.sin(a) * 82);
        ctx.stroke();

        const bx = cx + Math.cos(a + Math.PI / 6) * 62;
        const by = cy + Math.sin(a + Math.PI / 6) * 62;
        ctx.beginPath();
        ctx.arc(bx, by, 5.5, 0, Math.PI * 2);
        ctx.stroke();
        ctx.beginPath();
        ctx.arc(bx, by, 2.2, 0, Math.PI * 2);
        ctx.fill();
      }
    }),

    subfishHull: createCanvasInkTexture(512, 256, (ctx, w, h) => {
      ctx.lineWidth = 4.5;
      ctx.beginPath();
      ctx.moveTo(0, h * 0.68);
      ctx.lineTo(w, h * 0.68);
      ctx.stroke();

      ctx.lineWidth = 3.8;
      ctx.beginPath();
      ctx.moveTo(0, h * 0.32);
      ctx.lineTo(w, h * 0.32);
      ctx.stroke();

      for (const xf of [0.16, 0.36, 0.64, 0.84]) {
        ctx.beginPath();
        ctx.moveTo(w * xf, h * 0.16);
        ctx.lineTo(w * xf, h * 0.84);
        ctx.stroke();
      }

      ctx.lineWidth = 5;
      for (const sideX of [w * 0.19, w * 0.67]) {
        for (let i = 0; i < 5; i++) {
          const sx = sideX + i * 11;
          ctx.beginPath();
          ctx.moveTo(sx, h * 0.42);
          ctx.lineTo(sx - 6, h * 0.56);
          ctx.stroke();
        }
        ctx.lineWidth = 3.5;
        ctx.strokeRect(sideX + 66, h * 0.42, 44, 34);
        drawRivetRow(ctx, sideX + 72, h * 0.48, sideX + 104, h * 0.48, 3, 2.5);
        drawRivetRow(ctx, sideX + 72, h * 0.52, sideX + 104, h * 0.52, 3, 2.5);
        ctx.lineWidth = 5;
      }

      drawRivetRow(ctx, w * 0.04, h * 0.36, w * 0.96, h * 0.36, 20, 2.8);
      drawRivetRow(ctx, w * 0.04, h * 0.63, w * 0.96, h * 0.63, 20, 2.8);
    }),

    canisterBody: createCanvasInkTexture(512, 256, (ctx, w, h) => {
      ctx.lineWidth = 4.5;
      ctx.beginPath();
      ctx.moveTo(0, h * 0.14);
      ctx.lineTo(w, h * 0.14);
      ctx.moveTo(0, h * 0.86);
      ctx.lineTo(w, h * 0.86);
      ctx.stroke();

      ctx.lineWidth = 4;
      for (let i = 0; i < 4; i++) {
        const x = (w / 4) * i + w / 8;
        ctx.beginPath();
        ctx.moveTo(x, 0);
        ctx.lineTo(x, h);
        ctx.stroke();
      }

      drawRivetRow(ctx, w * 0.03, h * 0.22, w * 0.97, h * 0.22, 16, 3.6);
      drawRivetRow(ctx, w * 0.03, h * 0.78, w * 0.97, h * 0.78, 16, 3.6);

      ctx.lineWidth = 3.5;
      ctx.strokeRect(w * 0.21, h * 0.36, w * 0.12, h * 0.28);
      ctx.strokeRect(w * 0.71, h * 0.38, w * 0.11, h * 0.24);
    }),

    canisterDome: createCanvasInkTexture(512, 256, (ctx, w, h) => {
      ctx.lineWidth = 4;
      for (let i = 0; i < 6; i++) {
        const x = (w / 6) * i + w / 12;
        ctx.beginPath();
        ctx.moveTo(x, 0);
        ctx.lineTo(x, h);
        ctx.stroke();
        drawRivetRow(ctx, x - 9, h * 0.3, x - 9, h * 0.82, 4, 2.8);
        drawRivetRow(ctx, x + 9, h * 0.3, x + 9, h * 0.82, 4, 2.8);
      }
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.moveTo(0, h * 0.88);
      ctx.lineTo(w, h * 0.88);
      ctx.stroke();
    }),

    rabbitTorso: createCanvasInkTexture(512, 256, (ctx, w, h) => {
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.moveTo(0, h * 0.42);
      ctx.lineTo(w, h * 0.42);
      ctx.moveTo(0, h * 0.78);
      ctx.lineTo(w, h * 0.78);
      ctx.stroke();

      for (const xf of [0.18, 0.5, 0.82]) {
        ctx.beginPath();
        ctx.moveTo(w * xf, h * 0.08);
        ctx.lineTo(w * xf, h * 0.92);
        ctx.stroke();
      }

      ctx.lineWidth = 3.8;
      ctx.strokeRect(w * 0.21, h * 0.48, w * 0.14, h * 0.24);
      for (let i = 0; i < 4; i++) {
        const ty = h * 0.52 + i * 13;
        ctx.beginPath();
        ctx.moveTo(w * 0.34, ty);
        ctx.lineTo(w * 0.365, ty);
        ctx.stroke();
      }
      drawRivetRow(ctx, w * 0.06, h * 0.35, w * 0.94, h * 0.35, 12, 3.2);
      drawRivetRow(ctx, w * 0.23, h * 0.52, w * 0.23, h * 0.68, 3, 2.8);
    }),

    rabbitHead: createCanvasInkTexture(256, 128, (ctx, w, h) => {
      ctx.lineWidth = 3.5;
      ctx.beginPath();
      ctx.moveTo(w * 0.25, 0);
      ctx.lineTo(w * 0.25, h);
      ctx.moveTo(w * 0.75, 0);
      ctx.lineTo(w * 0.75, h);
      ctx.moveTo(0, h * 0.56);
      ctx.lineTo(w, h * 0.56);
      ctx.stroke();
      drawRivetRow(ctx, w * 0.12, h * 0.48, w * 0.88, h * 0.48, 8, 2.3);
    }),
  };

  cachedResources = { gradientMap, nightGlowTex, inkLineMat, inkSolidMat, panelTextures };
  return cachedResources;
}

export function createToonMaterial(
  colorHex,
  { outlineThickness = 0.0046, map = null, dotSize = 3.4 } = {}
) {
  const { gradientMap } = getToonResources();
  const mat = new THREE.MeshToonMaterial({
    color: new THREE.Color(colorHex),
    gradientMap,
    map,
  });

  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uHalftonePixelRatio = halftoneUniforms.uPixelRatio;
    shader.uniforms.uHalftoneDotSize = { value: dotSize };
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <gradientmap_pars_fragment>',
      `
      uniform float uHalftonePixelRatio;
      uniform float uHalftoneDotSize;

      vec3 getGradientIrradiance( vec3 normal, vec3 lightDirection ) {
        float dotNL = dot( normal, lightDirection );
        float shadowAmt = smoothstep( 0.14, -0.34, dotNL );

        float cellPx = max( 1.0, uHalftoneDotSize * uHalftonePixelRatio );
        vec2 p = gl_FragCoord.xy / cellPx;
        vec2 rot = vec2(
          p.x * 0.70710678 - p.y * 0.70710678,
          p.x * 0.70710678 + p.y * 0.70710678
        );
        vec2 cell = fract( rot ) - 0.5;
        float dist = length( cell );

        float dotRadius = sqrt( shadowAmt ) * 0.36;
        float aa = clamp( 0.75 / cellPx, 0.025, 0.15 );
        float dotMask = ( shadowAmt > 0.02 )
          ? ( 1.0 - smoothstep( dotRadius - aa, dotRadius + aa, dist ) )
          : 0.0;

        float baseShade = mix( 1.0, 0.76, smoothstep( 0.04, -0.18, dotNL ) );
        float shade = mix( baseShade, 0.08, dotMask );
        return vec3( shade );
      }
      `
    );
  };
  mat.customProgramCacheKey = () => `halftone-toon-${dotSize}`;

  mat.userData.baseOutlineThickness = outlineThickness;
  mat.userData.outlineParameters = {
    thickness: outlineThickness,
    color: OUTLINE_COLOR,
    alpha: 1.0,
    visible: outlineThickness > 0,
  };
  return mat;
}

/**
 * 地板網點投影材質：將 ShadowMaterial 轉為 45° 印刷網點（邊緣柔影自動縮成細小網點）
 */
export function createHalftoneShadowMaterial({
  color = INK_HEX,
  opacity = 0.56,
  dotSize = 4.0,
} = {}) {
  const mat = new THREE.ShadowMaterial({ color, opacity });
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uHalftonePixelRatio = halftoneUniforms.uPixelRatio;
    shader.uniforms.uHalftoneDotSize = { value: dotSize };

    shader.fragmentShader = shader.fragmentShader
      .replace(
        'uniform float opacity;',
        `uniform float opacity;
        uniform float uHalftonePixelRatio;
        uniform float uHalftoneDotSize;`
      )
      .replace(
        'gl_FragColor = vec4( color, opacity * ( 1.0 - getShadowMask() ) );',
        `float shadowAmt = clamp( 1.0 - getShadowMask(), 0.0, 1.0 );
        float cellPx = max( 1.0, uHalftoneDotSize * uHalftonePixelRatio );
        vec2 p = gl_FragCoord.xy / cellPx;
        vec2 rot = vec2(
          p.x * 0.70710678 - p.y * 0.70710678,
          p.x * 0.70710678 + p.y * 0.70710678
        );
        vec2 cell = fract( rot ) - 0.5;
        float dist = length( cell );

        float dotRadius = sqrt( shadowAmt ) * 0.36;
        float aa = clamp( 0.75 / cellPx, 0.025, 0.15 );
        float dotMask = ( shadowAmt > 0.02 )
          ? ( 1.0 - smoothstep( dotRadius - aa, dotRadius + aa, dist ) )
          : 0.0;

        gl_FragColor = vec4( color, opacity * dotMask );`
      );
  };
  mat.customProgramCacheKey = () => `halftone-shadow-${dotSize}`;
  mat.userData.outlineParameters = { visible: false };
  return mat;
}

export function computeShadeColor(hex) {
  const c = new THREE.Color(hex);
  const hsl = { h: 0, s: 0, l: 0 };
  c.getHSL(hsl);
  c.setHSL(hsl.h, Math.min(1, hsl.s * 1.04), Math.max(0.16, hsl.l * 0.8));
  return c;
}

export function computeGlowColor(hex) {
  const c = new THREE.Color(hex);
  const hsl = { h: 0, s: 0, l: 0 };
  c.getHSL(hsl);
  // 極低彩度（如米白／灰）改以柔和暖象牙光呈現；有色機身則呈現高明度柔和同色微光
  if (hsl.s < 0.08) {
    c.set('#FFF4D6');
  } else {
    c.setHSL(hsl.h, Math.min(0.95, Math.max(0.55, hsl.s * 1.15)), 0.78);
  }
  return c;
}

export function createRobotMaterials(mainColorHex) {
  const { nightGlowTex } = getToonResources();
  const mainList = [];
  const shadeList = [];
  const allOwned = [];

  const track = (mat) => {
    allOwned.push(mat);
    return mat;
  };

  const makeMain = (map = null, outlineThickness = 0.0052) => {
    const m = track(createToonMaterial(mainColorHex, { outlineThickness, map }));
    mainList.push(m);
    return m;
  };

  const makeShade = (map = null, outlineThickness = 0.0046) => {
    const m = track(createToonMaterial(computeShadeColor(mainColorHex), { outlineThickness, map }));
    shadeList.push(m);
    return m;
  };

  const glowCol = computeGlowColor(mainColorHex);
  const glowCore = track(
    new THREE.MeshBasicMaterial({
      color: glowCol,
      transparent: true,
      opacity: 0,
      depthWrite: false,
    })
  );
  glowCore.visible = false;
  glowCore.userData.outlineParameters = { visible: false };

  const glowHalo = track(
    new THREE.SpriteMaterial({
      map: nightGlowTex,
      color: glowCol,
      transparent: true,
      opacity: 0,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    })
  );
  glowHalo.visible = false;

  return {
    main: makeMain(null, 0.0048),
    shade: makeShade(null, 0.0044),
    dark: track(createToonMaterial('#23262C', { outlineThickness: 0.0036 })),
    light: track(createToonMaterial('#F4F4F5', { outlineThickness: 0.0018 })),
    glowCore,
    glowHalo,
    makeMain,
    makeShade,
    mainList,
    shadeList,
    allOwned,
    dispose() {
      for (const m of allOwned) m.dispose();
    },
  };
}

/**
 * 同步夜間模式微光強度（0 = 白天完全關閉零開銷，1 = 夜間柔和點亮鏡頭與天線微光）
 */
export function updateRobotNightFactor(materials, nightFactor) {
  const active = nightFactor > 0.015;
  if (materials.glowCore) {
    materials.glowCore.visible = active;
    materials.glowCore.opacity = active ? nightFactor * 0.92 : 0;
  }
  if (materials.glowHalo) {
    materials.glowHalo.visible = active;
    materials.glowHalo.opacity = active ? nightFactor * 0.54 : 0;
  }
}

/**
 * 依攝影機距離與角色縮放動態調整外輪廓粗細（拉遠變細、拉近變粗，維持等比手繪線條感）
 */
export function updateRobotOutlineScale(materials, factor) {
  const list = materials.allOwned;
  for (let i = 0; i < list.length; i++) {
    const m = list[i];
    const base = m.userData.baseOutlineThickness;
    if (base > 0) {
      m.userData.outlineParameters.thickness = base * factor;
    }
  }
}

export function updateRobotMaterialColor(materials, mainColorHex) {
  const shadeCol = computeShadeColor(mainColorHex);
  const glowCol = computeGlowColor(mainColorHex);
  for (const m of materials.mainList) m.color.set(mainColorHex);
  for (const m of materials.shadeList) m.color.copy(shadeCol);
  if (materials.glowCore) materials.glowCore.color.copy(glowCol);
  if (materials.glowHalo) materials.glowHalo.color.copy(glowCol);
}

export function addEdgeInkLines(mesh, cacheKey, thresholdAngle = 22) {
  const { inkLineMat } = getToonResources();
  const edgesGeo = getSharedGeometry(`edges:${cacheKey}:${thresholdAngle}`, () => {
    return new THREE.EdgesGeometry(mesh.geometry, thresholdAngle);
  });
  const line = new THREE.LineSegments(edgesGeo, inkLineMat);
  line.scale.setScalar(1.004);
  mesh.add(line);
  return line;
}

export function addSeamRing(parent, radius, y, axis = 'y', tubeRadius = 0.013, z = 0) {
  const { inkSolidMat } = getToonResources();
  const key = `torus:${radius.toFixed(3)}:${tubeRadius.toFixed(3)}`;
  const ring = new THREE.Mesh(
    getSharedGeometry(key, () => new THREE.TorusGeometry(radius, tubeRadius, 8, 26)),
    inkSolidMat
  );
  if (axis === 'y') {
    ring.rotation.x = Math.PI / 2;
    ring.position.set(0, y, z);
  } else if (axis === 'z') {
    ring.position.set(0, y, z);
  } else if (axis === 'x') {
    ring.rotation.y = Math.PI / 2;
    ring.position.set(y, 0, z);
  }
  parent.add(ring);
  return ring;
}

export function addRivetRing(parent, radius, y, count = 8, dotRadius = 0.017) {
  const { inkSolidMat } = getToonResources();
  const dotGeo = getSharedGeometry(`dot:${dotRadius.toFixed(3)}`, () => {
    return new THREE.SphereGeometry(dotRadius, 6, 6);
  });
  for (let i = 0; i < count; i++) {
    const a = (i / count) * Math.PI * 2;
    const dot = new THREE.Mesh(dotGeo, inkSolidMat);
    dot.position.set(Math.cos(a) * radius, y, Math.sin(a) * radius);
    parent.add(dot);
  }
}
