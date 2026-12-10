# Listen-Desktop

Aplicação desktop e web do **Listen**, construída com **React**, **TypeScript**, **Vite**, **Tailwind CSS** e **Tauri v2**, com animações via **Framer Motion**, ícones **Lucide React** e integração com o **Listen-Api**.

## Arquitetura e Responsabilidades

- **Listen-Desktop:** Interface de usuário em modo escuro minimalista, reprodução de áudio (`<audio>`, fila, histórico, letras, biblioteca local/remota, playlists), fluxo de autenticação (e-mail/senha, login Google na web e deep link `listen://` no Tauri) e empacotamento desktop com Tauri.
- **Listen-Api:** Backend em .NET 11 responsável por autenticação/JWT, persistência no PostgreSQL via EF Core, catálogo/busca (incluindo SSE), páginas de artistas, recomendações, streams de áudio e letras.
- A comunicação entre os dois projetos ocorre pelos endpoints HTTP/SSE da API e pelo esquema de URL `listen://` no retorno do OAuth Google no desktop.

## Estrutura do Projeto

- `public/listen-logo.png` e `public/favicon.svg` — Identidade visual estática do aplicativo.
- `.env.example` — Modelo de variáveis públicas do frontend (nunca coloque segredos aqui).
- `src/App.tsx` — Estado principal da aplicação, reprodução, fila, histórico, curtidas, playlists, sessão, busca SSE e letras.
- `src/hooks/useAudioEngine.ts` e `src/hooks/useListenPlayer.ts` — Controle de áudio e estado do player.
- `src/services/listenApi.ts` e `src/services/playlistCoverStorage.ts` — Comunicação com a API e armazenamento local de capas de playlist.
- `src/components/` — Telas e componentes de domínio (`TopBar`, `CatalogFeed`, `ArtistPage`, `PlaylistStudioPage`, `NowPlayingPanel`, `PlayerBar`, `LibraryDock`, `AuthModal`, `ListenLogo`, `HeroAurora`, `IconButton`).
- `src/components/ui/` — Componentes visuais e animações (`auth-page`, `dock`, `flow-button`, `icon-button`, `menu`, `warp-gradient`).
- `src-tauri/` — Configuração do Tauri (`tauri.conf.json` com CSP e deep link `listen`), permissões (`capabilities/default.json`), ícones e código Rust (`src/main.rs`, `src/lib.rs`).

## Configuração do Ambiente e Segurança

- Variáveis prefixadas com `VITE_` são incorporadas ao bundle do frontend — mantenha apenas dados públicos:
  - `VITE_API_BASE_URL` (pública): URL base da API (ex.: `http://localhost:5000`).
  - `VITE_GOOGLE_CLIENT_ID` (pública, quando aplicável): Client ID público do Google OAuth para o fluxo web.
- Nunca coloque `Auth__JwtSecret`, `Auth__GoogleClientSecret` ou strings de conexão de banco no `Listen-Desktop` ou em arquivos `.env*` versionados.
- `src-tauri/tauri.conf.json` define a Content Security Policy (`csp`) para restringir origens mantendo o player, imagens, API e fluxo Google/deep link funcionais.

## Comandos Frequentes

```powershell
# Instalar dependências
npm install

# Rodar frontend em desenvolvimento (Vite)
npm run dev

# Rodar aplicativo desktop em desenvolvimento (Tauri + Vite)
npm run tauri:dev

# Checar tipagem TypeScript e lint
npm run typecheck
npm run lint

# Gerar build de produção do frontend e instalador desktop
npm run build
npm run tauri:build
