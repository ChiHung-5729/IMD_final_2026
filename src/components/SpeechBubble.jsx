'use client';

import { useEffect, useRef, useState } from 'react';
import { MODEL_LABELS } from '../lib/robotStore';

const DESKTOP_W = 1280;
const DESKTOP_H = 720;

/**
 * 機器人右側雙層等寬（380px）卡片群組：
 * - 上方卡片：名稱＋理念對話框（附指向左側機器人的小尖角與關閉鍵）
 * - 下方卡片：等寬 16:9 網頁即時預覽視窗（1280x720 等比例縮放）＋「前往完整作品」按鈕
 * - 關閉或取消聚焦時立即將 iframe.src 清空為 "about:blank" 釋放背景效能
 */
export default function SpeechBubble({ robot, focusMeta, onPrev, onNext, onClose }) {
  const frameWrapRef = useRef(null);
  const iframeRef = useRef(null);

  const [scale, setScale] = useState(344 / DESKTOP_W);
  const [iframeLoading, setIframeLoading] = useState(false);

  // 依預覽框實際寬度即時計算 1280x720 -> 16:9 等比例縮放倍率
  useEffect(() => {
    const wrap = frameWrapRef.current;
    if (!wrap) return;

    const updateScale = () => {
      const w = wrap.clientWidth;
      if (w > 0) {
        setScale(w / DESKTOP_W);
      }
    };

    updateScale();
    if (typeof ResizeObserver !== 'undefined') {
      const ro = new ResizeObserver(updateScale);
      ro.observe(wrap);
      return () => ro.disconnect();
    }
    window.addEventListener('resize', updateScale);
    return () => window.removeEventListener('resize', updateScale);
  }, [robot]);

  // 取消聚焦或關閉時立刻設為 about:blank，終止背景 p5.js／互動網頁效能消耗
  useEffect(() => {
    const iframe = iframeRef.current;
    if (!iframe) return;

    if (robot?.url) {
      setIframeLoading(true);
      iframe.src = robot.url;
    } else {
      setIframeLoading(false);
      iframe.src = 'about:blank';
    }
  }, [robot?.id, robot?.url]);

  useEffect(() => {
    const iframe = iframeRef.current;
    return () => {
      if (iframe) {
        iframe.src = 'about:blank';
      }
    };
  }, []);

  const isOpen = Boolean(robot);
  const canNavigate = Boolean(focusMeta && focusMeta.total > 1);

  return (
    <div
      className={`focus-cards-stack${isOpen ? ' is-open' : ''}`}
      role="dialog"
      aria-modal="false"
      aria-hidden={!isOpen}
      aria-labelledby="bubble-title"
    >
      {/* 上方卡片：名稱＋理念對話框（與下方預覽卡左右等寬） */}
      <section className="robot-speech-bubble">
        <div className="bubble-top-row">
          <div className="bubble-identity">
            <span
              className="bubble-color-dot"
              style={{ backgroundColor: robot?.color || '#D7987D' }}
              aria-hidden="true"
            />
            <span className="bubble-model-tag">
              {MODEL_LABELS[robot?.modelType] || '展示機器人'}
            </span>
          </div>
          <div className="bubble-top-actions">
            {canNavigate && (
              <div className="bubble-nav-group" role="group" aria-label="切換瀏覽作品">
                <button
                  className="btn-icon-nav"
                  type="button"
                  aria-label="上一位作品（左方向鍵）"
                  title="上一位作品 (←)"
                  onClick={onPrev}
                >
                  ←
                </button>
                <span className="bubble-nav-counter" aria-live="polite">
                  {focusMeta.index}/{focusMeta.total}
                </span>
                <button
                  className="btn-icon-nav"
                  type="button"
                  aria-label="下一位作品（右方向鍵）"
                  title="下一位作品 (→)"
                  onClick={onNext}
                >
                  →
                </button>
              </div>
            )}
            <button
              className="btn-icon-close"
              type="button"
              aria-label="關閉作品介紹與預覽"
              onClick={onClose}
            >
              ✕
            </button>
          </div>
        </div>

        <h2 id="bubble-title" className="bubble-title">
          {robot?.title || ''}
        </h2>
        <p className="bubble-desc">{robot?.description || ''}</p>

        {/* 左側指向機器人的漫畫小尖角 */}
        <div className="bubble-tail-left" aria-hidden="true" />
      </section>

      {/* 下方卡片：等寬 16:9 網頁即時預覽視窗 ＋ 前往按鈕 */}
      <section className="preview-monitor-card" aria-label="作品網頁即時預覽">
        {/* 手機版左右並排時指向頭頂上方機器人的小尖角 */}
        <div className="monitor-tail-top" aria-hidden="true" />
        <div className="monitor-header">
          <span className="monitor-label">網頁即時預覽</span>
        </div>

        <div className="web-preview-block">
          <div ref={frameWrapRef} className="web-preview-frame">
            {isOpen && iframeLoading && (
              <div className="web-preview-loading" aria-hidden="true">
                載入網頁預覽中...
              </div>
            )}
            <iframe
              ref={iframeRef}
              className="web-preview-iframe"
              title={robot ? `${robot.title} 作品網頁即時預覽` : '作品預覽'}
              src="about:blank"
              width={DESKTOP_W}
              height={DESKTOP_H}
              style={{
                width: `${DESKTOP_W}px`,
                height: `${DESKTOP_H}px`,
                transform: `scale(${scale})`,
                transformOrigin: 'top left',
              }}
              sandbox="allow-scripts allow-same-origin allow-forms allow-popups"
              referrerPolicy="no-referrer"
              onLoad={() => {
                if (robot?.url) setIframeLoading(false);
              }}
            />
          </div>
          <p className="web-preview-hint">
            若部分外部網站限制嵌入無法顯示，請點擊下方按鈕開啟
          </p>
        </div>

        <a
          className="btn-visit"
          href={robot?.url || '#'}
          target="_blank"
          rel="noopener noreferrer"
        >
          前往完整作品 <span aria-hidden="true">↗</span>
        </a>
      </section>
    </div>
  );
}
