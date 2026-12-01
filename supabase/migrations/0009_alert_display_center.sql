-- =====================================================================
-- CIDADE EM PAZ — 0009_alert_display_center.sql (Passo 5c — mapa do site)
-- Onde rodar: Supabase Dashboard > SQL Editor > New query > colar > Run
-- Pode rodar mais de uma vez sem erro (create or replace).
--
-- Problema: alerts.center é a célula (~100 m) do relato que COMPLETOU o quórum —
-- a quadra de um morador específico. get_alert é pública e devolvia esse ponto
-- em lat/lng; o mapa do site o tornaria visível para todos.
--
-- Esta migração recria get_alert com o corpo IDÊNTICO ao da 0006, exceto lat/lng:
--   - passam a ser o PONTO MÉDIO das células dos relatos ligados ao alerta
--     (6+ moradores; cada morador conta 1 vez por célula, renovações não pesam), arredondado a 3 casas decimais (~110 m) — representa a
--     região, não uma pessoa;
--   - SÓ PARA EXIBIÇÃO: alerts.center (gravado) NÃO muda. Continua igual:
--       * junção de relatos novos ao alerta (raio de 300 m no create_report);
--       * quórum (usa a célula do relato novo, não o centro do alerta);
--       * alert_id das células no get_active_heatmap;
--       * marcador 🚨 do app (calculado pelas células do heatmap, não por este lat/lng).
-- Mesma assinatura e permissões (reaplicadas abaixo).
-- =====================================================================


create or replace function public.get_alert(p_alert_id uuid)
returns jsonb
language sql
stable
security definer
set search_path = public, extensions
as $$
  select jsonb_build_object(
    'id',             a.id,
    'neighborhood',   a.neighborhood,
    -- 0009: centro SÓ PARA EXIBIÇÃO = ponto médio das células dos relatos do alerta,
    -- arredondado a 3 casas (~110 m). alerts.center (gravado) não muda.
    'lat',            c.lat,
    'lng',            c.lng,
    'created_at',     a.created_at,
    'last_report_at', a.last_report_at,
    'is_active',      a.last_report_at > now() - interval '3 hours',
    'peak_users',     a.peak_users,
    -- 0004: abaixo de K devolve null, para não revelar se há 1 ou 2 moradores
    -- 0006: janela de 60 min (alinhada à renovação de 1 por hora)
    'users_last_hour', (
      select case when n.total >= public.k_anonymity_min() then n.total end
      from (
        select count(distinct r.user_id)::int as total
        from public.reports r
        where r.created_at > now() - interval '60 minutes'
          and ST_DWithin(r.location, a.center, 150)
      ) n
    ),
    'categories', (
      select coalesce(jsonb_object_agg(x.category, x.total), '{}'::jsonb)
      from (
        -- moradores únicos por categoria (não relatos brutos). A soma das categorias
        -- pode passar do total de moradores: NÃO exibir como porcentagem de um todo.
        -- 0004: só categorias com pelo menos K moradores distintos.
        select r.category, count(distinct r.user_id)::int as total
        from public.reports r
        where r.alert_id = a.id
        group by r.category
        having count(distinct r.user_id) >= public.k_anonymity_min()
      ) x
    )
  )
  from public.alerts a
  cross join lateral (
    -- Sem relatos ligados (não deveria acontecer): usa o centro gravado, arredondado.
    select
      round(coalesce(avg(ST_Y(r.location::extensions.geometry)),
                     ST_Y(a.center::extensions.geometry))::numeric, 3)::double precision as lat,
      round(coalesce(avg(ST_X(r.location::extensions.geometry)),
                     ST_X(a.center::extensions.geometry))::numeric, 3)::double precision as lng
    from (
      -- 1 vez por morador e célula: renovações ("O barulho continua") não puxam a média.
      select distinct on (r0.user_id, r0.cell_id) r0.location
      from public.reports r0
      where r0.alert_id = a.id
    ) r
  ) c
  where a.id = p_alert_id;
$$;


-- Mesmas permissões da 0001 (reaplicadas por segurança; create or replace já as mantém).
revoke execute on function public.get_alert(uuid) from public;
grant execute on function public.get_alert(uuid) to anon, authenticated;


-- =====================================================================
-- TESTE MANUAL (opcional)
-- select id, ST_Y(center::geometry) as lat_gravado, ST_X(center::geometry) as lng_gravado
--   from public.alerts order by created_at desc limit 3;
-- select public.get_alert('COLE-AQUI-O-ID');
-- Esperado: lat/lng com 3 casas decimais, perto (mas não necessariamente igual) do gravado.
-- =====================================================================
