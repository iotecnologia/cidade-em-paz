import type { Metadata, Viewport } from 'next';
import type { ReactNode } from 'react';

import { siteUrl } from '@/lib/site';

import './globals.css';

export const metadata: Metadata = {
  metadataBase: siteUrl(),
  title: { default: 'Cidade em Paz', template: '%s · Cidade em Paz' },
  description: 'Denúncia coletiva e sigilosa de perturbação do sossego.',
  // Decisão da 5c: os Dossiês não aparecem em buscadores. O link continua
  // funcionando para quem o recebe.
  robots: { index: false, follow: false },
};

export const viewport: Viewport = {
  // A barra do navegador acompanha o tema claro/escuro.
  themeColor: [
    { media: '(prefers-color-scheme: light)', color: '#f4f6f8' },
    { media: '(prefers-color-scheme: dark)', color: '#0b0f14' },
  ],
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="pt-BR">
      <body>{children}</body>
    </html>
  );
}
