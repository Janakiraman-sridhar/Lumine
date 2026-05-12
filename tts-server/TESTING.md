# How to test the TTS server and app

## What happened in your run

1. **cd LumineMobile/tts-server** failed because you were already inside `tts-server`. From repo root use `cd LumineMobile/tts-server` once; if you're already there, just run `pip install -r requirements.txt` and `python main.py`.
2. **Language detection** uses **langdetect** (pure Python). Run `pip install -r requirements.txt` to get it; `/detect` then returns the detected language (e.g. hi, ta, en) for Mode 1.
3. **python main.py** ran and the server **started**: `Uvicorn running on http://0.0.0.0:8765`. So you're good to test.

---

## Step-by-step testing

### 1. Keep the TTS server running

In the terminal where you ran `python main.py`, leave it running. You should see:

```text
INFO:     Uvicorn running on http://0.0.0.0:8765 (Press CTRL+C to quit)
```

If you closed it, start again from the **LumineMobile** repo root:

```bash
cd LumineMobile/tts-server
python main.py
```

---

### 2. Point the frontend at the server

In **LumineMobile** (the app folder, not tts-server), set the TTS API URL.

- Open or create **LumineMobile/.env** (same folder as `package.json`).
- Add or ensure this line (no quotes):

```env
VITE_TTS_API_URL=http://localhost:8765
```

- Restart the Vite dev server if it was already running (so it picks up the env).

---

### 3. Start the app

From **LumineMobile** (the app root):

```bash
npm run dev
```

Open the URL Vite prints (e.g. `http://localhost:5173`).

---

### 4. Test in the reader

1. Open any **EPUB** book in the app.
2. Open the **reader settings** (gear icon) and turn **Audiobook** **On**.
3. Optionally turn **Read original (no translate)** **On** if you want to skip translation (good for first test).
4. You should see the **audiobook bar** at the bottom with:
   - **As written** / **Read in** mode
   - **Read in** language dropdown (when "Read in" is selected)
   - **Play** (and Stop), progress bar, chapter selector
5. Press **Play**.
   - The **first** request will **download the Indic Parler model** from Hugging Face (~3.75 GB). This can take several minutes and may look stuck; wait until synthesis starts.
   - After the model is loaded, you should hear audio and see the progress bar move.
6. Try **Stop** and **Play** again; later runs should be faster (model already in memory).

---

### 5. Optional: test the server directly

With the server running, you can call it without the app:

**Health check:**

```bash
curl http://localhost:8765/health
```

Expected: `{"status":"ok"}`

**Synthesize one chunk (returns WAV):**

```bash
curl -X POST http://localhost:8765/tts/chunk -H "Content-Type: application/json" -d "{\"text\": \"Hello, how are you?\"}" --output test.wav
```

Then open `test.wav` in a media player. If you hear speech, the backend is working.

**Language detection:**

```bash
# Bash / Git Bash / WSL
curl -X POST http://localhost:8765/detect -H "Content-Type: application/json" -d "{\"text\": \"नमस्ते\"}"
```

```powershell
# PowerShell
Invoke-RestMethod -Uri http://localhost:8765/detect -Method Post -ContentType "application/json" -Body '{"text": "नमस्ते दुनिया"}'
```

Expected: `{"lang":"hi"}` (or similar).

---

## Summary

| Step | Action |
|------|--------|
| 1 | TTS server running in `tts-server`: `python main.py` |
| 2 | In LumineMobile `.env`: `VITE_TTS_API_URL=http://localhost:8765` |
| 3 | App running: `npm run dev` from LumineMobile |
| 4 | Open a book → Audiobook On → Play (first run loads model, then plays) |

If Play does nothing or you see "TTS failed" in the bar, check the terminal where `python main.py` is running for Python errors, and that no firewall is blocking port 8765.
