# Listen Desktop — Performance Log

Updated: 2026-12-12

## Instrumentation now available

The desktop emits privacy-safe `[Perf]` console events for the first React commit, time until initial home data and home usability, completion of secondary account/library hydration, search first response, first rendered results frame, artist and album response, SSE `done`, stream end, album selection, playlist data readiness, section change to React commit, playback request to ready/play, and React Profiler commit counts and duration in five-second playback buckets. Search events carry a random correlation ID; they do not include search text, track names, account identifiers, or tokens.

The metrics are client elapsed times and include network/API time. Correlate with API `Perf.Api`, `Perf.Db`, `Perf.External`, `Perf.ProviderGate`, and `Perf.Serialization` logs to separate client wait from server work. Development `StrictMode` can replay initial rendering/effects; collect production builds for user-facing timings.

## Confirmed findings and change

- Initial loading set the global loading state only after both trending and the complete authenticated library/session hydration settled. Home now has a separate initial-loading flag that ends when trending settles, so it neither waits for secondary hydration nor races with playlist/page loading; hydration continues and is timed separately.
- Playback `timeupdate` updates current-time React state during playback. Profiler buckets now quantify commit count and React render duration before any further state/render optimization is considered.
- The API overview fallback previously performed a search for tracks while assembling the overview, then issued another detailed search for tracks. The endpoint now injects one detailed search into overview assembly, while album search remains concurrent. Result ranking and persistence remain enabled.
- Rust offline storage now preserves a previous manifest/download during replacement failures, serializes manifest transactions, reports malformed manifests rather than interpreting them as empty, and does not delete `.part` files during library refresh while a download could be starting or running.
- Search completion is now recorded on SSE `done`; first response and first visual commit are separate metrics. Progressive search can show useful database results before waiting on the external provider, then replace them with the deduplicated combined set. Ranked persistence starts after delivery in its own service scope.
- Artist pages now display exact-name artist tracks already present in search while the full profile request is running, instead of replacing every section with a skeleton.
- The desktop sends a random `X-Correlation-ID` for network search requests and reports it with search metrics. No real performance comparison was collected in this change.
- Offline availability no longer treats an arbitrary HTTP(S) URL as proof of a licensed offline source. Playback resolution and remote playback are unchanged. No explicitly authorized provider integration is currently configured, so downloads remain unavailable for non-embed sources until one is implemented.

## Measurements available

Prior read-only production checks (from the preceding investigation): `/health` returned HTTP 200; `/api/catalog/trending` returned HTTP 200 with a 383-byte response and one track. The sampled YouTube Embed availability and playback-resolution checks both returned HTTP 200 with `YOUTUBE EMBED`, `fromLocalDisk=false`, and no direct stream URL. The client-observed resolve round trip was 1,336 ms. These are point samples, not benchmarks; they do not isolate server, provider, network, or render time.

No local app session with an authenticated user and an eligible offline source was available during this implementation. The new runtime measurements have therefore not yet been collected from a real desktop session. Use a production-like run and attach the emitted timings/logs to this file before setting numeric performance targets.

## Validation

- `npm run test:unit`: 18 passed, 0 failed. Includes cache/playback/offline scenarios and coverage distinguishing first response, first rendered frame, artist/album responses, SSE `done`, and stream end. The eligible offline source remains a mocked fixture, not proof of real provider entitlement.
- `npm run typecheck`: passed after desktop instrumentation and startup change.
- `cargo test --lib`: 6 passed, 0 failed. Covers concurrent manifest replacement, failed manifest replacement preserving existing data, malformed manifest preservation, protecting an active partial file, reconciling a valid offline item after restart, and restoring or cleaning the previous audio backup after interrupted or committed replacement. It does not exercise a real HTTP transfer or OS-level disk failure injection.

## Remaining measurements and risks

## Artist profile pending investigation (2026-12-12)

