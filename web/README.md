# Cidade em Paz — site público (`/web`)

Página pública do Dossiê (`/alerta/[id]`), em Next.js na Vercel. Regras do projeto:
`../CLAUDE.md`.

- Dados: só a RPC `get_alert` (pública, com k-anonimato no banco), chamada no servidor
  com a chave publishable. Cache de 30 s por alerta.
- Textos jurídicos e categorias: `../shared` (fonte única com o app).
- Variáveis de ambiente: veja `.env.example`.

```bash
npm install
npm run dev        # http://localhost:3000
npm run typecheck  # obrigatório antes de cada commit
npm run build
```

Deploy: projeto na Vercel com Root Directory = `web`. Cada push que altera `/web`
gera um deploy de pré-visualização (protegido por login); o merge na `main` publica
em produção.
