# Configuração Spotify — MUSiKO v0.8.0

> **Aviso de elegibilidade:** a Spotify Developer Policy proíbe expressamente criar jogos usando a Spotify Platform. Como o MUSiKO é um jogo/torneio musical, obtém confirmação escrita da Spotify antes de ativares esta integração num site publicado. Os passos seguintes explicam a configuração técnica; não representam aprovação de política.

## 1. Criar uma aplicação

1. Vai a https://developer.spotify.com/dashboard/ e inicia sessão com a tua conta Spotify.
2. Cria uma aplicação nova no Dashboard.
3. Escolhe um nome (por exemplo, `MUSiKO`) e uma descrição que descreva exatamente o uso real. Não declares que é um player genérico se a finalidade é um jogo.
4. Aceita os termos aplicáveis e cria a aplicação.
5. Abre as definições da aplicação e copia o **Client ID**.
6. Não precisas de Client Secret para esta aplicação de browser: usa Authorization Code + PKCE. Não publiques nem coloques Client Secret no código.

## 2. Definir os Redirect URIs

O Redirect URI enviado no OAuth tem de corresponder ao que está registado no Dashboard. Produção exige HTTPS. O endereço `localhost` já não é aceite; local usa um IP de loopback explícito.

### Local

1. Regista no Dashboard o redirect loopback `http://127.0.0.1` sem porta. A Spotify permite atribuir dinamicamente a porta a um loopback IP.
2. Mantém `spotifyRedirectUri: ''` em `config.js` para o MUSiKO usar automaticamente o origin e caminho atuais, por exemplo `http://127.0.0.1:8000/`.
3. Inicia `start.bat` e confirma que abres exatamente o endereço `127.0.0.1` apresentado, não `localhost`.

### Produção

1. Faz primeiro o deploy e obtém o URL permanente, por exemplo `https://musiko-app.netlify.app/`.
2. No Spotify Dashboard, em Redirect URIs, adiciona exatamente esse URL, incluindo `https://`, subdomínio, caminho e barra final.
3. Atualiza `config.js`:

```js
window.MUSIKO_CONFIG = {
  spotifyClientId: 'O_TEU_CLIENT_ID',
  spotifyRedirectUri: 'https://musiko-app.netlify.app/'
};
```

4. Guarda o ficheiro, envia o commit para GitHub e espera que o alojamento publique a nova versão.
5. Se alterares o domínio, adiciona primeiro o novo Redirect URI no Dashboard e atualiza depois `config.js`. O URI usado no browser e o URI registado devem continuar iguais.

O Client ID é público numa SPA. O que nunca pode aparecer em `config.js` é um Client Secret, access token ou refresh token.

## 3. Ligar a conta

1. Abre o MUSiKO por HTTPS no URL final (ou por `127.0.0.1` em local).
2. Vai a **Dados & definições**.
3. Confirma o Client ID e a URI indicada no bloco Spotify. Também podes introduzir o Client ID e Redirect URI na interface; estes valores ficam guardados no navegador.
4. Carrega **Ligar conta Spotify Premium**.
5. Inicia sessão na página oficial do Spotify e aceita os scopes pedidos.
6. Regressa ao MUSiKO. O leitor só é criado quando iniciares uma música, a partir de uma interação do utilizador.

## 4. Development Mode e limites

Segundo a documentação Spotify atual, o proprietário de uma app em Development Mode precisa de Premium e cada app pode ter até cinco utilizadores autenticados, incluindo o proprietário. Os restantes utilizadores têm de ser adicionados à allowlist no Dashboard. Os endpoints permitidos e limites de pesquisa podem mudar; a pesquisa MUSiKO usa `limit=10`.

Para uma aplicação pública com mais utilizadores, precisarias de elegibilidade e aprovação para extended quota mode, além de resolução do bloqueio de política relativo a jogos. Não assumas que criar um URL público concede acesso Spotify a toda a gente.

## 5. Como usar o leitor

1. Abre um duelo e carrega em **Ouvir aqui · 15s**.
2. O MUSiKO pesquisa a faixa pelo título e artista, guarda o Track ID e a capa para uso futuro e liga o dispositivo `MUSiKO Player`.
3. A posição inicial pode ser definida por música na Biblioteca: edita a faixa e define **Início da reprodução (segundos)**. Por defeito é 0. O Spotify não indica automaticamente qual é o refrão ideal; esse ponto tem de ser escolhido manualmente.
4. No leitor inferior escolhe 15, 30, 60 segundos ou faixa completa.
5. Usa o botão de pausa/retoma, a barra de progresso e o volume. Em iPhone/iPad, o próprio sistema operativo pode impedir a aplicação de definir o volume por software.
6. Se o Spotify não iniciar e a música tiver um `previewUrl` de áudio autorizado, o MUSiKO tenta esse preview como fallback. Não uses URLs extraídos de serviços de streaming.

## 6. Playlist da vencedora

Quando terminares um torneio, carrega **Guardar vencedora na playlist Spotify**. A primeira utilização cria uma playlist privada `MUSiKO — Vencedoras`; as seguintes acrescentam faixas à mesma playlist neste navegador. O acesso exige o scope `playlist-modify-private` e pode falhar se a Spotify negar o endpoint ou a app não tiver acesso em Development Mode.

## 7. Diagnóstico

- **INVALID_CLIENT / invalid redirect:** confirma Client ID e Redirect URI, incluindo protocolo, domínio, caminho e barra final.
- **Utilizador não autorizado:** adiciona a conta à allowlist em Development Mode.
- **Premium necessário:** confirma que a conta ligada é Premium e que é a conta proprietária da app.
- **Web Playback SDK não inicia:** desativa temporariamente bloqueadores de scripts, confirma Web Crypto/HTTPS, permite áudio no browser e tenta novamente após interação explícita.
- **Faixa errada:** associa o link Spotify exato na Biblioteca. O algoritmo de correspondência rejeita títulos/artistas pouco semelhantes.
- **Sem capa:** confirma que a faixa foi encontrada no catálogo e que a resposta Spotify inclui imagens.
- **Playlist recusada:** confirma consentimento para `playlist-modify-private`, liga novamente a conta para renovar os scopes e verifica as restrições de API.

O browser, a região, DRM/EME, disponibilidade no catálogo, restrições do Spotify e as políticas da conta podem afetar a reprodução. Não existe garantia de 100% em todos os dispositivos.
