# TTS: Indic Parler (implemented) and alternatives

## Implemented: **Indic Parler TTS** (21 Indian languages, emotion)

The app uses **AI4Bharat Indic Parler-TTS** via a **separate Python server** (`tts-server/`).

- **Mode 1 – Read as written:** Language is detected per chunk (fastText); each chunk is synthesized in its detected language with the same style.
- **Mode 2 – Read in [language]:** Text is translated to the selected language (MyMemory), then synthesized. Option **Read original (no translate)** skips translation and reads the book text as-is in one language.
- **Server:** Run `tts-server` in a separate process (~3–4 GB RAM). See `tts-server/README.md`.
- **Frontend:** Set `VITE_TTS_API_URL` (e.g. `http://localhost:8765` or your LAN IP on device).

## Alternative: **Piper TTS** (lighter, fewer languages)

- **RAM:** ~500MB–1GB per voice.
- **Indian languages:** Hindi, Tamil, Telugu, Malayalam, Nepali.
- **Emotion:** Add pitch/rate by punctuation only.
- Use if you cannot run the Indic Parler server.
