# MUSiKO v0.8.0 — Web Player & Tournament Edition

Aplicação web estática de comparações musicais, torneios progressivos, duelo rápido, sobrevivência, ranking e biblioteca editável. Inclui 1.690 músicas (13 géneros × 130 faixas).

## Arranque local (Windows)

1. Extrai o ZIP.
2. Instala Python 3.10 ou superior, se ainda não estiver instalado.
3. Executa `start.bat`.
4. Abre o endereço `http://127.0.0.1:8000` indicado na janela (a porta pode ser diferente se estiver ocupada).

O servidor Python só serve os ficheiros localmente e está limitado a loopback. Não é o servidor de produção.

## Spotify Premium — o que foi implementado

- OAuth 2.0 Authorization Code + PKCE, incluindo validação `state`, verificador PKCE e renovação de access token.
- Web Playback SDK com dispositivo MUSiKO, transferência de reprodução e atualização do estado da faixa.
- Pesquisa de faixa por título + artista com correspondência conservadora; `spotifyTrackId` é reutilizado depois da primeira pesquisa.
- Controlo de início da faixa (segundos), duração de 15/30/60 segundos ou faixa completa, pausa/retoma, progresso/seek e volume.
- Capa de álbum de maior resolução disponível e metadados sincronizados com o leitor.
- Fallback para `previewUrl` apenas quando é um URL de áudio autorizado fornecido na biblioteca.
- Botão para guardar a vencedora numa playlist privada `MUSiKO — Vencedoras`, usando a rota atual `/playlists/{id}/items`.

**Atenção à política Spotify:** a Developer Policy atual inclui uma proibição expressa de criar jogos usando a Spotify Platform. MUSiKO é um jogo/torneio musical. A integração está implementada tecnicamente, mas não deve ser apresentada como autorizada para produção/publicação até obteres confirmação escrita da Spotify. Ver `POLICY_REVIEW.md` e `SPOTIFY_SETUP.md`. O modo Development também tem limites de acesso (conta Premium do proprietário e até cinco utilizadores autorizados).

## Configuração

1. Abre `config.js`.
2. Define `spotifyClientId` com o Client ID público da tua aplicação.
3. Em produção, define `spotifyRedirectUri` com o endereço HTTPS público completo, incluindo a barra final, por exemplo `https://o-teu-site.netlify.app/`.
4. Em local, deixa `spotifyRedirectUri` vazio para usar automaticamente o endereço `127.0.0.1` e a porta atual.
5. Segue o tutorial completo em `HOSTING_GUIDE.md` e `SPOTIFY_SETUP.md`.

O Client ID não é um segredo numa SPA com PKCE. **Nunca** coloques `Client Secret`, refresh tokens ou access tokens no repositório, código, screenshots ou mensagens.

## Deploy estático

O MUSiKO não precisa do servidor Python para funcionar online: o catálogo é carregado de `data/songs.json`, e o cliente comunica diretamente com Spotify. `netlify.toml`, `_headers` e `vercel.json` estão incluídos. Netlify é a opção de deploy mais simples; consulta `HOSTING_GUIDE.md`.

Os dados editados e o progresso continuam guardados no `localStorage` de cada navegador/dispositivo. Esta versão não sincroniza biblioteca, ranking ou torneio entre telemóvel e computador. A publicação torna o URL acessível em ambos, mas sincronização multi-dispositivo exige uma base de dados/autenticação separada (por exemplo, Supabase).

## Verificações locais

```bash
node --check app.js
node --check spotify-integration.js
python -m unittest discover -s tests -v
python validate_catalog.py
```

A reprodução real requer Client ID, consentimento e conta Premium. O teste automatizado de interface não pode confirmar o DRM, o login da tua conta ou os direitos de utilização na Spotify Platform.


## Administração Netlify
Consulta `NETLIFY_DEPLOY_GUIDE.md` para configurar `ADMIN_PASSWORD`, publicar as Netlify Functions e utilizar o painel `/admin`.


Validação desta variante: `QA_REPORT_NETLIFY.md`.
