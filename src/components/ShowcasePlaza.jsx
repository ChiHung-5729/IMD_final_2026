'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { PlazaEngine } from '../three/plazaEngine';
import { connectSupabasePlaza } from '../lib/supabase-client';
import CreatorDrawer from './CreatorDrawer';
import SpeechBubble from './SpeechBubble';

const THEME_STORAGE_KEY = 'showcase_plaza_theme_v1';

export default function ShowcasePlaza() {
  const canvasWrapRef = useRef(null);
  const engineRef = useRef(null);
  const plazaClientRef = useRef(null);
  const bubbleRef = useRef(null);
  const bubbleTailRef = useRef(null);
  const hoverTagRef = useRef(null);
  const remoteBadgeElsRef = useRef(new Map());
  const toastTimerRef = useRef(null);

  const [robotCount, setRobotCount] = useState(0);
  const [onlineCount, setOnlineCount] = useState(1);
  const [remoteFocusedIds, setRemoteFocusedIds] = useState([]);
  const [syncStatus, setSyncStatus] = useState({ mode: 'local', label: '連線中...' });
  const [focusedRobot, setFocusedRobot] = useState(null);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [toastMessage, setToastMessage] = useState('');
  const [theme, setTheme] = useState('day'); // 'day' | 'night'

  const showToast = useCallback((msg) => {
    setToastMessage(msg);
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    toastTimerRef.current = setTimeout(() => {
      setToastMessage('');
    }, 3000);
  }, []);

  // 初始化 3D 廣場引擎與 Supabase Realtime（Postgres Changes + Presence + Broadcast）
  useEffect(() => {
    const container = canvasWrapRef.current;
    if (!container) return;

    const engine = new PlazaEngine(container, {
      onFocusChange: (robotData) => {
        setFocusedRobot(robotData);
        // 廣播目前點擊聚焦的機器人 ID（取消聚焦時傳 null）
        plazaClientRef.current?.broadcastFocus(robotData?.id || null);
        if (robotData) {
          setDrawerOpen(false);
        }
      },
      // 每幀直接以 GPU transform 更新對話框、懸停名牌與他人「瀏覽中」標籤（零 React 重繪）
      onOverlayUpdate: ({ bubbleScreen, feetScreen, hoverInfo, remoteBadges }) => {
        const bubbleEl = bubbleRef.current;
        const tailEl = bubbleTailRef.current;
        if (bubbleEl && tailEl && bubbleScreen) {
          const bubbleW = bubbleEl.offsetWidth || 330;
          const bubbleH = bubbleEl.offsetHeight || 210;
          const margin = 16;

          let left = bubbleScreen.x - bubbleW / 2;
          left = Math.max(margin, Math.min(window.innerWidth - bubbleW - margin, left));

          let top = bubbleScreen.y - bubbleH - 18;
          let tailOnTop = false;
          if (top < margin + 56 && feetScreen) {
            top = Math.min(window.innerHeight - bubbleH - margin, feetScreen.y + 20);
            tailOnTop = true;
          }

          bubbleEl.classList.toggle('tail-top', tailOnTop);
          bubbleEl.style.transform = `translate3d(${Math.round(left)}px, ${Math.round(top)}px, 0)`;

          const tailX = Math.max(28, Math.min(bubbleW - 28, bubbleScreen.x - left));
          tailEl.style.left = `${Math.round(tailX)}px`;
        }

        const tagEl = hoverTagRef.current;
        if (tagEl) {
          if (hoverInfo) {
            tagEl.textContent = hoverInfo.title;
            tagEl.style.transform = `translate3d(${Math.round(hoverInfo.x)}px, ${Math.round(hoverInfo.y - 8)}px, 0) translate(-50%, -100%)`;
            tagEl.classList.remove('is-hidden');
          } else {
            tagEl.classList.add('is-hidden');
          }
        }

        // 更新其他線上訪客正在聚焦的機器人「瀏覽中」極簡標籤座標
        const badgeEls = remoteBadgeElsRef.current;
        if (badgeEls.size > 0) {
          const visibleIds = new Set();
          if (Array.isArray(remoteBadges)) {
            for (let i = 0; i < remoteBadges.length; i++) {
              const b = remoteBadges[i];
              const el = badgeEls.get(b.id);
              if (!el) continue;
              visibleIds.add(b.id);
              el.style.transform = `translate3d(${Math.round(b.x)}px, ${Math.round(b.y - 6)}px, 0) translate(-50%, -100%)`;
              el.classList.remove('is-hidden');
            }
          }
          for (const [id, el] of badgeEls.entries()) {
            if (!visibleIds.has(id)) {
              el.classList.add('is-hidden');
            }
          }
        }
      },
    });
    engineRef.current = engine;

    // 載入使用者上次偏好的白天／夜間模式
    try {
      const savedTheme = window.localStorage.getItem(THEME_STORAGE_KEY);
      if (savedTheme === 'night' || savedTheme === 'day') {
        setTheme(savedTheme);
        engine.setTheme(savedTheme);
      }
    } catch {
      // 忽略隱私模式存取限制
    }

    const client = connectSupabasePlaza({
      onRobotsChange: (robots) => {
        engine.syncRobots(robots);
        setRobotCount(robots.length);
      },
      onStatusChange: (status) => {
        setSyncStatus(status);
      },
      onOnlineCountChange: (count) => {
        setOnlineCount(count);
      },
      onRemoteFocusChange: (idSet) => {
        engine.setRemoteFocusedIds(idSet);
        setRemoteFocusedIds(Array.from(idSet));
      },
    });
    plazaClientRef.current = client;

    return () => {
      client.disconnect();
      plazaClientRef.current = null;
      engine.dispose();
      engineRef.current = null;
      if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    };
  }, []);

  // 同步抽屜狀態給 3D 引擎
  useEffect(() => {
    engineRef.current?.setDrawerOpen(drawerOpen);
  }, [drawerOpen]);

  // 同步白天／夜間模式至 HTML data-theme 與 3D 引擎
  useEffect(() => {
    document.documentElement.dataset.theme = theme === 'night' ? 'dark' : 'light';
    engineRef.current?.setTheme(theme);
  }, [theme]);

  const handleToggleTheme = useCallback(() => {
    setTheme((prev) => {
      const next = prev === 'day' ? 'night' : 'day';
      try {
        window.localStorage.setItem(THEME_STORAGE_KEY, next);
      } catch {
        // 忽略
      }
      return next;
    });
  }, []);

  // Esc 鍵收合選單或取消聚焦
  useEffect(() => {
    const onKeyDown = (e) => {
      if (e.key !== 'Escape') return;
      if (drawerOpen) {
        setDrawerOpen(false);
      } else if (focusedRobot) {
        engineRef.current?.clearFocus({ resetCamera: true });
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [drawerOpen, focusedRobot]);

  const handleResetCamera = useCallback(() => {
    engineRef.current?.resetCamera();
  }, []);

  const handleCloseBubble = useCallback(() => {
    engineRef.current?.clearFocus({ resetCamera: true });
  }, []);

  const handleCreateRobot = useCallback(
    async (data) => {
      try {
        if (!plazaClientRef.current) {
          throw new Error('資料服務尚未初始化');
        }
        const created = await plazaClientRef.current.createRobot(data);
        showToast(`「${created.title}」的機器人已降落展示廣場！`);
      } catch (err) {
        console.error('[Showcase] 建立機器人失敗：', err);
        showToast('儲存失敗，請檢查網路或 Supabase robots 資料表權限設定');
        throw err;
      }
    },
    [showToast]
  );

  return (
    <>
      <main
        ref={canvasWrapRef}
        className="canvas-container"
        aria-label="3D 期末作品互動展示廣場"
      />

      <header className="hud-header">
        <div className="brand-card">
          <div className="brand-kicker">INTERDISCIPLINARY MEDIA DESIGN · FINAL SHOWCASE</div>
          <h1 className="brand-title">跨領域媒材整合程式設計</h1>
          <div className="brand-meta">
            <span className="meta-pill">
              <span className="meta-label">場上機器人</span>
              <strong>{robotCount}</strong>
            </span>
            <span className="meta-pill online-pill" title="目前同時在線上逛展的人數">
              <span className="online-dot" aria-hidden="true" />
              <span className="meta-label">線上逛展</span>
              <strong>{onlineCount} 人</strong>
            </span>
            <span
              className={`sync-badge${
                syncStatus.mode === 'supabase' || syncStatus.mode === 'server-api'
                  ? ' is-cloud'
                  : ''
              }`}
              title="資料庫連線狀態"
            >
              <span className="sync-dot" />
              <span>{syncStatus.label}</span>
            </span>
            <button
              className="icon-text-btn"
              type="button"
              title="重置為 45° 俯視視角"
              onClick={handleResetCamera}
            >
              重置視角
            </button>
          </div>
        </div>
      </header>

      <div className="hud-actions">
        <button
          className="btn-theme"
          type="button"
          aria-pressed={theme === 'night'}
          title={theme === 'night' ? '切換回白天模式' : '切換為夜間模式'}
          onClick={handleToggleTheme}
        >
          <span className="theme-icon" aria-hidden="true">
            {theme === 'night' ? '☀' : '☾'}
          </span>
          <span>{theme === 'night' ? '白天模式' : '夜間模式'}</span>
        </button>

        <button
          className="btn-primary"
          type="button"
          aria-expanded={drawerOpen}
          aria-controls="creator-drawer"
          onClick={() => setDrawerOpen((prev) => !prev)}
        >
          ＋ 新增我的作品機器人
        </button>
      </div>

      <footer className="hud-hint" aria-hidden="true">
        <span>左鍵拖曳旋轉</span>
        <span className="hint-sep">·</span>
        <span>滾輪縮放視角</span>
        <span className="hint-sep">·</span>
        <span>點擊機器人瀏覽作品</span>
      </footer>

      {/* 其他線上訪客正在聚焦的機器人「瀏覽中」極簡頭頂標籤 */}
      {remoteFocusedIds.map((robotId) => (
        <div
          key={robotId}
          ref={(el) => {
            if (el) {
              remoteBadgeElsRef.current.set(robotId, el);
            } else {
              remoteBadgeElsRef.current.delete(robotId);
            }
          }}
          className="remote-viewing-badge is-hidden"
          aria-hidden="true"
        >
          <span className="remote-viewing-dot" />
          <span>瀏覽中</span>
        </div>
      ))}

      <div ref={hoverTagRef} className="hover-tag is-hidden" />

      <SpeechBubble
        bubbleRef={bubbleRef}
        tailRef={bubbleTailRef}
        robot={focusedRobot}
        onClose={handleCloseBubble}
      />

      <CreatorDrawer
        isOpen={drawerOpen}
        onClose={() => setDrawerOpen(false)}
        onCreate={handleCreateRobot}
        theme={theme}
      />

      {toastMessage && (
        <div className="toast" role="status" aria-live="polite">
          {toastMessage}
        </div>
      )}
    </>
  );
}
