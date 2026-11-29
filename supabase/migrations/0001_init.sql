-- =====================================================================
-- APP DENÚNCIA COLETIVA DE BARULHO — 0001_init.sql (Passo 1, v2.1)
-- Onde rodar: Supabase Dashboard > SQL Editor > New query > colar > Run
-- Pode rodar mais de uma vez sem erro (script idempotente).
-- =====================================================================


-- =====================================================================
-- PARTE 1 — EXTENSÕES
-- PostGIS adiciona tipos e funções geográficas (pontos, distâncias, polígonos).
-- No Supabase, extensões ficam no schema "extensions".
-- =====================================================================
create extension if not exists postgis with schema extensions;


-- =====================================================================
-- PARTE 2 — TIPOS (ENUMS)
-- Listas fechadas de valores: o banco recusa qualquer coisa fora delas.
-- É isso que garante "zero texto livre" no nível do banco.
-- =====================================================================
do $$
begin
  create type public.report_category as enum
    ('baile_festa', 'bar_comercio', 'carro_som', 'vizinho', 'evento_obra');
exception when duplicate_object then null;
end $$;

do $$
begin
  -- Termômetro de incômodo (escolha do usuário)
  create type public.annoyance_level as enum
    ('moderado', 'alto', 'insuportavel');
exception when duplicate_object then null;
end $$;

do $$
begin
  -- Faixa qualitativa vinda do metering do microfone (opcional, NÃO é dB oficial)
  create type public.noise_level as enum
    ('moderado', 'alto', 'muito_alto');
exception when duplicate_object then null;
end $$;


-- =====================================================================
-- PARTE 3 — TABELAS
-- =====================================================================

-- 3.1 Bairros (polígonos do IBGE, carregados depois). Pode ficar vazia por enquanto.
create table if not exists public.neighborhoods (
  id         bigint generated always as identity primary key,
  name       text    not null,
  city       text    not null,
  uf         char(2) not null,
  ibge_code  text unique,
  geom       extensions.geometry(MultiPolygon, 4326) not null
);
create index if not exists neighborhoods_geom_idx
  on public.neighborhoods using gist (geom);

-- 3.2 Alertas persistentes (o "Dossiê"). Criado quando a região atinge 6 usuários distintos.
-- Ativo = recebeu relato nas últimas 3h (calculado, sem precisar de rotina agendada).
create table if not exists public.alerts (
  id               uuid primary key default gen_random_uuid(),
  cell_id          text not null,
  center           extensions.geography(Point, 4326) not null,
  neighborhood_id  bigint references public.neighborhoods(id),
  neighborhood     text,
  created_at       timestamptz not null default now(),
  last_report_at   timestamptz not null default now(),
  peak_users       int not null default 0
);
create index if not exists alerts_center_idx
  on public.alerts using gist (center);
create index if not exists alerts_last_report_idx
  on public.alerts (last_report_at desc);

-- 3.3 Relatos. Guarda SOMENTE o centro da célula (~100 m), nunca o GPS real.
-- user_id vira NULL se o usuário for apagado: o histórico estatístico continua anônimo.
create table if not exists public.reports (
  id               uuid primary key default gen_random_uuid(),
  user_id          uuid references auth.users(id) on delete set null,
  category         public.report_category not null,
  annoyance        public.annoyance_level not null,
  noise_level      public.noise_level,
  cell_id          text not null,
  location         extensions.geography(Point, 4326) not null,
  neighborhood_id  bigint references public.neighborhoods(id),
  neighborhood     text,
  postal_code      text,            -- reservado para inteligência futura (fica NULL no MVP)
  alert_id         uuid references public.alerts(id) on delete set null,
  created_at       timestamptz not null default now()
);
create index if not exists reports_location_idx
  on public.reports using gist (location);
create index if not exists reports_created_at_idx
  on public.reports (created_at desc);
create index if not exists reports_user_created_idx
  on public.reports (user_id, created_at desc);
create index if not exists reports_alert_idx
  on public.reports (alert_id);


-- =====================================================================
-- PARTE 4 — SEGURANÇA (RLS)
-- RLS ligado e NENHUMA policy = ninguém lê ou escreve nas tabelas direto pela API.
-- O único caminho são as funções (RPC) abaixo, que validam tudo.
-- =====================================================================
alter table public.reports       enable row level security;
alter table public.alerts        enable row level security;
alter table public.neighborhoods enable row level security;


