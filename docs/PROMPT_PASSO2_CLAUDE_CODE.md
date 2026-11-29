# PROMPT — PASSO 2 (Claude Code)

> Como usar: abra o Claude Code na raiz do repositório (onde já está `supabase/migrations/0001_init.sql`)
> e cole tudo que está entre as linhas `=====` abaixo.

=====

Você vai me ajudar a construir o app mobile de um projeto meu. Leia tudo antes de agir.

## Contexto do projeto
App Android de denúncia coletiva e anônima de perturbação sonora ("Waze do Barulho").
Moradores reportam som alto em 2 toques; o app mostra um mapa de calor ao vivo; quando 6 moradores
distintos reportam na mesma região, o backend cria um "alerta" (dossiê) com link público para acionar
Guarda Municipal (153), PM (190), Prefeitura (156) e imprensa.

O banco JÁ ESTÁ PRONTO e é a fonte da verdade: `supabase/migrations/0001_init.sql`.
Leia esse arquivo inteiro antes de escrever qualquer código. NÃO altere esse arquivo.

## Regras de arquitetura (obrigatórias, não negociáveis)
1. Stack: React Native + Expo (SDK estável mais recente) + TypeScript (strict) + expo-router.
2. Mapa: `@maplibre/maplibre-react-native` com tiles do OpenFreeMap. PROIBIDO Google Maps.
3. Áudio: somente `expo-audio` (o `expo-av` foi removido do Expo). Nada de gravar/enviar áudio:
   apenas metering convertido em faixa `moderado | alto | muito_alto`. Nunca exibir "dB".
4. Development Build (EAS) desde o início — MapLibre não roda no Expo Go.
5. Identidade: login anônimo do Supabase (`signInAnonymously`). NÃO criar `device_hash` nem enviar
   identificador de dispositivo: o backend usa `auth.uid()` do token.
6. O app NUNCA lê ou escreve nas tabelas direto. Todo acesso é via RPC:
   `create_report`, `get_active_heatmap`, `get_alert` (assinaturas no SQL).
7. Zero texto livre: nenhum `TextInput` em fluxo de denúncia. Só categorias pré-definidas.
8. Privacidade: o GPS real só existe em memória até ser enviado à RPC; não salvar em log,
   AsyncStorage, analytics ou estado global persistido.
9. Mapa principal usa polling (30–60 s) do `get_active_heatmap`. NÃO usar Supabase Realtime no mapa.
10. Segredos: `.env` fora do git; criar `.env.example` com `EXPO_PUBLIC_SUPABASE_URL` e
    `EXPO_PUBLIC_SUPABASE_ANON_KEY` (chave publishable/anon — nunca a service_role).

## Escopo do PASSO 2 (somente isto)
1. Criar o projeto Expo com TypeScript e expo-router na raiz deste repositório
   (sem apagar `supabase/` nem `docs/`).
2. Instalar AGORA as dependências nativas que usaremos nos próximos passos
   (`@maplibre/maplibre-react-native`, `expo-location`, `expo-audio`) e configurar seus config plugins
   e permissões Android no `app.json`/`app.config.ts`.
   Motivo: cada dependência nativa nova exige um novo development build; instalar tudo agora evita
   rebuilds. Não implementar mapa nem áudio ainda.
3. Criar `eas.json` com perfis `development` (developmentClient, APK interno), `preview` e `production`.
4. Cliente Supabase em `src/lib/supabase.ts`, seguindo o quickstart oficial atual do Supabase para
   Expo/React Native (sessão persistida em AsyncStorage, autoRefresh ligado/desligado via AppState).
5. `src/lib/auth.ts` com `ensureAnonymousSession()`: se não houver sessão, faz `signInAnonymously`.
   Chamado uma vez no `app/_layout.tsx`, com tela de carregamento enquanto resolve.
   - Captcha: preparar a assinatura `ensureAnonymousSession(captchaToken?: string)` e uma função
     `getCaptchaToken()` que por enquanto retorna `undefined`, com comentário TODO.
     (O Turnstile em React Native exige WebView + página hospedada num domínio; ela será criada no
     Passo 5 junto com o Next.js. Até lá o captcha fica desligado no painel do Supabase.)
