// Configurações fixas do mapa principal (Tela 1). Centralizadas aqui para as
// telas e hooks não espalharem números soltos.
import type { HeatmapLevel } from '@/services/reports';

/** Estilo escuro gratuito do OpenFreeMap (sem chave). Exige atribuição ao OpenStreetMap. */
export const MAP_STYLE_URL = 'https://tiles.openfreemap.org/styles/dark';

/** Intervalo do polling do get_active_heatmap (regra 9: entre 30 e 60 s). */
export const POLL_INTERVAL_MS = 45_000;

/** Espera depois que o mapa para de se mover antes de buscar de novo (debounce). */
export const REGION_DEBOUNCE_MS = 1_000;

/** Zoom ao abrir o mapa na localização do usuário (~ alguns quarteirões na tela). */
export const INITIAL_ZOOM = 15;

/** Centro de reserva quando a permissão de localização é negada: centro de Campinas. */
export const FALLBACK_CENTER = { lat: -22.9056, lng: -47.0608 } as const;

/** Zoom do centro de reserva: mostra a cidade inteira cabendo no limite de 0,5°. */
export const FALLBACK_ZOOM = 12;

/** Raio do toque numa região crítica para abrir o Dossiê: o mesmo ~150 m da mancha desenhada. */
export const CRITICAL_TAP_RADIUS_M = 150;

/**
 * Distância máxima entre o GPS atual e o centro da célula do último relato para
 * mostrar "O barulho continua". Espelha os 200 m da renovação no create_report (0005).
 */
export const RENEWAL_MAX_DISTANCE_M = 200;

/**
 * k-anonimato (regra 13): mínimo de moradores distintos para uma região aparecer a
 * terceiros. ESPELHA public.k_anonymity_min() (supabase/migrations/0003_k_anonymity.sql)
 * e serve só para o texto do card — quem aplica a regra é o backend.
 */
export const K_ANONYMITY_MIN = 3;

/** Cor base de cada nível que o backend calcula (campo `level`). Ordem = de baixo para cima. */
export const HEATMAP_LEVELS: readonly { level: HeatmapLevel; rgb: string }[] = [
  { level: 'amarelo', rgb: '250, 204, 21' },
  { level: 'laranja', rgb: '249, 115, 22' },
  { level: 'critico', rgb: '239, 68, 68' },
];