- In the click handler, the album request is dispatched before `getArtistProfile` is awaited. Search separately prefetches the first artist profile when its SSE artist event arrives; that prefetch does not request albums. Frontend logs now distinguish prefetch from page navigation and record album dispatch, HTTP status, payload counts, state counts, and rendered counts.
- Profile requests now have a 25-second client timeout. Album requests remain independent with a 30-second timeout. Empty results are not retained in the desktop response cache. Search debounce, SSE parsing, search endpoint, and search cache behavior are untouched.
- Real Radiohead/Beatles/third-artist UI validation is unavailable because the workspace cannot resolve the deployed API host; the current process had no accessible authenticated page session. The user's DevTools byte counts do not reveal profile track counts, so no API-to-state count sequence is claimed here.

## Artist/home regression follow-up (2026-12-12)

- Git comparison showed the previous UI change removed `ArtistSkeletonSections` and seeded `createLoadingArtistProfile` with only tracks matching the current search page. That made a one-result search appear to be the artist's full list during profile loading, and left that one provisional result visible if the profile request failed. Restored the artist-page skeleton and removed search-result seeding from the active profile flow. The complete API profile remains the source of artist tracks; failures clear the provisional profile instead of presenting it as complete.
- `GET /api/recommendations` is authorization-protected. For logged-out/invalid sessions the home no longer remains in an endless album-loading state; it reports that sign-in is required. For authenticated requests, frontend request IDs guard against stale recommendation responses overwriting newer state.
- Empty album payloads were cached for five minutes in the desktop and two minutes in the API, so retry could repeatedly return a negative result. Desktop recommendation/artist-album results now rely on request coalescing but don't retain empty payloads; the API retains empty results for 30 seconds and successful results keep the existing longer TTL.
- Added frontend `Perf.ArtistProfile`, `Perf.ArtistAlbums`, and `Perf.HomeAlbums` counts/status/duration logs and API `Perf.ArtistProfile` / `Perf.HomeAlbums` result counts. Artist names are catalog names; no tokens or account identifiers are logged.
- Runtime API payload counts and live results for three authenticated artists could not be collected in this environment: API startup requires `Auth:JwtSecret` and an authenticated DB-backed environment. Builds do not establish provider availability or real catalog counts.
- API profile assembly previously awaited the same full discography resolution that the new route performs, so splitting the HTTP request did not actually free the song response from the album provider queue. It now returns the profile tracks independently; the album endpoint fills the page's album state when ready.

## Album loading follow-up (2026-12-12)

- Home recommendations no longer turn a rejected request into a silent successful empty result. The home album area now shows loading, empty, or error state with retry, while other home content continues rendering.
- Artist albums are requested independently from the rest of the artist profile and have loading, empty, error, timeout, and retry UI. Responses are guarded by the active artist request ID so a late response for a previous artist cannot replace the current discography. Album requests time out in the client after 30 seconds.
- Service uses the new API album route; profile and discography on the API share a cached single-flight provider operation. Search debounce, SSE, search tracks, and ranking were not changed in this follow-up.
- Validation: `npm run typecheck`, `npm run test:unit` (18 passed), and `npm run build` passed. `npx tauri dev` compiled and launched Listen, but the CUA accessibility read expired; authenticated home and artist discography flows could not be confirmed visually. Existing Vite warnings about bundle size and a mixed dynamic import remain.
- Real timings for home album availability, artist discography cold/warm loads, provider response time, and six-slot gate contention remain unmeasured. A live authenticated session is needed. This environment did not have API `Auth:JwtSecret` configured, so the desktop could not be validated against the local API.

## Remaining measurements and risks

- Collect startup/home, progressive search, album/playlist navigation, playback-start, and playback render buckets on the target Windows hardware.
- Observe real API DB durations, provider TTFB, semaphore wait time, cache hit/miss, serialization, total endpoint duration, and in-flight request count under a representative concurrent workload. No concurrency limit was changed.
- Validate offline download end-to-end with a source explicitly authorized and eligible for offline storage. The mocked fixture validates frontend authorization flow only; it is not proof of provider authorization or actual successful storage.
- Confirm real partial-transfer cancellation and injected audio-file disk-write failure on-device. The frontend cancellation path and manifest-write rollback are tested, but the Rust streaming command itself was not driven in an installed app.
- The .NET build currently reports pre-existing package advisory warning NU1903 for `Microsoft.Bcl.Cryptography` 10.0.2; dependency changes are outside this performance phase.