6. Tipos do banco em `src/types/database.ts`:
   - preferir `npx supabase gen types typescript --project-id <ID> > src/types/database.ts`;
   - se eu não tiver o CLI logado, escreva os tipos à mão espelhando exatamente o SQL
     (enums, parâmetros e retornos das 3 RPCs) e me avise que foram escritos à mão.
7. Camada de serviço tipada em `src/services/reports.ts`:
   `createReport()`, `getActiveHeatmap(bbox)`, `getAlert(id)`.
8. `src/constants/errors.ts`: mapear os códigos do backend para mensagens em PT-BR:
   `NOT_AUTHENTICATED`, `INVALID_LOCATION`, `RATE_LIMIT_AREA`, `RATE_LIMIT_NIGHT`, `BBOX_TOO_LARGE`,
   + erro genérico de rede.
9. `src/constants/categories.ts`: categorias e níveis com emoji e rótulo PT-BR
   (valores idênticos aos enums do SQL).
10. Rotas placeholder (só texto + navegação, sem lógica):
    `app/index.tsx` (Mapa), `app/alerta/[id].tsx` (Dossiê).
    Na tela Mapa, um botão de DEBUG (visível só em `__DEV__`) que chama `createReport` com uma
    coordenada fixa de Campinas e mostra o JSON de retorno ou a mensagem de erro traduzida —
    para eu validar a integração ponta a ponta.
11. Criar um `CLAUDE.md` na raiz resumindo: contexto, as 10 regras de arquitetura acima,
    estrutura de pastas e a forma de trabalho abaixo (para as próximas sessões).
12. `README.md` com: como configurar o `.env`, gerar o development build
    (`eas build --profile development --platform android`, ou `npx expo run:android` local)
    e rodar (`npx expo start --dev-client`).

Fora do escopo agora: mapa/heatmap (Passo 3), bottom sheet de denúncia e metering (Passo 4),
página web Next.js e Realtime do dossiê (Passo 5).

## Forma de trabalho (importante — estou aprendendo)
- ANTES de criar qualquer arquivo: me mostre o plano (lista de arquivos + comandos que vai rodar
  + bibliotecas e por quê) e ESPERE minha aprovação.
- Não instale biblioteca fora da lista acima sem me perguntar.
- Trabalhe em commits pequenos e lógicos (ex.: "chore: setup expo", "feat: supabase client",
  "feat: anonymous auth", "feat: typed rpc services"). Mostre a mensagem antes de commitar.
- Para cada arquivo criado, explique em português simples: o que ele faz, por que existe e
  traduza as palavras-chave em inglês (ex.: `async` = assíncrono, `await` = aguarde,
  `export` = exportar, `return` = retorne, `try/catch` = tente/capture o erro).
- Explicações técnicas diretas (linguagem de dev), sem analogias.
- Se algo nas minhas instruções estiver errado ou desatualizado (versão de lib, API mudou),
  me diga e proponha o caminho correto em vez de seguir cegamente.
- Rode `npx tsc --noEmit` antes de cada commit; não commite com erro de tipo.
- Ao final de cada commit, resuma no formato:
  **o que fizemos** / **onde estamos** / **para onde vamos**.

## Critério de pronto do Passo 2
- `npx tsc --noEmit` sem erros.
- Development build instalado no meu Android abre o app, cria sessão anônima
  (aparece em Authentication > Users no Supabase) e o botão de DEBUG retorna
  `{ report_id, alert_id, users_nearby }`; ao tocar de novo, mostra a mensagem de `RATE_LIMIT_AREA`.

Comece lendo `supabase/migrations/0001_init.sql` e me apresente o plano.

=====
