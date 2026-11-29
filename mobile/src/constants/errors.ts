// Códigos de erro que as nossas RPCs lançam com `raise exception '<CODIGO>'`
// (supabase/migrations/0001_init.sql). O PostgREST devolve esses erros com
// code = 'P0001' (raise_exception do Postgres) e message = '<CODIGO>'.
export const BACKEND_ERROR_CODES = [
  'NOT_AUTHENTICATED',
  'INVALID_LOCATION',
  'RATE_LIMIT_AREA',
  'RATE_LIMIT_NIGHT',
  'BBOX_TOO_LARGE',
] as const;

export type BackendErrorCode = (typeof BACKEND_ERROR_CODES)[number];
export type ErrorCode = BackendErrorCode | 'NETWORK' | 'UNKNOWN';

export const ERROR_MESSAGES: Record<ErrorCode, string> = {
  NOT_AUTHENTICATED: 'Sua sessão expirou. Feche e abra o app de novo.',
  INVALID_LOCATION: 'Não foi possível usar sua localização. Ative o GPS e tente de novo.',
  RATE_LIMIT_AREA:
    'Seu relato desta região já está valendo — ele fica ativo no mapa por 3 horas. Você poderá registrar de novo aqui em até 1 hora.',
  RATE_LIMIT_NIGHT:
    'Você chegou ao limite de 5 relatos em 12 horas, que protege o mapa contra abuso. Os relatos que você já fez continuam valendo.',
  BBOX_TOO_LARGE: 'A área do mapa está grande demais. Aproxime o mapa para ver os relatos.',
  NETWORK: 'Sem conexão com o servidor. Verifique sua internet e tente de novo.',
  UNKNOWN: 'Algo deu errado. Tente novamente em instantes.',
};

export type AppError = {
  code: ErrorCode;
  message: string;
};

// Código Postgres de `raise exception` sem SQLSTATE explícito.
const RAISE_EXCEPTION_SQLSTATE = 'P0001';

// Nomes de erro que o fetch / supabase-js usam quando a requisição nem chega ao servidor.
const NETWORK_ERROR_NAMES = ['TypeError', 'FetchError', 'AbortError', 'TimeoutError'];

function isBackendErrorCode(value: unknown): value is BackendErrorCode {
  return typeof value === 'string' && (BACKEND_ERROR_CODES as readonly string[]).includes(value);
}

/** Cria um AppError a partir de um código conhecido (ex.: validação feita no próprio app). */
export function appError(code: ErrorCode): AppError {
  return { code, message: ERROR_MESSAGES[code] };
}

/**
 * Converte qualquer erro (do supabase-js ou lançado) num AppError com mensagem em PT-BR.
 *
 * Regra: só traduzimos o `message` quando `code === 'P0001'` (erro lançado pelas
 * nossas RPCs). Qualquer outro caso vira NETWORK (falha de conexão) ou UNKNOWN.
 *
 * @param status status HTTP da resposta, quando houver. O supabase-js usa 0 quando
 *               a requisição falhou antes de receber resposta (sem rede, timeout).
 */
export function toAppError(error: unknown, status?: number): AppError {
  if (typeof error === 'object' && error !== null) {
    const { code, message, name } = error as { code?: unknown; message?: unknown; name?: unknown };

    if (code === RAISE_EXCEPTION_SQLSTATE) {
      return appError(isBackendErrorCode(message) ? message : 'UNKNOWN');
    }

    if (status === 0) return appError('NETWORK');

    const looksLikeNetwork =
      (typeof name === 'string' && NETWORK_ERROR_NAMES.includes(name)) ||
      (typeof message === 'string' &&
        NETWORK_ERROR_NAMES.some((errorName) => message.startsWith(`${errorName}:`)));
    if (looksLikeNetwork) return appError('NETWORK');
  }

  return appError('UNKNOWN');
}
