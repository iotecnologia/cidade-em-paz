-- #####################################################################
-- ##                                                                 ##
-- ##   ⚠️  ATENÇÃO — SCRIPT DE SIMULAÇÃO, NÃO É MIGRAÇÃO  ⚠️          ##
-- ##                                                                 ##
-- ##   Scripts de supabase/scripts/ (simulação) só podem rodar       ##
-- ##   ANTES DO LANÇAMENTO. Depois do lançamento, só num projeto     ##
-- ##   Supabase SEPARADO de desenvolvimento — NUNCA EM PRODUÇÃO.     ##
-- ##                                                                 ##
-- ##   Ele cria usuários e relatos FALSOS que entram no mapa e no    ##
-- ##   quórum de verdade e podem criar alertas (Dossiês).            ##
-- ##                                                                 ##
-- #####################################################################
--
-- CIDADE EM PAZ — simular_vizinhos.sql
-- Onde rodar: Supabase Dashboard > SQL Editor > New query > colar > Run
-- Desfazer:   supabase/scripts/limpar_simulacao.sql
--
-- O que faz:
--   1. Cria N usuários anônimos de teste em auth.users, marcados com
--      raw_app_meta_data.simulacao = true (app_metadata: o app não consegue
--      editar, então nenhum usuário real pode ser "marcado" por engano).
--   2. Para cada um, finge a sessão dele (request.jwt.claims) e chama
--      create_report — então snap to grid, anti-spam e quórum valem como no app.
--      Os pontos ficam num círculo de ~40 m em volta do centro escolhido
--      (no máximo 2×2 células, todas a menos de 150 m umas das outras).
--   3. Mostra um resumo (jsonb) com o que um TERCEIRO (quem não reportou) vê.
--
-- Cenários (K = 3, laranja a partir de 3, crítico a partir de 6):
--   moradores no total | terceiro vê          | autor sozinho vê
--   1–2                | nada (k-anonimato)   | a própria mancha amarela, "Só você"
--   3–5                | laranja              |
--   6+                 | crítico + alerta     |
--   "moradores no total" = v_qtd + você, se usar o seu relato (v_usar_meu_ultimo_relato).
--
-- Como usar junto com o SEU relato:
--   1. No app, faça um relato (DEBUG > "Relato na posição atual").
--   2. Aqui, deixe v_usar_meu_ultimo_relato := true e rode em até 60 min.
--      O centro vira a célula do relato real mais recente (não simulado) —
--      ninguém precisa digitar coordenada.
--   3. Ex.: v_qtd := 2 → 3 moradores com você → laranja para terceiros.
--      No seu aparelho o card passa de "Só você" para "Você e mais 2 vizinhos".
-- =====================================================================


create temp table _sim_centro (lat double precision, lng double precision) on commit drop;
create temp table _sim_resultados (n int, resultado jsonb) on commit drop;

do $$
declare
  -- ===================== PARÂMETROS (edite aqui) =====================
  v_qtd                    int              := 2;        -- moradores de teste a criar
  v_usar_meu_ultimo_relato boolean          := true;     -- true: centro = seu relato recente
  v_lat                    double precision := -22.9056; -- usado se o de cima for false
  v_lng                    double precision := -47.0608;
  v_acumular               boolean          := false;    -- true: permite somar a uma simulação anterior
  -- ===================================================================

  v_raio_m    constant double precision := 40;
  -- 'animais' exige a migração 0008_category_animals.sql (senão o script falha aqui).
  v_categorias public.report_category[] :=
    array['baile_festa', 'bar_comercio', 'carro_som', 'vizinho', 'evento_obra', 'animais']::public.report_category[];
  v_incomodos public.annoyance_level[] :=
    array['moderado', 'alto', 'insuportavel']::public.annoyance_level[];
  v_uid       uuid;
  v_theta     double precision;
  v_resultado jsonb;
