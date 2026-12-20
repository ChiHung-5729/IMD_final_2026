import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import {
  getToonResources,
  getSharedGeometry,
  createRobotMaterials,
  addEdgeInkLines,
  addSeamRing,
  addRivetRing,
} from './toonSystem';

function enableShadowAndTag(root, robotId) {
  root.traverse((obj) => {
    if (obj.isMesh) {
      if (obj.userData?.isNightGlow) {
        obj.castShadow = false;
        obj.receiveShadow = false;
      } else {
        obj.castShadow = true;
        obj.receiveShadow = false;
      }
      if (robotId) {
        obj.userData.robotId = robotId;
      }
    }
  });
}

/**
 * 夜間模式微光節點（核心發光點＋柔邊光暈精靈，白天完全隱藏不干擾日系線稿感）
 */
function addNightBeacon(parent, x, y, z, coreRadius, haloSize, materials) {
  const core = new THREE.Mesh(
    getSharedGeometry(`glow:dot:${coreRadius.toFixed(3)}`, () => new THREE.SphereGeometry(coreRadius, 10, 8)),
    materials.glowCore
  );
  core.position.set(x, y, z);
  core.userData.isNightGlow = true;
  parent.add(core);

  const halo = new THREE.Sprite(materials.glowHalo);
  halo.position.set(x, y, z);
  halo.scale.set(haloSize, haloSize, 1);
  halo.userData.isNightGlow = true;
  parent.add(halo);
}

/**
 * 款式 A：圓球雙輪車小機器人（Terracotta Orange / 橙色）
 */
