# Testing the reader on mobile (copy/paste, selection)

Because the app is for mobile, you can’t always test in a desktop browser. Here are practical ways to test reader behavior (especially copy/paste and selection) without a physical device.

## 1. Chrome Device Toolbar (desktop – good for selection/copy)

1. Run the app (e.g. `npm run dev`) and open the reader in Chrome.
2. Press **F12** (or **Ctrl+Shift+I**) to open DevTools.
3. Click **Toggle device toolbar** (phone/tablet icon) or press **Ctrl+Shift+M**.
4. Pick a device (e.g. “iPhone 12 Pro”) or set a custom size.
5. Reload the page and test:
   - **Selection:** Click and drag (or long-press and drag on a touch device) to select text.
   - **Copy:** After selecting, right‑click → Copy, or use **Ctrl+C** (or Cmd+C on Mac).

This uses the same engine as desktop Chrome, so if copy works here but not on a real device, the issue is likely device-specific (e.g. WebView or OS behavior).

## 2. Chrome remote debugging (real Android device)

1. On the phone: **Settings → Developer options → Enable USB debugging**.
2. Connect the phone via USB.
3. On the phone, allow USB debugging when prompted.
4. On the computer, open Chrome and go to **chrome://inspect**.
5. Under “Remote Target”, click **inspect** for your device’s WebView or Chrome tab (e.g. your app at `http://...` or `file://...`).
6. In the DevTools that open, you can:
   - See console logs (including sandbox/font warnings).
   - Use the device toolbar in DevTools to match the phone screen.
   - Test selection/copy on the phone while watching the inspected page.

## 3. Run on an emulator

- **Android:** Use Android Studio’s emulator. Run your app in the emulator (Capacitor/React build or WebView loading your dev URL), then use **chrome://inspect** and choose the emulator’s Chrome/WebView to inspect and test.
- **iOS:** Use Xcode’s simulator. Run the app in the simulator and use Safari’s **Develop** menu to attach to the simulator’s WebView and debug.

## 4. What to check for copy/paste

- **Sandbox:** The reader iframe should use `sandbox="allow-same-origin"` only (no `allow-scripts`). That removes the “iframe can escape its sandboxing” warning and allows normal selection/copy.
- **Font errors:** “Failed to decode downloaded font” / “OTS parsing error” can sometimes affect layout or selection. The app strips `@font-face` from the book’s CSS so invalid EPUB fonts are not loaded; after a refresh, those errors should be reduced or gone.
- **Touch:** On a real device or emulator, long-press to start a selection, then drag the handles to adjust and use the context menu to copy.

If copy works in Chrome device toolbar but not on device, try the same build in the device’s Chrome (not in-app WebView) to see if the issue is WebView-specific.
