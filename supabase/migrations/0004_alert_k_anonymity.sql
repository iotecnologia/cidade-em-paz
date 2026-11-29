-- =====================================================================
-- CIDADE EM PAZ — 0004_alert_k_anonymity.sql (Passo 5a)
-- Onde rodar: Supabase Dashboard > SQL Editor > New query > colar > Run
-- Pode rodar mais de uma vez sem erro (create or replace).
--
-- Problema: get_alert é PÚBLICA (anon pode chamar sem o app) e devolvia
-- contagens que podem ser 1 ou 2:
--   - users_45min: o alerta fica ativo por 3 h; se nos últimos 45 min só 1
--     morador relatou, a resposta dizia "1";
--   - categories: uma fonte apontada por 1 morador aparecia como "vizinho: 1".
-- Isso fura o k-anonimato (CLAUDE.md, regras 13 e 15).
--
-- Esta migração recria get_alert com a MESMA assinatura (permissões da 0001
-- continuam valendo) e:
--   1. users_45min abaixo de K → null (o app mostra "menos de 3 moradores");
--   2. categorias com menos de K moradores distintos ficam FORA do objeto.
-- O resto do corpo é idêntico ao da 0001 (Parte 8). peak_users não muda:
-- o alerta só nasce com 6+ moradores, então ele nunca fica abaixo de K.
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
    -- 0004: abaixo de K devolve null, para não revelar se há 1 ou 2 moradores
    'users_45min', (
      select case when n.total >= public.k_anonymity_min() then n.total end
      from (
        select count(distinct r.user_id)::int as total
        from public.reports r
        where r.created_at > now() - interval '45 minutes'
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
  where a.id = p_alert_id;
$$;


-- Mesmas permissões da 0001 (reaplicadas por segurança; create or replace já as mantém).
revoke execute on function public.get_alert(uuid) from public;
grant execute on function public.get_alert(uuid) to anon, authenticated;


-- =====================================================================
-- TESTE MANUAL (opcional)
-- 1) Pegue o id de um alerta: select id, peak_users from public.alerts order by created_at desc limit 5;
-- 2) Rode: select public.get_alert('COLE-AQUI-O-ID');
--    Esperado: users_45min null se < 3; categories só com fontes de 3+ moradores.
-- =====================================================================
