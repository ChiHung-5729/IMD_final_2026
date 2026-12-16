/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  outputFileTracingRoot: process.cwd(),
  // Three.js 為純前端 ESM 套件，啟用 transpilePackages 確保打包最佳化
  transpilePackages: ['three'],
};

export default nextConfig;
