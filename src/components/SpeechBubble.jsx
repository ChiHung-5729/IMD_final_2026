'use client';

import { MODEL_LABELS } from '../lib/robotStore';

/**
 * 2D 漫畫插畫對話框：座標直接由 3D 引擎每幀以 GPU transform 更新，完全不觸發 React 重繪
 */
export default function SpeechBubble({ bubbleRef, tailRef, robot, onClose }) {
  return (
    <aside
      ref={bubbleRef}
      className={`speech-bubble${robot ? '' : ' is-hidden'}`}
      role="dialog"
      aria-modal="false"
      aria-labelledby="bubble-title"
    >
      <div className="bubble-header">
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
        <button
          className="btn-icon-close"
          type="button"
          aria-label="關閉作品介紹"
          onClick={onClose}
        >
          ✕
        </button>
      </div>

      <h2 id="bubble-title" className="bubble-title">
        {robot?.title || ''}
      </h2>
      <p className="bubble-desc">{robot?.description || ''}</p>

      <div className="bubble-footer">
        <a
          className="btn-visit"
          href={robot?.url || '#'}
          target="_blank"
          rel="noopener noreferrer"
        >
          前往作品網頁 <span aria-hidden="true">↗</span>
        </a>
      </div>

      <div ref={tailRef} className="bubble-tail" aria-hidden="true" />
    </aside>
  );
}