begin
  if v_qtd < 1 or v_qtd > 50 then
    raise exception 'v_qtd deve estar entre 1 e 50';
  end if;

  -- Evita somar sem querer a uma simulação anterior ainda ativa
  if not v_acumular and exists (
    select 1 from auth.users u where u.raw_app_meta_data->>'simulacao' = 'true'
  ) then
    raise exception 'Já existem usuários de simulação. Rode limpar_simulacao.sql antes (ou use v_acumular := true).';
  end if;

  if v_usar_meu_ultimo_relato then
    select ST_Y(r.location::extensions.geometry), ST_X(r.location::extensions.geometry)
      into v_lat, v_lng
    from public.reports r
    left join auth.users u on u.id = r.user_id
    where r.created_at > now() - interval '60 minutes'
      and coalesce(u.raw_app_meta_data->>'simulacao', 'false') <> 'true'
    order by r.created_at desc
    limit 1;

    if v_lat is null then
      raise exception 'Nenhum relato real nos últimos 60 min. Faça um relato no app ou use v_usar_meu_ultimo_relato := false.';
    end if;
  end if;

  insert into _sim_centro values (v_lat, v_lng);

  for i in 1..v_qtd loop
    v_uid := gen_random_uuid();

    -- Usuário anônimo de teste. Os campos de token vazios ('') evitam erro do
    -- painel/Auth ao listar usuários criados por SQL.
    insert into auth.users (
      instance_id, id, aud, role, is_anonymous,
      raw_app_meta_data, raw_user_meta_data,
      created_at, updated_at,
      confirmation_token, recovery_token, email_change_token_new, email_change
    ) values (
      '00000000-0000-0000-0000-000000000000', v_uid, 'authenticated', 'authenticated', true,
      '{"provider":"anonymous","providers":["anonymous"],"simulacao":true}'::jsonb, '{}'::jsonb,
      now(), now(),
      '', '', '', ''
    );

    -- Finge a sessão deste usuário: auth.uid() passa a devolver v_uid
    perform set_config(
      'request.jwt.claims',
      json_build_object('sub', v_uid, 'role', 'authenticated')::text,
      true
    );

    v_theta := 2 * pi() * i / v_qtd;
    v_resultado := public.create_report(
      v_lat + (v_raio_m / 111320.0) * sin(v_theta),
      v_lng + (v_raio_m / (111320.0 * cos(radians(v_lat)))) * cos(v_theta),
      v_categorias[1 + (i - 1) % array_length(v_categorias, 1)],
      v_incomodos[1 + (i - 1) % array_length(v_incomodos, 1)]
    );

    insert into _sim_resultados values (i, v_resultado);
  end loop;
end $$;

-- Visão de um TERCEIRO: um usuário qualquer que nunca reportou
select set_config(
  'request.jwt.claims',
  json_build_object('sub', gen_random_uuid(), 'role', 'authenticated')::text,
  true
);

-- Resumo (o SQL Editor mostra só o resultado deste último comando)
select jsonb_build_object(
  'centro', (select to_jsonb(c) from _sim_centro c),
  'create_report', (select jsonb_agg(r.resultado order by r.n) from _sim_resultados r),
  'terceiro_ve_celulas', (
    select coalesce(jsonb_agg(to_jsonb(h)), '[]'::jsonb)
    from _sim_centro c,
         public.get_active_heatmap(c.lat - 0.01, c.lng - 0.01, c.lat + 0.01, c.lng + 0.01) h
  ),
  'terceiro_ve_no_centro', (
    select public.count_active_neighbors(c.lat, c.lng) from _sim_centro c
  ),
  'alertas_com_simulacao', (
    select coalesce(jsonb_agg(distinct a.id), '[]'::jsonb)
    from public.alerts a
    join public.reports r on r.alert_id = a.id
    join auth.users u on u.id = r.user_id
    where u.raw_app_meta_data->>'simulacao' = 'true'
  )
) as resumo;

