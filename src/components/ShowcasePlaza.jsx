'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { PlazaEngine } from '../three/plazaEngine';
import { connectSupabasePlaza } from '../lib/supabase-client';
import CreatorDrawer from './CreatorDrawer';
import SpeechBubble from './SpeechBubble';

const THEME_STORAGE_KEY = 'showcase_plaza_theme_v1';
// 暫時隱藏「＋ 新增我的作品機器人」按鈕與新增抽屜；之後要重新開放時改成 true 即可
const ALLOW_CREATE_ROBOT = false;

export default function ShowcasePlaza() {
  const canvasWrapRef = useRef(null);
  const engineRef = useRef(null);
  const plazaClientRef = useRef(null);
  const hoverTagRef = useRef(null);
  const remoteBadgeElsRef = useRef(new Map());
  const toastTimerRef = useRef(null);

  const [robotCount, setRobotCount] = useState(0);
  const [onlineCount, setOnlineCount] = useState(1);
  const [remoteFocusedIds, setRemoteFocusedIds] = useState([]);
  const [syncStatus, setSyncStatus] = useState({ mode: 'local', label: '連線中...' });
  const [focusedRobot, setFocusedRobot] = useState(null);
  const [focusMeta, setFocusMeta] = useState(null);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [hudMenuOpen, setHudMenuOpen] = useState(false);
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
      onFocusChange: (robotData, meta = null) => {
        setFocusedRobot(robotData);
        setFocusMeta(meta);
        // 廣播目前點擊聚焦的機器人 ID（取消聚焦時傳 null）
        plazaClientRef.current?.broadcastFocus(robotData?.id || null);
        if (robotData) {
          setDrawerOpen(false);
        }
      },
      // 每幀直接以 GPU transform 更新懸停名牌與他人「瀏覽中」標籤（零 React 重繪）
      onOverlayUpdate: ({ hoverInfo, remoteBadges }) => {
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
        engine.setTheme(savedTheme, { immediate: true });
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

  // 鍵盤快捷鍵：Esc 收合選單／取消聚焦；← / → 在聚焦作品間平滑巡展
  useEffect(() => {
    const onKeyDown = (e) => {
      const tag = e.target?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || e.target?.isContentEditable) {
        if (e.key !== 'Escape') return;
      }
      if (e.key === 'Escape') {
        if (drawerOpen) {
          setDrawerOpen(false);
        } else if (focusedRobot) {
          engineRef.current?.clearFocus({ resetCamera: true });
        }
      } else if (focusedRobot && !drawerOpen && e.key === 'ArrowLeft') {
        e.preventDefault();
        engineRef.current?.focusAdjacentRobot(-1);
      } else if (focusedRobot && !drawerOpen && e.key === 'ArrowRight') {
        e.preventDefault();
        engineRef.current?.focusAdjacentRobot(1);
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

  const handlePrevRobot = useCallback(() => {
    engineRef.current?.focusAdjacentRobot(-1);
  }, []);

  const handleNextRobot = useCallback(() => {
    engineRef.current?.focusAdjacentRobot(1);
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
        <div className={`brand-card${hudMenuOpen ? ' is-expanded' : ''}`}>
          <button
            className="brand-toggle-row"
            type="button"
            aria-expanded={hudMenuOpen}
            aria-controls="hud-status-menu"
            title={hudMenuOpen ? '收合狀態選單' : '展開狀態與視角選單'}
            onClick={() => setHudMenuOpen((prev) => !prev)}
          >
            <div className="brand-titles">
              <div className="brand-kicker">INTERDISCIPLINARY MEDIA DESIGN · FINAL SHOWCASE</div>
              <h1 className="brand-title">A USEFUL TOOL</h1>
            </div>
            <span className="brand-chevron" aria-hidden="true">
              ▾
            </span>
          </button>

          {hudMenuOpen && (
            <div id="hud-status-menu" className="brand-meta">
              <span className="meta-pill">
                <span className="meta-label">場上機器人</span>
                <strong>{robotCount}</strong>
              </span>
              <span className="meta-pill online-pill" title="目前同時在線上的人數">
                <span className="online-dot" aria-hidden="true" />
                <span className="meta-label">線上</span>
                <strong>{onlineCount} 人</strong>
              </span>
              <span
                className={`sync-badge${syncStatus.mode === 'supabase' || syncStatus.mode === 'server-api'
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
          )}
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

        {ALLOW_CREATE_ROBOT && (
          <button
            className="btn-primary"
            type="button"
            aria-expanded={drawerOpen}
            aria-controls="creator-drawer"
            onClick={() => setDrawerOpen((prev) => !prev)}
          >
            ＋ 新增我的作品機器人
          </button>
        )}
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
        robot={focusedRobot}
        focusMeta={focusMeta}
        onPrev={handlePrevRobot}
        onNext={handleNextRobot}
        onClose={handleCloseBubble}
      />

      {ALLOW_CREATE_ROBOT && (
        <CreatorDrawer
          isOpen={drawerOpen}
          onClose={() => setDrawerOpen(false)}
          onCreate={handleCreateRobot}
          theme={theme}
        />
      )}

      {toastMessage && (
        <div className="toast" role="status" aria-live="polite">
          {toastMessage}
        </div>
      )}
    </>
  );
}