-- =====================================================================
-- PARTE 5 — SNAP TO GRID (função interna)
-- Converte lat/lng para metros (EPSG:3857), arredonda para uma grade de 100 m
-- e devolve o CENTRO da célula. Mesmo GPS de entrada => sempre a mesma célula.
-- Obs.: em 3857 o "metro" é esticado; em Campinas (~-23°) a célula real tem ~92 m.
-- =====================================================================
create or replace function public.snap_to_cell(p_lat double precision, p_lng double precision)
returns table (cell_id text, center extensions.geography)
language sql
stable
set search_path = public, extensions
as $$
  with m as (
    select ST_Transform(ST_SetSRID(ST_MakePoint(p_lng, p_lat), 4326), 3857) as g
  ),
  c as (
    select floor(ST_X(g) / 100)::bigint as cx,
           floor(ST_Y(g) / 100)::bigint as cy
    from m
  )
  select cx || ':' || cy,
         ST_Transform(
           ST_SetSRID(ST_MakePoint(cx * 100 + 50, cy * 100 + 50), 3857),
           4326
         )::geography
  from c;
$$;


-- =====================================================================
-- PARTE 6 — RPC: create_report
-- Chamada pelo app: supabase.rpc('create_report', { p_lat, p_lng, p_category, p_annoyance, p_noise_level })
-- Erros devolvidos (o app traduz para mensagem amigável):
--   NOT_AUTHENTICATED | INVALID_LOCATION | RATE_LIMIT_AREA | RATE_LIMIT_NIGHT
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
    'users_nearby', v_users
  );
end;
$$;


-- =====================================================================
-- PARTE 7 — RPC: get_active_heatmap
-- Chamada pelo app a cada 30–60 s com a área visível do mapa (bounding box).
-- Devolve 1 linha por célula ativa, já com a cor (level) calculada.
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
begin
  if auth.uid() is null then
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
           ST_SetSRID(ST_MakePoint(a.lng, a.lat), 4326)::extensions.geography as g
    from active a
    group by a.cell_id, a.lat, a.lng
  )
  select c.cell_id,
         c.lat,
         c.lng,
         c.n_cell,
         nb.n_150,
         case
           when nb.n_150 >= 6 then 'critico'
           when nb.n_150 >= 3 then 'laranja'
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
  limit 2000;
end;
$$;


-- =====================================================================
-- PARTE 8 — RPC: get_alert (dados do Dossiê)
-- Pública: usada pela página web /alerta/[id] e pela Tela 3 do app.
-- Não expõe user_id nem pontos individuais, só números agregados.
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
    'lat',            ST_Y(a.center::extensions.geometry),
    'lng',            ST_X(a.center::extensions.geometry),
    'created_at',     a.created_at,
    'last_report_at', a.last_report_at,
    'is_active',      a.last_report_at > now() - interval '3 hours',
    'peak_users',     a.peak_users,
    'users_45min', (
      select count(distinct r.user_id)
      from public.reports r
      where r.created_at > now() - interval '45 minutes'
        and ST_DWithin(r.location, a.center, 150)
    ),
    'categories', (
      select coalesce(jsonb_object_agg(x.category, x.total), '{}'::jsonb)
      from (
        -- moradores únicos por categoria (não relatos brutos). A soma das categorias
        -- pode passar do total de moradores: NÃO exibir como porcentagem de um todo.
        select r.category, count(distinct r.user_id) as total
        from public.reports r
        where r.alert_id = a.id
        group by r.category
      ) x
    )
  )
  from public.alerts a
  where a.id = p_alert_id;
$$;


-- =====================================================================
-- PARTE 9 — PERMISSÕES DAS FUNÇÕES
-- Por padrão o Supabase libera funções do schema public para todos.
-- Aqui fechamos tudo e abrimos só o necessário.
-- (Usuário anônimo logado = papel "authenticated". Visitante sem login = "anon".)
-- =====================================================================
revoke execute on function public.snap_to_cell(double precision, double precision)
  from public, anon, authenticated;

revoke execute on function public.create_report(
  double precision, double precision, public.report_category, public.annoyance_level, public.noise_level
) from public, anon;
grant execute on function public.create_report(
  double precision, double precision, public.report_category, public.annoyance_level, public.noise_level
) to authenticated;

revoke execute on function public.get_active_heatmap(
  double precision, double precision, double precision, double precision
) from public, anon;
grant execute on function public.get_active_heatmap(
  double precision, double precision, double precision, double precision
) to authenticated;

revoke execute on function public.get_alert(uuid) from public;
grant execute on function public.get_alert(uuid) to anon, authenticated;


-- =====================================================================
-- PARTE 10 — TESTE MANUAL (opcional, tudo comentado)
-- 1) Dashboard > Authentication > Users > Add user (crie um usuário de teste)
-- 2) Copie o UUID dele, cole abaixo, descomente e rode.
--    O "rollback" no fim desfaz tudo: nada fica gravado.
-- =====================================================================
-- begin;
--   select set_config('request.jwt.claims',
--          '{"sub":"COLE-AQUI-O-UUID","role":"authenticated"}', true);
--   select public.create_report(-22.9056, -47.0608, 'baile_festa', 'alto', 'muito_alto');
--   select * from public.get_active_heatmap(-22.95, -47.10, -22.85, -47.00);
-- rollback;
