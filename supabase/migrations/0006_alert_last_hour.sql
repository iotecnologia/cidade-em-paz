-- =====================================================================
-- CIDADE EM PAZ — 0006_alert_last_hour.sql (Passo 5a)
-- Onde rodar: Supabase Dashboard > SQL Editor > New query > colar > Run
-- Pode rodar mais de uma vez sem erro (create or replace).
--
-- Problema: a janela de "moradores recentes" do Dossiê era de 45 min, mas a
-- renovação ("O barulho continua") só é permitida 1 vez por hora (0005). Um
-- morador que renova a cada hora sumia da contagem entre os minutos 45 e 60.
--
-- Esta migração recria get_alert com o corpo IDÊNTICO ao da 0004, exceto:
--   1. janela de 45 min → 60 min;
--   2. a chave do JSON muda de 'users_45min' para 'users_last_hour', para o
--      nome dizer a janela real (o app foi atualizado junto).
-- O k-anonimato da 0004 continua: abaixo de K a chave vem null, e categorias
-- com menos de K moradores ficam fora. Mesma assinatura e permissões.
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
  where a.id = p_alert_id;
$$;


-- Mesmas permissões da 0001 (reaplicadas por segurança; create or replace já as mantém).
revoke execute on function public.get_alert(uuid) from public;
grant execute on function public.get_alert(uuid) to anon, authenticated;


-- =====================================================================
-- TESTE MANUAL (opcional)
-- select public.get_alert('COLE-AQUI-O-ID');
-- Esperado: chave 'users_last_hour' (null se < 3) e nenhuma 'users_45min'.
-- =====================================================================
