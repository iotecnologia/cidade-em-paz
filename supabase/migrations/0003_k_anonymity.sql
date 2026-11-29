-- =====================================================================
-- CIDADE EM PAZ — 0003_k_anonymity.sql (Passo 3)
-- Onde rodar: Supabase Dashboard > SQL Editor > New query > colar > Run
-- Pode rodar mais de uma vez sem erro (create or replace).
--
-- Problema: uma mancha isolada na rua (1 ou 2 moradores) permite à fonte do
-- barulho deduzir quem denunciou.
-- Regra (CLAUDE.md, regra 13): uma região só fica visível para TERCEIROS com
-- pelo menos K moradores distintos num raio de 150 m nas últimas 3 h.
-- Abaixo de K, o autor continua vendo a própria mancha, mas mascarada como
-- "só você" — senão um relato falso na própria rua serviria de sonda para
-- descobrir se mais alguém denunciou.
--
-- Esta migração:
--   1. cria a constante k_anonymity_min() (K = 3);
--   2. recria get_active_heatmap   (filtra e mascara células abaixo de K);
--   3. recria count_active_neighbors (0 para terceiros, 1 para o autor);
--   4. recria create_report        (corpo IDÊNTICO ao da 0001; só o
--      users_nearby do retorno é mascarado. Quórum e alerta usam o número real).
-- Assinaturas não mudam, então as permissões (grant/revoke) da 0001/0002 valem.
-- =====================================================================


-- =====================================================================
-- PARTE 1 — CONSTANTE K
-- Mínimo de moradores DISTINTOS (150 m, 3 h) para uma região aparecer a
-- terceiros. Para ajustar: crie uma migração nova com outro valor aqui.
-- Atenção: o app repete este número só no texto do card
-- (mobile/src/constants/map.ts → K_ANONYMITY_MIN).
-- =====================================================================
create or replace function public.k_anonymity_min()
returns int
language sql
immutable
set search_path = public
as $$
  select 3;
$$;

revoke execute on function public.k_anonymity_min() from public, anon, authenticated;


-- =====================================================================
-- PARTE 2 — get_active_heatmap com k-anonimato
-- Célula devolvida se: users_150m >= K  OU  a célula tem relato ativo do
-- próprio usuário. No segundo caso (abaixo de K), os números vêm mascarados:
-- users_in_cell = 1, users_150m = 1, level = 'amarelo' ("só você").
-- =====================================================================
create or replace function public.get_active_heatmap(
  p_min_lat double precision,
  p_min_lng double precision,
  p_max_lat double precision,
  p_max_lng double precision
)
returns table (
  cell_id       text,
  lat           double precision,
  lng           double precision,
  users_in_cell int,
  users_150m    int,
  level         text,     -- 'amarelo' | 'laranja' | 'critico'
  alert_id      uuid
)
language plpgsql
stable
security definer
set search_path = public, extensions
as $$
#variable_conflict use_column
declare
  v_uid uuid := auth.uid();
  v_k   int  := public.k_anonymity_min();
