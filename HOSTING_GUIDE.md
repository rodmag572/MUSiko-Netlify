# Deploy online do MUSiKO — tutorial Netlify

A aplicação é HTML, CSS e JavaScript estáticos. Não necessita de processo Node, base de dados ou servidor Python para servir a interface e o catálogo. Para este projeto, Netlify é a opção mais simples: importa um repositório Git e publica diretamente os ficheiros. O ficheiro `netlify.toml` já define `publish = "."` e `_headers` inclui cabeçalhos de segurança e permissões necessárias ao SDK.

> **Antes de ativar Spotify:** consulta `POLICY_REVIEW.md`. A política Spotify proíbe expressamente criar jogos com a sua plataforma; obtém uma autorização escrita aplicável ao MUSiKO antes de disponibilizar a integração.

## A. Preparar o projeto

1. Extrai `MUSiKO-v0.8.0.zip` para uma pasta no computador.
2. Abre `config.js` num editor de texto (por exemplo, VS Code ou Notepad).
3. Para um primeiro deploy, deixa `spotifyClientId` e `spotifyRedirectUri` vazios. Podes adicionar os valores após obter o domínio final.
4. Confirma que `index.html`, `app.js`, `spotify-integration.js`, `styles.css`, `config.js`, a pasta `data/` e `netlify.toml` estão na raiz da pasta.
5. Não adiciones access tokens, refresh tokens, Client Secret, palavras-passe nem dados pessoais ao projeto.

## B. Criar repositório GitHub

1. Cria/inicia sessão em https://github.com/.
2. Carrega no botão **New repository**.
3. Dá um nome, por exemplo `musiko`.
4. Para facilitar o deploy, deixa o repositório privado enquanto preparas o projeto (o site publicado será acessível publicamente através do URL do Netlify, salvo controlos de acesso adicionais).
5. Cria o repositório.
6. Na página do repositório, escolhe **Add file → Upload files**.
7. Arrasta o conteúdo da pasta `MUSiKO-v0.8.0` para a página — os ficheiros devem ficar diretamente na raiz do repositório. Não carregues uma pasta extra `MUSiKO-v0.8.0/MUSiKO-v0.8.0/`.
8. Confirma que `index.html` está na raiz e que `data/songs.json` existe.
9. Escreve uma mensagem, por exemplo `MUSiKO v0.8.0`, e carrega **Commit changes**.

## C. Publicar no Netlify

1. Abre https://app.netlify.com/ e cria sessão/conta.
2. No painel, escolhe **Add new project** ou **Add new site → Import an existing project**.
3. Seleciona **GitHub** e autoriza o Netlify a aceder ao repositório `musiko`.
4. Seleciona o repositório criado.
5. Nas definições de build, confirma:
   - Base directory: vazio (raiz do repositório).
   - Build command: vazio / nenhum.
   - Publish directory: `.` (o `netlify.toml` também define este valor).
6. Carrega em **Deploy site / Publish**.
7. Aguarda que o deploy termine com estado Published/Success.
8. Abre o URL gerado, por exemplo `https://nome-aleatorio.netlify.app/`.
9. Testa o endereço em computador e telemóvel. Confirma também que o catálogo aparece; a página deve carregar `data/songs.json`.

Netlify pode alterar limites, créditos e condições do plano gratuito. Confirma os limites atuais da tua conta antes de depender de uma publicação permanente sem custos.

## D. Configurar o Spotify para o domínio público (apenas após aprovação de política)

1. Abre o Spotify Developer Dashboard e seleciona a aplicação.
2. Na definição Redirect URIs, adiciona o URL final completo. Exemplo: `https://nome-aleatorio.netlify.app/`.
3. Não uses `http://`, não uses `localhost`, e não omitas um eventual caminho. O URI tem de corresponder exatamente ao que o MUSiKO envia.
4. Abre `config.js` no repositório GitHub e define:

```js
window.MUSIKO_CONFIG = {
  spotifyClientId: 'CLIENT_ID_DA_TUA_APP',
  spotifyRedirectUri: 'https://nome-aleatorio.netlify.app/'
};
```

5. Substitui o exemplo pelo teu Client ID. Não coloques Client Secret.
6. Carrega **Commit changes**. O Netlify deteta o commit e volta a publicar automaticamente.
7. Abre o site depois do novo deploy e confirma em **Dados & definições** que a URI indicada é exatamente a que registaste.
8. Autoriza os utilizadores em Development Mode na allowlist. O modo Development atual tem limite de cinco utilizadores autorizados e exige Premium no proprietário da app.

Quando ligares um domínio próprio, adiciona primeiro o novo URI ao Dashboard, atualiza `config.js` para o novo URL e publica novamente.

## E. Checklist pós-deploy

- [ ] A página abre em HTTPS e o URL não dá 404.
- [ ] O catálogo carrega com 1.690 músicas e 13 géneros.
- [ ] Os estilos e scripts carregam sem erros na consola do browser.
- [ ] Em Configurações, o Client ID e a URI de retorno são os esperados.
- [ ] O botão de login redireciona para `accounts.spotify.com`.
- [ ] Depois de consentir, o browser regressa ao URL exato do site e não mostra `INVALID_CLIENT` / `redirect_uri_mismatch`.
- [ ] O leitor consegue criar `MUSiKO Player` e `ready` aparece no estado.
- [ ] A pesquisa encontra a versão certa da música; verifica artista, título e capa.
- [ ] Testa o início configurado (0s e um valor maior) e as quatro durações: 15s, 30s, 60s e faixa completa.
- [ ] Testa pause/resume, seek, volume e paragem ao atingir a duração selecionada.
- [ ] Testa uma faixa sem preview URL; com Spotify autorizado deve usar o SDK.
- [ ] Testa uma faixa com `previewUrl` autorizado e confirma o fallback quando o SDK falha.
- [ ] Conclui um torneio 8/16/32 até ao campeão; o leitor anterior deve parar antes de mudar para o próximo duelo.
- [ ] Guarda a vencedora na playlist privada e confirma a faixa na aplicação Spotify.
- [ ] Repete no telemóvel e noutro browser; cada dispositivo precisa da sua própria sessão/consentimento.

## F. Limites desta versão online

- A biblioteca, o ranking, as imagens carregadas e o estado do torneio ficam no `localStorage` de cada navegador. Não são sincronizados entre dispositivos nem entre utilizadores.
- Cada dispositivo/browser precisa de consentimento Spotify próprio.
- A publicação estática não executa `server.py`; esse servidor é apenas para desenvolvimento local.
- Se precisares de sincronização, login MUSiKO, histórico multi-dispositivo ou colaboração, será necessária uma camada backend e uma base de dados (por exemplo, Supabase). Isso é uma fase separada, não está incluída neste pacote.
- Não há teste real de áudio Spotify sem Client ID, Premium, consentimento e execução no browser do utilizador.
