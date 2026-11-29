-- =====================================================================
-- CIDADE EM PAZ — limpar_simulacao.sql
-- Desfaz o simular_vizinhos.sql. Mesmo aviso dele: scripts de supabase/scripts/
-- só antes do lançamento; depois, só num projeto Supabase separado de
-- desenvolvimento — nunca em produção.
--
-- Onde rodar: Supabase Dashboard > SQL Editor > New query > colar > Run
-- Pode rodar mais de uma vez (sem simulação, apaga 0 linhas).
--
-- O que apaga (só o que a simulação criou):
--   1. Alertas ligados a relatos simulados que têm MENOS DE 6 moradores reais.
--      Um alerta com 6+ moradores reais existiria sem a simulação: fica.
--      Relatos reais que estavam num alerta apagado só perdem o vínculo
--      (alert_id vira NULL pelo "on delete set null"); o relato continua.
--   2. Relatos dos usuários simulados.
--   3. Os usuários simulados (raw_app_meta_data.simulacao = true).
--
-- Limitação: se um relato simulado entrou num alerta REAL (que fica), o
-- last_report_at e o peak_users dele podem ter sido "reaquecidos" pela simulação.
-- =====================================================================


create temp table _sim_users on commit drop as
  select u.id
  from auth.users u
  where u.raw_app_meta_data->>'simulacao' = 'true';

create temp table _sim_alerts on commit drop as
  select a.id
  from public.alerts a
  where exists (
          select 1 from public.reports r
          where r.alert_id = a.id
            and r.user_id in (select id from _sim_users)
        )
    and (
          select count(distinct r.user_id)
          from public.reports r
          where r.alert_id = a.id
            and r.user_id is not null
            and r.user_id not in (select id from _sim_users)
        ) < 6;

create temp table _resultado (tabela text, apagados bigint) on commit drop;

-- Ordem importa: relatos simulados primeiro (senão o FK user_id viraria NULL e
-- eles deixariam de ser identificáveis), depois alertas, depois usuários.
with d as (
  delete from public.reports r
  where r.user_id in (select id from _sim_users)
  returning 1
)
insert into _resultado select 'reports', count(*) from d;

with d as (
  delete from public.alerts a
  where a.id in (select id from _sim_alerts)
  returning 1
)
insert into _resultado select 'alerts', count(*) from d;

with d as (
  delete from auth.users u
  where u.id in (select id from _sim_users)
  returning 1
)
insert into _resultado select 'auth.users', count(*) from d;

select * from _resultado;

