// Cliente Supabase do app, seguindo o quickstart oficial de Auth para React Native
// (supabase/supabase: examples/auth/quickstarts/react-native/lib/supabase.ts).
import 'react-native-url-polyfill/auto';

import AsyncStorage from '@react-native-async-storage/async-storage';
import { createClient } from '@supabase/supabase-js';
import { AppState, Platform } from 'react-native';

import type { Database } from '@/types/database';

// Variáveis EXPO_PUBLIC_* são embutidas no bundle no momento do build.
// Use aqui SOMENTE a chave publishable/anon — nunca a service_role.
const supabaseUrl = process.env.EXPO_PUBLIC_SUPABASE_URL;
const supabasePublishableKey = process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY;

if (!supabaseUrl || !supabasePublishableKey) {
  throw new Error(
    'Configuração ausente: defina EXPO_PUBLIC_SUPABASE_URL e ' +
      'EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY no arquivo mobile/.env (veja .env.example).',
  );
}

export const supabase = createClient<Database>(supabaseUrl, supabasePublishableKey, {
  auth: {
    // No celular a sessão (tokens) fica no AsyncStorage para sobreviver ao fechamento do app.
    ...(Platform.OS !== 'web' ? { storage: AsyncStorage } : {}),
    autoRefreshToken: true,
    persistSession: true,
    // Não há login por link/redirect no app, então não lemos sessão da URL.
    detectSessionInUrl: false,
  },
});

// Renova o token automaticamente só enquanto o app está em primeiro plano.
// Registrado uma única vez, quando este módulo é carregado.
if (Platform.OS !== 'web') {
  AppState.addEventListener('change', (state) => {
    if (state === 'active') {
      supabase.auth.startAutoRefresh();
    } else {
      supabase.auth.stopAutoRefresh();
    }
  });
}
