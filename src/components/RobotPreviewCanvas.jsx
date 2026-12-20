'use client';

import { useEffect, useRef } from 'react';
import * as THREE from 'three';
import { OutlineEffect } from 'three/examples/jsm/effects/OutlineEffect.js';
import {
  INK_HEX,
  OUTLINE_COLOR,
  createHalftoneShadowMaterial,
  setHalftonePixelRatio,
  updateRobotMaterialColor,
  updateRobotNightFactor,
} from '../three/toonSystem';
import { createRobotVisual } from '../three/robotModels';

/**
 * 側邊選單專屬即時 3D 預覽元件：
 * 僅在選單開啟（isOpen = true）時啟動渲染迴圈，關閉時零 GPU 消耗。
 */
export default function RobotPreviewCanvas({ modelType, color, isOpen, theme = 'day' }) {
  const wrapRef = useRef(null);
  const stateRef = useRef({
    scene: null,
    camera: null,
    renderer: null,
    outline: null,
    floorMat: null,
    shadowMat: null,
    ambientLight: null,
    dirLight: null,
    robot: null,
    yaw: 0.45,
    dragging: false,
    lastX: 0,
    rafId: null,
    clock: null,
    modelType,
    color,
    isOpen,
  });

  stateRef.current.isOpen = isOpen;
  stateRef.current.modelType = modelType;
  stateRef.current.color = color;

  // 建立獨立預覽渲染器並確保卸載時完整釋放 WebGL 資源
  useEffect(() => {
    const wrap = wrapRef.current;
    if (!wrap) return;

    const st = stateRef.current;
    const scene = new THREE.Scene();
    scene.background = new THREE.Color('#D6D6D6');

    const camera = new THREE.PerspectiveCamera(34, 340 / 205, 0.1, 30);
    camera.position.set(0, 1.85, 4.35);
    camera.lookAt(0, 0.88, 0);

    const renderer = new THREE.WebGLRenderer({ antialias: true });
    const pixelRatio = Math.min(window.devicePixelRatio || 1, 2);
    renderer.setPixelRatio(pixelRatio);
    setHalftonePixelRatio(pixelRatio);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.NoToneMapping;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    wrap.appendChild(renderer.domElement);

    const outline = new OutlineEffect(renderer, {
      defaultThickness: 0.0056,
      defaultColor: OUTLINE_COLOR,
      defaultAlpha: 1.0,
      defaultKeepAlive: true,
    });

    const ambientLight = new THREE.AmbientLight(0xffffff, 0.56);
    scene.add(ambientLight);
    const light = new THREE.DirectionalLight(0xffffff, 1.65);
    light.position.set(-4.5, 7, 5);
    light.castShadow = true;
    light.shadow.mapSize.set(512, 512);
    light.shadow.radius = 3.0;
    scene.add(light);

    const floorGeo = new THREE.CircleGeometry(1.45, 32);
    const floorMat = new THREE.MeshBasicMaterial({ color: '#EAEAEA' });
    floorMat.userData.outlineParameters = { visible: false };
    const floor = new THREE.Mesh(floorGeo, floorMat);
    floor.rotation.x = -Math.PI / 2;
    scene.add(floor);

    const shadowMat = createHalftoneShadowMaterial({
      color: INK_HEX,
      opacity: 0.56,
      dotSize: 3.8,
    });
    const shadow = new THREE.Mesh(floorGeo, shadowMat);
    shadow.rotation.x = -Math.PI / 2;
    shadow.position.y = 0.003;
    shadow.receiveShadow = true;
    scene.add(shadow);

    st.scene = scene;
    st.camera = camera;
    st.renderer = renderer;
    st.outline = outline;
    st.floorMat = floorMat;
    st.shadowMat = shadowMat;
    st.ambientLight = ambientLight;
    st.dirLight = light;
    st.clock = new THREE.Clock();

    const resize = () => {
      const w = wrap.clientWidth || 340;
      const h = wrap.clientHeight || 205;
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      outline.setSize(w, h);
    };
    resize();

    const onDown = (e) => {
      st.dragging = true;
      st.lastX = e.clientX;
      wrap.setPointerCapture(e.pointerId);
    };
    const onMove = (e) => {
      if (!st.dragging) return;
      const dx = e.clientX - st.lastX;
      st.lastX = e.clientX;
      st.yaw += dx * 0.014;
    };
    const onUp = () => {
      st.dragging = false;
    };

    wrap.addEventListener('pointerdown', onDown);
    wrap.addEventListener('pointermove', onMove);
    wrap.addEventListener('pointerup', onUp);
    window.addEventListener('resize', resize);

    return () => {
      if (st.rafId !== null) cancelAnimationFrame(st.rafId);
      st.rafId = null;
      wrap.removeEventListener('pointerdown', onDown);
      wrap.removeEventListener('pointermove', onMove);
      wrap.removeEventListener('pointerup', onUp);
      window.removeEventListener('resize', resize);

      if (st.robot) {
        scene.remove(st.robot.root);
        st.robot.materials.dispose();
        st.robot = null;
      }
      floorGeo.dispose();
      floorMat.dispose();
      shadowMat.dispose();
      renderer.dispose();
      if (renderer.domElement.parentNode === wrap) {
        wrap.removeChild(renderer.domElement);
      }
      st.scene = null;
      st.renderer = null;
      st.outline = null;
    };
  }, []);

  // 切換款式時重建預覽角色並釋放舊材質
  useEffect(() => {
    const st = stateRef.current;
    if (!st.scene) return;
    if (st.robot) {
      st.scene.remove(st.robot.root);
      st.robot.materials.dispose();
    }
    const built = createRobotVisual(modelType, st.color);
    built.root.position.y = built.baseHoverY || 0;
    built.root.rotation.y = st.yaw;
    updateRobotNightFactor(built.materials, theme === 'night' ? 1 : 0);
    st.scene.add(built.root);
    st.robot = built;
  }, [modelType]);

  // 換色時即時更新材質（零幾何重建）
  useEffect(() => {
    const st = stateRef.current;
    if (st.robot) {
      updateRobotMaterialColor(st.robot.materials, color);
    }
  }, [color]);

  // 同步白天／夜間模式至 3D 預覽台
  useEffect(() => {
    const st = stateRef.current;
    if (!st.scene) return;
    const isDark = theme === 'night';
    if (isDark) {
      st.scene.background.set('#222225');
      st.floorMat.color.set('#2E2E32');
      st.shadowMat.color.set('#09090B');
      st.shadowMat.opacity = 0.8;
      st.ambientLight.color.set('#D4D4D8');
      st.ambientLight.intensity = 0.48;
      st.dirLight.color.set('#F4F4F5');
      st.dirLight.intensity = 1.42;
    } else {
      st.scene.background.set('#D6D6D6');
      st.floorMat.color.set('#EAEAEA');
      st.shadowMat.color.set(INK_HEX);
      st.shadowMat.opacity = 0.56;
      st.ambientLight.color.set('#FFFFFF');
      st.ambientLight.intensity = 0.56;
      st.dirLight.color.set('#FFFFFF');
      st.dirLight.intensity = 1.65;
    }
    if (st.robot) {
      updateRobotNightFactor(st.robot.materials, isDark ? 1 : 0);
    }
  }, [theme]);

  // 僅在選單展開時啟動動畫渲染迴圈
  useEffect(() => {
    const st = stateRef.current;
    if (!isOpen || !st.outline || !wrapRef.current) {
      if (st.rafId !== null) {
        cancelAnimationFrame(st.rafId);
        st.rafId = null;
      }
      return;
    }

    const w = wrapRef.current.clientWidth || 340;
    const h = wrapRef.current.clientHeight || 205;
    st.camera.aspect = w / h;
    st.camera.updateProjectionMatrix();
    st.outline.setSize(w, h);
    st.clock.getDelta();

    const tick = () => {
      if (!st.isOpen || !st.outline) return;
      st.rafId = requestAnimationFrame(tick);

      const dt = Math.min(st.clock.getDelta(), 0.05);
      const elapsed = st.clock.elapsedTime;

      if (st.robot) {
        if (!st.dragging) st.yaw += dt * 0.65;
        st.robot.root.rotation.y = st.yaw;

        const p = st.robot.parts;
        if (st.modelType === 'subfish') {
          p.body.position.y = 0.88 + Math.sin(elapsed * 2.8) * 0.09;
          p.tailFin.rotation.y = Math.sin(elapsed * 4.0) * 0.24;
        } else if (st.modelType === 'rabbit') {
          p.body.position.y = Math.sin(elapsed * 2.8) * 0.02;
          p.leftEar.rotation.x = -0.58 + Math.sin(elapsed * 3.2) * 0.08;
          p.rightEar.rotation.x = -0.58 + Math.sin(elapsed * 3.2 + 0.4) * 0.08;
        } else if (st.modelType === 'wheeler') {
          p.body.position.y = Math.sin(elapsed * 2.8) * 0.015;
          p.antenna.rotation.z = Math.sin(elapsed * 3.0) * 0.07;
        } else {
          p.body.position.y = Math.sin(elapsed * 2.8) * 0.02;
        }
      }

      st.outline.render(st.scene, st.camera);
    };

    st.rafId = requestAnimationFrame(tick);
    return () => {
      if (st.rafId !== null) {
        cancelAnimationFrame(st.rafId);
        st.rafId = null;
      }
    };
  }, [isOpen]);

  return (
    <div ref={wrapRef} className="preview-canvas-wrap">
      <span className="preview-badge">LIVE 3D PREVIEW</span>
    </div>
  );
}
