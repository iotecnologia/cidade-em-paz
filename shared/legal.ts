// ⚠️ TEXTO PROVISÓRIO — revisão jurídica pendente antes do lançamento
// (CLAUDE.md, regra 14 e seção 6). FONTE ÚNICA: usado pelo app (/mobile) e pelo site (/web).
// Todos os textos jurídicos ficam neste arquivo para o advogado revisar num lugar só.
//
// Regras que estes textos seguem:
// - regra 8: falar de "região afetada"/"bairro", nunca do endereço da fonte;
// - regra 14: ligação disponível desde o primeiro relato, mesmo sozinho;
// - regra 15: o número citado tem de bater com a janela de tempo citada.
import type { ReportCategory } from './enums';

export type EmergencyNumber = {
  number: '190' | '153';
  label: string;
  description: string;
};

/** Discados com `tel:` — o app só abre o discador; a pessoa confirma a ligação. */
export const EMERGENCY_NUMBERS: readonly EmergencyNumber[] = [
  { number: '190', label: 'Ligar 190', description: 'Polícia Militar' },
  { number: '153', label: 'Ligar 153', description: 'Guarda Municipal (onde houver)' },
];

/** Linha de apoio acima dos botões de ligação. */
export const CALL_INTRO =
  'Você pode ligar agora. A lei não exige um número mínimo de moradores incomodados.';

/**
 * Frase da fonte do barulho no script, por categoria (sem endereço — regra 8).
 * Frase inteira, não só o nome da fonte: "animais" não cabe em "O som vem de…".
 * "Perturbando o sossego" segue o termo do art. 42 da LCP.
 */
const SCRIPT_SOURCE: Record<ReportCategory, string> = {
  baile_festa: 'O som vem de um baile ou festa que está perturbando o sossego dos moradores.',
  bar_comercio: 'O som vem de um bar ou comércio que está perturbando o sossego dos moradores.',
  carro_som: 'O som vem de um carro de som que está perturbando o sossego dos moradores.',
  vizinho: 'O som vem de um vizinho e está perturbando o sossego dos moradores.',
  evento_obra: 'O som vem de um evento ou obra que está perturbando o sossego dos moradores.',
  animais: 'É um barulho constante de animais (latidos) que está perturbando o sossego dos moradores.',
};

/** Versão com a fonte em branco, para a pessoa completar ao falar. */
const SCRIPT_SOURCE_BLANK =
  'O som vem de [diga a fonte: festa, bar, carro de som, vizinho, animais…] e está perturbando o sossego dos moradores.';

/**
 * Quantos moradores confirmaram, sempre com a janela de tempo do número:
 * - `recent`: moradores distintos na última hora (users_last_hour, só quando >= K);
 * - `hours`: moradores distintos nas últimas horas (peak_users do alerta ativo, ou
 *   users_nearby do create_report, que conta as últimas 3 h);
 * - `past`: alerta encerrado — cita o dia em que foi registrado.
 */
export type Confirmation =
  | { kind: 'recent'; users: number }
  | { kind: 'hours'; users: number }
  | { kind: 'past'; users: number; day: string };

export type CallScriptInput = {
  /** Nome do bairro; null enquanto a tabela de bairros estiver vazia. */
  neighborhood?: string | null;
  /** Categoria escolhida no relato, quando conhecida. */
  category?: ReportCategory | null;
  /** null = versão "sozinho" (sem citar outros moradores). */
  confirmation?: Confirmation | null;
};

function moradores(users: number): string {
  return `${users} ${users === 1 ? 'morador' : 'moradores'}`;
}

/** Frase de confirmação usada no script e no texto de compartilhamento. */
export function confirmationPhrase(confirmation: Confirmation): string {
  switch (confirmation.kind) {
    case 'recent':
      return `já foi confirmada por ${moradores(confirmation.users)} na última hora`;
    case 'hours':
      return `foi registrada por ${moradores(confirmation.users)} nas últimas horas`;
    case 'past':
      return `foi registrada por ${moradores(confirmation.users)} no dia ${confirmation.day}`;
  }
}

/**
 * Script para ler ao atendente. Os trechos entre colchetes a pessoa completa
 * em voz alta (sem campo de texto — regra 7).
 */
export function buildCallScript({ neighborhood, category, confirmation }: CallScriptInput): string {
  const where = neighborhood ? `no bairro ${neighborhood}` : 'na minha região';
  const source = category ? SCRIPT_SOURCE[category] : SCRIPT_SOURCE_BLANK;

  const parts = [
    `Olá. Quero registrar uma perturbação do sossego, prevista no art. 42 da Lei de Contravenções Penais, que está acontecendo agora ${where}.`,
    source,
    'Estou em [diga a sua rua ou um ponto de referência].',
  ];
  if (confirmation) {
    parts.push(`A ocorrência ${confirmationPhrase(confirmation)} pelo app Cidade em Paz.`);
  }
  parts.push('Peço o envio de uma equipe ao local.');
  return parts.join(' ');
}

/** Orientação curta sobre o registro formal (boletim de ocorrência / TCO). */
export const FORMAL_COMPLAINT_TITLE = 'Quero formalizar a reclamação';

export const FORMAL_COMPLAINT_TEXT: readonly string[] = [
  'A ligação pede a ação da polícia agora. Para deixar a reclamação registrada, você pode fazer um boletim de ocorrência na delegacia ou na delegacia online do seu estado, onde houver.',
  'Na perturbação do sossego, a polícia costuma registrar um Termo Circunstanciado de Ocorrência (TCO), que segue para o Juizado Especial Criminal.',
  'Atenção: no boletim e no TCO você se identifica à polícia. O sigilo do Cidade em Paz é perante os seus vizinhos, não perante as autoridades.',
];
