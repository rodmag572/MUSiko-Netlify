# MUSiKO v0.8.1 — Relatório QA (Netlify)

## Verificações concluídas

- 23 testes Python passaram (18 testes anteriores + 5 novos contratos Netlify).
- `node --check` passou para `app.js`, `spotify-integration.js`, `admin.js`, `netlify/functions/api.mjs` e `catalog-seed.mjs`.
- API exercitada localmente com um adaptador de teste em memória para Netlify Blobs: health, seed automático de 1.690 músicas, login, leitura admin, gravação/limpeza de intervalo, incremento de vitórias e persistência de leitura.
- Confirmada a cópia sincronizada dos assets de frontend em `public/`; `netlify.toml` publica apenas `public/`, mantendo `netlify/functions/` fora da pasta pública.
- Confirmada a presença dos campos `customStart`, `customEnd`, `isActive`, `wins` e `durationSeconds`.

## Não testado nesta sessão

- Deploy real no projeto Netlify do utilizador (não há acesso à conta nem ao repositório ligado).
- Compilação real pelo Netlify Buildbot e ligação real ao serviço Netlify Blobs. A instalação npm não terminou no ambiente de execução desta sessão; o pacote está declarado em `package.json` e deve ser instalado automaticamente pelo Netlify durante o deploy.
- OAuth, pesquisa Spotify e reprodução real num dispositivo Premium; a integração existente foi preservada e a pesquisa genérica foi acrescentada, mas precisa de validação no browser/conta real.
- Testes visuais com browser real em desktop e telemóvel.

## Limitações relevantes

- O plano Netlify Free não é ilimitado. Para contas no novo modelo de créditos, o limite atual é 300 créditos/mês com hard limit; contas antigas podem permanecer em planos legacy com regras diferentes.
- Netlify Blobs é key/value, não uma base relacional. O catálogo inteiro é um JSON único, adequado a uso pessoal moderado, não a muitas escritas simultâneas.
- A política Spotify proíbe jogos com Spotify Platform sem aprovação escrita; consultar `NETLIFY_DEPLOY_GUIDE.md`.
