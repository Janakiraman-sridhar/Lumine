# Pre-flight checklist before testing (Kokoro TTS + frontend)

Use this to confirm everything is in place before testing the app.

---

## 1. Environment

- [ ] **`.env`** in `LumineMobile` has:
  ```env
  VITE_TTS_SERVER_URL=http://localhost:8766
  ```
- [ ] Restart the frontend after changing `.env` (Vite reads env at startup).

---

## 2. Kokoro TTS server (must be running)

Choose one:

**Option A – Docker** (Docker Desktop must be running)

- [ ] Start: `docker compose up -d kokoro-tts` (from `LumineMobile` folder).
- [ ] Check: open http://localhost:8766/health — should see `{"status":"ok","service":"kokoro-tts"}`.

**Option B – Local Python** (no Docker)

- [ ] From `LumineMobile/kokoro-tts-server`:
  - [ ] `python -m venv .venv`
  - [ ] Activate venv: `.\.venv\Scripts\Activate.ps1` (Windows) or `source .venv/bin/activate` (macOS/Linux)
  - [ ] `pip install -r requirements.txt`
  - [ ] (Windows) Install espeak-ng from https://github.com/espeak-ng/espeak-ng/releases
  - [ ] `uvicorn server:app --host 0.0.0.0 --port 8766`
- [ ] Check: http://localhost:8766/health → `{"status":"ok","service":"kokoro-tts"}`.

---

## 3. Frontend

- [ ] From `LumineMobile`: `npm install` (if not already done).
- [ ] Start dev server: `npm run dev`.
- [ ] Open the app in the browser (e.g. http://localhost:5173).

---

## 4. Quick test flow

1. Open an **EPUB** book in the reader.
2. Enable **audiobook** (if there’s a toggle).
3. You should see **Kokoro controls**: **Language** and **Voice** dropdowns (and Speed).
4. Select a voice and press **Play** — first run may be slow while the model loads.
5. If the TTS server is not running, you’ll see “Using browser voice (server unavailable)” and playback will use the browser’s built-in voice.

---

## 5. Verify API from the app

- **Health:** GET http://localhost:8766/health → `service: "kokoro-tts"`.
- **Voices:** GET http://localhost:8766/voices → `languages` and `voicesByLang`.
- **Model status:** GET http://localhost:8766/model-status → `ready: true` when loaded.

---

## Notes

- The project has some existing TypeScript strict/unused-variable issues in other files; they don’t block `npm run dev`. Kokoro-related code (useTTS, AudioBookPlayer, kokoro-tts-server) is wired and lint-clean.
- If you use **Indic Parler-TTS** (tts-server on port 8765), set `VITE_TTS_SERVER_URL=http://localhost:8765` and restart the frontend; the player will show style + language instead of Kokoro voice.
