import { ImageResponse } from 'next/og';

import { type AlertDetails, alertTitle } from '@shared/dossier';

import { getAlert } from '@/lib/alert';

// Imagem da pré-visualização do link (WhatsApp etc.), 1200 × 630.
// Só: nome do app, "Perturbação do sossego", bairro ou "Região afetada", situação
// e o PICO de moradores (sempre >= 6, nunca abaixo do k-anonimato).
// NUNCA mapa nem coordenadas. Sem emoji: o gerador buscaria as figuras na internet.
export const alt = 'Dossiê de perturbação do sossego no app Cidade em Paz';
export const size = { width: 1200, height: 630 };
export const contentType = 'image/png';

const COLORS = {
  background: '#0B0F14',
  surface: '#151B23',
  text: '#E6E8EB',
  muted: '#9AA4B2',
  accent: '#F5A524',
  danger: '#F26B6B',
};

export default async function Image({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  let alert: AlertDetails | null = null;
  try {
    alert = await getAlert(id);
  } catch {
    // Sem dados agora: imagem genérica.
  }

  return new ImageResponse(
    (
      <div
        style={{
          width: '100%',
          height: '100%',
          display: 'flex',
          flexDirection: 'column',
          justifyContent: 'space-between',
          padding: '64px 72px',
          background: COLORS.background,
          color: COLORS.text,
          fontFamily: 'sans-serif',
        }}
      >
        <div style={{ display: 'flex', fontSize: 34, fontWeight: 700, color: COLORS.accent }}>
          Cidade em Paz
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
          <div style={{ display: 'flex', fontSize: 36, color: COLORS.muted }}>
            Perturbação do sossego
          </div>
          <div style={{ display: 'flex', fontSize: 72, fontWeight: 800, lineHeight: 1.1 }}>
            {alert ? alertTitle(alert) : 'Dossiê da região'}
          </div>
          {alert ? (
            <div style={{ display: 'flex', alignItems: 'center', gap: 20, marginTop: 8 }}>
              <div
                style={{
                  display: 'flex',
                  padding: '8px 22px',
                  borderRadius: 999,
                  fontSize: 30,
                  fontWeight: 700,
                  background: alert.is_active ? COLORS.danger : COLORS.surface,
                  color: alert.is_active ? COLORS.background : COLORS.text,
                }}
              >
                {alert.is_active ? 'Ativo agora' : 'Encerrado'}
              </div>
              <div style={{ display: 'flex', fontSize: 34 }}>
                {`${alert.peak_users} moradores registraram`}
              </div>
            </div>
          ) : null}
        </div>

        <div style={{ display: 'flex', fontSize: 26, color: COLORS.muted }}>
          Relatos sigilosos · nenhum nome nem endereço é mostrado
        </div>
      </div>
    ),
    size,
  );
}
