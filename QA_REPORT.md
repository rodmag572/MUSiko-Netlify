# MUSiKO v0.8.0 — Relatório de QA

Data da revisão: 4 de dezembro de 2026.

## Testes automáticos executados

- `node --check app.js`: aprovado.
- `node --check spotify-integration.js`: aprovado.
- `node --check config.js`: aprovado.
- `python -m py_compile server.py validate_catalog.py`: aprovado.
- `python -m unittest discover -s tests -v`: 18/18 testes aprovados (10 testes do servidor + 8 testes de contrato do frontend/Spotify).
- `python validate_catalog.py`: aprovado — 1.690 músicas, 13 géneros, 130 por género, IDs únicos e JSON/CSV sincronizados.
- Smoke test HTTP local: `/`, `/config.js`, `/spotify-integration.js`, `/app.js`, `/styles.css`, `/data/songs.json` e `/api/health` responderam HTTP 200.
- `netlify.toml` analisado e `vercel.json` validado como JSON.
- ZIP final verificado com `unzip -t`.

## Revisão técnica implementada

- OAuth Authorization Code + PKCE: geração/verificação de `state`, code verifier/challenge SHA-256, callback e remoção dos parâmetros OAuth do URL após sucesso.
- Renovação de access token: refresh automático antes da expiração, preservação do refresh token rotativo, tentativa adicional em falha transitória e tratamento de `invalid_grant`.
- Web Playback SDK: criação do dispositivo MUSiKO, recuperação de estado, pausa/retoma, seek, volume e início a partir de `startAtSeconds`.
- Durações selecionáveis: 15 s, 30 s, 60 s ou faixa completa. A pausa ocorre por controlo da aplicação; a origem é a faixa completa e não um preview oficial de 15 segundos.
- Pesquisa conservadora por título e artista, com limite `10` na pesquisa e persistência do Track ID/capa depois da primeira correspondência.
- Fallback de áudio: tenta `previewUrl` apenas quando a biblioteca contém um URL de áudio autorizado e o SDK falha.
- Playlist privada da vencedora: criação da playlist e inserção através de `/playlists/{id}/items`.
- Brackets: paragem/pausa do leitor antes da transição, persistência de rondas e cálculo do campeão/finalista.
- Hosting: configuração pública em `config.js`, Redirect URI específico do domínio, cabeçalhos CSP para Spotify, `netlify.toml` e `vercel.json`.

## O que não foi possível validar end-to-end

- Não foram fornecidos Client ID, conta Spotify autenticada ou sessão Premium; por isso não foi possível executar OAuth real, validar o acesso no Dashboard, consultar o catálogo real, testar DRM/EME nem confirmar reprodução ou gravação na playlist.
- O browser automatizado deste ambiente foi bloqueado pela política de execução (`ERR_BLOCKED_BY_ADMINISTRATOR`) ao abrir o servidor local. Por esse motivo não declaro um teste E2E visual/interativo concluído.
- Não foi possível testar em dispositivos físicos, incluindo iOS/Android, nem em múltiplos browsers.
- A integração Spotify tem um bloqueio de elegibilidade por política: a Developer Policy proíbe expressamente criar jogos usando a Spotify Platform. A aprovação escrita da Spotify é necessária antes de ativar esta integração num MUSiKO publicado. Ver `POLICY_REVIEW.md`.

## Limitações técnicas conhecidas

- A Spotify não identifica automaticamente o refrão ideal. O ponto de início tem de ser escolhido manualmente por faixa na Biblioteca.
- O limite de 15/30/60 segundos é aplicado pelo MUSiKO sobre a reprodução da faixa completa; a precisão real depende do estado do SDK e da latência de pausa. Não é uma garantia temporal absoluta.
- A disponibilidade do Web Playback SDK depende de conta Premium, região, browser, DRM/EME, rede e permissões de reprodução automática. Em iOS, o sistema pode impedir a aplicação de definir o volume por software.
- Em Development Mode, o proprietário precisa de Premium e a aplicação tem limite de utilizadores autorizados; isto não é um modelo de produção pública para qualquer pessoa.
- Capa customizada e progresso ficam no `localStorage` do browser. Muitas imagens podem atingir a quota; exportar a biblioteca regularmente ou migrar as imagens para IndexedDB/backend é recomendável.
- O deploy estático torna a app acessível por URL em todos os dispositivos, mas o `localStorage` não sincroniza os dados entre telemóvel e computador. Sincronização multi-dispositivo requer backend e base de dados.

## Resultado

A estrutura estática, catálogo, sintaxe JavaScript, testes do servidor, contratos de integração e configuração de hosting estão validados. O código está preparado para configuração e ensaio com uma conta Spotify, mas **não se pode certificar a reprodução real nem a elegibilidade da aplicação para produção Spotify** sem testes com credenciais reais e aprovação de política da Spotify.
