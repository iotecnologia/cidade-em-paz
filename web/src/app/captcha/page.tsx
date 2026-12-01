import type { Metadata } from 'next';

import { TurnstileWidget } from './TurnstileWidget';

// Página usada SÓ pelo app, dentro de uma WebView, no primeiro login (regra 5).
// Não é para pessoas navegarem: fora dos buscadores, sem rastreio, sem guardar nada.
export const metadata: Metadata = {
  title: 'Conectando',
  robots: { index: false, follow: false, nocache: true },
  referrer: 'no-referrer',
};

export default function CaptchaPage() {
  return <TurnstileWidget />;
}
