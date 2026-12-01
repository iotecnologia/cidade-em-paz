'use client';

import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useState, useTransition } from 'react';

import styles from './dossier.module.css';

/** Recarrega a cada 60 s enquanto a página está aberta e visível (decisão da 5c). */
const AUTO_REFRESH_MS = 60_000;

function timeNow(): string {
  return new Date().toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
}

/**
 * Sem Realtime para visitantes do site (decisão da 5c: as conexões ficam para o app).
 * - recarrega sozinho a cada 60 s, só com a aba visível;
 * - recarrega ao voltar para a aba;
 * - botão "Atualizar".
 * O servidor guarda o Dossiê por 30 s, então várias pessoas atualizando ao mesmo
 * tempo não multiplicam as consultas ao banco.
 */
export function AutoRefresh() {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [updatedAt, setUpdatedAt] = useState<string | null>(null);

  const refresh = useCallback(() => {
    startTransition(() => {
      router.refresh();
      setUpdatedAt(timeNow());
    });
  }, [router]);

  useEffect(() => {
    setUpdatedAt(timeNow());
    const interval = setInterval(() => {
      if (document.visibilityState === 'visible') refresh();
    }, AUTO_REFRESH_MS);
    const onVisibility = () => {
      if (document.visibilityState === 'visible') refresh();
    };
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      clearInterval(interval);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [refresh]);

  return (
    <div className={styles.refresh}>
      <button type="button" className={styles.secondary} onClick={refresh} disabled={pending}>
        {pending ? 'Atualizando…' : 'Atualizar'}
      </button>
      {updatedAt ? (
        <p className={styles.caption}>Atualizado às {updatedAt} · atualiza sozinho a cada minuto</p>
      ) : null}
    </div>
  );
}
