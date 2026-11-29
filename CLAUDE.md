# 📋 CLAUDE.md — Memória Central do Projeto: CIDADE EM PAZ

## 1. Visão Geral do Produto
* **Nome do App:** Cidade em Paz
* **Android package / iOS bundle:** `br.com.iotecnologia.cidadeempaz` — **NÃO pode ser alterado depois da primeira publicação na Play Store.**
* **Objetivo:** Aplicativo colaborativo de utilidade pública para denúncia coletiva e pseudonimizada de perturbação do sossego ("Waze do Barulho" com impacto social estilo *Reclame Aqui*).
* **Meta da Fase 1 (MVP):** Validar tração hiperlocal de **0 a 10.000 usuários** com custo de infraestrutura próximo a **zero (Free Tier)**, sem cobrar mensalidade do cidadão.

---

## 2. Estrutura do Repositório (monorepo)
```
/
├── CLAUDE.md
├── README.md
├── supabase/
│   └── migrations/        0001_init.sql, 0002_..., (nunca editar as antigas)
├── mobile/                app Expo (React Native)
└── web/                   Next.js — página pública /alerta/[id] (Passo 5)
```

---

## 3. Arquitetura e Stack (Obrigatória)
* **Frontend Mobile (`/mobile`):** React Native + Expo (SDK estável mais recente, 55+) + TypeScript strict + `expo-router`.
* **Build:** EAS Development Build desde o início (MapLibre não roda no Expo Go). Builds na nuvem do EAS.
* **Mapas:** `@maplibre/maplibre-react-native` com tiles gratuitos (OpenFreeMap / MapTiler Free Tier) em Dark Mode. **PROIBIDO usar Google Maps API.**
* **Áudio / Ruído:** `expo-audio` apenas para *metering* convertido em faixas qualitativas (`moderado`, `alto`, `muito_alto`). **PROIBIDO usar `expo-av` (removido do Expo). PROIBIDO gravar ou subir arquivos de áudio na Fase 1.**
* **Backend / Banco:** Supabase (Free Tier) + PostgreSQL + PostGIS. Fonte da verdade: `supabase/migrations/`.
* **Página Web Pública (Passo 5, `/web`):** Next.js na Vercel exibindo `/alerta/[id]`.

---

## 4. Regras Inegociáveis de Segurança, Privacidade e Escalabilidade
1. **Zero Acesso Direto às Tabelas:** RLS ativo sem políticas. O cliente **NUNCA** faz `select`, `insert` ou `update` em `reports`, `alerts` ou `neighborhoods`. Toda comunicação é via RPC (`create_report`, `get_active_heatmap`, `get_alert`).
2. **Identidade pelo Token:** Nunca enviar `device_hash` nem `user_id` do app. O backend usa `auth.uid()` do JWT da sessão anônima (`supabase.auth.signInAnonymously()`).
3. **Migrações Imutáveis:** **NUNCA editar** um arquivo de migração já existente. Toda mudança de banco vai num arquivo novo e numerado (`0002_descricao.sql`, `0003_...`), e só depois da minha aprovação.
4. **Segredos:** `.env` fora do git; versionar apenas `.env.example`. No app usar somente a chave **publishable/anon**. A chave `service_role` **NUNCA** entra no app nem no repositório (ela ignora o RLS).
5. **Captcha Preparado, mas Desligado:** Estrutura pronta para Cloudflare Turnstile (`getCaptchaToken()`), desativado até o domínio web existir no Passo 5 (Turnstile no React Native exige WebView + página hospedada).
6. **Privacidade Geográfica (Snap to Grid):** O backend converte o GPS para o centro de uma grade fixa de ~100 m (`snap_to_cell`). O GPS real só existe em memória até ser enviado à RPC: não salvar em log, AsyncStorage, analytics ou estado persistido.
7. **Zero Texto Livre:** Nenhum `TextInput` nos fluxos de denúncia. Apenas os ENUMs fechados do banco.
8. **Linguagem Jurídica Segura:** Nunca exibir "dB" nem "dB oficial" (microfone mede dBFS relativo). Nunca apontar endereço da fonte do som: usar sempre **"região afetada"** ou **"bairro"**.
9. **Polling no Mapa Principal:** `get_active_heatmap` a cada **30–60 s** com o *bounding box* da tela (máx. 0.5°). **PROIBIDO Supabase Realtime no mapa principal** (limite de 200 conexões simultâneas no Free Tier).
10. **Realtime Somente no Dossiê, via Broadcast:** Realtime só na tela de um Dossiê ativo (`/alerta/[id]`) e **apenas via Broadcast** (canal `alert:<id>`, disparado pelo backend). **NÃO usar `postgres_changes`**: com o RLS fechado ele não entrega eventos. Isso exige uma migração nova (Passo 5).
11. **Contagem de Moradores Únicos:** Quórum crítico (6+) e contadores do dossiê usam sempre usuários distintos (`DISTINCT user_id`), nunca relatos brutos.
12. **Categorias no Dossiê:** Um morador pode reportar categorias diferentes na mesma noite, então **nunca exibir categorias como porcentagem de um total** — só contagem absoluta por categoria.

