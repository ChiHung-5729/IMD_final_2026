/**
 * 機器人款式定義、精選色票與預設 4 隻範例作品資料
 * （雲端讀寫與即時同步請見 src/lib/supabase-client.js）
 */

export const MODEL_OPTIONS = [
  { id: 'wheeler', code: 'A', label: '圓球雙輪車', defaultColor: '#D7987D' },
  { id: 'subfish', code: 'B', label: '飛魚小潛艇', defaultColor: '#2E6B75' },
  { id: 'canister', code: 'C', label: '四足小罐頭', defaultColor: '#92C3BE' },
  { id: 'rabbit', code: 'D', label: '長耳兔機人', defaultColor: '#F9DED4' },
];

export const COLOR_SWATCHES = [
  { hex: '#D7987D', name: '暖陶赤褐' },
  { hex: '#2E6B75', name: '深海松綠' },
  { hex: '#92C3BE', name: '霧藍青綠' },
  { hex: '#F9DED4', name: '柔和杏桃粉' },
  { hex: '#EFF6F9', name: '冰霧瓷白' },
  { hex: '#C97A5D', name: '焙燒赤陶' },
  { hex: '#5D969D', name: '海霧青藍' },
  { hex: '#E8C4A2', name: '暖沙杏色' },
];

export const MODEL_LABELS = Object.fromEntries(MODEL_OPTIONS.map((m) => [m.id, m.label]));
export const MODEL_DEFAULT_COLORS = Object.fromEntries(
  MODEL_OPTIONS.map((m) => [m.id, m.defaultColor])
);

export const DEFAULT_SAMPLE_ROBOTS = [
  {
    id: 'sample-01',
    modelType: 'wheeler',
    color: '#D7987D',
    title: '林語晴 — 聲波地景 Soundscape',
    url: 'https://threejs.org/examples/',
    description:
      '透過麥克風即時擷取環境頻譜，將城市噪音轉譯為可探索的等高線地形與合成音景，讓觀眾用聲音雕刻數位空間。',
    createdAt: 1734000001000,
    isSample: true,
  },
  {
    id: 'sample-02',
    modelType: 'subfish',
    color: '#2E6B75',
    title: '陳柏宇 — 浮游氣候觀測艇',
    url: 'https://p5js.org/examples/',
    description:
      '串接即時氣象與海流開放資料，以動態線稿與聲響模擬深海氣流浮沉，打造詩意的跨媒材動態環境視覺。',
    createdAt: 1734000002000,
    isSample: true,
  },
  {
    id: 'sample-03',
    modelType: 'canister',
    color: '#92C3BE',
    title: '張心瑜 — 微觀苔蘚生態盒',
    url: 'https://developer.mozilla.org/zh-TW/',
    description:
      '結合手繪線稿貼圖與網頁互動粒子系統，模擬濕潤森林裡孢子飄散與機械小生物漫遊的緩慢節奏，邀請觀者放慢呼吸。',
    createdAt: 1734000003000,
    isSample: true,
  },
  {
    id: 'sample-04',
    modelType: 'rabbit',
    color: '#F9DED4',
    title: '許哲維 — 肢體共振合成器',
    url: 'https://tonejs.github.io/',
    description:
      '運用攝影機姿態偵測與 Web Audio API，將雙手律動與節奏轉化為多聲道復古電子音色，讓身體成為即時樂器。',
    createdAt: 1734000004000,
    isSample: true,
  },
];
