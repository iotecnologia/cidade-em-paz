# Cidade em Paz

App colaborativo de denúncia coletiva e pseudonimizada de perturbação do sossego.
Contexto, regras de arquitetura e checklist do projeto: [`CLAUDE.md`](./CLAUDE.md).

```
supabase/migrations/   banco (PostgreSQL + PostGIS), fonte da verdade
mobile/                app Expo (React Native + TypeScript + expo-router)
web/                   página pública /alerta/[id] (Passo 5)
```

## Pré-requisitos no Supabase

1. Rodar `supabase/migrations/0001_init.sql` no **SQL Editor** do projeto.
2. Ligar o login anônimo: **Authentication → Sign In / Providers → Allow anonymous sign-ins**.
3. Deixar o captcha **desligado** por enquanto (**Authentication → Attack Protection**).
   Ele será ativado no Passo 5, junto com a página web.

## Configurar o `.env`

```bash
cd mobile
cp .env.example .env
```

Preencha o `mobile/.env` com os dados de **Project Settings → API Keys**:

| Variável | Valor |
|---|---|
| `EXPO_PUBLIC_SUPABASE_URL` | `https://<seu-projeto>.supabase.co` |
| `EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | chave **publishable** (`sb_publishable_...`) ou a chave **anon** legada |

> ⚠️ Nunca use a chave `service_role` / secret no app: ela ignora o RLS. O `.env` está
> no `.gitignore` e não vai para o repositório.

Variáveis `EXPO_PUBLIC_*` são embutidas no JavaScript do app quando ele é empacotado.
- **Development build:** o JS vem do `npx expo start` no seu computador, que lê o
  `mobile/.env` local. Nada a configurar no EAS.
- **`preview` / `production`:** o JS é empacotado na nuvem do EAS, que **não** recebe o
  `.env` (ele está no `.gitignore`). Antes desses builds, cadastre as duas variáveis em
  **expo.dev → projeto → Environment variables** (ambientes *preview* e *production*),
  senão o app abre com erro de configuração ausente.

## Gerar o development build (Android)

O app usa bibliotecas nativas (MapLibre), então **não roda no Expo Go**: é preciso um
development build. Na primeira vez:

```bash
cd mobile
npm install
npx eas-cli@latest login
npx eas-cli@latest init
```

O `eas init` cria o projeto na sua conta Expo e grava o `projectId` no `app.json`
(commite essa alteração).

Depois, para gerar o APK de desenvolvimento na nuvem do EAS:

```bash
cd mobile && npx eas-cli@latest build --profile development --platform android
```

Ao terminar, o EAS mostra um link/QR code para instalar o APK no celular.
Só é preciso gerar um build novo quando entrar uma dependência nativa nova ou mudar
o `app.json`; mudanças de código JS/TS não exigem rebuild.

Alternativa local (exige Android Studio + SDK instalados):

```bash
cd mobile && npx expo run:android
```

## Rodar

```bash
cd mobile && npx expo start --dev-client
```

Abra o app instalado no celular e escaneie o QR code (celular e computador na mesma rede).

## Verificar tipos

```bash
cd mobile && npx tsc --noEmit
```

## Validar o Passo 2

1. O app abre e passa da tela "Conectando…".
2. Um usuário anônimo aparece em **Authentication → Users** no Supabase.
3. Na tela Mapa, o bloco **DEBUG** (só aparece em desenvolvimento) → *Enviar relato de teste*
   mostra `{ report_id, alert_id, users_nearby }`.
4. Tocar de novo mostra a mensagem de `RATE_LIMIT_AREA`.

## Perfis do EAS (`mobile/eas.json`)

| Perfil | Uso | Saída |
|---|---|---|
| `development` | dev client para testar com `expo start --dev-client` | APK interno |
| `preview` | testar o app "de verdade" (sem dev client) | APK interno |
| `production` | Play Store (versão incrementada automaticamente pelo EAS) | AAB |
