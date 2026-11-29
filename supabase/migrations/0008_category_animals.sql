-- =====================================================================
-- CIDADE EM PAZ — 0008_category_animals.sql
-- Onde rodar: Supabase Dashboard > SQL Editor > New query > colar > Run
-- Pode rodar mais de uma vez sem erro (add value if not exists).
--
-- Nova categoria de fonte do barulho: 'animais' ("🐕 Animais / latidos").
-- create_report e get_alert usam o tipo public.report_category e passam a
-- aceitar o valor novo sem precisar ser recriados.
--
-- Ordem de implantação: rode esta migração ANTES de recarregar o app com a
-- categoria nova (senão o banco recusa 'animais' no create_report).
--
-- Atenção (Postgres): um valor novo de enum não pode ser USADO na mesma
-- transação em que foi criado. Por isso o teste abaixo fica numa query separada.
-- =====================================================================

alter type public.report_category add value if not exists 'animais';


-- =====================================================================
-- TESTE (opcional, numa NOVA query, depois de rodar a de cima)
-- select enum_range(null::public.report_category);
-- Esperado: {baile_festa,bar_comercio,carro_som,vizinho,evento_obra,animais}
-- =====================================================================
