# Revisão de elegibilidade Spotify — MUSiKO

**Estado: bloqueio de conformidade por resolver antes de qualquer publicação da integração Spotify.**

A Spotify Developer Policy publicada pela própria Spotify inclui a regra: não criar um jogo através da Spotify Platform (a página dá trivia quizzes como exemplo). MUSiKO é uma aplicação de jogo que compara músicas, organiza duelos e torneios e determina vencedores. A correspondência entre a regra e a finalidade da aplicação é suficientemente direta para não assumir que o uso pessoal, privado, escolar ou sem lucro constitui uma exceção.

A documentação do Web Playback SDK também destaca que aplicações de streaming não podem ser comerciais e que o conteúdo Spotify deve permanecer no formato original. A política contém ainda restrições sobre sincronização de gravações com conteúdo visual e integração com conteúdo/streams de outros serviços.

## Consequência prática

- A integração técnica v0.8.0 foi implementada para permitir testes de engenharia com PKCE, SDK, estado de reprodução e playlist.
- Não a consideres aprovada para utilização pública nem a uses como promessa de uma integração permitida.
- Antes de ativar Spotify num deploy partilhado, contacta Spotify for Developers e obtém uma autorização/avaliação escrita que cubra explicitamente o formato de jogo, torneios e reprodução incorporada.
- Se não houver aprovação, publica o MUSiKO sem a integração Spotify incorporada e mantém apenas links para abrir as músicas na aplicação Spotify, ou usa fontes de áudio cuja licença permita este tipo de jogo.

Referências oficiais consultadas em 4 de dezembro de 2026:

- https://developer.spotify.com/policy
- https://developer.spotify.com/documentation/web-playback-sdk/reference
- https://developer.spotify.com/documentation/web-api/concepts/quota-modes

Este documento é uma revisão técnica de risco, não é aconselhamento jurídico nem uma decisão oficial da Spotify.
