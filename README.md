# Listen-Desktop

Interface web/desktop da plataforma **Listen**, construída com **React**, **TypeScript** e **Tailwind CSS**, com animações via **Framer Motion**, ícones **Lucide React** e integração completa com o **Listen-Api**.

## Sumário

- [Visão Geral](#visão-geral)
- [Tecnologias e Dependências](#tecnologias-e-dependências)
- [Estrutura do Projeto](#estrutura-do-projeto)
- [Funcionalidades Principais](#funcionalidades-principais)
- [Desafios Enfrentados e Soluções](#desafios-enfrentados-e-soluções)
- [Salvar no GitHub](#salvar-no-github)

## Visão Geral

O **Listen-Desktop** entrega uma experiência de player musical em modo escuro minimalista (`#0f0f10`, `#1c1c20` e superfícies com vidro fosco/bordas sutis), reunindo descoberta de catálogo, busca em tempo real via SSE, visualização de álbuns e páginas de artistas, painel lateral de **Tocando Agora** (com letras sincronizadas/estáticas e fila), biblioteca local/remota, playlists e autenticação.

## Tecnologias e Dependências

- **Frontend:** React + TypeScript
- **Estilização:** Tailwind CSS (com utilitários de superfície escura, vidro líquido sutil e gradientes de fundo)
- **Animações e Ícones:** `framer-motion` e `lucide-react`
- **Reprodução de Mídia:** HTML5 `<audio>` controlado por refs, atalhos de teclado (`Space`, `M`, `ArrowLeft`/`ArrowRight`, `Ctrl+K`) e integração com `navigator.mediaSession`

## Estrutura do Projeto

- `public/listen-logo.png` — Logotipo oficial circular do Listen utilizado na interface e no modal de autenticação.
- `src/App.tsx` — Estado global da aplicação, controle de reprodução, fila, histórico, curtidas, playlists, sessão persistida, busca SSE e carregamento de letras.
- `src/components/TopBar.tsx` — Barra superior com logo `ListenLogo`, navegação, campo de busca com atalho `Ctrl+K` e menu suspenso de perfil do usuário.
- `src/components/ui/menu.tsx` — Componente `UserProfileSidebar` animado com `framer-motion` para ações rápidas da conta e logout.
- `src/components/ListenLogo.tsx` — Componente reutilizável da logo com fallback seguro caso a imagem falhe ao carregar.
- `src/components/AuthModal.tsx` — Modal de login e cadastro (e-mail/senha e integração Google) com `ListenLogo`.
- `src/components/CatalogFeed.tsx` — Feed principal de tendências, recomendações, álbuns e resultados de busca (faixas, álbuns e artistas).
- `src/components/ArtistPage.tsx` — Página dedicada do artista com banner, avatar, top faixas, álbuns, singles e artistas relacionados.
- `src/components/NowPlayingPanel.tsx` — Painel lateral para letras (com clique para buscar o trecho na linha do tempo), fila e detalhes da faixa atual.
- `src/components/LibraryDock.tsx` e `src/components/PlayerBar.tsx` — Dock da biblioteca/arquivos locais e barra inferior de controle de áudio.

## Funcionalidades Principais

- **Busca progressiva em streaming (SSE):** Atualiza faixas, álbuns e artistas conforme os eventos chegam do backend, com fallback para `searchCatalogOverview` e descarte de respostas antigas via `searchRequestIdRef` e `AbortController`.
- **Letras na faixa atual:** Busca letras da faixa em reprodução (`getTrackLyrics`) e permite avançar/voltar para o segundo exato ao clicar em uma linha sincronizada.
- **Biblioteca, Playlists e Histórico:** Curtir faixas, criar/editar/excluir/reordenar playlists, importar arquivos de áudio locais (`FileList`) e salvar/retomar a sessão de reprodução.
- **Identidade visual e navegação:** Menu de perfil na `TopBar` com acesso direto a Curtidas, Histórico, Biblioteca, Busca e Sair da conta, além da logo `ListenLogo` na barra superior e no `AuthModal`.

## Desafios Enfrentados e Soluções

1. **Erro do React (`react-hooks/set-state-in-effect`) em `App.tsx`:** Chamar `setActiveLyrics([])` de forma síncrona dentro do `useEffect` gerava aviso/erro de renderizações em cascata. Solução: armazenar `{ trackKey, lines }` em `lyricsState` e derivar `activeLyrics` durante o render comparando `lyricsState.trackKey === currentKey`.
2. **Erros de TypeScript no `UserProfileSidebar` (`menu.tsx`):** Referência a `@/lib/utils` inexistente no padrão de imports do projeto e inferência de `type: string` em variantes de transição do `framer-motion`. Solução: compor classes diretamente sem dependência ausente de `@/lib/utils` e tipar o spring com `type: 'spring' as const` e `Variants`.
3. **Carregamento da logo (`ListenLogo`):** Divergência inicial no nome do arquivo dentro de `public/` fazia o `<img>` cair no fallback textual. Solução: padronizar `public/listen-logo.png`, adicionar `onError` com fallback visual e reutilizar o componente no `TopBar` e no `AuthModal`.
4. **Condições de corrida em buscas e troca de rotas:** Trocar de busca, álbum, artista ou playlist rapidamente podia fazer requisições anteriores sobrescreverem o estado atual. Solução: controlar `AbortController` e contadores de requisição (`searchRequestIdRef`, `artistRequestIdRef`) em cada transição.