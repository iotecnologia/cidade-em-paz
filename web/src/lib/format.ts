// Datas do site. O servidor da Vercel roda em UTC, então o fuso é FIXO no horário de
// Brasília (America/Sao_Paulo) e a página diz isso. Regiões em outros fusos
// (ex.: Acre, Amazonas) veem o horário de Brasília — aviso explícito no texto.
const TIME_ZONE = 'America/Sao_Paulo';

const dayFormat = new Intl.DateTimeFormat('pt-BR', {
  timeZone: TIME_ZONE,
  day: '2-digit',
  month: '2-digit',
});

const timeFormat = new Intl.DateTimeFormat('pt-BR', {
  timeZone: TIME_ZONE,
  hour: '2-digit',
  minute: '2-digit',
});

/** "28/11" no horário de Brasília. */
export function formatDay(date: Date): string {
  return dayFormat.format(date);
}

/** "às 22:10" se for hoje (Brasília); "em 28/11 às 22:10" em outro dia. */
export function formatMoment(iso: string, now: Date): string {
  const date = new Date(iso);
  const time = timeFormat.format(date);
  return formatDay(date) === formatDay(now) ? `às ${time}` : `em ${formatDay(date)} às ${time}`;
}
