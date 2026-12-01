import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { Suspense } from 'react';

import { findOption, REPORT_CATEGORIES } from '@shared/categories';
import {
  type AlertDetails,
  alertConfirmation,
  alertTitle,
  QUORUM_RADIUS_M,
  shareMessage,
  sortedCategories,
} from '@shared/dossier';
import {
  buildCallScript,
  CALL_INTRO,
  EMERGENCY_NUMBERS,
  FORMAL_COMPLAINT_TEXT,
  FORMAL_COMPLAINT_TITLE,
} from '@shared/legal';

import { getAlert } from '@/lib/alert';
import { formatDay, formatMoment } from '@/lib/format';
import { siteUrl } from '@/lib/site';

import { AutoRefresh } from './AutoRefresh';
import { CopyButton, ShareButton } from './ClientButtons';
import styles from './dossier.module.css';
import { RegionMap } from './RegionMap';

type Props = { params: Promise<{ id: string }> };

/**
 * Pré-visualização do link (WhatsApp etc.): título, descrição e imagem
 * (opengraph-image.tsx). Só o PICO de moradores, que é sempre >= 6 — nenhum
 * número abaixo do k-anonimato. Nunca localização.
 */
export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { id } = await params;
  let alert: AlertDetails | null = null;
  try {
    alert = await getAlert(id);
  } catch {
    // Sem dados agora: metadata genérica.
  }
  if (!alert) return { title: 'Dossiê' };

  const title = `Perturbação do sossego · ${alertTitle(alert)}`;
  const description = alert.is_active
    ? `Ocorrência registrada por ${alert.peak_users} moradores no app Cidade em Paz.`
    : `Ocorrência registrada por ${alert.peak_users} moradores no app Cidade em Paz (encerrada).`;
  return {
    title,
    description,
    openGraph: { title, description, type: 'website', locale: 'pt_BR', siteName: 'Cidade em Paz' },
  };
}

// Rota "/alerta/<id>": Dossiê público. Os parâmetros da rota são dados de execução,
// então o conteúdo fica dentro de <Suspense> (exigência do Next 16 com Cache Components).
export default function AlertPage({ params }: Props) {
  return (
    <main className={styles.main}>
      <Suspense fallback={<p className={styles.muted}>Carregando o Dossiê…</p>}>
        <Dossier params={params} />
      </Suspense>
    </main>
  );
}

async function Dossier({ params }: Props) {
  const { id } = await params;

  let alert: AlertDetails | null;
  try {
    alert = await getAlert(id);
  } catch {
    return (
      <section className={styles.card}>
        <h1 className={styles.title}>Não foi possível carregar</h1>
        <p className={styles.muted}>Tente de novo em instantes.</p>
        <AutoRefresh />
      </section>
    );
  }
  if (!alert) notFound();

  const now = new Date();
  const categories = sortedCategories(alert);
  const confirmation = alertConfirmation(alert, formatDay);
  const script = buildCallScript({ neighborhood: alert.neighborhood, confirmation });
  const pageUrl = new URL(`/alerta/${alert.id}`, siteUrl()).toString();

  return (
    <>
      <section className={styles.card}>
        <span className={alert.is_active ? styles.badgeActive : styles.badgeEnded}>
          {alert.is_active ? '● Ativo agora' : 'Encerrado'}
        </span>
        <h1 className={styles.title}>{alertTitle(alert)}</h1>
        <p className={styles.muted}>
          Começou {formatMoment(alert.created_at, now)} · último relato{' '}
          {formatMoment(alert.last_report_at, now)} (horário de Brasília)
        </p>
      </section>

      {/* Regra 8: só a área aproximada (centro de exibição da 0009), sem marcador. */}
      <RegionMap
        lat={alert.lat}
        lng={alert.lng}
        radiusM={QUORUM_RADIUS_M}
        neighborhood={alert.neighborhood}
      />

      {/* Regra 15: número só quando soma (>= K); nunca "poucos" nem "nenhum". */}
      <section className={styles.stats}>
        {alert.users_last_hour !== null ? (
          <Stat value={String(alert.users_last_hour)} label="moradores na última hora" />
        ) : alert.is_active ? (
          <Stat value="Ativo agora" label="alerta em andamento na região" />
        ) : null}
        <Stat value={String(alert.peak_users)} label="moradores no pico do alerta" />
      </section>

      {/* Regra 12: contagem absoluta por fonte; sem fontes listáveis, a seção some. */}
      {categories.length > 0 ? (
        <section className={styles.card}>
          <h2 className={styles.sectionTitle}>Fontes do barulho</h2>
          <ul className={styles.list}>
            {categories.map(({ category, total }) => {
              const option = findOption(REPORT_CATEGORIES, category);
              return (
                <li key={category} className={styles.row}>
                  <span>
                    {option?.emoji} {option?.label ?? category}
                  </span>
                  <strong>
                    {total} {total === 1 ? 'morador' : 'moradores'}
                  </strong>
                </li>
              );
            })}
          </ul>
          <p className={styles.caption}>
            Cada morador pode indicar mais de uma fonte. Algumas fontes podem não aparecer, para
            proteger quem relatou.
          </p>
        </section>
      ) : null}

      {/* Regra 14: ligar para a polícia, com o script. */}
      <section className={styles.callBox}>
        <h2 className={styles.sectionTitle}>📞 Ligar para a polícia</h2>
        <p className={styles.muted}>{CALL_INTRO}</p>
        <div className={styles.callRow}>
          {EMERGENCY_NUMBERS.map((item) => (
            <a key={item.number} className={styles.callButton} href={`tel:${item.number}`}>
              <span className={styles.callLabel}>{item.label}</span>
              <span className={styles.callDescription}>{item.description}</span>
            </a>
          ))}
        </div>
        <details className={styles.details}>
          <summary>📋 O que falar na ligação</summary>
          <p className={styles.script}>{script}</p>
          <p className={styles.caption}>Complete os trechos entre colchetes ao falar.</p>
          <CopyButton text={script} />
        </details>
        <details className={styles.details}>
          <summary>📝 {FORMAL_COMPLAINT_TITLE}</summary>
          {FORMAL_COMPLAINT_TEXT.map((paragraph) => (
            <p key={paragraph}>{paragraph}</p>
          ))}
        </details>
      </section>

      <ShareButton message={shareMessage(alert, null, formatDay)} url={pageUrl} />
      <AutoRefresh />

      <p className={styles.footer}>
        Dossiê gerado por moradores no app Cidade em Paz. Os relatos são sigilosos: nenhum
        nome nem endereço é mostrado.
      </p>
    </>
  );
}

function Stat({ value, label }: { value: string; label: string }) {
  return (
    <div className={styles.stat}>
      <span className={styles.statValue}>{value}</span>
      <span className={styles.caption}>{label}</span>
    </div>
  );
}
