# TTS testing guide: Kokoro vs Indic

Use this to test both engines (different voices with Kokoro, then Indic with styles) and decide which to use.

---

## Current config

- **`.env`** – `VITE_TTS_SERVER_URL` controls which TTS the app uses:
  - `http://localhost:8766` → **Kokoro** (Language + Voice dropdowns)
  - `http://localhost:8765` → **Indic Parler** (Language + Narration style dropdowns)
- **Restart the frontend** after changing `.env` (Vite picks it up at startup).

---

## Terminal checklist

| Terminal | Purpose | Command | Port |
|----------|---------|---------|------|
| **1** | Frontend | `cd LumineMobile` → `npm run dev` | 5173 |
| **2a** | Kokoro TTS (when testing Kokoro) | `cd kokoro-tts-server` → `.\.venv\Scripts\Activate.ps1` → `uvicorn server:app --host 0.0.0.0 --port 8766` | 8766 |
| **2b** | Indic Parler TTS (when testing Indic) | `cd tts-server` → `.\.venv\Scripts\Activate.ps1` → `uvicorn server:app --host 0.0.0.0 --port 8765 --reload --reload-exclude ".venv"` | 8765 |

- For **Kokoro**: `.env` = 8766, and **Kokoro server** must be running (terminal 2a).
- For **Indic**: `.env` = 8765, and **Indic server** must be running (terminal 2b).
- You can run both servers at once (different ports); the app uses whichever URL is in `.env`.

---

## Test 1: Kokoro (multiple voices)

1. Set `.env`: `VITE_TTS_SERVER_URL=http://localhost:8766`
2. Start **Kokoro** (if not running):
   ```powershell
   cd e:\LumineMobile\LumineMobile\kokoro-tts-server
   .\.venv\Scripts\Activate.ps1
   pip install -r requirements.txt
   uvicorn server:app --host 0.0.0.0 --port 8766
   ```
3. Restart frontend (`npm run dev`) if it was already running.
4. Open an epub, enable audiobook. You should see **Language** and **Voice** dropdowns.
5. Try different voices (e.g. Bella, Heart, Adam, Michael) and languages. Press Play each time. Note which voice/style you prefer.

---

## Test 2: Indic Parler (emotion/styles)

1. Set `.env`: `VITE_TTS_SERVER_URL=http://localhost:8765`
2. Ensure **Indic** server is running in `tts-server` (e.g. terminal 4: uvicorn on 8765).
3. Restart frontend.
4. Open the same epub. You should see **Language** and **Narration style** (Neutral, Expressive, Calm, Dramatic, etc.).
5. Try different styles and languages. Compare with Kokoro.

---

## Decide

- **Kokoro**: More voices, faster, lighter; no explicit “emotion” slider (voice character only).
- **Indic**: Explicit narration styles (calm, dramatic, etc.); good for Indic languages; heavier/slower.
- Set `.env` to the winner’s port and keep that server running for daily use.
