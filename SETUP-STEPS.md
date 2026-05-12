# TTS setup – step by step

Follow these in order. Use **two terminals**: one for the TTS server, one for the app.

---

## Part A: Basic setup (Piper TTS – English, Hindi, and more)

### Step 1: Open a terminal and go to the TTS server folder

```powershell
cd d:\LumineMobile\LumineMobile\LumineMobile\tts-server
```

### Step 2: Create a Python virtual environment

```powershell
python -m venv .venv
```

### Step 3: Activate the virtual environment

```powershell
.\.venv\Scripts\Activate.ps1
```

You should see `(.venv)` at the start of the line.

### Step 4: Install dependencies

```powershell
pip install -r requirements.txt
```

### Step 5: (Optional) Download voices manually

- **Option A – Let the server download voices:**  
  Skip this step. When you run the server (Step 7), it will auto-download one voice per language (English, Hindi, Malayalam, Nepali, Telugu, etc.) if none are found.

- **Option B – Download specific voices yourself:**  
  Example for English and Hindi:
  ```powershell
  python -m piper.download_voices en_US-lessac-medium
  python -m piper.download_voices hi_IN-rohan-medium
  ```

### Step 6: Start the TTS server

```powershell
python main.py
```

Wait until you see something like: **`Uvicorn running on http://0.0.0.0:8765`**.  
Leave this terminal open.

### Step 7: Open a second terminal for the frontend

```powershell
cd d:\LumineMobile\LumineMobile\LumineMobile
npm run dev
```

Wait until you see **`Local: http://localhost:5173/`**.

### Step 8: Set the TTS API URL (first time only)

- In the project root (`LumineMobile\LumineMobile\LumineMobile`) create or edit a file named **`.env`**.
- Add this line:
  ```text
  VITE_TTS_API_URL=http://localhost:8765
  ```
- If you use the app from another device (e.g. phone), use your PC’s IP instead:
  ```text
  VITE_TTS_API_URL=http://192.168.1.XXX:8765
  ```
- If you change `.env`, **restart the frontend** (stop with Ctrl+C, then run `npm run dev` again).

### Step 9: Open the app and test

1. In the browser go to **http://localhost:5173**
2. Open a book and turn on the audiobook / read-aloud.
3. In the player bar, set the first dropdown to **Piper (Hindi+EN)** (not “Fast”).
4. Choose **As written** or **Read in** and pick a language.
5. Press **Play**.

If you only had 2 languages before, click **Download more** next to the language dropdown (with **Read in** selected) to fetch more Piper voices; then click **Refresh**.

---

## Part B: Tamil (and other languages) with Google TTS

Use this only if you want **Tamil** or other languages that Piper doesn’t provide. You need a Google Cloud account and a service account key.

### Step B1: Create a Google Cloud project

1. Go to [Google Cloud Console](https://console.cloud.google.com)
2. Sign in and create a **new project** (or pick an existing one).
3. Note the **project name** or **ID**.

### Step B2: Enable the Text-to-Speech API

1. In the console, open **APIs & Services** → **Library**.
2. Search for **Cloud Text-to-Speech API**.
3. Open it and click **Enable**.

### Step B3: Create a service account and key

1. Go to **APIs & Services** → **Credentials**.
2. Click **Create credentials** → **Service account**.
3. Give it a name (e.g. `tts-server`) and click **Create and continue**.
4. (Optional) Add role **Cloud Text-to-Speech User**.
5. Click **Done**.
6. Open the new service account → **Keys** tab.
7. **Add key** → **Create new key** → **JSON** → **Create**.
8. Save the downloaded JSON file somewhere safe (e.g. `d:\LumineMobile\google-tts-key.json`).

### Step B4: Turn on billing (required for Cloud TTS)

1. In Google Cloud Console go to **Billing**.
2. Link a billing account to your project (there is a free tier; you may not be charged if usage is low).

### Step B5: Install dependencies (if not done in Part A)

In the **tts-server** folder, with the venv activated:

```powershell
cd d:\LumineMobile\LumineMobile\LumineMobile\tts-server
.\.venv\Scripts\Activate.ps1
pip install -r requirements.txt
```

(This installs `google-cloud-texttospeech` as well.)

### Step B6: Set environment variables and run the server

**Option 1 – Set for current session (PowerShell):**

```powershell
$env:GOOGLE_APPLICATION_CREDENTIALS = "d:\LumineMobile\google-tts-key.json"
$env:GOOGLE_TTS_ENABLED = "1"
python main.py
```

Replace `d:\LumineMobile\google-tts-key.json` with the real path to your JSON key file.

**Option 2 – Set permanently (Windows):**

1. Search **Environment variables** in Windows.
2. Under **User variables** click **New** and add:
   - Name: `GOOGLE_APPLICATION_CREDENTIALS`  
   - Value: full path to your JSON key file.
3. Add another:
   - Name: `GOOGLE_TTS_ENABLED`  
   - Value: `1`
4. Restart the terminal, then run `python main.py` from the tts-server folder.

### Step B7: Test Tamil in the app

1. Make sure the TTS server is running with the two env vars set (Step B6).
2. Open the app (http://localhost:5173), open a book, and use the audiobook bar.
3. Select **Piper (Hindi+EN)**.
4. Choose **Read in** and select **Tamil** (and/or other new languages).
5. Press **Play** – Tamil should be spoken using Google TTS.

---

## Quick checklist

| # | What to do |
|---|------------|
| 1 | Terminal 1: `cd tts-server` → activate venv → `pip install -r requirements.txt` → `python main.py` (wait for “running on 8765”). |
| 2 | Terminal 2: `cd LumineMobile\LumineMobile\LumineMobile` → `npm run dev` (wait for localhost:5173). |
| 3 | Create/edit `.env` with `VITE_TTS_API_URL=http://localhost:8765`. |
| 4 | Open http://localhost:5173, open a book, choose **Piper**, then Play. |
| 5 | (Optional) In the app: **Read in** → **Download more** → **Refresh** to get more Piper languages. |
| 6 | (Optional, for Tamil) Create Google Cloud project, enable TTS API, create service account key (JSON), set `GOOGLE_APPLICATION_CREDENTIALS` and `GOOGLE_TTS_ENABLED=1`, then run `python main.py`. |

---

## Troubleshooting

- **“TTS server not reachable”**  
  Start the backend in Terminal 1 and wait for `Uvicorn running on http://0.0.0.0:8765`. Ensure `.env` has `VITE_TTS_API_URL=http://localhost:8765` and restart the frontend after changing `.env`.

- **“No Piper voice found”**  
  Run `python main.py` once and let it auto-download voices, or run `python -m piper.download_voices en_US-lessac-medium` (and others) inside `tts-server` with venv activated.

- **Only English and Hindi in “Read in”**  
  Click **Download more** next to the language list (with **Read in** selected), wait 2–5 minutes, then click **Refresh**. Or run `python download_voices.py` in the `tts-server` folder, then restart the server.

- **Tamil not working / still English**  
  For Tamil you need Part B (Google TTS): create the key, set `GOOGLE_APPLICATION_CREDENTIALS` and `GOOGLE_TTS_ENABLED=1`, then restart `python main.py`.

- **No sound**  
  Ensure **Piper (Hindi+EN)** is selected in the audiobook bar (not “Fast”) when using the server.
