# Piper TTS Server

Lightweight, fast, local TTS backend for read-aloud. **Piper** (ONNX-based) with support for **multiple languages**. Same API as before so the app works without frontend changes.

## Setup

1. **Python 3.9+** and pip.

2. **Create venv and install:**
   ```powershell
   cd tts-server
   python -m venv .venv
   .\.venv\Scripts\Activate.ps1
   pip install -r requirements.txt
   ```

3. **Voices**: By default the server **auto-downloads** one medium-quality voice per language (en, hi, ml, ne, te, ar, de, es, fr, it, pt, ru, etc.) from [rhasspy/piper-voices](https://huggingface.co/rhasspy/piper-voices) on first run when none are found. To disable, set `PIPER_AUTO_DOWNLOAD=0`. You can also manually download: `python -m piper.download_voices en_US-lessac-medium` (files go to current dir or `~/.local/share/piper`).

## Run

```powershell
python main.py
```

Server listens on `http://0.0.0.0:8765` (override with `TTS_PORT` / `TTS_HOST`).

## Config (env)

| Variable           | Description |
|--------------------|-------------|
| `PIPER_VOICES`       | Comma-separated voice IDs to load. Only voices whose `.onnx` exists are loaded. |
| `PIPER_AUTO_DOWNLOAD`| If `1` (default), when no voices are found the server downloads one medium voice per language from Hugging Face. Set `0` to disable. |
| `PIPER_VOICE_PATH`   | Full path to a single `.onnx` file. Used only when no voices are loaded from `PIPER_VOICES`. |
| `PIPER_VOICE`        | Single voice id for fallback (default `hi_IN-rohan-medium`). |
| `PIPER_USE_CUDA`     | Set to `1` to use GPU (requires `pip install onnxruntime-gpu`). |
| `GOOGLE_TTS_ENABLED` | Set to `1` to use Google Cloud TTS for languages Piper doesn't have (e.g. Tamil). Requires `GOOGLE_APPLICATION_CREDENTIALS`. |
| `TTS_HOST` / `TTS_PORT` | Bind host and port. |

### Google Cloud TTS (optional, for Tamil and others)

To enable **Tamil** and other languages not in Piper:

1. Create a [Google Cloud project](https://console.cloud.google.com) and enable the **Cloud Text-to-Speech API**.
2. Create a service account key (JSON) and download it.
3. Set env and run:
   ```powershell
   $env:GOOGLE_APPLICATION_CREDENTIALS = "C:\path\to\your-service-account.json"
   $env:GOOGLE_TTS_ENABLED = "1"
   python main.py
   ```
4. The app will show Tamil (and bn, mr, gu, pa, or, as) in **Read in**. Requests for those languages will use Google TTS when Piper doesn't have a voice.

## API

Same as before (compatible with the app):

- **POST /tts** – Body: `{ "text": "…", "lang": "en", "style": "calm" }`. Optional `lang`, `style` (expressive, calm, neutral, warm, narrative) for speed + volume.
- **POST /tts/chunk** – Same; optional `lang`, `style`.
- **POST /tts/batch** – Body: `{ "chunks": [ { "text": "…" } ], "lang": "hi", "style": "narrative" }`. Optional `lang`, `style` for all chunks.
- **GET /tts/languages** – Returns `{ "languages": ["en", "hi", "ml", …] }` (codes of loaded voices).
- **POST /detect** – Body: `{ "text": "…" }`. Returns `{ "lang": "hi" }`.
- **GET /speakers** – Returns `{ "speakers": { "default": "Piper (single voice)" }, "default": "default" }`.
- **GET /health** – Returns `{ "status": "ok" }`.

## Frontend

Set `VITE_TTS_API_URL` (e.g. `http://localhost:8765`). On device, use your machine’s LAN IP.

