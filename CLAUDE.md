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
│   ├── migrations/        0001_init.sql, 0002_..., (nunca editar as antigas)
│   └── scripts/           simulação de vizinhos e limpeza (SQL Editor, só antes do lançamento)
├── shared/                TypeScript puro usado pelo app E pelo site (fonte única):
│                          textos jurídicos (legal.ts), categorias, enums e regras do Dossiê
├── mobile/                app Expo (React Native) — importa /shared via @shared/* (metro.config.js)
└── web/                   Next.js na Vercel — página pública /alerta/[id]; importa /shared via @shared/*
```

---

## 3. Arquitetura e Stack (Obrigatória)
* **Frontend Mobile (`/mobile`):** React Native + Expo (SDK estável mais recente, 55+) + TypeScript strict + `expo-router`.
* **Build:** EAS Development Build desde o início (MapLibre não roda no Expo Go). Builds na nuvem do EAS.
* **Mapas:** `@maplibre/maplibre-react-native` com tiles gratuitos (OpenFreeMap / MapTiler Free Tier): estilo `dark` no tema escuro e `positron` no claro. O tema segue o celular por padrão, com escolha manual Sistema/Claro/Escuro no menu ☰ (salva no AsyncStorage). **PROIBIDO usar Google Maps API.**
* **Áudio / Ruído:** `expo-audio` apenas para *metering* convertido em faixas qualitativas (`moderado`, `alto`, `muito_alto`). **PROIBIDO usar `expo-av` (removido do Expo). PROIBIDO gravar ou subir arquivos de áudio na Fase 1.**
* **Backend / Banco:** Supabase (Free Tier) + PostgreSQL + PostGIS. Fonte da verdade: `supabase/migrations/`.
* **Página Web Pública (`/web`):** Next.js 16 na Vercel exibindo `/alerta/[id]`: `get_alert` só no servidor (chave publishable, cache de 30 s), sem Realtime para visitantes (atualiza a cada 60 s + botão), `noindex`, Open Graph sem localização nem número abaixo do k, tema do navegador. Textos e regras de exibição vêm de `/shared` — **nunca duplicar** texto jurídico entre app e site.

---

## 4. Regras Inegociáveis de Segurança, Privacidade e Escalabilidade
1. **Zero Acesso Direto às Tabelas:** RLS ativo sem políticas. O cliente **NUNCA** faz `select`, `insert` ou `update` em `reports`, `alerts` ou `neighborhoods`. Toda comunicação é via RPC (`create_report`, `get_active_heatmap`, `count_active_neighbors`, `get_alert`, `get_renewal_status`).
2. **Identidade pelo Token:** Nunca enviar `device_hash` nem `user_id` do app. O backend usa `auth.uid()` do JWT da sessão anônima (`supabase.auth.signInAnonymously()`).
3. **Migrações Imutáveis:** **NUNCA editar** um arquivo de migração já existente. Toda mudança de banco vai num arquivo novo e numerado (`0002_descricao.sql`, `0003_...`), e só depois da minha aprovação.
4. **Segredos:** `.env` fora do git; versionar apenas `.env.example`. No app usar somente a chave **publishable/anon**. A chave `service_role` **NUNCA** entra no app nem no repositório (ela ignora o RLS).
5. **Captcha Preparado, mas Desligado:** Estrutura pronta para Cloudflare Turnstile (`getCaptchaToken()`), desativado até o domínio web existir no Passo 5 (Turnstile no React Native exige WebView + página hospedada).
6. **Privacidade Geográfica (Snap to Grid):** O backend converte o GPS para o centro de uma grade fixa de ~100 m (`snap_to_cell`). O GPS real só existe em memória até ser enviado à RPC: não salvar em log, AsyncStorage, analytics ou estado persistido.
7. **Zero Texto Livre:** Nenhum `TextInput` nos fluxos de denúncia. Apenas os ENUMs fechados do banco.
8. **Linguagem Jurídica Segura:** Nunca exibir "dB" nem "dB oficial" (microfone mede dBFS relativo). Nunca apontar endereço da fonte do som: usar sempre **"região afetada"** ou **"bairro"**.
9. **Polling no Mapa Principal:** `get_active_heatmap` a cada **30–60 s** com o *bounding box* da tela (máx. 0.5°). **PROIBIDO Supabase Realtime no mapa principal** (limite de 200 conexões simultâneas no Free Tier).
10. **Realtime Somente no Dossiê, via Broadcast:** Realtime só na tela de um Dossiê ativo (`/alerta/[id]`) e **apenas via Broadcast** (canal `alert:<id>`, disparado pelo backend). **NÃO usar `postgres_changes`**: com o RLS fechado ele não entrega eventos. Implementado na migração `0007`: trigger em `alerts` (o `create_report` não muda) chama `realtime.send` no canal **privado** `alert:<id>` com evento `updated` e payload **sem números** (`{ alert_id }`); o app recarrega via `get_alert`, que segue como fonte da verdade e do k-anonimato. Falha no envio é engolida (o relato nunca deixa de ser gravado). No app, o canal só fica aberto com a tela do Dossiê em foco, o app em primeiro plano e o alerta ativo; recargas agrupadas em no máximo 1 a cada 3 s. **Exceção à regra 1:** existe uma política **só de leitura** (`select`, papel `authenticated`, tópicos `alert:%`) na tabela interna `realtime.messages`; não há política de `insert`, então nenhum cliente envia ao canal. "Allow public access to channels" fica **desligado** no painel do Realtime. Leitura para `anon` (site) é decisão da 5c.
11. **Contagem de Moradores Únicos:** Quórum crítico (6+) e contadores do dossiê usam sempre usuários distintos (`DISTINCT user_id`), nunca relatos brutos.
12. **Categorias no Dossiê:** Um morador pode reportar categorias diferentes na mesma noite, então **nunca exibir categorias como porcentagem de um total** — só contagem absoluta por categoria.
13. **k-Anonimato (mínimo 3):** Uma região só fica visível para terceiros com **pelo menos 3 moradores distintos** num raio de 150 m nas últimas 3 h (`users_150m >= 3`). Abaixo disso, o autor vê só a própria mancha, **mascarada como "só você"** (`users_in_cell = 1`, `users_150m = 1`, `level = 'amarelo'`), e quem não reportou vê `0`. Vale para `get_active_heatmap`, `count_active_neighbors` e o `users_nearby` do `create_report` — nenhuma resposta pode revelar se há 1 ou 2 outros moradores. O mínimo fica em `public.k_anonymity_min()` (migração `0003`); para mudar, criar migração nova. O app só repete o número em textos (`K_ANONYMITY_MIN`).
14. **Ligar 190/153 desde o Primeiro Relato (regra de produto):** O botão "Ligar 190/153" e o script de ligação ficam disponíveis desde o **PRIMEIRO** relato, inclusive com o morador sozinho — a lei (art. 42 da Lei de Contravenções Penais) não exige número mínimo de vítimas. O quórum de 6 só reforça o texto do script e gera o Dossiê público. Incluir orientação sobre representação formal/TCO, deixando claro que **no TCO a pessoa se identifica à polícia** (o anonimato do app é perante os vizinhos, não perante as autoridades). Textos jurídicos revisados por advogado antes do lançamento.
15. **Linguagem de Acolhimento:** Todo texto ao denunciante transmite **"deu certo"**, **"estou protegido"** e **"não estou sozinho"**. Nunca usar "só você", "visível", "mancha" ou "aparecer" sobre o relato da pessoa. Nunca revelar contagens abaixo do k-anonimato (regra 13). Nunca informar ausência ou poucos relatos; números só aparecem quando somam (k-anonimato atingido). Textos ao denunciante nunca mencionam regras técnicas: tempo de validade ("3 horas", "1 hora", "12 horas"), mínimo de moradores ("a partir de 3", "menos de 3") ou raio ("150 m"). Mensagens de limite dizem só que o relato já está valendo e que a pessoa pode relatar de novo mais tarde. Exceção: o script para a polícia e o Dossiê podem citar números e tempo, pois são prova. Os textos devem ser sempre **verdadeiros** (sem prometer o que o sistema não faz) — por isso "sigiloso", não "anônimo" (os dados são pseudonimizados).
16. **Anti-spam e Renovação:** No `create_report`, o anti-spam de área permite **1 relato por hora num raio de 200 m** (`RATE_LIMIT_AREA`) e o da noite, **no máximo 5 relatos em 12 h** (`RATE_LIMIT_NIGHT`). **Renovação no mesmo lugar** (até 200 m de um relato anterior do próprio usuário nas últimas 12 h) **não conta** para o limite da noite; o de área continua valendo (migração `0005`). O botão "🔊 O barulho continua" usa `get_renewal_status()` (sem parâmetros — o GPS não vai no polling) e só aparece quando o último relato pode ser renovado e o GPS atual está a até 200 m do centro da célula dele, comparação feita **só em memória** (regra 6). O TTL de 3 h não muda.

---

## 5. Forma de Trabalho do Agente (Claude Code)
* **Antes de cada passo:** ler este `CLAUDE.md` e as migrações em `supabase/migrations/`, apresentar o plano (arquivos, comandos, dependências e por quê) e **aguardar aprovação explícita** antes de criar ou alterar arquivos.
* **Dependências:** não instalar nenhuma biblioteca fora do plano aprovado sem perguntar.
* **Instruções desatualizadas:** se uma versão de lib ou API mudou, ou uma instrução minha estiver errada, avisar e propor o caminho correto em vez de seguir cegamente.
* **Didática:** explicar cada arquivo em português simples — o que faz e por que existe — traduzindo as palavras-chave em inglês (ex.: `async` = assíncrono, `await` = aguarde, `export` = exportar, `return` = retorne, `try/catch` = tente/capture o erro). Linguagem técnica direta, **sem analogias**.
* **Qualidade:** rodar `npx tsc --noEmit` antes de cada commit; não commitar com erro de tipo.
* **Commits atômicos:** pequenos e descritivos (mostrar a mensagem antes). Ao final de cada etapa, resumir em **O que fizemos / Onde estamos / Para onde vamos** e atualizar o checklist abaixo.
* **Branches e Pull Request:** cada passo é feito numa branch própria `passo-N` (ex.: `passo-3`), criada a partir da `main` atualizada. Nunca commitar direto na `main`. Fazer push ao final de cada commit (nada fica só no container) e levar o passo para a `main` via Pull Request.
* **Ambiente:** o Claude Code roda localmente no Windows do Oliver. O Metro roda em outro terminal com o dev build no Android — não rodar `expo start` nem `eas build` sem pedir. O `gh` não está instalado: PRs são abertos pelo Oliver no navegador.

---

## 6. Pendências

### Antes do lançamento
- [ ] **Supabase Pro** antes do lançamento: o plano grátis pausa o projeto por inatividade e não tem backup diário.
- [ ] **Vercel Hobby × Pro:** o Hobby é para uso pessoal/não comercial; decidir antes do lançamento se o projeto (organização `iotecnologia`) precisa do Pro. O Hobby também não faz deploy se o repositório virar privado.
- [ ] **Domínio próprio:** comprar `cidadeempaz.com.br`, ligar na Vercel e trocar a URL base do site (variável de ambiente do `/web` e `PUBLIC_SITE_URL` do app).
- [ ] **Scripts de `supabase/scripts/` (simulação) só podem rodar antes do lançamento.** Depois do lançamento, só num projeto Supabase separado de desenvolvimento — **nunca em produção**. Antes de lançar, rodar `limpar_simulacao.sql` e conferir que não sobrou usuário com `raw_app_meta_data.simulacao = true`.
- [ ] Carregar polígonos de bairros em `neighborhoods` via migração nova.
- [ ] Política de privacidade LGPD (dados pseudonimizados) + formulário Data Safety da Play Store.
- [ ] Revisão por advogado dos textos jurídicos (script 190/153, orientação sobre representação/TCO, art. 42 da LCP) — regra 14.

### Pós-lançamento
- [ ] **Redundância do mapa:** o OpenFreeMap é gratuito e sem garantia de funcionamento. Depois do lançamento, configurar um provedor reserva (ex.: MapTiler, pode ser plano pago) com troca automática se o principal falhar.

---

## 7. Checklist de Progresso do Projeto
- [x] **Passo 1:** Banco PostgreSQL + PostGIS, tabelas, RLS e RPCs (`supabase/migrations/0001_init.sql`). — Rodado no Supabase real e validado.
- [x] **Passo 2:** Projeto Expo em `/mobile` (TypeScript + `expo-router`), libs nativas instaladas (`@maplibre/maplibre-react-native`, `expo-location`, `expo-audio`), `eas.json`, cliente Supabase, login anônimo automático, serviços tipados das 3 RPCs e botão de DEBUG testando `create_report` e `RATE_LIMIT_AREA`. — Validado no Android com o development build do EAS (sessão anônima criada, `create_report` gravou e o 2º toque retornou `RATE_LIMIT_AREA`).
- [x] **Passo 3:** Tela 1 — Mapa Dark Mode com MapLibre, camada Heatmap via polling de 45 s e card "X vizinhos reportando nesta região agora" (raio de 150 m; contagem por bairro só quando a tabela `neighborhoods` for carregada via migração nova). — Migrações `0002` (`count_active_neighbors`, moradores distintos) e `0003` (k-anonimato, mínimo 3) rodadas no Supabase real. Validado no Android: flyTo único para a posição precisa; com 2 moradores o terceiro não vê nada e `users_nearby` vem mascarado; com 3 aparece laranja e "Você e mais 2 vizinhos"; com 6 fica crítico e o alerta é criado. Scripts de simulação e limpeza validados. Decisão: amarelo só aparece para o autor sozinho (terceiros veem a partir de laranja).
- [x] **Passo 4:** Tela 2 — Bottom Sheet de registro em 2 toques (categoria, termômetro de incômodo, medição qualitativa opcional via `expo-audio`). — Sheet com o `Modal` do React Native (sem dependência nativa nova); `expo-file-system` 58.0.15 (já compilado no dev build) apaga o arquivo temporário do metering; faixas por percentil 90 em `mobile/src/constants/noise.ts` (−10 / −20 / −45 dBFS, `null` abaixo). Validado no Android: layout do botão, envio em 2 toques, mancha atualizada na hora, `RATE_LIMIT_AREA` com a mensagem nova, medição com música alta = "Muito alto" e indicador do microfone apagando depois. **Ainda não testado:** medição em cômodo quieto, microfone negado, `RATE_LIMIT_NIGHT`, Dossiê via simulação (quórum de 6), modo avião e conferência via `adb` de que o arquivo temporário foi apagado.
- [ ] **Passo 5:** Tela 3 — Dossiê, Broadcast, site público e Turnstile. Dividido em 4 partes, cada uma com branch (`passo-5a`, `passo-5b`, …) e PR próprios:
  - [x] **5a — Dossiê no app + 190/153:** tela `/alerta/[id]` com os dados de `get_alert` (região afetada, moradores na última hora, categorias em contagem absoluta, ativo ou não), carregada ao abrir + botão de atualizar (sem polling nem Realtime). Botões "Ligar 190" / "Ligar 153" + script disponíveis desde o primeiro relato, mesmo sozinho, também no sucesso do ReportSheet (regra 14); script "sozinho" e "com quórum"; orientação sobre representação formal/TCO (no TCO a pessoa se identifica à polícia). Botão "Compartilhar" (texto + link; URL base do site numa constante até a 5c). — Também entraram: migração `0004` (k-anonimato do `get_alert`), migração `0005` (renovação no mesmo lugar fora do limite da noite + `get_renewal_status`), migração `0006` (janela de moradores recentes do Dossiê de 45 para 60 min, alinhada à renovação de 1 por hora; chave `users_last_hour`), botão "🔊 O barulho continua", toque na região crítica do mapa abrindo o Dossiê, textos de acolhimento (regras 15 e 16) e textos jurídicos centralizados em `mobile/src/constants/legal.ts` (provisórios, revisão jurídica pendente). Compartilhamento vai sem link enquanto `PUBLIC_SITE_URL` for `null` (5c). Validado no Android: Dossiê, botões 190/153 abrindo o discador, toque na mancha vermelha, compartilhar e renovação ("O barulho continua" apareceu, enviou e sumiu). Migrações `0004`, `0005` e `0006` rodadas no Supabase real. **Ainda não testado:** várias renovações seguidas no mesmo lugar sem cair no limite da noite, botão sumindo ao se afastar mais de 200 m, Dossiê com moradores recentes abaixo de 3 ("Ativo agora") e sem fontes listadas, alerta encerrado, modo avião no Dossiê, e as pendências de teste do Passo 4.
  - [x] **5b — Broadcast:** migração nova disparando Broadcast no canal `alert:<id>` e assinatura na tela do Dossiê (regra 10). — Migração `0007` (trigger em `alerts` + política só de leitura em `realtime.messages`); hook `useAlertBroadcast` com selo "● Ao vivo" e recarga agrupada a cada 3 s. Também entraram: correção do card piscando (histerese: piora de estado no mesmo lugar só com 2 respostas seguidas + fade), card compacto de altura fixa com textos curtos, marcador 🚨 pulsante por alerta (Marker do MapLibre + Animated) e card de alerta de 3 linhas abrindo o Dossiê. Validado no Android: card sem piscar e sem quebra de linha, marcador pulsando e tocável, card de alerta crescendo e abrindo o Dossiê, "● Ao vivo" e números atualizando sozinhos (a `0007` rodou no Supabase real). **Ainda não testado:** zoom afastado ("Aproxime o mapa"), modo avião (⚠ no card), "Remover animações" (marcador parado), canal sumindo no Realtime Inspector ao sair do Dossiê, alerta encerrado sem selo. "Allow public access to channels" confirmado desligado no painel.
  - [x] **5b+ — Tema claro/escuro seguindo o celular** (parte própria, logo após a 5b): estilo de mapa claro, paleta de cores do app (`constants/theme.ts`) para os dois temas, contraste do heatmap sobre fundo claro e `userInterfaceStyle` do `app.json` (`automatic`, com build novo no EAS). — `ThemeProvider` (`src/theme`) com `useColors`/`useThemedStyles`; mapa `positron` no claro; cores e opacidades do heatmap por tema; menu ☰ (canto superior direito) com Aparência Sistema/Claro/Escuro salva no AsyncStorage (`cidadeempaz:tema`), Sobre e link da política de privacidade escondido até `PRIVACY_POLICY_URL` existir. Validado no Android com o build novo: Sistema seguindo o celular, Claro, Escuro, escolha salva entre aberturas e menu funcionando. Também entraram: opção de aparência **Dia/Noite** (claro entre o nascer e o pôr do sol, calculados no aparelho em `mobile/src/lib/sun.ts` pelo algoritmo simplificado da NOAA; posição arredondada a ~11 km e só em memória, regra 6; sem posição, 18h–6h; reavaliada a cada 5 min e ao voltar do segundo plano), ordem no menu Sistema · Dia/Noite · Claro · Escuro, e a categoria **🐕 Animais / latidos** (migração `0008`, rodada no Supabase real; script da ligação com uma frase por categoria usando "perturbando o sossego"; `simular_vizinhos.sql` com `animais` no rodízio). Validado no Android: grade com 6 opções, frase dos latidos no script, Dia/Noite escuro à noite com o celular no tema claro, escolha salva. **Ainda não testado:** virada dia/noite com o app aberto, Dia/Noite sem permissão de localização (18h–6h), Dossiê listando a fonte "animais".
  - [ ] **5c — Site Next.js:** página pública `/web/app/alerta/[id]` na Vercel; definir a URL base usada no compartilhamento. **Decidir antes:** visitantes da página (papel `anon`, sem sessão) — liberar leitura do Broadcast para `anon` também (nova política em `realtime.messages`) ou usar só o botão "Atualizar"; o agente apresenta as duas opções.
  - [ ] **5d — Turnstile:** ativar o Cloudflare Turnstile (`getCaptchaToken()`) com o domínio do site (regra 5).
- [ ] **Passo 6:** Build de produção (EAS), teste fechado obrigatório na Google Play Store e lançamento hiperlocal.
