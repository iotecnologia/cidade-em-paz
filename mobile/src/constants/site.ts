// Site público do Dossiê (Next.js na Vercel — Passo 5c).
//
// TODO(5c): definir a URL base quando o domínio existir (ex.: 'https://<domínio>').
// Enquanto for null, o compartilhamento vai só com o texto, sem link: um link para um
// domínio que ainda não é nosso poderia levar a um site de terceiros.
export const PUBLIC_SITE_URL: string | null = null;

/**
 * Política de privacidade (pendência LGPD, CLAUDE.md seção 6).
 * TODO: preencher quando o texto existir. Enquanto for null, o item não aparece no menu.
 */
export const PRIVACY_POLICY_URL: string | null = null;

/** Link público de um Dossiê, ou null enquanto o site não existir. */
export function alertPublicUrl(alertId: string): string | null {
  return PUBLIC_SITE_URL ? `${PUBLIC_SITE_URL}/alerta/${alertId}` : null;
}