function buildWheelerModel(materials) {
  const { inkSolidMat, panelTextures } = getToonResources();
  const root = new THREE.Group();
  const bodyGroup = new THREE.Group();
  root.add(bodyGroup);

  const domeMat = materials.makeMain(panelTextures.wheelerDome, 0.0054);
  const wheelFaceMat = materials.makeShade(panelTextures.wheelerWheel, 0);

  const lowerHull = new THREE.Mesh(
    getSharedGeometry('wh:lowerHull', () => new RoundedBoxGeometry(0.94, 0.34, 0.96, 3, 0.09)),
    materials.shade
  );
  lowerHull.position.set(0, 0.43, -0.02);
  bodyGroup.add(lowerHull);

  const tailGeo = getSharedGeometry('wh:tail', () => {
    const tailShape = new THREE.Shape();
    tailShape.moveTo(0, 0);
    tailShape.lineTo(0.42, 0.14);
    tailShape.lineTo(0.36, 0.42);
    tailShape.lineTo(0, 0.34);
    tailShape.closePath();
    const g = new THREE.ExtrudeGeometry(tailShape, {
      depth: 0.48,
      bevelEnabled: true,
      bevelSize: 0.025,
      bevelThickness: 0.025,
      bevelSegments: 2,
    });
    g.center();
    return g;
  });
  const rearTail = new THREE.Mesh(tailGeo, materials.main);
  rearTail.rotation.y = Math.PI / 2;
  rearTail.position.set(0, 0.56, -0.56);
  addEdgeInkLines(rearTail, 'wh:tail', 24);
  bodyGroup.add(rearTail);

  const exhaustGeo = getSharedGeometry('wh:exhaust', () => new THREE.CylinderGeometry(0.055, 0.062, 0.12, 14));
  const exhaustRingGeo = getSharedGeometry('wh:exRing', () => new THREE.TorusGeometry(0.058, 0.012, 8, 16));
  for (const sx of [-0.13, 0.13]) {
    const exhaust = new THREE.Mesh(exhaustGeo, materials.dark);
    exhaust.rotation.x = Math.PI / 2;
    exhaust.position.set(sx, 0.38, -0.6);
    bodyGroup.add(exhaust);

    const exhaustRing = new THREE.Mesh(exhaustRingGeo, inkSolidMat);
    exhaustRing.position.set(sx, 0.38, -0.66);
    bodyGroup.add(exhaustRing);
  }

  const cabin = new THREE.Mesh(
    getSharedGeometry('wh:cabin', () => new THREE.SphereGeometry(0.5, 28, 22)),
    domeMat
  );
  cabin.position.set(0, 0.68, 0.02);
  bodyGroup.add(cabin);

  addSeamRing(bodyGroup, 0.503, 0.68, 'y', 0.012, 0.02);
  addRivetRing(bodyGroup, 0.485, 0.82, 10, 0.015);

  const lensGroup = new THREE.Group();
  lensGroup.position.set(0, 0.78, 0.46);
  lensGroup.rotation.x = -0.22;
  bodyGroup.add(lensGroup);

  lensGroup.add(
    new THREE.Mesh(
      getSharedGeometry('wh:lensBezel', () => new THREE.TorusGeometry(0.21, 0.052, 12, 26)),
      materials.main
    )
  );
  lensGroup.add(
    new THREE.Mesh(
      getSharedGeometry('wh:lensOuter', () => new THREE.TorusGeometry(0.258, 0.011, 8, 26)),
      inkSolidMat
    )
  );

  const lensGlass = new THREE.Mesh(
    getSharedGeometry('wh:lensGlass', () => new THREE.CylinderGeometry(0.175, 0.175, 0.06, 22)),
    materials.dark
  );
  lensGlass.rotation.x = Math.PI / 2;
  lensGlass.position.z = -0.01;
  lensGroup.add(lensGlass);

  const lensInnerRing = new THREE.Mesh(
    getSharedGeometry('wh:lensInRing', () => new THREE.TorusGeometry(0.115, 0.01, 8, 20)),
    materials.shade
  );
  lensInnerRing.position.z = 0.026;
  lensGroup.add(lensInnerRing);

  const lensGlint = new THREE.Mesh(
    getSharedGeometry('wh:lensGlint', () => new THREE.SphereGeometry(0.036, 10, 10)),
    materials.light
  );
  lensGlint.position.set(0.06, 0.06, 0.03);
  lensGroup.add(lensGlint);

  // 夜間微光：鏡頭內環感應光圈
  const whLensGlowRing = new THREE.Mesh(
    getSharedGeometry('wh:lensGlowR', () => new THREE.TorusGeometry(0.115, 0.015, 8, 20)),
    materials.glowCore
  );
  whLensGlowRing.position.z = 0.031;
  whLensGlowRing.userData.isNightGlow = true;
  lensGroup.add(whLensGlowRing);
  const whLensHalo = new THREE.Sprite(materials.glowHalo);
  whLensHalo.position.set(0, 0, 0.05);
  whLensHalo.scale.set(0.46, 0.46, 1);
  whLensHalo.userData.isNightGlow = true;
  lensGroup.add(whLensHalo);

  // 頂部微彎細天線與小碟形雷達
  const antennaPivot = new THREE.Group();
  antennaPivot.position.set(0, 1.16, 0.02);
  bodyGroup.add(antennaPivot);

  const antBase = new THREE.Mesh(
    getSharedGeometry('wh:antBase', () => new THREE.CylinderGeometry(0.05, 0.07, 0.07, 12)),
    materials.shade
  );
  antBase.position.y = 0.02;
  antennaPivot.add(antBase);

  const antStem = new THREE.Mesh(
    getSharedGeometry('wh:antStem', () => {
      const curve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(0, 0.04, 0),
        new THREE.Vector3(0.06, 0.22, -0.04),
        new THREE.Vector3(-0.04, 0.4, 0.03),
        new THREE.Vector3(0.02, 0.52, 0.06),
      ]);
      return new THREE.TubeGeometry(curve, 16, 0.016, 8, false);
    }),
    inkSolidMat
  );
  antennaPivot.add(antStem);

  const dishGroup = new THREE.Group();
  dishGroup.position.set(0.02, 0.52, 0.06);
  dishGroup.rotation.set(0.42, 0, -0.25);

  const dish = new THREE.Mesh(
    getSharedGeometry(
      'wh:dish',
      () => new THREE.SphereGeometry(0.15, 18, 12, 0, Math.PI * 2, Math.PI * 0.65, Math.PI * 0.35)
    ),
    materials.main
  );
  dish.rotation.x = Math.PI;
  dish.position.y = 0.08;
  dishGroup.add(dish);

  const dishRim = new THREE.Mesh(
    getSharedGeometry('wh:dishRim', () => new THREE.TorusGeometry(0.132, 0.011, 8, 20)),
    inkSolidMat
  );
  dishRim.rotation.x = Math.PI / 2;
  dishRim.position.y = 0.015;
  dishGroup.add(dishRim);

  const dishPin = new THREE.Mesh(
    getSharedGeometry('wh:dishPin', () => new THREE.CylinderGeometry(0.01, 0.01, 0.13, 8)),
    inkSolidMat
  );
  dishPin.position.y = 0.04;
  const dishTip = new THREE.Mesh(
    getSharedGeometry('wh:dishTip', () => new THREE.SphereGeometry(0.026, 8, 8)),
    materials.shade
  );
  dishTip.position.y = 0.11;
  dishGroup.add(dishPin, dishTip);
  addNightBeacon(dishGroup, 0, 0.115, 0, 0.032, 0.34, materials);
  antennaPivot.add(dishGroup);

  // 雙側大圓輪
  const wheelRadius = 0.38;
  const wheels = [];
  const tireGeo = getSharedGeometry('wh:tire', () => new THREE.CylinderGeometry(wheelRadius, wheelRadius, 0.21, 26));
  const rimGeo = getSharedGeometry('wh:tRim', () => new THREE.TorusGeometry(wheelRadius - 0.01, 0.013, 8, 26));
  const hubcapGeo = getSharedGeometry('wh:hubcap', () => new THREE.CircleGeometry(wheelRadius - 0.035, 24));
  const hubBossGeo = getSharedGeometry('wh:hubBoss', () => new THREE.CylinderGeometry(0.08, 0.095, 0.05, 14));
  const boltGeo = getSharedGeometry('dot:0.018', () => new THREE.SphereGeometry(0.018, 6, 6));

  function buildLargeWheel(side) {
    const pivot = new THREE.Group();
    pivot.position.set(side * 0.56, wheelRadius, -0.02);

    const tire = new THREE.Mesh(tireGeo, materials.shade);
    tire.rotation.z = Math.PI / 2;
    pivot.add(tire);

    for (const offset of [-0.095, 0.095]) {
      const treadRim = new THREE.Mesh(rimGeo, inkSolidMat);
      treadRim.rotation.y = Math.PI / 2;
      treadRim.position.x = offset;
      pivot.add(treadRim);
    }

    const hubcap = new THREE.Mesh(hubcapGeo, wheelFaceMat);
    hubcap.rotation.y = side > 0 ? Math.PI / 2 : -Math.PI / 2;
    hubcap.position.x = side * 0.108;
    pivot.add(hubcap);

    const hubBoss = new THREE.Mesh(hubBossGeo, materials.main);
    hubBoss.rotation.z = Math.PI / 2;
    hubBoss.position.x = side * 0.12;
    pivot.add(hubBoss);

    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      const bolt = new THREE.Mesh(boltGeo, inkSolidMat);
      bolt.position.set(side * 0.112, Math.cos(a) * 0.2, Math.sin(a) * 0.2);
      pivot.add(bolt);
    }

    wheels.push(pivot);
    return pivot;
  }

  root.add(buildLargeWheel(-1), buildLargeWheel(1));

  // 前方空手雙節機械夾爪臂
  const shGeo = getSharedGeometry('wh:sh', () => new THREE.SphereGeometry(0.08, 12, 10));
  const s1Geo = getSharedGeometry('wh:s1', () => new THREE.CylinderGeometry(0.052, 0.062, 0.24, 12));
  const elGeo = getSharedGeometry('wh:el', () => new THREE.SphereGeometry(0.06, 10, 10));
  const s2Geo = getSharedGeometry('wh:s2', () => new THREE.CylinderGeometry(0.044, 0.052, 0.2, 12));
  const wrGeo = getSharedGeometry('wh:wr', () => new RoundedBoxGeometry(0.11, 0.07, 0.07, 2, 0.015));
  const prGeo = getSharedGeometry('wh:pr', () => new THREE.BoxGeometry(0.03, 0.05, 0.13));

  function buildFrontClawArm(side) {
    const pivot = new THREE.Group();
    pivot.position.set(side * 0.34, 0.44, 0.38);

    pivot.add(new THREE.Mesh(shGeo, materials.shade));

    const seg1 = new THREE.Mesh(s1Geo, materials.main);
    seg1.rotation.x = Math.PI / 2;
    seg1.position.set(0, -0.01, 0.14);
    pivot.add(seg1);

    const elbow = new THREE.Mesh(elGeo, materials.shade);
    elbow.position.set(0, -0.02, 0.27);
    pivot.add(elbow);
    addSeamRing(pivot, 0.062, -0.02, 'z', 0.01, 0.27);

    const seg2 = new THREE.Mesh(s2Geo, materials.main);
    seg2.rotation.x = Math.PI / 2;
    seg2.position.set(0, -0.02, 0.39);
    pivot.add(seg2);

    const wrist = new THREE.Mesh(wrGeo, materials.shade);
    wrist.position.set(0, -0.02, 0.51);
    addEdgeInkLines(wrist, 'wh:wr', 28);
    pivot.add(wrist);

    for (const prongSide of [-1, 1]) {
      const prong = new THREE.Mesh(prGeo, materials.main);
      prong.position.set(prongSide * 0.042, -0.02, 0.59);
      prong.rotation.y = -prongSide * 0.18;
      addEdgeInkLines(prong, 'wh:pr', 20);
      pivot.add(prong);
    }

    return pivot;
  }

  const leftArm = buildFrontClawArm(-1);
  const rightArm = buildFrontClawArm(1);
  bodyGroup.add(leftArm, rightArm);

  return {
    root,
    height: 1.76,
    baseHoverY: 0,
    parts: {
      body: bodyGroup,
      head: lensGroup,
      leftArm,
      rightArm,
      wheels,
      antenna: antennaPivot,
      wheelRadius,
    },
  };
}

