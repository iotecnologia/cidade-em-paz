// URL base do site, para links absolutos e para o Open Graph (WhatsApp).
// NEXT_PUBLIC_SITE_URL tem prioridade (domínio próprio, quando existir); vazia, usa o
// domínio de produção que a Vercel informa; sem nenhum dos dois (local), localhost.
export function siteUrl(): URL {
  const configured = process.env.NEXT_PUBLIC_SITE_URL?.trim();
  if (configured) return new URL(configured);
  const vercel = process.env.VERCEL_PROJECT_PRODUCTION_URL?.trim();
  if (vercel) return new URL(`https://${vercel}`);
  return new URL('http://localhost:3000');
}