begin
  if v_uid is null then
    raise exception 'NOT_AUTHENTICATED';
  end if;

  -- Impede baixar o país inteiro numa chamada (~55 km de lado no máximo)
  if (p_max_lat - p_min_lat) > 0.5 or (p_max_lng - p_min_lng) > 0.5 then
    raise exception 'BBOX_TOO_LARGE';
  end if;

  return query
  with active as (
    select r.user_id,
           r.cell_id,
           ST_Y(r.location::extensions.geometry) as lat,
           ST_X(r.location::extensions.geometry) as lng
    from public.reports r
    where r.created_at > now() - interval '3 hours'
      and ST_Intersects(
            r.location,
            ST_MakeEnvelope(p_min_lng, p_min_lat, p_max_lng, p_max_lat, 4326)::extensions.geography
          )
  ),
  cells as (
    select a.cell_id, a.lat, a.lng,
           count(distinct a.user_id)::int as n_cell,
           -- coalesce: user_id fica NULL quando o usuário é apagado
           coalesce(bool_or(a.user_id = v_uid), false) as mine,
           ST_SetSRID(ST_MakePoint(a.lng, a.lat), 4326)::extensions.geography as g
    from active a
    group by a.cell_id, a.lat, a.lng
  )
  select c.cell_id,
         c.lat,
         c.lng,
         case when nb.n_150 >= v_k then c.n_cell else 1 end,
         case when nb.n_150 >= v_k then nb.n_150 else 1 end,
         case
           when nb.n_150 < v_k then 'amarelo'
           when nb.n_150 >= 6  then 'critico'
           when nb.n_150 >= 3  then 'laranja'
           else 'amarelo'
         end,
         al.id
  from cells c
  cross join lateral (
    -- vizinhos no raio de 150 m (busca na tabela toda, não só no bbox,
    -- para a borda da tela não "esfriar" errado)
    select count(distinct r.user_id)::int as n_150
    from public.reports r
    where r.created_at > now() - interval '3 hours'
      and ST_DWithin(r.location, c.g, 150)
  ) nb
  left join lateral (
    select a2.id
    from public.alerts a2
    where a2.last_report_at > now() - interval '3 hours'
      and ST_DWithin(a2.center, c.g, 300)
    order by ST_Distance(a2.center, c.g)
    limit 1
  ) al on true
  where nb.n_150 >= v_k or c.mine
  limit 2000;
end;
$$;


-- =====================================================================
-- PARTE 3 — count_active_neighbors com k-anonimato
-- Abaixo de K: 0 para quem não reportou (impede "sondar" a rua arrastando o
-- mapa) e 1 para o autor ("Só você está reportando…").
-- =====================================================================
create or replace function public.count_active_neighbors(
  p_lat double precision,
  p_lng double precision
)
returns jsonb
language plpgsql
stable
security definer
set search_path = public, extensions
as $$
declare
  v_uid    uuid := auth.uid();
  v_k      int  := public.k_anonymity_min();
  v_center extensions.geography;
  v_total  int;
  v_me     boolean;
begin
  if v_uid is null then
    raise exception 'NOT_AUTHENTICATED';
  end if;

  if p_lat is null or p_lng is null
     or p_lat not between -34.0 and 5.5
     or p_lng not between -74.5 and -34.0 then
    raise exception 'INVALID_LOCATION';
  end if;

  select s.center
    into v_center
  from public.snap_to_cell(p_lat, p_lng) s;

  select count(distinct r.user_id)::int,
         coalesce(bool_or(r.user_id = v_uid), false)
    into v_total, v_me
  from public.reports r
  where r.created_at > now() - interval '3 hours'
    and ST_DWithin(r.location, v_center, 150);

  if v_total < v_k then
    v_total := case when v_me then 1 else 0 end;
  end if;

  return jsonb_build_object(
    'users_150m',  v_total,
    'includes_me', v_me
  );
end;
$$;


-- =====================================================================
-- PARTE 4 — create_report com users_nearby mascarado
-- Corpo copiado SEM ALTERAÇÃO da 0001 (Parte 6), exceto o 'users_nearby' do
-- retorno: abaixo de K devolve 1 (só o próprio autor, que acabou de gravar).
-- v_users real continua sendo usado no quórum e no peak_users do alerta.
-- =====================================================================
create or replace function public.create_report(
  p_lat         double precision,
  p_lng         double precision,
  p_category    public.report_category,
  p_annoyance   public.annoyance_level,
  p_noise_level public.noise_level default null
)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_uid       uuid := auth.uid();   -- identidade vem do token, nunca do app
  v_cell_id   text;
  v_center    extensions.geography;
  v_nb_id     bigint;
  v_nb_name   text;
  v_report_id uuid;
  v_alert_id  uuid;
  v_users     int;
