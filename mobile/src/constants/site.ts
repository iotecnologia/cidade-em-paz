// Site público do Dossiê (Next.js na Vercel — /web, Passo 5c).
//
// A URL base vem de EXPO_PUBLIC_SITE_URL (mobile/.env; nos builds do EAS, nas variáveis
// do EAS). Hoje é o endereço *.vercel.app; com o domínio próprio, basta trocar a variável.
// Vazia: o compartilhamento vai só com o texto, sem link.
const configuredSiteUrl = process.env.EXPO_PUBLIC_SITE_URL?.trim().replace(/\/+$/, '');
export const PUBLIC_SITE_URL: string | null = configuredSiteUrl ? configuredSiteUrl : null;

/**
 * Política de privacidade (pendência LGPD, CLAUDE.md seção 6).
 * TODO: preencher quando o texto existir. Enquanto for null, o item não aparece no menu.
 */
export const PRIVACY_POLICY_URL: string | null = null;

/** Link público de um Dossiê, ou null enquanto o site não existir. */
export function alertPublicUrl(alertId: string): string | null {
  return PUBLIC_SITE_URL ? `${PUBLIC_SITE_URL}/alerta/${alertId}` : null;
}
