import type { Session } from '@supabase/supabase-js';

import { supabase } from './supabase';

/**
 * Token do captcha (Cloudflare Turnstile) para o login anônimo.
 *
 * TODO (Passo 5): o Turnstile no React Native exige uma WebView carregando uma página
 * hospedada no nosso domínio web. Quando a página existir, esta função vai abrir o
 * desafio e devolver o token. Até lá o captcha fica DESLIGADO no painel do Supabase
 * (Authentication > Attack Protection) e esta função devolve undefined.
 */
export async function getCaptchaToken(): Promise<string | undefined> {
  return undefined;
}

/**
 * Garante que existe uma sessão do Supabase.
 * - Se já há sessão salva no aparelho, reaproveita (o mesmo usuário anônimo de antes).
 * - Se não há, cria um usuário anônimo novo com signInAnonymously().
 *
 * A identidade é só o token da sessão: o backend usa auth.uid(). O app não gera
 * nem envia nenhum identificador de dispositivo.
 */
export async function ensureAnonymousSession(captchaToken?: string): Promise<Session> {
  const { data, error } = await supabase.auth.getSession();
  if (error) throw error;
  if (data.session) return data.session;

  const { data: signIn, error: signInError } = await supabase.auth.signInAnonymously({
    options: { captchaToken },
  });
  if (signInError) throw signInError;
  if (!signIn.session) throw new Error('O Supabase não devolveu uma sessão.');

  return signIn.session;
}
