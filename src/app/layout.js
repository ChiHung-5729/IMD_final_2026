import './globals.css';

export const metadata = {
  title: '跨領域媒材整合程式設計 — 期末作品 3D 展示廣場',
  description:
    '《跨領域媒材整合程式設計》課程期末作品 3D 三渲二互動展示廣場，支援即時新增自訂機器人與作品導覽。',
};

export default function RootLayout({ children }) {
  return (
    <html lang="zh-Hant">
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous" />
        <link
          href="https://fonts.googleapis.com/css2?family=Noto+Sans+TC:wght@400;500;700&family=Space+Grotesk:wght@500;700&display=swap"
          rel="stylesheet"
        />
      </head>
      <body>{children}</body>
    </html>
  );
}
