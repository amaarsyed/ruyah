# Ruyah Evaluation & Benchmark Report

> Generated: `2026-12-08T16:39:20.419Z`  
> Mode: `deterministic-recorded-events` (real runtime orchestrator + 6,236-ayah canonical resolver; **not** simulated hardware numbers)

## Measured Results vs Targets

| Metric | Target | Measured (Deterministic Suite) | Status |
| :--- | :--- | :--- | :---: |
| Scenarios Passed | 14/14 | **14/14** | PASS |
| Ayah Identification Accuracy | 100% (deterministic corpus) | **100%** | PASS |
| Word Alignment Accuracy | 100% (deterministic corpus) | **100%** | PASS |
| False Verse Transitions | 0 | **0** | PASS |
| Canonical Text Mapping Errors | 0 | **0** | PASS |
| Orchestrator Event Latency (P50 / P95 / P99) | < 2000 ms (end-to-end target) | **0 / 0.001 / 0.007 ms** (reconciler + lookup) | PASS |
| Cloud Inference Requests | 0 | **0** | PASS |
| Heap Delta Across 14 Scenarios | Bounded | **0.77 MB** | PASS |

## Physical Hardware Validation Status

- **Meta Quest Standalone Inference & FPS**: Pending physical Meta Quest headset benchmark run (see docs/QUEST_TESTING.md)
- **Meta Quest Companion Fallback**: WS v1 transport + reconnect verified in Node integration test; pending physical Quest LAN session capture

## Scenario Breakdown (14 Scenarios)

| ID | Scenario | Category | Final State | False Jumps | Rejected | Result |
| :--- | :--- | :--- | :--- | :---: | :---: | :---: |
| `01-single-ayah` | Single ayah recognition (Al-Fatiha 1:1) | core | `TRACKING` | 0 | 0 | PASS |
| `02-continuous-surah` | Continuous surah recognition (Al-Ikhlas 112:1–4) | core | `TRACKING` | 0 | 0 | PASS |
| `03-reciter-variance` | Reciter acoustic variance (moderate confidence profile) | reciters | `TRACKING` | 0 | 0 | PASS |
| `04-fast-recitation-speed` | Fast recitation speed (Hadr cadence) | speed | `TRACKING` | 0 | 0 | PASS |
| `05-mid-surah-entry` | Mid-surah entry (Al-Baqarah 2:255) | navigation | `TRACKING` | 0 | 0 | PASS |
| `06-repeated-words-ayahs` | Repeated words and repeated ayahs | reconciliation | `TRACKING` | 0 | 0 | PASS |
| `07-silence-hold` | Extended silence holds last verified ayah | resilience | `UNCERTAIN` | 0 | 0 | PASS |
| `08-background-noise` | Background noise / ambiguous bursts do not corrupt display | resilience | `TRACKING` | 0 | 0 | PASS |
| `09-mic-interruption` | Temporary microphone interruption and clean recovery | recovery | `TRACKING` | 0 | 0 | PASS |
| `10-transport-disconnect` | Companion WebSocket disconnect and recovery | recovery | `TRACKING` | 0 | 0 | PASS |
| `11-out-of-order-stale` | Out-of-order sequences and stale timestamps rejected | reconciliation | `TRACKING` | 0 | 2 | PASS |
| `12-spurious-jump-rejection` | Spurious distant-surah predictions never flash incorrect Qur'an text | safety | `TRACKING` | 0 | 0 | PASS |
| `13-long-ayah-282` | Longest ayah in Qur'an (Al-Baqarah 2:282) | typography-runtime | `TRACKING` | 0 | 0 | PASS |
| `14-surah-transition-8-to-9` | Surah transition 8:75 → 9:1 (no Bismillah header) | navigation | `TRACKING` | 0 | 0 | PASS |
