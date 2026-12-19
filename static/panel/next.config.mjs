/** @type {import('next').NextConfig} */
export default {
  output: 'export',
  distDir: process.env.NEXT_PUBLIC_FORGE === '1' ? 'forge-dist' : '.next',
  experimental: { externalDir: true },
  devIndicators: false,
  images: { unoptimized: true },
  reactStrictMode: true,
  webpack(config) {
    if (process.env.NEXT_PUBLIC_FORGE === '1' && config.output.publicPath === '/_next/') {
      config.output.publicPath = './_next/';
    }
    return config;
  },
};
