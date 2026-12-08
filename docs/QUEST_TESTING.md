# Meta Quest Testing & First-Person Capture Guide

This guide covers running, profiling, and recording **Ruyah** on a physical Meta Quest headset (Quest 3 / 3S / Pro / Quest 2).

## Option A — Over Local Wi-Fi (HTTPS LAN)

1. Start the HTTPS WebXR dev server on your laptop:
   ```bash
   pnpm dev
   ```
   Vite prints a LAN address such as `https://192.168.1.42:8081`.
2. Ensure your Meta Quest and laptop are on the same Wi-Fi network.
3. Open **Meta Quest Browser** on the headset and navigate to `https://<laptop-ip>:8081`.
4. Accept the self-signed local development certificate warning (`Advanced → Proceed`).
5. Grant microphone permission when prompted.
6. Select **Enter Passthrough (Meta Quest AR)** for mixed reality passthrough, or **Enter Immersive VR** for the quiet twilight sanctuary.

## Option B — USB-C + ADB Reverse (Recommended for DevTools & Zero Cert Friction)

1. Connect the Meta Quest via USB-C with Developer Mode enabled.
2. Forward ports `8081` (web app) and `8787` (optional laptop companion):
   ```bash
   adb reverse tcp:8081 tcp:8081
   adb reverse tcp:8787 tcp:8787
   ```
3. In **Meta Quest Browser**, open `https://localhost:8081`.
4. On your laptop, open Chrome/Edge at `chrome://inspect/#devices` to attach DevTools directly to Quest Browser (console logs, WebGPU vs WASM provider verification, memory profiling).

## Using the Local Laptop Companion Fallback

If standalone Quest Browser inference latency exceeds 2 seconds or thermal throttling occurs during extended sessions:

1. On your laptop, start the Node.js companion server (`@tilawa/core/node`):
   ```bash
   pnpm dev:companion
   ```
   *(Set `RUYAH_TILAWA_TIER=full` to use the 67.8 MB Full model on laptop CPU/NPU.)*
2. In Ruyah onboarding on Meta Quest, select **Laptop Companion WS** and enter the printed `ws://<laptop-ip>:8787` (or `ws://localhost:8787` over ADB reverse).
3. Lightweight structured `RuntimeEvent` JSON frames stream over LAN while keeping all audio and ONNX inference on the laptop.

## Hardware Validation Checklist

- [ ] Verify `immersive-ar` passthrough renders crisp Uthmani Arabic diacritics over the physical room.
- [ ] Verify `immersive-vr` twilight sanctuary renders calmly and toggles off cleanly.
- [ ] Confirm soft head-follow deadzone (`±12°` yaw / `±8°` pitch) holds steady without jitter during minor head movements and smoothly re-anchors when looking elsewhere.
- [ ] Test world-locked mode + Recenter control.
- [ ] Recite Surah Al-Fatiha (1:1–7), Al-Ikhlas (112:1–4), and mid-surah Ayat al-Kursi (2:255); record real P50/P95 latency and active execution provider (`webgpu` vs `wasm`) from `Shift+D` / `?debug=1` Inspector.
- [ ] Toggle Airplane Mode / Wi-Fi off after first load to verify offline Service Worker caching and zero cloud inference requests.
- [ ] Capture first-person Meta Quest video via the Quest Camera menu (with mic enabled for recitation audio).
