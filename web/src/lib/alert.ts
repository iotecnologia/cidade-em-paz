// Leitura do Dossiê para o site. Roda SÓ no servidor: as variáveis do Supabase não
// têm o prefixo NEXT_PUBLIC_, então nunca vão para o navegador.
import { createClient } from '@supabase/supabase-js';
import { cacheLife } from 'next/cache';

import { type AlertDetails, isAlertId } from '@shared/dossier';

/**
 * Busca o Dossiê pela RPC pública get_alert (papel anon; k-anonimato aplicado no
 * banco pelas migrações 0004/0006). Regra 1: nunca acessa tabelas, só a RPC.
 *
 * Cache de 30 s por alerta ('use cache' + cacheLife): se o link viralizar, o
 * Supabase recebe no máximo uma consulta a cada 30 s por Dossiê (por instância).
 * Devolve null se o alerta não existe. Erro de rede/servidor LANÇA erro, para não
 * ficar guardado no cache.
 */
export async function getAlert(id: string): Promise<AlertDetails | null> {
  'use cache';
  cacheLife({ stale: 30, revalidate: 30, expire: 300 });

  if (!isAlertId(id)) return null;

  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_PUBLISHABLE_KEY;
  if (!url || !key) {
    throw new Error('Configuração ausente: SUPABASE_URL e SUPABASE_PUBLISHABLE_KEY (veja .env.example).');
  }

  const supabase = createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });
  const { data, error } = await supabase.rpc('get_alert', { p_alert_id: id });
  if (error) throw new Error(`get_alert falhou: ${error.message}`);
  return (data ?? null) as AlertDetails | null;
}
