'use client';

import { useEffect, useRef } from 'react';

/**
 * Widget do Cloudflare Turnstile no modo Gerenciado, aparência "interaction-only":
 * fica invisível e só se desenha se a Cloudflare pedir uma interação.
 *
 * Tudo o que acontece é avisado ao app pelo postMessage da WebView
 * (window.ReactNativeWebView). A página não guarda nada (sem cookies nossos,
 * sem localStorage, sem analytics) e nunca envia o token a outro lugar.
 *
 * Mensagens enviadas ao app (JSON):
 *   { type: 'token', token }      → deu certo; o app usa no signInAnonymously
 *   { type: 'interactive' }       → a Cloudflare vai pedir interação: mostrar o cartão
 *   { type: 'interactive-done' }  → interação terminou: esconder o cartão
 *   { type: 'expired' }           → token venceu antes de ser usado
 *   { type: 'error', code }       → falhou (o app mostra a tela de erro acolhedora)
 */

const SCRIPT_URL = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';

// Tipos mínimos do que usamos da API do Turnstile e da ponte da WebView.
type TurnstileOptions = {
  sitekey: string;
  theme: 'light' | 'dark';
  language: string;
  appearance: 'interaction-only';
  callback: (token: string) => void;
  'error-callback': (code: string) => boolean;
  'expired-callback': () => void;
  'timeout-callback': () => void;
  'unsupported-callback': () => void;
  'before-interactive-callback': () => void;
  'after-interactive-callback': () => void;
};

declare global {
  interface Window {
    turnstile?: {
      render: (container: HTMLElement, options: TurnstileOptions) => string;
      remove: (widgetId: string) => void;
    };
    ReactNativeWebView?: { postMessage: (message: string) => void };
  }
}

type AppMessage =
  | { type: 'token'; token: string }
  | { type: 'interactive' }
  | { type: 'interactive-done' }
  | { type: 'expired' }
  | { type: 'error'; code: string };

function sendToApp(message: AppMessage) {
  window.ReactNativeWebView?.postMessage(JSON.stringify(message));
}

// Carrega o script da Cloudflare uma única vez.
function loadScript(): Promise<void> {
  if (window.turnstile) return Promise.resolve();
  return new Promise((resolve, reject) => {
    const script = document.createElement('script');
    script.src = SCRIPT_URL;
    script.async = true;
    script.onload = () => resolve();
    script.onerror = () => reject(new Error('script'));
    document.head.appendChild(script);
  });
}

export function TurnstileWidget() {
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    // O app informa o tema escolhido nele (?tema=claro|escuro); sem isso, segue o aparelho.
    const tema = new URLSearchParams(window.location.search).get('tema');
    let theme: 'light' | 'dark' = window.matchMedia('(prefers-color-scheme: dark)').matches
      ? 'dark'
      : 'light';
    if (tema === 'claro') theme = 'light';
    if (tema === 'escuro') theme = 'dark';

    // Fundo transparente: quem desenha o cartão é o app.
    document.documentElement.style.background = 'transparent';
    document.body.style.background = 'transparent';

    const sitekey = process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY?.trim();
    if (!sitekey) {
      sendToApp({ type: 'error', code: 'no-site-key' });
      return;
    }

    let widgetId: string | undefined;
    let cancelled = false;

    loadScript()
      .then(() => {
        if (cancelled || !containerRef.current || !window.turnstile) return;
        widgetId = window.turnstile.render(containerRef.current, {
          sitekey,
          theme,
          language: 'pt-br',
          appearance: 'interaction-only',
          callback: (token) => sendToApp({ type: 'token', token }),
          'error-callback': (code) => {
            sendToApp({ type: 'error', code: String(code) });
            return true; // já tratado: o app decide se tenta de novo
          },
          'expired-callback': () => sendToApp({ type: 'expired' }),
          'timeout-callback': () => sendToApp({ type: 'error', code: 'timeout' }),
          'unsupported-callback': () => sendToApp({ type: 'error', code: 'unsupported' }),
          'before-interactive-callback': () => sendToApp({ type: 'interactive' }),
          'after-interactive-callback': () => sendToApp({ type: 'interactive-done' }),
        });
      })
      .catch(() => sendToApp({ type: 'error', code: 'script' }));

    return () => {
      cancelled = true;
      if (widgetId && window.turnstile) window.turnstile.remove(widgetId);
    };
  }, []);

  return (
    <main
      style={{
        minHeight: '100vh',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: 8,
      }}
    >
      <div ref={containerRef} />
    </main>
  );
}
