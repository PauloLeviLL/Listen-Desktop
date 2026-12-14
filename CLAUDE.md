# CLAUDE.md — Listen-Desktop

Instruções para agentes que modificam este repositório. Leia também o `../CLAUDE.md` (regras de Git, credenciais e validação de integrações reais valem aqui). **Leia este arquivo antes de modificar qualquer código.**

## Stack

- React 19 + TypeScript (~6.0), Vite 8, Tailwind CSS 4 (via `@tailwindcss/vite`), Framer Motion, Lucide React.
- Tauri v2 para empacotamento desktop (Rust em `src-tauri/`), com plugins: deep-link (`listen://`), updater, opener, process.
- Sem framework de estado externo (Redux/Zustand etc.): o estado vive em React (hooks + reducers) e em classes de serviço puras.

## Estrutura de diretórios

```
src/
  App.tsx                 # Composição principal: estado de sessão, fila, playback, busca SSE, letras
  main.tsx, index.css     # Bootstrap e tema (tokens em @theme)
  player.ts               # Reducer do player local + formatação de tempo (dados demo de src/data.ts)
  data.ts, covers.tsx     # Dados de demonstração e capas
  config/trackRadio.ts    # Flag VITE_TRACK_RADIO_ENABLED
  hooks/
    useAudioEngine.ts     # Elemento <audio> único, eventos timeupdate/ended, dispatch de ações
    useListenPlayer.ts    # Estado do player de catálogo: trending, busca, curtidas, fila, volume
    useQueueBridge.ts     # Ponte reativa entre QueueManager (classe) e o estado React
  services/
    listenApi.ts          # TODA a comunicação com a Listen-Api (tipos, endpoints, getTrackKey)
    playbackManager.ts    # PlaybackManager: máquina de estados do ciclo de vida da reprodução
    queueManager.ts       # QueueManager: fila manual + fila automática, dedupe por track key
    trackRadio.ts         # TrackRadioLoader: reabastecimento da rádio com versionamento de requests
    playbackFailureRecovery.ts  # Guarda de sessão de falhas consecutivas
    mediaStorage.ts       # Cache de áudio (Cache Storage), índice de downloads, single-flight
    offlineDownloads.ts   # Downloads MP3 via Tauri com fallback web
    singleFlight.ts       # Compartilhamento de operações em voo por chave (AbortController)
    accountPreferences.ts, playlistCoverStorage.ts, albumCatalog.ts, youtubeEmbedAdapter.ts
    performanceMetrics.ts, searchPerformance.ts
  components/             # Telas e componentes de domínio (TopBar, CatalogFeed, ArtistPage,
                          # PlaylistStudioPage, NowPlayingPanel, PlayerBar, LibraryDock, AuthModal,
                          # HeroAurora, IconButton, AccountSettingsPage, UserProfileMenu, UpdateNotice)
  components/ui/          # Primitivos visuais (auth-page, dock, expanding-search, flow-button,
                          # icon-button, menu, warp-gradient, MorphingPageDots)
src-tauri/                # tauri.conf.json (CSP, deep link), capabilities/, src/lib.rs (downloads
                          # MP3 com yt-dlp/ffmpeg, manifesto offline), src/main.rs
tests/                    # Testes unitários node --test (*.test.mjs) + ts-loader.mjs
docs/atualizacoes.md      # Procedimento de atualização automática (updater Tauri)
```

## Gerenciamento de estado

- `App.tsx` (≈2.600 linhas) é o ponto de composição do estado da aplicação: sessão, fila, playback, busca, letras, playlists. Mudanças aqui exigem cuidado redobrado.
- `src/player.ts` mantém um reducer de player **para os dados de demonstração** (`src/data.ts`); o player real de catálogo usa `useListenPlayer` + `PlaybackManager`. Não confundir os dois nem misturá-los.
- O estado React é derivado das classes de serviço via hooks-ponte (`useQueueBridge`); as classes são a fonte de verdade da lógica, o React apenas reflete snapshots.