---

## 5. Forma de Trabalho do Agente (Claude Code)
* **Antes de cada passo:** ler este `CLAUDE.md` e as migrações em `supabase/migrations/`, apresentar o plano (arquivos, comandos, dependências e por quê) e **aguardar aprovação explícita** antes de criar ou alterar arquivos.
* **Dependências:** não instalar nenhuma biblioteca fora do plano aprovado sem perguntar.
* **Instruções desatualizadas:** se uma versão de lib ou API mudou, ou uma instrução minha estiver errada, avisar e propor o caminho correto em vez de seguir cegamente.
* **Didática:** explicar cada arquivo em português simples — o que faz e por que existe — traduzindo as palavras-chave em inglês (ex.: `async` = assíncrono, `await` = aguarde, `export` = exportar, `return` = retorne, `try/catch` = tente/capture o erro). Linguagem técnica direta, **sem analogias**.
* **Qualidade:** rodar `npx tsc --noEmit` antes de cada commit; não commitar com erro de tipo.
* **Commits atômicos:** pequenos e descritivos (mostrar a mensagem antes). Ao final de cada etapa, resumir em **O que fizemos / Onde estamos / Para onde vamos** e atualizar o checklist abaixo.
* **Branches e Pull Request:** cada passo é feito numa branch própria `passo-N` (ex.: `passo-3`), criada a partir da `main` atualizada. Nunca commitar direto na `main`. Fazer push ao final de cada commit (nada fica só no container) e levar o passo para a `main` via Pull Request.
* **Limite do ambiente:** a sessão roda na nuvem; o teste em celular é feito por mim após o build no EAS.

---

## 6. Checklist de Progresso do Projeto
- [ ] **Passo 1:** Banco PostgreSQL + PostGIS, tabelas, RLS e RPCs (`supabase/migrations/0001_init.sql`). — Script pronto e testado localmente; marcar após rodar no Supabase real e passar o teste da Parte 10.
- [ ] **Passo 2:** Projeto Expo em `/mobile` (TypeScript + `expo-router`), libs nativas instaladas (`@maplibre/maplibre-react-native`, `expo-location`, `expo-audio`), `eas.json`, cliente Supabase, login anônimo automático, serviços tipados das 3 RPCs e botão de DEBUG testando `create_report` e `RATE_LIMIT_AREA`. — Código pronto na branch `passo-2` (`tsc` sem erros); marcar após o teste no Android com o development build do EAS.
- [ ] **Passo 3:** Tela 1 — Mapa Dark Mode com MapLibre, camada Heatmap via polling de 45 s e card "X vizinhos reportando nesta região agora" (raio de 150 m; contagem por bairro só quando a tabela `neighborhoods` for carregada via migração nova).
- [ ] **Passo 4:** Tela 2 — Bottom Sheet de registro em 2 toques (categoria, termômetro de incômodo, medição qualitativa opcional via `expo-audio`).
- [ ] **Passo 5:** Tela 3 — Dossiê no app (script para ligar 153/190 + compartilhamento), migração de Broadcast do dossiê, página pública Next.js (`/web/app/alerta/[id]`) e ativação do Turnstile.
- [ ] **Passo 6:** Build de produção (EAS), teste fechado obrigatório na Google Play Store e lançamento hiperlocal.
