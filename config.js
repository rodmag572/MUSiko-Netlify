/* Configuração pública do MUSiKO. Não colocar Client Secret neste ficheiro. */
window.MUSIKO_CONFIG = {
  // Spotify Client ID (é público numa SPA com PKCE).
  spotifyClientId: '9526ae3a07f543e69434d76a857847ba',
  // Produção: URI HTTPS exata e registada no Spotify Dashboard.
  // Local: deixa vazio para usar automaticamente http://127.0.0.1:<porta>/.
  spotifyRedirectUri: 'https://musiko-netlify-i29u.netlify.app/'
};
