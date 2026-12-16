'use client';

import { useState } from 'react';
import RobotPreviewCanvas from './RobotPreviewCanvas';
import {
  MODEL_OPTIONS,
  COLOR_SWATCHES,
  MODEL_DEFAULT_COLORS,
} from '../lib/robotStore';
import { normalizeProjectUrl } from '../lib/supabase-client';

export default function CreatorDrawer({ isOpen, onClose, onCreate, theme = 'day' }) {
  const [modelType, setModelType] = useState('wheeler');
  const [color, setColor] = useState(MODEL_DEFAULT_COLORS.wheeler);
  const [userPickedColor, setUserPickedColor] = useState(false);

  const [title, setTitle] = useState('');
  const [url, setUrl] = useState('');
  const [description, setDescription] = useState('');
  const [errors, setErrors] = useState({});
  const [submitting, setSubmitting] = useState(false);

  const handleSelectModel = (id) => {
    setModelType(id);
    if (!userPickedColor && MODEL_DEFAULT_COLORS[id]) {
      setColor(MODEL_DEFAULT_COLORS[id]);
    }
  };

  const handlePickColor = (hex) => {
    setColor(hex.toUpperCase());
    setUserPickedColor(true);
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    const trimmedTitle = title.trim();
    const trimmedUrl = url.trim();
    const trimmedDesc = description.trim();

    const nextErrors = {};
    if (!trimmedTitle) nextErrors.title = '請輸入作者名稱';

    const { valid: isUrlValid, url: normalizedUrl } = normalizeProjectUrl(trimmedUrl);
    if (!trimmedUrl) {
      nextErrors.url = '請輸入網頁網址';
    } else if (!isUrlValid) {
      nextErrors.url = '請輸入有效網址（例：your-project.vercel.app 或 https://...）';
    }

    if (!trimmedDesc) {
      nextErrors.description = '請輸入 150 字以內的作品簡介';
    } else if (trimmedDesc.length > 150) {
      nextErrors.description = '作品簡介請控制在 150 字以內';
    }

    if (Object.keys(nextErrors).length > 0) {
      setErrors(nextErrors);
      return;
    }

    setSubmitting(true);
    try {
      await onCreate({
        modelType,
        color,
        title: trimmedTitle,
        url: normalizedUrl,
        description: trimmedDesc,
      });
      setTitle('');
      setUrl('');
      setDescription('');
      setErrors({});
      setUserPickedColor(false);
      onClose();
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <aside
      id="creator-drawer"
      className={`creator-drawer${isOpen ? ' is-open' : ''}`}
      aria-label="新增我的機器人"
      aria-hidden={!isOpen}
    >
      <div className="drawer-header">
        <div>
          <h2 className="drawer-title">新增我的機器人</h2>
          <p className="drawer-subtitle">自訂造型與色彩，將你的機器人派駐到廣場</p>
        </div>
        <button
          className="btn-icon-close"
          type="button"
          aria-label="收合側邊選單"
          onClick={onClose}
        >
          ✕
        </button>
      </div>

      <div className="drawer-body">
        <section className="preview-section" aria-label="機器人即時 3D 預覽">
          <RobotPreviewCanvas modelType={modelType} color={color} isOpen={isOpen} theme={theme} />
        </section>

        <form className="robot-form" onSubmit={handleSubmit} noValidate>
          <div className="form-group">
            <label className="form-label">1. 選擇機器人款式</label>
            <div className="model-selector" role="radiogroup" aria-label="機器人款式">
              {MODEL_OPTIONS.map((opt) => {
                const active = modelType === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    className={`model-option${active ? ' is-active' : ''}`}
                    role="radio"
                    aria-checked={active}
                    onClick={() => handleSelectModel(opt.id)}
                  >
                    <span className="model-code">{opt.code}</span>
                    <span className="model-name">{opt.label}</span>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="form-group">
            <div className="form-label-row">
              <label className="form-label" htmlFor="input-color">
                2. 主色塗裝
              </label>
              <code className="color-hex">{color}</code>
            </div>
            <div className="color-picker-row">
              <div className="color-swatches" role="radiogroup" aria-label="預設質感色票">
                {COLOR_SWATCHES.map((sw) => {
                  const active = color === sw.hex.toUpperCase();
                  return (
                    <button
                      key={sw.hex}
                      type="button"
                      className={`swatch${active ? ' is-active' : ''}`}
                      style={{ '--swatch': sw.hex }}
                      title={sw.name}
                      onClick={() => handlePickColor(sw.hex)}
                    />
                  );
                })}
              </div>
              <label className="custom-color-trigger" title="自訂任意色彩">
                <input
                  id="input-color"
                  type="color"
                  value={color}
                  aria-label="自訂機器人顏色"
                  onChange={(e) => handlePickColor(e.target.value)}
                />
                <span>自訂</span>
              </label>
            </div>
          </div>

          <div className="form-group">
            <label className="form-label" htmlFor="input-title">
              3. 作者名稱 <span className="required">*</span>
            </label>
            <input
              id="input-title"
              type="text"
              className={`form-input${errors.title ? ' is-invalid' : ''}`}
              placeholder="不一定要真名"
              maxLength={48}
              value={title}
              onChange={(e) => {
                setTitle(e.target.value);
                if (errors.title) setErrors((prev) => ({ ...prev, title: '' }));
              }}
              required
            />
            {errors.title && <p className="form-error">{errors.title}</p>}
          </div>

          <div className="form-group">
            <label className="form-label" htmlFor="input-url">
              4. 網址 URL <span className="required">*</span>
            </label>
            <input
              id="input-url"
              type="text"
              inputMode="url"
              className={`form-input${errors.url ? ' is-invalid' : ''}`}
              placeholder="your-project.vercel.app（未填協定將自動補上 https://）"
              value={url}
              onChange={(e) => {
                setUrl(e.target.value);
                if (errors.url) setErrors((prev) => ({ ...prev, url: '' }));
              }}
              required
            />
            {errors.url && <p className="form-error">{errors.url}</p>}
          </div>

          <div className="form-group">
            <div className="form-label-row">
              <label className="form-label" htmlFor="input-desc">
                5. 簡介 <span className="required">*</span>
              </label>
              <span className={`char-counter${description.length >= 150 ? ' is-limit' : ''}`}>
                {description.length} / 150
              </span>
            </div>
            <textarea
              id="input-desc"
              className={`form-textarea${errors.description ? ' is-invalid' : ''}`}
              rows={4}
              maxLength={150}
              placeholder="簡短介紹你的創作概念以及網頁功能（150 字以內）..."
              value={description}
              onChange={(e) => {
                setDescription(e.target.value.slice(0, 150));
                if (errors.description) setErrors((prev) => ({ ...prev, description: '' }));
              }}
              required
            />
            {errors.description && <p className="form-error">{errors.description}</p>}
          </div>

          <button type="submit" className="btn-primary btn-submit" disabled={submitting}>
            {submitting ? '派駐中...' : '派駐機器人到廣場'}
          </button>
        </form>
      </div>
    </aside>
  );
}