/**
 * 款式 B：流線飛魚機械小潛艇（Teal Blue / 藍綠色，低空懸浮不著地）
 */
function buildSubfishModel(materials) {
  const { inkSolidMat, panelTextures } = getToonResources();
  const root = new THREE.Group();
  const bodyGroup = new THREE.Group();
  bodyGroup.position.y = 0.88;
  root.add(bodyGroup);

  const hullMat = materials.makeMain(panelTextures.subfishHull, 0.0054);

  const seg0 = new THREE.Mesh(
    getSharedGeometry('sf:seg0', () => new THREE.SphereGeometry(0.49, 28, 22)),
    hullMat
  );
  seg0.scale.set(0.95, 0.9, 1.15);
  seg0.position.set(0, 0.02, 0.24);
  bodyGroup.add(seg0);

  const jawRim = new THREE.Mesh(
    getSharedGeometry('sf:jawRim', () => new THREE.TorusGeometry(0.455, 0.015, 8, 28)),
    inkSolidMat
  );
  jawRim.rotation.x = Math.PI / 2;
  jawRim.scale.set(0.96, 1.14, 1);
  jawRim.position.set(0, -0.13, 0.24);
  bodyGroup.add(jawRim);

  const portGeo = getSharedGeometry('sf:port', () => new THREE.CylinderGeometry(0.115, 0.125, 0.08, 16));
  const portRingGeo = getSharedGeometry('sf:portRing', () => new THREE.TorusGeometry(0.118, 0.012, 8, 18));
  const barGeo = getSharedGeometry('sf:bar', () => new THREE.BoxGeometry(0.016, 0.14, 0.016));
  for (const side of [-1, 1]) {
    const porthole = new THREE.Mesh(portGeo, materials.shade);
    porthole.rotation.z = Math.PI / 2;
    porthole.position.set(side * 0.455, -0.06, 0.14);
    bodyGroup.add(porthole);

    const portRing = new THREE.Mesh(portRingGeo, inkSolidMat);
    portRing.rotation.y = Math.PI / 2;
    portRing.position.set(side * 0.495, -0.06, 0.14);
    bodyGroup.add(portRing);

    for (const gz of [-0.045, 0, 0.045]) {
      const bar = new THREE.Mesh(barGeo, inkSolidMat);
      bar.position.set(side * 0.498, -0.06, 0.14 + gz);
      bodyGroup.add(bar);
    }
    // 夜間微光：側舷透氣窗內柔和指示光
    addNightBeacon(bodyGroup, side * 0.49, -0.06, 0.14, 0.042, 0.34, materials);
  }

  const tailSegments = [
    { rFront: 0.44, rBack: 0.37, len: 0.32, z: -0.22, y: 0.01 },
    { rFront: 0.34, rBack: 0.26, len: 0.28, z: -0.46, y: -0.01 },
    { rFront: 0.23, rBack: 0.12, len: 0.26, z: -0.68, y: -0.02 },
  ];
  const rivetGeo = getSharedGeometry('dot:0.015', () => new THREE.SphereGeometry(0.015, 6, 6));

  tailSegments.forEach((seg, idx) => {
    const mesh = new THREE.Mesh(
      getSharedGeometry(
        `sf:tseg:${idx}`,
        () => new THREE.CylinderGeometry(seg.rFront, seg.rBack, seg.len, 24)
      ),
      idx % 2 === 0 ? materials.main : materials.shade
    );
    mesh.rotation.x = Math.PI / 2;
    mesh.position.set(0, seg.y, seg.z);
    bodyGroup.add(mesh);

    addSeamRing(bodyGroup, seg.rFront + 0.008, seg.y, 'z', 0.016, seg.z + seg.len / 2);
    addSeamRing(bodyGroup, seg.rBack + 0.006, seg.y, 'z', 0.014, seg.z - seg.len / 2);

    for (const side of [-1, 1]) {
      for (const ry of [-0.08, 0.08]) {
        const dot = new THREE.Mesh(rivetGeo, inkSolidMat);
        dot.position.set(side * ((seg.rFront + seg.rBack) * 0.5 + 0.004), seg.y + ry, seg.z);
        bodyGroup.add(dot);
      }
    }
  });

  function buildWing(side) {
    const pivot = new THREE.Group();
    pivot.position.set(side * 0.39, -0.14, 0.02);
    const key = side > 0 ? 'sf:wingR' : 'sf:wingL';

    const wingGeo = getSharedGeometry(key, () => {
      const shape = new THREE.Shape();
      if (side > 0) {
        shape.moveTo(0, 0);
        shape.lineTo(0.46, -0.18);
        shape.lineTo(0.42, -0.34);
        shape.lineTo(0, -0.26);
      } else {
        shape.moveTo(0, 0);
        shape.lineTo(0, -0.26);
        shape.lineTo(-0.42, -0.34);
        shape.lineTo(-0.46, -0.18);
      }
      shape.closePath();
      return new THREE.ExtrudeGeometry(shape, { depth: 0.042, bevelEnabled: false });
    });

    const wing = new THREE.Mesh(wingGeo, materials.main);
    wing.rotation.x = Math.PI / 2;
    wing.position.y = 0.02;
    addEdgeInkLines(wing, key, 18);
    pivot.add(wing);
    return pivot;
  }

  const leftWing = buildWing(-1);
  const rightWing = buildWing(1);
  bodyGroup.add(leftWing, rightWing);

  const tailPivot = new THREE.Group();
  tailPivot.position.set(0, -0.02, -0.8);
  bodyGroup.add(tailPivot);

  const vFinGeo = getSharedGeometry('sf:vFin', () => {
    const vFinShape = new THREE.Shape();
    vFinShape.moveTo(0, 0);
    vFinShape.lineTo(-0.34, 0.38);
    vFinShape.lineTo(-0.44, 0.34);
    vFinShape.lineTo(-0.18, 0.03);
    vFinShape.lineTo(-0.36, -0.22);
    vFinShape.lineTo(-0.26, -0.24);
    vFinShape.lineTo(0, -0.04);
    vFinShape.closePath();
    const g = new THREE.ExtrudeGeometry(vFinShape, { depth: 0.036, bevelEnabled: false });
    g.translate(0, 0, -0.018);
    return g;
  });

  const verticalFin = new THREE.Mesh(vFinGeo, materials.main);
  verticalFin.rotation.y = -Math.PI / 2;
  addEdgeInkLines(verticalFin, 'sf:vFin', 18);
  tailPivot.add(verticalFin);

  for (const side of [-1, 1]) {
    const key = side > 0 ? 'sf:hFinR' : 'sf:hFinL';
    const hFinGeo = getSharedGeometry(key, () => {
      const hShape = new THREE.Shape();
      if (side > 0) {
        hShape.moveTo(0, 0);
        hShape.lineTo(0.28, -0.18);
        hShape.lineTo(0.22, -0.26);
        hShape.lineTo(0, -0.14);
      } else {
        hShape.moveTo(0, 0);
        hShape.lineTo(0, -0.14);
        hShape.lineTo(-0.22, -0.26);
        hShape.lineTo(-0.28, -0.18);
      }
      hShape.closePath();
      return new THREE.ExtrudeGeometry(hShape, { depth: 0.032, bevelEnabled: false });
    });
    const hFin = new THREE.Mesh(hFinGeo, materials.shade);
    hFin.rotation.x = Math.PI / 2;
    hFin.position.set(0, 0.015, -0.02);
    addEdgeInkLines(hFin, key, 18);
    tailPivot.add(hFin);
  }

  const antennaPivot = new THREE.Group();
  antennaPivot.position.set(0, 0.44, 0.14);
  bodyGroup.add(antennaPivot);

  antennaPivot.add(
    new THREE.Mesh(
      getSharedGeometry('sf:antBase', () => new THREE.CylinderGeometry(0.045, 0.06, 0.06, 12)),
      materials.shade
    )
  );
  const antRod = new THREE.Mesh(
    getSharedGeometry('sf:antRod', () => new THREE.CylinderGeometry(0.014, 0.018, 0.36, 8)),
    inkSolidMat
  );
  antRod.position.set(0, 0.19, -0.04);
  antRod.rotation.x = -0.22;
  antennaPivot.add(antRod);

  const antTip = new THREE.Mesh(
    getSharedGeometry('sf:antTip', () => new THREE.SphereGeometry(0.046, 12, 10)),
    materials.main
  );
  antTip.position.set(0, 0.38, -0.082);
  antennaPivot.add(antTip);
  addNightBeacon(antennaPivot, 0, 0.38, -0.082, 0.052, 0.44, materials);

  return {
    root,
    height: 1.72,
    baseHoverY: 0.12,
    parts: {
      body: bodyGroup,
      head: seg0,
      tailFin: tailPivot,
      leftWing,
      rightWing,
      antenna: antennaPivot,
    },
  };
}

