# Listen Desktop — Performance Log

Updated: 2026-12-11

## Instrumentation now available

The desktop emits privacy-safe `[Perf]` console events for the first React commit, time until initial home data and home usability, completion of secondary account/library hydration, search first progressive result and completion, album selection, playlist data readiness, section change to React commit, playback request to ready/play, and React Profiler commit counts and duration in five-second playback buckets. Events include counts/status categories only; they do not include search text, track names, account identifiers, or tokens.

The metrics are client elapsed times and include network/API time. Correlate with API `Perf.Api`, `Perf.Db`, `Perf.External`, `Perf.ProviderGate`, and `Perf.Serialization` logs to separate client wait from server work. Development `StrictMode` can replay initial rendering/effects; collect production builds for user-facing timings.

## Confirmed findings and change

- Initial loading set the global loading state only after both trending and the complete authenticated library/session hydration settled. Home now has a separate initial-loading flag that ends when trending settles, so it neither waits for secondary hydration nor races with playlist/page loading; hydration continues and is timed separately.
- Playback `timeupdate` updates current-time React state during playback. Profiler buckets now quantify commit count and React render duration before any further state/render optimization is considered.
- The API overview fallback previously performed a search for tracks while assembling the overview, then issued another detailed search for tracks. The endpoint now injects one detailed search into overview assembly, while album search remains concurrent. Result ranking and persistence remain enabled.
- Rust offline storage now preserves a previous manifest/download during replacement failures, serializes manifest transactions, reports malformed manifests rather than interpreting them as empty, and does not delete `.part` files during library refresh while a download could be starting or running.

## Measurements available

Prior read-only production checks (from the preceding investigation): `/health` returned HTTP 200; `/api/catalog/trending` returned HTTP 200 with a 383-byte response and one track. The sampled YouTube Embed availability and playback-resolution checks both returned HTTP 200 with `YOUTUBE EMBED`, `fromLocalDisk=false`, and no direct stream URL. The client-observed resolve round trip was 1,336 ms. These are point samples, not benchmarks; they do not isolate server, provider, network, or render time.

No local app session with an authenticated user and an eligible offline source was available during this implementation. The new runtime measurements have therefore not yet been collected from a real desktop session. Use a production-like run and attach the emitted timings/logs to this file before setting numeric performance targets.

## Validation

- `npm run test:unit`: 17 passed, 0 failed. Includes concurrent audio-cache coalescing, independent tracks, cache network failure, cache cancellation behavior, remote playback without waiting for cache, object URL lifetime, offline playback, authorized-source flow, YouTube Embed rejection, API failure/invalid availability rejection, Tauri-transfer failure, invalid Tauri record rejection, and active-download cancellation. The eligible source is a mocked fixture, not a real provider entitlement.
- `npm run typecheck`: passed after desktop instrumentation and startup change.
- `cargo test --lib`: 6 passed, 0 failed. Covers concurrent manifest replacement, failed manifest replacement preserving existing data, malformed manifest preservation, protecting an active partial file, reconciling a valid offline item after restart, and restoring or cleaning the previous audio backup after interrupted or committed replacement. It does not exercise a real HTTP transfer or OS-level disk failure injection.

## Remaining measurements and risks

- Collect startup/home, progressive search, album/playlist navigation, playback-start, and playback render buckets on the target Windows hardware.
- Observe real API DB durations, provider TTFB, semaphore wait time, cache hit/miss, serialization, total endpoint duration, and in-flight request count under a representative concurrent workload. No concurrency limit was changed.
- Validate offline download end-to-end with a source explicitly authorized and eligible for offline storage. The mocked fixture validates frontend authorization flow only; it is not proof of provider authorization or actual successful storage.
- Confirm real partial-transfer cancellation and injected audio-file disk-write failure on-device. The frontend cancellation path and manifest-write rollback are tested, but the Rust streaming command itself was not driven in an installed app.
- The .NET build currently reports pre-existing package advisory warning NU1903 for `Microsoft.Bcl.Cryptography` 10.0.2; dependency changes are outside this performance phase.
