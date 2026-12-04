# Changelog

## v0.8.0
- Revisto OAuth 2.0 Authorization Code + PKCE: `state` e verifier validados, callback limpo e refresh token renovado com prevenção de refresh concorrente.
- Atualizada a pesquisa Spotify para o limite de 10 resultados em Development Mode e correspondência mais conservadora por título e artista.
- Web Playback SDK: início configurável em segundos, duração de 15/30/60 segundos ou faixa completa, pausa/retoma, seek, volume e progresso sincronizado com o estado do player.
- Metadados e imagem de álbum de maior resolução passam a acompanhar o leitor.
- Fallback automático para preview URL apenas se existir fonte de áudio autorizada.
- Adicionado guardado da vencedora numa playlist privada e atualizado endpoint para `/playlists/{id}/items`.
- Transição de duelos/brackets passa a aguardar pausa do leitor antes da escolha avançar; vencedor e finalista ficam identificados.
- Configuração por `config.js` e URI automática/local ou fixa/produção.
- Preparados headers e configuração estática para Netlify/Vercel.
- Incluídos tutorial Hosting, tutorial Spotify e revisão explícita de política.

## v0.7.0
- Primeira integração Spotify SDK + PKCE, catálogo/capas e editor de imagens.

## v0.8.1
- Administração Netlify em /admin com sessão assinada e API serverless.
- Catálogo partilhado e persistente em Netlify Blobs, inicializado a partir do catálogo v0.8.0.
- Editor de intervalos por música, CRUD, estado ativo, vitórias, pesquisa Spotify e backup JSON.
- Duelos dão prioridade a customStart/customEnd.
