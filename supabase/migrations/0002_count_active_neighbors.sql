-- =====================================================================
-- CIDADE EM PAZ — 0002_count_active_neighbors.sql (Passo 3)
-- Onde rodar: Supabase Dashboard > SQL Editor > New query > colar > Run
-- Pode rodar mais de uma vez sem erro (create or replace).
--
-- Por que existe: o card "X vizinhos reportando nesta região agora" precisa
-- de moradores DISTINTOS num raio de 150 m. Somar users_in_cell das células
-- do get_active_heatmap conta duas vezes quem reportou em células diferentes,
-- e o app não recebe user_id para deduplicar. Então a contagem é feita aqui.
-- =====================================================================


-- =====================================================================
-- RPC: count_active_neighbors
-- Chamada pelo app: supabase.rpc('count_active_neighbors', { p_lat, p_lng })
-- p_lat/p_lng = centro da tela do mapa (não precisa ser o GPS do usuário).
-- Erros: NOT_AUTHENTICATED | INVALID_LOCATION
--
-- Privacidade: o ponto recebido é encaixado na mesma grade de ~100 m do
-- create_report e descartado. Raio (150 m) e janela (3 h) são os mesmos do
-- users_150m do get_active_heatmap, então não revela nada além do heatmap.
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
  v_center extensions.geography;
  v_total  int;
  v_me     boolean;
begin
  if v_uid is null then
    raise exception 'NOT_AUTHENTICATED';
  end if;

  -- Mesmo retângulo aproximado do Brasil usado no create_report
  if p_lat is null or p_lng is null
     or p_lat not between -34.0 and 5.5
     or p_lng not between -74.5 and -34.0 then
    raise exception 'INVALID_LOCATION';
  end if;

  -- Snap to grid: a coordenada recebida morre aqui
  select s.center
    into v_center
  from public.snap_to_cell(p_lat, p_lng) s;

  -- Moradores DISTINTOS ativos (3 h) a até 150 m do centro da célula.
  -- includes_me permite ao app escrever "Você e mais X vizinhos".
  select count(distinct r.user_id)::int,
         coalesce(bool_or(r.user_id = v_uid), false)
    into v_total, v_me
  from public.reports r
  where r.created_at > now() - interval '3 hours'
    and ST_DWithin(r.location, v_center, 150);

  return jsonb_build_object(
    'users_150m',  v_total,
    'includes_me', v_me
  );
end;
$$;


-- =====================================================================
-- PERMISSÕES: só usuário logado (sessão anônima = "authenticated")
-- =====================================================================
revoke execute on function public.count_active_neighbors(double precision, double precision)
  from public, anon;
grant execute on function public.count_active_neighbors(double precision, double precision)
  to authenticated;


-- =====================================================================
-- TESTE MANUAL (opcional, comentado). Mesmo roteiro da Parte 10 da 0001.
-- =====================================================================
-- begin;
--   select set_config('request.jwt.claims',
--          '{"sub":"COLE-AQUI-O-UUID","role":"authenticated"}', true);
--   select public.count_active_neighbors(-22.9056, -47.0608);
-- rollback;