/**
 * 款式 C：四足膠囊小罐頭（Olive Green / 橄欖綠）
 * - 加長靈巧的雙側多節機械長手臂（自然垂放並延伸至腰臀以下，擺動與揮手更具表現力）
 */
function buildCanisterModel(materials) {
  const { inkSolidMat, panelTextures } = getToonResources();
  const root = new THREE.Group();
  const bodyGroup = new THREE.Group();
  root.add(bodyGroup);

  const bodyMat = materials.makeMain(panelTextures.canisterBody, 0.0052);
  const domeMat = materials.makeMain(panelTextures.canisterDome, 0.0052);

  const lowerCap = new THREE.Mesh(
    getSharedGeometry('cn:lowCap', () => new THREE.CylinderGeometry(0.39, 0.25, 0.22, 24)),
    materials.shade
  );
  lowerCap.position.y = 0.6;
  bodyGroup.add(lowerCap);

  const cylinder = new THREE.Mesh(
    getSharedGeometry('cn:cyl', () => new THREE.CylinderGeometry(0.39, 0.39, 0.56, 26)),
    bodyMat
  );
  cylinder.position.y = 0.99;
  bodyGroup.add(cylinder);

  const upperShoulder = new THREE.Mesh(
    getSharedGeometry('cn:upSh', () => new THREE.CylinderGeometry(0.31, 0.39, 0.16, 24)),
    materials.shade
  );
  upperShoulder.position.y = 1.35;
  bodyGroup.add(upperShoulder);

  addSeamRing(bodyGroup, 0.394, 0.71, 'y', 0.015);
  addSeamRing(bodyGroup, 0.394, 1.27, 'y', 0.015);
  addSeamRing(bodyGroup, 0.316, 1.43, 'y', 0.014);

  const headPivot = new THREE.Group();
  headPivot.position.y = 1.43;
  bodyGroup.add(headPivot);

  headPivot.add(
    new THREE.Mesh(
      getSharedGeometry('cn:dome', () => new THREE.SphereGeometry(0.31, 24, 16, 0, Math.PI * 2, 0, Math.PI * 0.52)),
      domeMat
    )
  );
  addRivetRing(headPivot, 0.305, 0.04, 10, 0.015);

  const crownCap = new THREE.Mesh(
    getSharedGeometry('cn:crown', () => new THREE.CylinderGeometry(0.065, 0.075, 0.03, 12)),
    materials.shade
  );
  crownCap.position.y = 0.308;
  headPivot.add(crownCap);
  addNightBeacon(headPivot, 0, 0.335, 0, 0.03, 0.34, materials);

  const lensGroup = new THREE.Group();
  lensGroup.position.set(0, 0.11, 0.295);
  lensGroup.rotation.x = -0.25;
  headPivot.add(lensGroup);

  lensGroup.add(
    new THREE.Mesh(
      getSharedGeometry('cn:lRing', () => new THREE.TorusGeometry(0.085, 0.025, 10, 18)),
      materials.shade
    )
  );
  lensGroup.add(
    new THREE.Mesh(
      getSharedGeometry('cn:lSeam', () => new THREE.TorusGeometry(0.112, 0.009, 8, 18)),
      inkSolidMat
    )
  );

  const lensDark = new THREE.Mesh(
    getSharedGeometry('cn:lDark', () => new THREE.CylinderGeometry(0.065, 0.065, 0.04, 16)),
    materials.dark
  );
  lensDark.rotation.x = Math.PI / 2;
  lensGroup.add(lensDark);

  const lensGlint = new THREE.Mesh(
    getSharedGeometry('cn:lGlint', () => new THREE.SphereGeometry(0.018, 8, 8)),
    materials.light
  );
  lensGlint.position.set(0.02, 0.02, 0.022);
  lensGroup.add(lensGlint);

  // 夜間微光：罐頭單眼鏡頭感應光圈
  const cnLensGlow = new THREE.Mesh(
    getSharedGeometry('cn:lensGlowR', () => new THREE.TorusGeometry(0.05, 0.012, 8, 16)),
    materials.glowCore
  );
  cnLensGlow.position.z = 0.026;
  cnLensGlow.userData.isNightGlow = true;
  lensGroup.add(cnLensGlow);
  const cnLensHalo = new THREE.Sprite(materials.glowHalo);
  cnLensHalo.position.set(0, 0, 0.045);
  cnLensHalo.scale.set(0.32, 0.32, 1);
  cnLensHalo.userData.isNightGlow = true;
  lensGroup.add(cnLensHalo);

  // --- 加長版兩側靈巧多節機械手臂（空手自然垂放，長度延伸至近膝蓋高度） ---
  const mountGeo = getSharedGeometry('cn:armMount', () => new THREE.SphereGeometry(0.068, 10, 10));
  const segRingGeo = getSharedGeometry('cn:armRing', () => new THREE.TorusGeometry(0.038, 0.016, 8, 12));
  const upperCoreGeo = getSharedGeometry('cn:armCoreL', () => new THREE.CylinderGeometry(0.033, 0.031, 0.42, 10));
  const elbowGeo = getSharedGeometry('cn:armElb', () => new THREE.SphereGeometry(0.048, 10, 8));
  const elbowRingGeo = getSharedGeometry('cn:armElbR', () => new THREE.TorusGeometry(0.049, 0.009, 6, 14));
  const forearmGeo = getSharedGeometry('cn:armForeL', () => new THREE.CylinderGeometry(0.033, 0.039, 0.28, 10));
  const wristGeo = getSharedGeometry('cn:armWrist', () => new THREE.CylinderGeometry(0.04, 0.036, 0.05, 10));
  const fingerGeo = getSharedGeometry('cn:armFinger', () => new THREE.BoxGeometry(0.024, 0.105, 0.034));

  function buildSideArm(side) {
    const pivot = new THREE.Group();
    pivot.position.set(side * 0.41, 1.16, 0.04);

    pivot.add(new THREE.Mesh(mountGeo, materials.shade));

    // 7 節細長環節機械上臂（較原本加長約 1.6 倍）
    for (let i = 0; i < 7; i++) {
      const seg = new THREE.Mesh(segRingGeo, materials.main);
      seg.rotation.x = Math.PI / 2 - 0.16;
      seg.position.set(side * (0.025 + i * 0.008), -0.065 - i * 0.056, 0.014 * i);
      pivot.add(seg);
    }

    const armCore = new THREE.Mesh(upperCoreGeo, materials.shade);
    armCore.position.set(side * 0.048, -0.24, 0.045);
    armCore.rotation.x = -0.18;
    armCore.rotation.z = side * 0.1;
    pivot.add(armCore);

    // 圓形肘關節＋黑色接縫環
    const elbowX = side * 0.075;
    const elbowY = -0.45;
    const elbowZ = 0.09;
    const elbow = new THREE.Mesh(elbowGeo, materials.shade);
    elbow.position.set(elbowX, elbowY, elbowZ);
    pivot.add(elbow);

    const elbowRing = new THREE.Mesh(elbowRingGeo, inkSolidMat);
    elbowRing.rotation.y = Math.PI / 2;
    elbowRing.position.set(elbowX, elbowY, elbowZ);
    pivot.add(elbowRing);

    // 加長前臂（微微向前自然彎弧）
    const forearm = new THREE.Mesh(forearmGeo, materials.main);
    forearm.position.set(elbowX, -0.58, 0.145);
    forearm.rotation.x = -0.36;
    pivot.add(forearm);

    const wrist = new THREE.Mesh(wristGeo, materials.shade);
    wrist.position.set(elbowX, -0.71, 0.195);
    wrist.rotation.x = -0.36;
    pivot.add(wrist);

    // 可愛雙指機械夾爪（空手自然垂放）
    for (const p of [-1, 1]) {
      const finger = new THREE.Mesh(fingerGeo, materials.shade);
      finger.position.set(elbowX + p * 0.03, -0.78, 0.22);
      finger.rotation.x = -0.32;
      finger.rotation.z = -p * 0.15;
      addEdgeInkLines(finger, 'cn:armFinger', 20);
      pivot.add(finger);
    }

    return pivot;
  }

  const leftArm = buildSideArm(-1);
  const rightArm = buildSideArm(1);
  bodyGroup.add(leftArm, rightArm);

  // --- 下方 4 隻機械折線細腳 ---
  const legAngles = [Math.PI * 0.25, Math.PI * 0.75, Math.PI * 1.25, Math.PI * 1.75];
  const legs = [];
  const hipGeo = getSharedGeometry('cn:hip', () => new THREE.SphereGeometry(0.06, 10, 8));
  const thighGeo = getSharedGeometry('cn:thigh', () => new THREE.CylinderGeometry(0.036, 0.042, 0.27, 10));
  const kneeGeo = getSharedGeometry('cn:knee', () => new THREE.SphereGeometry(0.056, 10, 10));
  const kneeInkGeo = getSharedGeometry('cn:kneeInk', () => new THREE.TorusGeometry(0.058, 0.01, 8, 16));
  const shinGeo = getSharedGeometry('cn:shin', () => new THREE.CylinderGeometry(0.048, 0.016, 0.61, 10));
  const shinRingGeo = getSharedGeometry('cn:shinRing', () => new THREE.TorusGeometry(0.036, 0.009, 6, 14));

  legAngles.forEach((azimuth) => {
    const legAnchor = new THREE.Group();
    legAnchor.position.set(Math.sin(azimuth) * 0.23, 0.49, Math.cos(azimuth) * 0.23);
    legAnchor.rotation.y = azimuth;
    root.add(legAnchor);

    const legSwing = new THREE.Group();
    legAnchor.add(legSwing);

    legSwing.add(new THREE.Mesh(hipGeo, materials.shade));

    const thigh = new THREE.Mesh(thighGeo, materials.main);
    thigh.rotation.x = Math.PI * 0.38;
    thigh.position.set(0, 0.045, 0.12);
    legSwing.add(thigh);

    const knee = new THREE.Mesh(kneeGeo, materials.shade);
    knee.position.set(0, 0.09, 0.25);
    legSwing.add(knee);

    const kneeInk = new THREE.Mesh(kneeInkGeo, inkSolidMat);
    kneeInk.rotation.y = Math.PI / 2;
    kneeInk.position.set(0, 0.09, 0.25);
    legSwing.add(kneeInk);

    const shin = new THREE.Mesh(shinGeo, materials.main);
    shin.rotation.x = -0.27;
    shin.position.set(0, -0.2, 0.33);
    legSwing.add(shin);

    const shinRing = new THREE.Mesh(shinRingGeo, inkSolidMat);
    shinRing.rotation.x = Math.PI / 2 - 0.27;
    shinRing.position.set(0, -0.15, 0.315);
    legSwing.add(shinRing);

    legs.push(legSwing);
  });

  return {
    root,
    height: 1.78,
    baseHoverY: 0,
    parts: {
      body: bodyGroup,
      head: headPivot,
      leftArm,
      rightArm,
      legs,
    },
  };
}