begin
  -- 6.1 Identidade
  if v_uid is null then
    raise exception 'NOT_AUTHENTICATED';
  end if;

  -- 6.2 Fila por usuário: impede 2 envios simultâneos furarem o anti-spam
  perform pg_advisory_xact_lock(hashtext(v_uid::text));

  -- 6.3 Coordenada válida e dentro do Brasil (retângulo aproximado)
  if p_lat is null or p_lng is null
     or p_lat not between -34.0 and 5.5
     or p_lng not between -74.5 and -34.0 then
    raise exception 'INVALID_LOCATION';
  end if;

  -- 6.4 Snap to grid (a coordenada real morre aqui, não é gravada)
  select s.cell_id, s.center
    into v_cell_id, v_center
  from public.snap_to_cell(p_lat, p_lng) s;

  -- 6.5 Anti-spam de área: 1 relato a cada 60 min num raio de 200 m
  if exists (
    select 1
    from public.reports r
    where r.user_id = v_uid
      and r.created_at > now() - interval '60 minutes'
      and ST_DWithin(r.location, v_center, 200)
  ) then
    raise exception 'RATE_LIMIT_AREA';
  end if;

  -- 6.6 Anti-spam por noite: no máximo 5 relatos em 12 h (em qualquer lugar)
  if (
    select count(*)
    from public.reports r
    where r.user_id = v_uid
      and r.created_at > now() - interval '12 hours'
  ) >= 5 then
    raise exception 'RATE_LIMIT_NIGHT';
  end if;

  -- 6.7 Bairro (fica NULL enquanto a tabela de bairros estiver vazia)
  select n.id, n.name
    into v_nb_id, v_nb_name
  from public.neighborhoods n
  where ST_Contains(n.geom, v_center::extensions.geometry)
  limit 1;

  -- 6.8 Grava o relato
  insert into public.reports
    (user_id, category, annoyance, noise_level, cell_id, location, neighborhood_id, neighborhood)
  values
    (v_uid, p_category, p_annoyance, p_noise_level, v_cell_id, v_center, v_nb_id, v_nb_name)
  returning id into v_report_id;

  -- 6.9 Quórum / alerta. Trava global curta para não criar 2 alertas no mesmo foco.
  perform pg_advisory_xact_lock(hashtext('alerts_quorum'));

  -- Já existe alerta ativo a até 300 m?
  select a.id
    into v_alert_id
  from public.alerts a
  where a.last_report_at > now() - interval '3 hours'
    and ST_DWithin(a.center, v_center, 300)
  order by ST_Distance(a.center, v_center)
  limit 1;

  -- Usuários DISTINTOS ativos (3 h) num raio de 150 m
  select count(distinct r.user_id)
    into v_users
  from public.reports r
  where r.created_at > now() - interval '3 hours'
    and ST_DWithin(r.location, v_center, 150);

  if v_alert_id is not null then
    -- Junta o relato ao alerta existente e "reaquece" o alerta
    update public.reports set alert_id = v_alert_id where id = v_report_id;
    update public.alerts
       set last_report_at = now(),
           peak_users     = greatest(peak_users, v_users)
     where id = v_alert_id;

  elsif v_users >= 6 then
    -- Atingiu o quórum: cria o alerta e vincula os relatos ativos da região
    insert into public.alerts (cell_id, center, neighborhood_id, neighborhood, peak_users)
    values (v_cell_id, v_center, v_nb_id, v_nb_name, v_users)
    returning id into v_alert_id;

    update public.reports r
       set alert_id = v_alert_id
     where r.alert_id is null
       and r.created_at > now() - interval '3 hours'
       and ST_DWithin(r.location, v_center, 150);
  end if;

  return jsonb_build_object(
    'report_id',    v_report_id,
    'alert_id',     v_alert_id,     -- NULL se ainda não há dossiê
    -- 0003: abaixo de K devolve 1 (só o autor), para o retorno não virar sonda
    'users_nearby', case when v_users >= public.k_anonymity_min() then v_users else 1 end
  );
end;
$$;
