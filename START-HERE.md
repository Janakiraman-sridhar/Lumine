# How to start LumineMobile (Piper TTS)

Use **two terminals**: one for the **TTS backend**, one for the **frontend**.

---

## Terminal 1 — TTS backend (port 8765)

**Piper TTS**: lightweight, fast, Hindi + English. No large model download; uses a small ONNX voice file.

**First-time setup:**

```powershell
cd d:\LumineMobile\LumineMobile\LumineMobile\tts-server
python -m venv .venv
.\.venv\Scripts\Activate.ps1
pip install -r requirements.txt
python -m piper.download_voices hi_IN-rohan-medium
```

Then start the server:

```powershell
cd d:\LumineMobile\LumineMobile\LumineMobile\tts-server
.\.venv\Scripts\Activate.ps1
python main.py
```

- When you see `Uvicorn running on http://0.0.0.0:8765`, the backend is ready.
- If the voice isn’t found, set the path: `$env:PIPER_VOICE_PATH = "C:\path\to\hi_IN-rohan-medium.onnx"` then run `python main.py` again.

---

## Terminal 2 — Frontend (port 5173)

```powershell
cd d:\LumineMobile\LumineMobile\LumineMobile
npm run dev
```

- When you see `Local: http://localhost:5173/`, open that URL in your browser.
- **Restart this terminal** after changing `.env`; Vite reads env at startup.

---

## Checklist

| Step | Action |
|------|--------|
| 1 | In **tts-server**: install deps, download voice (`python -m piper.download_voices hi_IN-rohan-medium`), then run `python main.py`. Wait until it says running on 8765. |
| 2 | Start **Terminal 2** (frontend) and wait for the dev server. |
| 3 | Open **http://localhost:5173** in the browser. |
| 4 | Open a book, enable audiobook. Choose **Piper (Hindi+EN)** in the bar, then press Play to test. |

---

## Config

- **`.env`** in the app root: `VITE_TTS_API_URL=http://localhost:8765`. From another device use your PC’s IP: `VITE_TTS_API_URL=http://192.168.x.x:8765`.
- After changing `.env`, restart the **frontend** (Terminal 2).

---

## In the app

In the audiobook bar, set the first dropdown to **Piper (Hindi+EN)** (not “Fast”) to use the server. Use **Fast** for instant browser TTS.

---

## Troubleshooting

- **“TTS server not reachable”**  
  Start the backend (Terminal 1) and wait for `Uvicorn running on http://0.0.0.0:8765`. Ensure `.env` has `VITE_TTS_API_URL=http://localhost:8765`.

- **“No Piper voice found”**  
  Run `python -m piper.download_voices hi_IN-rohan-medium` from the `tts-server` folder (with venv activated), or set `PIPER_VOICE_PATH` to the full path of your `.onnx` file.

- **No sound**  
  Ensure **Piper (Hindi+EN)** is selected in the audiobook bar.