### Prevenção de fontes de verdade duplicadas (regra crítica)

- **A identidade de uma faixa é a track key** (`getTrackKey` em `listenApi.ts`, baseada em `provider` + `externalId`). Nunca deduplique ou compare faixas por título/artista/URL.
- Estado de reprodução: ** PlaybackManager é o dono** do ciclo de vida (`idle → resolving → loading → playing/paused/unavailable/error`). Componentes não devem manter estado de playback paralelo.
- Fila: **QueueManager é o dono** das filas manual e automática. Não mantenha cópias da fila em outros lugares; derive da snapshot do bridge.
- Se dois lugares precisarem dos mesmos dados, escolha um dono e derive o outro — não sincronize cópias manualmente.

## Arquitetura de reprodução

- `useAudioEngine` instancia **um único** `<audio>` e despacha ações (`seek`, `next`, ...). Duração resolvida é reportada por callback.
- `PlaybackManager` (services/playbackManager.ts) resolve a modalidade de cada faixa via `/api/playback/resolve` e `/api/playback/availability`:
  - `LICENSED STREAM` — stream URL direta;
  - `YOUTUBE EMBED` — embed oficial via `youtubeEmbedAdapter`;
  - `UNAVAILABLE` — faixa marcada como indisponível.
- Modo local: faixas baixadas (Tauri) tocam do disco (`fromLocalDisk`), via `mediaStorage`/`offlineDownloads`.
- `playbackFailureRecovery.ts` é **apenas uma guarda de sessão** (falhas consecutivas, rejeição de faixas já tentadas, limite de avanço automático); o estado de playback continua pertencendo ao PlaybackManager.
- Downloads: Tauri (`lib.rs`) baixa MP3 (yt-dlp/ffmpeg) com eventos de progresso e manifesto offline persistido; na web há cache em Cache Storage (limite de 512 MB em `mediaStorage.ts`) com fila de mutação serializada.

## Gerenciamento da fila

- `QueueManager` (services/queueManager.ts) mantém `manualNext` + `manualRest` + `auto`, com dedupe por track key e snapshot imutável.
- **A fila automática (Track Radio) nunca deve sobrescrever ou se misturar à fila manual** — o histórico deste repositório inclui correções exatamente sobre isso (commits "preservar fila automática", "corrigir reabastecimento contínuo").
- `useQueueBridge` registra mutações da fila automática com log `[Queue.auto]` para depuração.
- Ao mudar lógica de fila, rode `tests/queueManager.test.mjs` e `tests/queueUi.test.mjs`.

## Track Radio

- `TrackRadioLoader` (services/trackRadio.ts): busca recomendações em `/api/recommendations/track` (com seed, exclusões e limite), versiona cada request (`currentVersion` + `AbortController`) para descartar respostas obsoletas (`stale`/`cancelled`), e mantém conjuntos de faixas entregues/rejeitadas/tocadas por sessão.
- Só considera utilizáveis recomendações completas (provider, externalId, título, artista, duração finita ≥ 0) — validação em `isUsableRecommendation`.
- A API devolve lotes processados de uma sessão por `sessionId`; `hasMore` indica recomendações já resolvidas no buffer e `hasCandidatesToProcess` indica itens ainda não validados no pool recebido.
- Falhas temporárias suspendem novos pedidos automáticos até retry explícito. A UI diferencia `idle/loading/loaded/empty/exhausted/unavailable/not-found/error` com `seedKey`; `empty` não significa esgotamento definitivo.
- Flag de feature: `VITE_TRACK_RADIO_ENABLED` (habilitada por padrão; ver `src/config/trackRadio.ts`).
- No lado da API, o comportamento correspondente está documentado em `../Listen-Api/docs/track-radio.md` (sessões, proveniência ListenBrainz, MBIDs e limites de provedores).

## Comunicação com a Listen-Api

