import path from 'node:path';
import type { NextConfig } from 'next';

const apiInternalUrl = (process.env.API_INTERNAL_URL ?? 'http://localhost:4000').replace(
  /\/+$/,
  '',
);

const nextConfig: NextConfig = {
  reactStrictMode: true,
  // Imagen Docker mínima (server.js autocontenido); la raíz del monorepo evita perder dependencias.
  output: 'standalone',
  outputFileTracingRoot: path.join(import.meta.dirname, '../..'),
  images: {
    // 85 para fotos grandes (panel del login), donde 75 deja bandas en los degradados oscuros.
    qualities: [75, 85],
  },
  async rewrites() {
    return [
      {
        source: '/api/:path*',
        destination: `${apiInternalUrl}/api/:path*`,
      },
    ];
  },
};

export default nextConfig;
