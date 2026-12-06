# LUDO MASTER CONTROLLER — NATIVE ANDROID FLOATING OVERLAY APK

This directory contains the native Android Kotlin source code (`MainActivity.kt`, `OverlayService.kt`, `AndroidManifest.xml`) that compiles into the signed, installable **`LudoMasterOverlay.apk`**.

---

## Direct One-Tap APK Download (Pre-Compiled & Signed)

The APK has been compiled and signed (V1 + V2 + V3 schemes) directly on the server and is available at:

```
https://ais-dev-qqjch3gpnft4ojsrvsglri-380397730292.asia-east1.run.app/download/LudoMasterOverlay.apk
```

---

## Step-by-Step Installation & Setup on OnePlus Android

1. **Download the APK**:
   Open Chrome on your OnePlus phone and visit:
   `https://ais-dev-qqjch3gpnft4ojsrvsglri-380397730292.asia-east1.run.app/download/LudoMasterOverlay.apk`
   *(Or tap **Overlay Mode** > **Download APK** inside the web receiver UI).*

2. **Install the Package**:
   - Tap `LudoMasterOverlay.apk` in your browser downloads.
   - If Android prompts *"For your security, your phone currently isn't allowed to install unknown apps from this source"*, tap **Settings** and toggle **Allow from this source** ON.
   - If Google Play Protect shows an unrecognized developer prompt, tap **More details** > **Install anyway**.

3. **Grant `SYSTEM_ALERT_WINDOW` ("Display over other apps") Permission**:
   - Open the installed **Ludo Master Overlay** app.
   - On the **Step 1 · Android Overlay Permission** card, tap **`1. GRANT OVERLAY PERMISSION IN SETTINGS`**.
   - Find **Ludo Master Overlay** in the list and toggle **Allow display over other apps** ON.
   - Tap Back to return to the app. The badge will turn green: `✓ PERMISSION GRANTED: Display Over Other Apps`.

4. **Launch Floating Dice Bubble (Room `UXME8K` Ready)**:
   - Room **`UXME8K`** is pre-filled by default (or enter any custom 4–8 character room code).
   - Tap **`2. LAUNCH FLOATING DICE BUBBLE`**.
   - The app starts a persistent Android **Foreground Service** and renders the floating dice bubble on screen.

5. **Open Ludo King & Use the Floating Bubble**:
   - Switch to **Ludo King**. The floating dice bubble remains visible on top of Ludo King at all times.
   - **When a dice number (1–6) arrives**: The bubble vibrates, animates, displays the number prominently, and automatically returns a `DICE_ACK` receipt to the iPhone Controller.
   - **Tap to Expand / Tap to Collapse**:
     - Tap the compact floating bubble once to **Expand** it into the full HUD panel (showing the visual 1–6 dice pip face, large number, connection status, room code, **Minimize `—`**, **Close `✕`**, and **Reconnect** controls).
     - Tap the bubble body again (or tap **`—`** / **`COLLAPSE`**) to **Collapse** it back into the compact floating badge.
   - **Drag to Reposition**: Drag the bubble anywhere on the screen so it never blocks Ludo King buttons.
   - **Close Overlay**: Tap **`✕`** on the expanded bubble (or tap **Close Overlay** in the Android notification bar / inside the app) to stop the service.