/**
 * 款式 D：長耳兔子機器人（Warm Yellow / 黃色，短環頸、無插頭、空手自然垂放）
 */
function buildRabbitModel(materials) {
  const { inkLineMat, inkSolidMat, panelTextures } = getToonResources();
  const root = new THREE.Group();
  const bodyGroup = new THREE.Group();
  root.add(bodyGroup);

  const torsoMat = materials.makeMain(panelTextures.rabbitTorso, 0.0052);
  const headMat = materials.makeMain(panelTextures.rabbitHead, 0.005);

  const torsoGeo = getSharedGeometry('rb:torso', () => {
    const pearPoints = [
      new THREE.Vector2(0.01, 0.32),
      new THREE.Vector2(0.24, 0.35),
      new THREE.Vector2(0.36, 0.48),
      new THREE.Vector2(0.37, 0.62),
      new THREE.Vector2(0.31, 0.78),
      new THREE.Vector2(0.21, 0.92),
      new THREE.Vector2(0.14, 1.02),
      new THREE.Vector2(0.01, 1.03),
    ];
    return new THREE.LatheGeometry(pearPoints, 26);
  });
  bodyGroup.add(new THREE.Mesh(torsoGeo, torsoMat));
  addSeamRing(bodyGroup, 0.148, 1.0, 'y', 0.012);
  // 夜間微光：胸口小小感應燈
  addNightBeacon(bodyGroup, 0, 0.72, 0.355, 0.028, 0.3, materials);

  // 短多節環狀頸部
  const neckCore = new THREE.Mesh(
    getSharedGeometry('rb:neckCore', () => new THREE.CylinderGeometry(0.088, 0.105, 0.24, 14)),
    materials.shade
  );
  neckCore.position.y = 1.13;
  bodyGroup.add(neckCore);

  const neckRingGeo = getSharedGeometry('rb:neckRing', () => new THREE.TorusGeometry(0.098, 0.025, 9, 18));
  const grooveGeo = getSharedGeometry('rb:neckGroove', () => new THREE.TorusGeometry(0.108, 0.007, 6, 18));
  for (let i = 0; i < 5; i++) {
    const ny = 1.045 + i * 0.044;
    const ring = new THREE.Mesh(neckRingGeo, materials.main);
    ring.rotation.x = Math.PI / 2;
    ring.position.y = ny;
    bodyGroup.add(ring);

    const groove = new THREE.Mesh(grooveGeo, inkSolidMat);
    groove.rotation.x = Math.PI / 2;
    groove.position.y = ny + 0.022;
    bodyGroup.add(groove);
  }

  const headPivot = new THREE.Group();
  headPivot.position.set(0, 1.26, 0.01);
  bodyGroup.add(headPivot);

  const skull = new THREE.Mesh(
    getSharedGeometry('rb:skull', () => new THREE.SphereGeometry(0.21, 22, 18)),
    headMat
  );
  skull.scale.set(0.86, 0.82, 1.16);
  skull.position.set(0, 0.13, 0.05);
  headPivot.add(skull);

  const eyeRingGeo = getSharedGeometry('rb:eyeRing', () => new THREE.TorusGeometry(0.052, 0.011, 8, 16));
  const eyeIrisGeo = getSharedGeometry('rb:eyeIris', () => new THREE.CylinderGeometry(0.048, 0.048, 0.014, 14));
  const pupilGeo = getSharedGeometry('rb:pupil', () => new THREE.SphereGeometry(0.024, 8, 8));
  const glintGeo = getSharedGeometry('rb:glint', () => new THREE.SphereGeometry(0.009, 6, 6));

  for (const side of [-1, 1]) {
    const eyeGroup = new THREE.Group();
    eyeGroup.position.set(side * 0.145, 0.135, 0.135);
    eyeGroup.rotation.y = side * 0.88;

    eyeGroup.add(new THREE.Mesh(eyeRingGeo, inkSolidMat));

    const eyeIris = new THREE.Mesh(eyeIrisGeo, materials.shade);
    eyeIris.rotation.x = Math.PI / 2;
    eyeIris.position.z = -0.004;
    eyeGroup.add(eyeIris);

    const pupil = new THREE.Mesh(pupilGeo, materials.dark);
    pupil.position.z = 0.008;
    eyeGroup.add(pupil);

    const glint = new THREE.Mesh(glintGeo, materials.light);
    glint.position.set(0.009, 0.009, 0.026);
    eyeGroup.add(glint);

    // 夜間微光：兔耳機器人雙眼微亮感應點
    addNightBeacon(eyeGroup, 0, 0, 0.028, 0.022, 0.24, materials);

    headPivot.add(eyeGroup);
  }

  // 一對向後傾斜的折面裝甲長兔耳
  const earGeo = getSharedGeometry('rb:ear', () => {
    const earShape = new THREE.Shape();
    earShape.moveTo(0, 0);
    earShape.lineTo(0.072, 0.14);
    earShape.lineTo(0.115, 0.36);
    earShape.lineTo(0.07, 0.56);
    earShape.lineTo(0.005, 0.62);
    earShape.lineTo(-0.055, 0.5);
    earShape.lineTo(-0.082, 0.28);
    earShape.lineTo(-0.055, 0.1);
    earShape.closePath();
    const g = new THREE.ExtrudeGeometry(earShape, {
      depth: 0.036,
      bevelEnabled: true,
      bevelSize: 0.008,
      bevelThickness: 0.008,
      bevelSegments: 1,
    });
    g.translate(0, 0, -0.018);
    return g;
  });

  const earInnerLineGeo = getSharedGeometry('rb:earInnerLines', () => {
    const basePts = [
      new THREE.Vector3(-0.065, 0.26, 0.028),
      new THREE.Vector3(0.095, 0.29, 0.028),
      new THREE.Vector3(0.02, 0.28, 0.028),
      new THREE.Vector3(0.02, 0.52, 0.028),
      new THREE.Vector3(-0.035, 0.43, 0.028),
      new THREE.Vector3(0.075, 0.45, 0.028),
    ];
    const allPts = [
      ...basePts,
      ...basePts.map((p) => new THREE.Vector3(p.x, p.y, -p.z)),
    ];
    return new THREE.BufferGeometry().setFromPoints(allPts);
  });

  function buildRabbitEar(side) {
    const pivot = new THREE.Group();
    pivot.position.set(side * 0.082, 0.25, -0.01);
    pivot.rotation.set(-0.58, side * 0.18, -side * 0.24);

    const earMesh = new THREE.Mesh(earGeo, materials.main);
    addEdgeInkLines(earMesh, 'rb:ear', 14);
    pivot.add(earMesh);
    pivot.add(new THREE.LineSegments(earInnerLineGeo, inkLineMat));

    return pivot;
  }

  const leftEar = buildRabbitEar(-1);
  const rightEar = buildRabbitEar(1);
  headPivot.add(leftEar, rightEar);

  // 空手雙臂自然垂放
  const shGeo = getSharedGeometry('rb:sh', () => new THREE.SphereGeometry(0.072, 12, 10));
  const armRingGeo = getSharedGeometry('rb:armRing', () => new THREE.TorusGeometry(0.044, 0.017, 8, 14));
  const upCoreGeo = getSharedGeometry('rb:upCore', () => new THREE.CylinderGeometry(0.04, 0.04, 0.2, 10));
  const foreGeo = getSharedGeometry('rb:fore', () => new THREE.CylinderGeometry(0.05, 0.068, 0.21, 14));
  const handGeo = getSharedGeometry('rb:hand', () => new RoundedBoxGeometry(0.072, 0.088, 0.082, 2, 0.02));

  function buildEmptyArm(side) {
    const pivot = new THREE.Group();
    pivot.position.set(side * 0.31, 0.78, 0.02);

    pivot.add(new THREE.Mesh(shGeo, materials.shade));

    for (let i = 0; i < 3; i++) {
      const seg = new THREE.Mesh(armRingGeo, materials.main);
      seg.rotation.x = Math.PI / 2;
      seg.position.set(side * 0.025, -0.075 - i * 0.055, 0);
      pivot.add(seg);
    }

    const upperCore = new THREE.Mesh(upCoreGeo, materials.shade);
    upperCore.position.set(side * 0.025, -0.13, 0);
    pivot.add(upperCore);

    const forearm = new THREE.Mesh(foreGeo, materials.main);
    forearm.position.set(side * 0.03, -0.32, 0.01);
    pivot.add(forearm);
    addSeamRing(pivot, 0.069, -0.42, 'y', 0.009, 0.01);

    const hand = new THREE.Mesh(handGeo, materials.shade);
    hand.position.set(side * 0.03, -0.46, 0.015);
    addEdgeInkLines(hand, 'rb:hand', 26);
    pivot.add(hand);

    return pivot;
  }

  const leftArm = buildEmptyArm(-1);
  const rightArm = buildEmptyArm(1);
  bodyGroup.add(leftArm, rightArm);

  // 短腿與扁平小腳掌
  const footGeo = getSharedGeometry('rb:foot', () => {
    const footShape = new THREE.Shape();
    footShape.moveTo(-0.07, -0.07);
    footShape.lineTo(0.07, -0.07);
    footShape.lineTo(0.11, 0.16);
    footShape.lineTo(-0.11, 0.16);
    footShape.closePath();
    return new THREE.ExtrudeGeometry(footShape, { depth: 0.062, bevelEnabled: false });
  });
  const legStrutGeo = getSharedGeometry('rb:legStrut', () => new THREE.CylinderGeometry(0.042, 0.038, 0.27, 12));

  function buildShortLeg(side) {
    const pivot = new THREE.Group();
    pivot.position.set(side * 0.175, 0.34, 0.01);

    const legStrut = new THREE.Mesh(legStrutGeo, materials.main);
    legStrut.position.y = -0.14;
    pivot.add(legStrut);

    for (const ry of [-0.07, -0.14, -0.21]) {
      addSeamRing(pivot, 0.043, ry, 'y', 0.008);
    }

    const foot = new THREE.Mesh(footGeo, materials.shade);
    foot.rotation.x = Math.PI / 2;
    foot.position.set(0, -0.278, 0.03);
    addEdgeInkLines(foot, 'rb:foot', 18);
    pivot.add(foot);

    return pivot;
  }

  const leftLeg = buildShortLeg(-1);
  const rightLeg = buildShortLeg(1);
  root.add(leftLeg, rightLeg);

  return {
    root,
    height: 1.88,
    baseHoverY: 0,
    parts: {
      body: bodyGroup,
      head: headPivot,
      leftEar,
      rightEar,
      leftArm,
      rightArm,
      leftLeg,
      rightLeg,
    },
  };
}

export function createRobotVisual(modelType, colorHex, robotId = null) {
  const materials = createRobotMaterials(colorHex);
  let built;
  if (modelType === 'subfish') {
    built = buildSubfishModel(materials);
  } else if (modelType === 'canister') {
    built = buildCanisterModel(materials);
  } else if (modelType === 'rabbit') {
    built = buildRabbitModel(materials);
  } else {
    built = buildWheelerModel(materials);
  }
  enableShadowAndTag(built.root, robotId);
  return { ...built, materials };
}
