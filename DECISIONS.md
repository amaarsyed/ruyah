# Architecture Decision Records (`DECISIONS.md`)

## ADR-001: Tilawa v2 (`@tilawa/core@2.1.0`) Off-Thread Worker & Node Companion
- **Status**: Accepted (2026-12-08)
- **Context**: Real-time Qur'an recognition must be offline-first and must never stall the WebXR render thread (72–120 Hz on Meta Quest).
- **Decision**: Use `@tilawa/core@2.1.0` (`tilawa-v2-lite` ~24.7 MB INT8 ONNX default; `full` ~67.8 MB optional) inside a dedicated Web Worker (`onnxruntime-web` with `["webgpu", "wasm"]` fallback) and provide `apps/companion` (`@tilawa/core/node` + `onnxruntime-node`) over WS v1 for constrained headsets.
- **Consequences**: Complete isolation between inference and XR rendering; requires HTTPS + COOP/COEP headers for optimal multi-threaded WASM/SAB, with transferable `ArrayBuffer` fallback.

## ADR-002: Browser-Shaped High-DPI `CanvasTexture` for Uthmani Arabic in WebXR
- **Status**: Accepted (2026-12-08)
- **Context**: Generic Three.js SDF/MSDF text engines frequently misplace Arabic tashkeel (diacritics), break Uthmani ligatures, or mishandle RTL word highlighting.
- **Decision**: Render Uthmani Arabic with **Amiri Quran** (SIL OFL 1.1) using browser-native Canvas 2D RTL shaping onto high-DPI (`2x`) cached `THREE.CanvasTexture`s with prefix/suffix word-span measurement for emerald word highlighting.
- **Consequences**: Guaranteed authentic Arabic shaping and diacritics across browsers and Meta Quest Browser; cached textures keep steady-state XR frame cost near zero.

## ADR-003: Immutable Canonical Qur'an Dataset & 6,236-Ayah Index Alignment Validator
- **Status**: Accepted (2026-12-08)
- **Context**: Displaying raw ASR text violates Qur'an integrity requirements; word index drift between recognizer and display text causes wrong word highlights.
- **Decision**: Store immutable verbatim Tanzil/QUL Uthmani text + verified English translations (Saheeh International primary with non-commercial attribution; Pickthall public-domain built-in alternative) with SHA-256 manifest, and run an automated alignment test verifying word counts against `@tilawa/core`'s reference asset across all 6,236 ayahs.

## ADR-004: Hold-on-Uncertain Temporal State Reconciliation
- **Status**: Accepted (2026-12-08)
- **Context**: Streaming ASR occasionally emits transient spurious jumps, out-of-order frames, or ambiguity during silence/repeats.
- **Decision**: Separate `lastConfirmedPosition` from `latestObservedPosition` and `speculativeCandidate`. Require multi-frame confirmation for initial acquisition and non-adjacent verse jumps; hold `lastConfirmedPosition` calmly during silence or uncertainty.

## ADR-005: Versioned Reconnectable Companion WebSocket Protocol (`v1.0.0`)
- **Status**: Accepted (2026-12-08)
- **Context**: Standalone Quest WebXR browsers may throttle WASM/WebGPU or thermal-limit long sessions.
- **Decision**: Transmit lightweight JSON `RuntimeEvent`s (not raw audio) over a versioned (`1.0.0`) reconnectable WebSocket with monotonic sequences and heartbeats.
