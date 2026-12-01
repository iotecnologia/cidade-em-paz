import path from 'node:path';

import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  // Modelo de cache do Next 16 ('use cache' + cacheLife). Veio do create-next-app.
  cacheComponents: true,
  partialPrefetching: true,

  // A raiz do Turbopack é a raiz do repositório: só assim o site enxerga a pasta
  // /shared (textos jurídicos e categorias, fonte única com o app).
  turbopack: {
    root: path.join(__dirname, '..'),
  },

  // Cabeçalhos básicos de segurança em todas as páginas.
  async headers() {
    return [
      {
        source: '/:path*',
        headers: [
          { key: 'X-Frame-Options', value: 'DENY' },
          { key: 'X-Content-Type-Options', value: 'nosniff' },
          { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
        ],
      },
      {
        // Página do captcha (regra 5): só o app a abre, numa WebView, como página
        // principal. Nenhum site pode embuti-la em iframe para tentar obter o token.
        source: '/captcha',
        headers: [
          { key: 'Content-Security-Policy', value: "frame-ancestors 'none'" },
          { key: 'X-Frame-Options', value: 'DENY' },
        ],
      },
    ];
  },
};

export default nextConfig;
