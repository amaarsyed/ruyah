# Ruyah System Architecture (`ARCHITECTURE.md`)

## Architectural Principles

1. **Offline-First & Zero Cloud Inference**: All acoustic recognition runs locally via `@tilawa/core` (ONNX Runtime WebGPU/WASM in browser/headset, or `onnxruntime-node` in `apps/companion`).
2. **Strict Separation of Concerns**: Core packages (`protocol`, `quran`, `audio`, `recognition`, `runtime`, `telemetry`, `evaluation`) have zero imports of React, Three.js, or `@react-three/xr` (enforced in `eslint.config.ts`).
3. **Canonical Text Invariant**: Recognition yields coordinates (`{ surahId, ayahId, wordIndex }`). Displayed Arabic text comes **exclusively** from the immutable, SHA-256 verified canonical Uthmani dataset in `packages/quran` — never from raw ASR output.
4. **Hold-on-Uncertain Temporal Reconciliation**: `lastConfirmedPosition` is strictly isolated from speculative observations. When recognition is ambiguous or lost, Ruyah holds the last verified ayah rather than flashing wrong Qur'an text.
5. **Multi-Mode Runtime Parity**: Standalone browser mic, standalone Quest WebXR mic, laptop companion WebSocket (`v1`), deterministic recorded-event playback, and synthetic test fixtures all implement the exact same `RecognitionAdapter` interface.

## Dataflow Pipeline

```text
Audio Input (Mic / Companion / Fixture)
  ↓
packages/audio (AudioWorklet 16kHz Mono PCM + Bounded Ring Buffer)
  ↓
packages/recognition (Web Worker / Node Tilawa v2 + RecognitionAdapter)
  ↓
packages/runtime (10-State FSM + TemporalReconciler)
  ↔ packages/quran (Immutable Uthmani Resolver + Verified Translations)
  ↓
PresentationState (Immutable Projection)
  ├── packages/spatial (WebXR Overlay: Ambient / Follow-Along / Translation)
  ├── apps/web Desktop Companion View
  ├── apps/web Accessibility Live Region
  └── apps/web Developer Telemetry Inspector (hidden by default)
```

## Runtime State Machine (`packages/runtime`)

Explicit 10-state FSM:
`UNINITIALIZED` → `INITIALIZING` → `READY` → `LISTENING` → `ACQUIRING_POSITION` → `TRACKING` ↔ `UNCERTAIN` ↔ `RESYNCHRONIZING`, plus `PAUSED` and `ERROR` with explicit recovery transitions.

## Companion WebSocket Protocol (`v1.0.0`)

When standalone headset inference is constrained, `apps/companion` runs `@tilawa/core/node` on a laptop and transmits lightweight structured `RuntimeEvent` frames over a reconnectable WebSocket (`ws://` or `wss://`) rather than raw audio, minimizing LAN bandwidth and headset CPU/thermal load.
