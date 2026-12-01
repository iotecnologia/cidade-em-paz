'use client';

import { useState } from 'react';

import styles from './dossier.module.css';

/** Copia o script da ligação, para a pessoa ler ou colar. */
export function CopyButton({ text }: { text: string }) {
  const [done, setDone] = useState(false);

  async function copy() {
    try {
      await navigator.clipboard.writeText(text);
      setDone(true);
      setTimeout(() => setDone(false), 2_000);
    } catch {
      // Navegador sem permissão de área de transferência: o texto continua na tela.
    }
  }

  return (
    <button type="button" className={styles.linkButton} onClick={() => void copy()}>
      {done ? 'Copiado ✓' : 'Copiar o script'}
    </button>
  );
}

/**
 * Compartilhar: usa a janela de compartilhar do celular quando existe; senão, copia
 * o texto com o link.
 */
export function ShareButton({ message, url }: { message: string; url: string }) {
  const [copied, setCopied] = useState(false);

  async function share() {
    if (typeof navigator.share === 'function') {
      try {
        await navigator.share({ text: message, url });
        return;
      } catch {
        // A pessoa fechou a janela: nada a fazer.
        return;
      }
    }
    try {
      await navigator.clipboard.writeText(`${message}\n${url}`);
      setCopied(true);
      setTimeout(() => setCopied(false), 2_000);
    } catch {
      // Sem área de transferência: nada a fazer.
    }
  }

  return (
    <button type="button" className={styles.primary} onClick={() => void share()}>
      {copied ? 'Link copiado ✓' : 'Compartilhar'}
    </button>
  );
}