- **Todo** acesso à API passa por `src/services/listenApi.ts`. Não faça `fetch` direto para a API de componentes ou outros serviços.
- Tipos centrais: `CatalogTrack`, `PlaybackModality` (`LOCAL | LICENSED STREAM | YOUTUBE EMBED | UNAVAILABLE`), `TrackAvailabilityResponse`, `PlaybackResolutionResponse`, `RepeatMode`.
- Elegibilidade de download vem do campo `downloadAvailable` da resposta da API — não recompute no cliente.
- Variáveis públicas: `VITE_API_BASE_URL`, `VITE_GOOGLE_CLIENT_ID`. Nunca coloque segredos em `VITE_*`.
- Autenticação: JWT da API; login Google via OAuth na web e deep link `listen://` no Tauri.
- Mudanças de contrato exigem atualização espelhada em `Listen-Api/Contracts/` + endpoints.

## Sistema de testes

- `npm run test:unit` roda `node --test tests/*.test.mjs` (runner nativo do Node, **sem** Jest/Vitest).
- `tests/ts-loader.mjs` registra um loader que permite importar `.ts`/`.tsx` diretamente; testes de UI usam `react-dom/server` (`renderToStaticMarkup`) para asserções de marcação.
- Cobertura atual (não exaustiva): fila (`queueManager`, `queueUi`), Track Radio (`trackRadio`), recuperação de falhas (`playbackRecovery`), downloads (`downloadEligibility`), armazenamento (`mediaStorage`, `accountPreferences`).
- Os testes são unitários com dados sintéticos: **não validam integração real com a API** (ver `../CLAUDE.md`).

## Comandos

```powershell
npm install
npm run dev          # Vite (web/dev frontend)
npm run tauri:dev    # App desktop em dev (Tauri + Vite)
npm run typecheck    # tsc -b
npm run lint         # eslint .
npm run build        # tsc -b && vite build
npm run tauri:build  # Instalador desktop
npm run test:unit    # node --test tests/*.test.mjs
```

Validação mínima antes de encerrar uma mudança de código: `npm run typecheck`, `npm run lint`, `npm run test:unit` — e `npm run build` quando tocar em algo que afete o bundle.

## Padrões visuais e identidade

- Tema escuro minimalista definido em `src/index.css` com tokens `@theme` do Tailwind 4: fundo preto (`--color-canvas: #000000`), painéis `#08080a`, superfícies `#141417`, linhas brancas a 8% (`--color-line`), texto secundário `--color-pale-slate`; fonte Inter.
- Escala tipográfica própria (`--text-2xs` a `--text-3xl`) — use os tokens, não valores arbitrários.
- Identidade estática em `public/listen-logo.png` e `public/favicon.svg`; logo animada em `components/ListenLogo.tsx`, fundo `HeroAurora`.
- Animações via Framer Motion; primitivos reutilizáveis em `components/ui/` (prefira estender os existentes a criar variantes paralelas).
- `src-tauri/tauri.conf.json` define a CSP — qualquer nova origem (imagem, API, OAuth) precisa ser refletida lá.

## Armadilhas conhecidas (leia antes de tocar em playback/fila)

- **Race conditions:** Track Radio e resolução de playback usam versionamento/abort para descartar respostas obsoletas. Qualquer operação assíncrona nova que possa ficar obsoleta (troca de faixa, nova sessão, nova seed) precisa do mesmo tratamento — `singleFlightByKey` e `AbortController` são os padrões estabelecidos.
- **Sincronização React ↔ classes:** sempre via snapshots imutáveis + `refresh()`; nunca mutar estado das classes fora dos métodos delas.
- **Regressões de reprodução:** mudanças em `PlaybackManager`, `QueueManager`, `TrackRadioLoader` ou `App.tsx` exigem teste manual do fluxo: tocar faixa → avançar → falha proposital → rádio reabastecendo com fila manual intacta.
- Cache de áudio: mutações são serializadas (`serializeCacheMutation` em `mediaStorage.ts`) — não introduza escritas concorrentes no Cache Storage ou no manifesto offline.
