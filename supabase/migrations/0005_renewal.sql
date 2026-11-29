-- =====================================================================
-- CIDADE EM PAZ — 0005_renewal.sql (Passo 5a)
-- Onde rodar: Supabase Dashboard > SQL Editor > New query > colar > Run
-- Pode rodar mais de uma vez sem erro (create or replace).
--
-- Por que existe: barulho que dura muitas horas. O botão "🔊 O barulho
-- continua" renova o último relato do morador com 1 toque (nova chamada a
-- create_report, mesma categoria e nível). O TTL de 3 h NÃO muda.
--
-- Esta migração:
--   1. recria create_report — corpo IDÊNTICO ao da 0003 (Parte 4), exceto o
--      anti-spam por noite (6.6): renovação no mesmo lugar (até 200 m de um
--      relato anterior do próprio usuário nas últimas 12 h) não conta para o
--      limite de 5 relatos em 12 h. O anti-spam de área (6.5, 1 por hora em
--      200 m) continua valendo para tudo;
--   2. cria get_renewal_status — diz ao app se o último relato do usuário já
--      pode ser renovado e devolve o centro da célula dele, para o app comparar
--      com o GPS atual EM MEMÓRIA (o GPS não vai no polling — regra 6).
-- Assinatura de create_report não muda: as permissões da 0001 continuam valendo.
-- =====================================================================


-- =====================================================================
-- PARTE 1 — create_report com renovação fora do limite da noite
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

  -- 6.6 Anti-spam por noite: no máximo 5 relatos em 12 h (em qualquer lugar).
  -- 0005: renovação no mesmo lugar não conta. Um relato é renovação quando há
  -- relato anterior do próprio usuário a até 200 m nas últimas 12 h. Então:
  --   - se o relato NOVO é renovação, este limite não se aplica a ele;
  --   - na contagem, só entram os relatos que abriram um lugar novo (sem
  --     relato anterior do usuário a até 200 m dentro das mesmas 12 h).
  if not exists (
    select 1
    from public.reports r
    where r.user_id = v_uid
      and r.created_at > now() - interval '12 hours'
      and ST_DWithin(r.location, v_center, 200)
  ) and (
    select count(*)
    from public.reports r
    where r.user_id = v_uid
      and r.created_at > now() - interval '12 hours'
      and not exists (
        select 1
        from public.reports r0
        where r0.user_id = v_uid
          and r0.created_at > now() - interval '12 hours'
          and r0.created_at < r.created_at
          and ST_DWithin(r0.location, r.location, 200)
      )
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


-- =====================================================================
-- PARTE 2 — RPC: get_renewal_status
-- Chamada pelo app no polling do mapa, SEM parâmetros (o GPS não é enviado).
-- Devolve só dados do PRÓPRIO usuário (auth.uid()):
--   renewable  true quando o último relato tem entre 60 min e 3 h — já passou
--              o anti-spam de área (6.5) e o relato ainda está ativo. O limite
--              da noite não entra: renovação no mesmo lugar não conta para ele;
--   category / annoyance  do último relato (para renovar com 1 toque);
--   lat / lng  centro da célula (~100 m) do último relato. O app compara com o
--              GPS atual em memória e só mostra o botão a até 200 m.
-- Sem relato ativo: { "renewable": false }.
-- =====================================================================
create or replace function public.get_renewal_status()
returns jsonb
language plpgsql
stable
security definer
set search_path = public, extensions
as $$
declare
  v_uid  uuid := auth.uid();
  v_last record;
begin
  if v_uid is null then
    raise exception 'NOT_AUTHENTICATED';
  end if;

  select r.category, r.annoyance, r.created_at,
         ST_Y(r.location::extensions.geometry) as lat,
         ST_X(r.location::extensions.geometry) as lng
    into v_last
  from public.reports r
  where r.user_id = v_uid
    and r.created_at > now() - interval '3 hours'
  order by r.created_at desc
  limit 1;

  if not found then
    return jsonb_build_object('renewable', false);
  end if;

  return jsonb_build_object(
    'renewable', v_last.created_at <= now() - interval '60 minutes',
    'category',  v_last.category,
    'annoyance', v_last.annoyance,
    'lat',       v_last.lat,
    'lng',       v_last.lng
  );
end;
$$;

revoke execute on function public.get_renewal_status() from public, anon;
grant execute on function public.get_renewal_status() to authenticated;


-- =====================================================================
-- TESTE MANUAL (opcional, tudo comentado; o rollback desfaz tudo)
-- begin;
--   select set_config('request.jwt.claims',
--          '{"sub":"COLE-AQUI-O-UUID","role":"authenticated"}', true);
--   select public.get_renewal_status();   -- esperado: renewable false (sem relato)
--   select public.create_report(-22.9056, -47.0608, 'baile_festa', 'alto');
--   select public.get_renewal_status();   -- renewable false (relato com < 60 min)
-- rollback;
-- =====================================================================
