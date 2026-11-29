-- =====================================================================
-- CIDADE EM PAZ — 0007_alert_broadcast.sql (Passo 5b)
-- Onde rodar: Supabase Dashboard > SQL Editor > New query > colar > Run
-- Pode rodar mais de uma vez sem erro (create or replace / drop if exists).
--
-- Regra 10: Realtime só no Dossiê ativo e só via Broadcast, disparado pelo
-- backend, no canal PRIVADO 'alert:<id>'.
--
-- Como funciona:
--   - o create_report (inalterado) já faz "update alerts set last_report_at"
--     a cada relato que entra num alerta;
--   - um trigger nesta tabela envia o evento 'updated' ao canal 'alert:<id>'
--     com payload SEM números ({ alert_id }). O app, ao receber, chama
--     get_alert de novo — a fonte da verdade e o k-anonimato continuam lá;
--   - se o envio falhar (ex.: Realtime fora do ar, partição do dia ainda não
--     criada), o erro é engolido: o relato NUNCA deixa de ser gravado.
--
-- Autorização (canal privado): o Realtime confere as políticas de RLS de
-- realtime.messages. Esta migração cria SÓ uma política de leitura (select)
-- para 'authenticated' em tópicos 'alert:%'. Sem política de insert, nenhum
-- cliente consegue enviar mensagens ao canal — só o banco envia.
-- Visitantes da página web (papel anon) ficam para a decisão da 5c.
--
-- Exceção à regra 1 (registrada na regra 10): esta política fica na tabela
-- INTERNA do Realtime. reports, alerts e neighborhoods continuam sem políticas.
--
-- Atenção: NÃO rodar "alter table realtime.messages enable row level security"
-- (o RLS já vem ligado; o comando falha com 42501 e aborta a transação).
-- =====================================================================


-- =====================================================================
-- PARTE 1 — Função do trigger: envia o aviso ao canal do alerta
-- =====================================================================
create or replace function public.broadcast_alert_updated()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  begin
    perform realtime.send(
      payload => jsonb_build_object('alert_id', new.id),
      event   => 'updated',
      topic   => 'alert:' || new.id::text,
      private => true
    );
  exception when others then
    -- Broadcast é acessório: nunca derrubar a gravação do relato.
    raise warning 'broadcast_alert_updated falhou para %: %', new.id, sqlerrm;
  end;
  return new;
end;
$$;

revoke execute on function public.broadcast_alert_updated() from public, anon, authenticated;


-- =====================================================================
-- PARTE 2 — Trigger: só quando o alerta recebe relato ou muda o pico
-- =====================================================================
drop trigger if exists alerts_broadcast_updated on public.alerts;

create trigger alerts_broadcast_updated
after update on public.alerts
for each row
when (
  old.last_report_at is distinct from new.last_report_at
  or old.peak_users is distinct from new.peak_users
)
execute function public.broadcast_alert_updated();


-- =====================================================================
-- PARTE 3 — Política de LEITURA do canal privado (sem política de envio)
-- =====================================================================
drop policy if exists "dossie: ler broadcast de alerta" on realtime.messages;

create policy "dossie: ler broadcast de alerta"
  on realtime.messages
  for select
  to authenticated
  using (
    realtime.messages.extension = 'broadcast'
    and (select realtime.topic()) like 'alert:%'
  );


-- =====================================================================
-- TESTE MANUAL (opcional)
-- 1) Envio direto (não deve dar erro; se der "function realtime.send does
--    not exist", avise antes de seguir):
--    select realtime.send(payload => '{}'::jsonb, event => 'teste',
--                         topic => 'alert:teste', private => true);
-- 2) Trigger: com o Dossiê aberto no app, rode simular_vizinhos.sql perto
--    do alerta — os números devem mudar sozinhos em poucos segundos.
-- =====================================================================
