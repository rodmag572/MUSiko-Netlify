# MUSiKO v0.8.1 — Netlify Functions + Netlify Blobs

Esta versão parte do pacote MUSiKO v0.8.0 e mantém a integração Spotify PKCE/Web Playback SDK. Acrescenta uma API serverless, catálogo persistente partilhado, painel `/admin`, editor de intervalos, CRUD, vitórias, pesquisa Spotify e backup JSON.

## Arquitetura

- Frontend estático servido pelo Netlify CDN.
- `netlify/functions/api.mjs`: API serverless no mesmo domínio (`/api/*`).
- `@netlify/blobs`: um documento JSON site-wide (`musiko-library/catalog-v1.json`) com catálogo e vitórias.
- `netlify/functions/catalog-seed.mjs`: cópia compilada do `public/data/songs.json` original (1.690 músicas) usada apenas quando a store ainda não existe.
- Autenticação administrativa: palavra-passe guardada no ambiente Netlify, cookie assinado HMAC, `HttpOnly`, `Secure` em HTTPS e `SameSite=Strict`. A palavra-passe nunca é enviada ao browser depois do login.

## Deploy (sem serviços externos)

1. Faz uma cópia/branch do projeto atual antes de substituir qualquer ficheiro.
2. Coloca todos os ficheiros desta pasta na raiz do repositório ligado ao Netlify. Não coloques a pasta `MUSiKO-v0.8.1` como subpasta; `netlify.toml` e `package.json` ficam na raiz; o site estático fica dentro de `public/` (com `public/index.html`, `public/app.js` e `public/data/songs.json`).
3. No Netlify, abre **Project configuration → Environment variables** (ou **Site configuration → Environment variables**, conforme a interface).
4. Cria `ADMIN_PASSWORD` com uma palavra-passe aleatória, exclusiva, com pelo menos 16 caracteres, no contexto **Production** e com acesso às **Functions**. Não a coloques em `config.js`, HTML, JavaScript ou Git.
5. Confirma que o projeto continua no plano **Free**. Em contas criadas a partir de 4 de setembro de 2025, o Free usa o novo modelo de créditos: 300 créditos/mês com hard limit; ao esgotá-los, os projetos podem ser pausados até ao próximo ciclo. Contas anteriores podem continuar em planos legacy com regras diferentes. O Free não permite comprar créditos adicionais neste modelo.
6. Faz deploy. O Netlify deteta `package.json`, instala `@netlify/blobs`, compila a função em `netlify/functions` e aplica `netlify.toml`.
7. Testa `https://TEU-SITE.netlify.app/api/health` (deve devolver `ok: true`), `https://TEU-SITE.netlify.app/api/songs` (catálogo) e `https://TEU-SITE.netlify.app/admin` (login).
8. Inicia sessão no `/admin`. A primeira chamada à store cria a base de dados a partir do catálogo incorporado na função, gerado de `public/data/songs.json`.

Não é necessário criar uma store, token, bucket ou serviço externo manualmente. Netlify Blobs é acedido pela função com as credenciais do ambiente Netlify.

## Spotify

- Mantém o Client ID e a configuração PKCE já existentes em `public/config.js`/localStorage.
- Pesquisa Spotify no Admin reutiliza a sessão OAuth guardada no mesmo browser. Se não estiver ligada, abre a aplicação, vai a Dados & definições e liga a conta Spotify.
- Não existe Client Secret no frontend nem nas funções.
- Se mudares o domínio, confirma o Redirect URI registado no Spotify Dashboard e atualiza `spotifyRedirectUri` em `config.js` para corresponder exatamente ao URL HTTPS.
- A pesquisa respeita a resposta e os limites da Spotify API. A disponibilidade do Web Playback SDK exige conta/condições Spotify elegíveis.
- **Aviso de política:** a Spotify Developer Policy proíbe criar jogos com a Spotify Platform, incluindo quizzes, salvo aprovação escrita. Como o MUSiKO é um torneio/jogo musical, não publiques nem uses a integração Spotify para o jogo sem obter primeiro aprovação escrita da Spotify. Ver [Spotify Developer Policy, secção III](https://developer.spotify.com/policy).

## Dados e sincronização

Cada música suporta `customStart`, `customEnd`, `isActive`, `wins` e `durationSeconds`, além dos campos originais. A aplicação principal lê o catálogo cloud em cada carregamento; o duelo usa o intervalo personalizado quando ambos os segundos estão definidos e o fim é superior ao início. Caso contrário usa o comportamento automático anterior.

As vitórias são enviadas para `/api/win` e agregadas no campo `wins`. São métricas de utilização da aplicação, não prova inviolável de resultados competitivos.

## Migração de dados locais anteriores

A primeira inicialização cloud importa automaticamente as 1.690 músicas de `public/data/songs.json`. A store de produção usa consistência forte para que uma alteração guardada seja visível de imediato nas leituras seguintes, incluindo noutro dispositivo. Alterações que só existam no `localStorage` do browser antigo não são visíveis automaticamente ao servidor (o browser não as envia por segurança). Antes de publicar, se tiveres uma biblioteca personalizada no browser atual, exporta-a em **Dados & definições → Exportar biblioteca**. Depois do primeiro deploy, entra em `/admin` e importa o JSON no modo **Juntar / atualizar por ID**. Guarda sempre o backup original.

## Segurança e limitações

- O HTML de `/admin` é estático e pode ser descarregado por qualquer pessoa; os dados e todas as operações de escrita são protegidos pela função. Não há segredo no HTML.
- Usa uma palavra-passe forte. O limite de tentativas de login é mantido em memória da função e pode reiniciar entre instâncias; não substitui autenticação empresarial nem proteção WAF.
- Netlify Blobs é armazenamento chave/valor, não uma base relacional. O catálogo inteiro é lido/escrito como um único JSON, com consistência forte, escrita condicional por ETag e repetição em conflitos. A store de produção (`musiko-library`) é separada da store de previews (`musiko-library-preview`), para evitar que um Deploy Preview altere os dados de produção. É adequado para este catálogo pessoal/moderado, não para grandes volumes de escrita concorrente.
- O plano Free não é ilimitado: para contas no novo modelo, o limite atual é 300 créditos/mês. Compute das Functions, pedidos web, largura de banda e deploys de produção consomem créditos; ao esgotar o saldo, os projetos podem ser pausados até ao reset mensal. A conta Free inclui Netlify Blobs, mas isso não significa uso ilimitado de Functions, pedidos ou tráfego. Consulta o painel de utilização do teu projeto.
- O Netlify Free é anunciado como $0/forever e com hard limits sem cobrança de excedentes; não posso garantir que o fornecedor nunca peça verificação de conta/cartão em todos os países/contas.
- Faz exportações regulares em JSON. Um serviço gratuito não equivale a uma garantia de backup/recuperação.

## Ficheiros novos

- `netlify/functions/api.mjs` — API e autenticação.
- `netlify/functions/catalog-seed.mjs` — catálogo inicial incorporado no bundle da função.
- `admin.html`, `admin.css`, `admin.js` — painel administrativo.
- `netlify.toml`, `package.json` — configuração de deploy/dependência.
