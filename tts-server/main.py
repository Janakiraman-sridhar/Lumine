"""
Piper TTS server: lightweight, fast, local. Loads all .onnx voices in script dir (en, hi, ta, etc.).
Run: pip install -r requirements.txt && python download_voices.py && python main.py

Translation (Read in [language]): uses Argos first for all languages if packages are installed (offline, no rate limits).
Install packages for all languages: python install_translate_packages.py
Or specific: python install_translate_packages.py ta hi bn fr de es
Then restart the server. Unsupported pairs fall back to LibreTranslate then MyMemory.
"""
from __future__ import annotations

import io
import logging
import os
import base64
import asyncio
import struct
import wave
from contextlib import asynccontextmanager

from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import Response
from pydantic import BaseModel

from config import (
    PIPER_VOICE_PATH,
    PIPER_VOICE,
    PIPER_VOICES_CSV,
    PIPER_USE_CUDA,
    PIPER_AUTO_DOWNLOAD,
    HOST,
    PORT,
)

logging.basicConfig(level=logging.INFO)
logger = logging.getLogger(__name__)

# voices[lang] = PiperVoice for each loaded language; fallback to single "voice" if no multi-voice
voices: dict = {}
voice = None  # single-voice fallback
SAMPLE_RATE = 22050


def _reset_tts() -> None:
    """Clear loaded voices so load_tts() can reload (e.g. after downloading new voices)."""
    global voice, voices
    voice = None
    voices = {}

# Style/emotion -> (playback speed, volume gain). Strong differences so emotions are clear in every language.
STYLE_RATE: dict[str, float] = {
    "expressive": 1.18,
    "calm": 0.82,
    "neutral": 1.0,
    "warm": 0.90,
    "narrative": 0.88,
    "sad": 0.78,
    "cheerful": 1.12,
    "serious": 0.92,
    "dramatic": 1.05,
    "gentle": 0.75,
    "excited": 1.22,
    "storytelling": 0.90,
    "suspenseful": 0.85,
    "lyrical": 0.86,
}
STYLE_GAIN: dict[str, float] = {
    "expressive": 1.12,
    "calm": 0.88,
    "neutral": 1.0,
    "warm": 1.06,
    "narrative": 1.04,
    "sad": 0.90,
    "cheerful": 1.10,
    "serious": 1.02,
    "dramatic": 1.08,
    "gentle": 0.92,
    "excited": 1.14,
    "storytelling": 1.04,
    "suspenseful": 0.96,
    "lyrical": 1.06,
}


def _find_voice_path(name: str) -> str:
    script_dir = os.path.dirname(os.path.abspath(__file__))
    for sub in ("", "voices"):
        dir_path = os.path.join(script_dir, sub) if sub else script_dir
        path = os.path.join(dir_path, f"{name}.onnx")
        if os.path.isfile(path):
            return path
    local = os.path.join(os.path.expanduser("~"), ".local", "share", "piper")
    path = os.path.join(local, f"{name}.onnx")
    return path if os.path.isfile(path) else ""


def _lang_from_voice_id(voice_id: str) -> str:
    """Extract ISO 639-1 lang from Piper voice ID, e.g. en_US-lessac-medium -> en, hi_IN-pratham -> hi."""
    part = (voice_id or "").split("-")[0].strip()
    if "_" in part:
        return part.split("_")[0].lower()
    return part.lower() or "en"


def _try_load_voice_ids(voice_ids: list[str]) -> bool:
    """Load voices from list of Piper voice IDs. Returns True if at least one loaded."""
    try:
        from piper import PiperVoice
    except ImportError:
        return False
    for vid in voice_ids:
        path = _find_voice_path(vid)
        if not path:
            continue
        lang = _lang_from_voice_id(vid)
        if lang in voices:
            continue
        try:
            voices[lang] = PiperVoice.load(path, use_cuda=PIPER_USE_CUDA)
            logger.info("Loaded Piper voice %s -> lang %s (cuda=%s)", vid, lang, PIPER_USE_CUDA)
        except Exception as e:
            logger.warning("Failed to load %s: %s", vid, e)
    return len(voices) > 0


def _discover_and_load_onnx_voices(script_dir: str) -> None:
    """Load any .onnx files in script_dir that are not already loaded (so all downloaded voices appear in Read-in)."""
    try:
        from piper import PiperVoice
    except ImportError:
        return
    for name in os.listdir(script_dir):
        if not name.endswith(".onnx"):
            continue
        voice_id = name[:-5]
        lang = _lang_from_voice_id(voice_id)
        if lang in voices:
            continue
        path = os.path.join(script_dir, name)
        if not os.path.isfile(path):
            continue
        try:
            voices[lang] = PiperVoice.load(path, use_cuda=PIPER_USE_CUDA)
            logger.info("Loaded Piper voice %s -> lang %s (cuda=%s)", voice_id, lang, PIPER_USE_CUDA)
        except Exception as e:
            logger.warning("Failed to load %s: %s", voice_id, e)


def load_tts():
    global voice, voices
    if voice is not None or voices:
        return
    try:
        from piper import PiperVoice
    except ImportError:
        raise RuntimeError("Install Piper: pip install piper-tts")

    script_dir = os.path.dirname(os.path.abspath(__file__))
    voice_ids = [v.strip() for v in (PIPER_VOICES_CSV or "").split(",") if v.strip()]
    _try_load_voice_ids(voice_ids)
    _discover_and_load_onnx_voices(script_dir)

    if not voices and PIPER_AUTO_DOWNLOAD:
        try:
            from download_voices import download_default_voices
            logger.info("No voices found. Auto-downloading default voices (one per language)...")
            downloaded = download_default_voices(script_dir, force_redownload=False)
            if downloaded:
                voice_ids = downloaded
                _try_load_voice_ids(voice_ids)
                _discover_and_load_onnx_voices(script_dir)
        except Exception as e:
            logger.warning("Auto-download failed: %s", e)

    if not voices:
        if PIPER_VOICE_PATH and os.path.isfile(PIPER_VOICE_PATH):
            path = PIPER_VOICE_PATH
        else:
            path = _find_voice_path(PIPER_VOICE) or _find_voice_path("hi_IN-rohan-medium") or _find_voice_path("en_US-lessac-medium")
        if not path:
            raise RuntimeError(
                "No Piper voice found. Set PIPER_VOICES or PIPER_AUTO_DOWNLOAD=1, or run: python -m piper.download_voices en_US-lessac-medium"
            )
        logger.info("Loading Piper voice: %s (cuda=%s)", path, PIPER_USE_CUDA)
        voice = PiperVoice.load(path, use_cuda=PIPER_USE_CUDA)
    logger.info("Piper TTS ready. Loaded %d language(s): %s. Sample rate: %s", len(voices) or 1, list(voices.keys()) if voices else "default", SAMPLE_RATE)


def has_piper_voice(lang: str) -> bool:
    """True if Piper can serve this language (either has that voice or single fallback voice)."""
    if not lang:
        return bool(voice or voices)
    primary = (lang or "").strip().lower().split("-")[0]
    if voices and primary in voices:
        return True
    if voice and not voices:
        return True
    return False


def _voice_for_lang(lang: str | None):
    if not lang:
        lang = "en"
    requested = (lang or "en").split("-")[0].lower()
    if voices:
        v = voices.get(requested)
        used = requested
        if not v:
            v = voices.get("en")
            used = "en"
        if not v:
            v = voices.get("hi")
            used = "hi"
        if not v and voices:
            used = next(iter(voices.keys()))
            v = voices.get(used)
        if v:
            if used != requested:
                logger.info("TTS: requested lang %r not loaded, using %r", requested, used)
            return v
    if voice:
        return voice
    raise RuntimeError("TTS not loaded. Restart the server.")


def _apply_speed(wav_bytes: bytes, rate: float) -> bytes:
    """Change playback speed by rewriting WAV sample rate (same samples, different rate = slower/faster)."""
    if not wav_bytes or rate <= 0 or abs(rate - 1.0) < 0.001:
        return wav_bytes
    buf_in = io.BytesIO(wav_bytes)
    with wave.open(buf_in, "rb") as r:
        params = r.getparams()
        frames = r.readframes(params.nframes)
        orig_sr = params.framerate
    new_sr = int(round(orig_sr * rate))
    if new_sr <= 0:
        return wav_bytes
    buf_out = io.BytesIO()
    with wave.open(buf_out, "wb") as w:
        w.setnchannels(params.nchannels)
        w.setsampwidth(params.sampwidth)
        w.setframerate(new_sr)
        w.writeframes(frames)
    buf_out.seek(0)
    return buf_out.getvalue()


def _apply_gain(wav_bytes: bytes, gain: float) -> bytes:
    """Apply volume gain (e.g. 0.94 = calmer/softer, 1.06 = more present). 16-bit mono/stereo."""
    if not wav_bytes or gain <= 0 or abs(gain - 1.0) < 0.005:
        return wav_bytes
    buf_in = io.BytesIO(wav_bytes)
    with wave.open(buf_in, "rb") as r:
        params = r.getparams()
        frames = r.readframes(params.nframes)
        nchannels, sampwidth = params.nchannels, params.sampwidth
    if sampwidth != 2:
        return wav_bytes
    fmt = "<" + ("h" * (len(frames) // 2))
    samples = list(struct.unpack(fmt, frames))
    samples = [max(-32768, min(32767, int(s * gain))) for s in samples]
    frames = struct.pack(fmt, *samples)
    buf_out = io.BytesIO()
    with wave.open(buf_out, "wb") as w:
        w.setnchannels(nchannels)
        w.setsampwidth(sampwidth)
        w.setframerate(params.framerate)
        w.writeframes(frames)
    buf_out.seek(0)
    return buf_out.getvalue()


def synthesize_sync(text: str, lang: str | None = None, style: str | None = None, rate: float | None = None) -> bytes:
    text = (text or "").strip()
    if not text:
        return b""
    # Piper can produce invalid WAV (no channels) for very short input like "."; use minimal safe text
    if len(text) <= 2 and text.replace(".", "").strip() == "":
        text = "Hello"
    v = _voice_for_lang(lang)
    buf = io.BytesIO()
    with wave.open(buf, "wb") as wav_file:
        v.synthesize_wav(text, wav_file)
    buf.seek(0)
    wav_bytes = buf.getvalue()
    style_key = (style or "").strip().lower()
    gain = STYLE_GAIN.get(style_key, 1.0)
    # Use client rate when provided so speed control is same for all languages (Tamil, Malayalam, etc.)
    if rate is not None and rate > 0:
        playback_rate = max(0.5, min(2.0, float(rate)))
    else:
        playback_rate = STYLE_RATE.get(style_key, 1.0)
    if playback_rate != 1.0:
        wav_bytes = _apply_speed(wav_bytes, playback_rate)
    if gain != 1.0:
        wav_bytes = _apply_gain(wav_bytes, gain)
    return wav_bytes


@asynccontextmanager
async def lifespan(app: FastAPI):
    # Lazy load: TTS loads on first request so server starts fast
    logger.info("Startup: TTS will load on first request.")
    yield


app = FastAPI(title="Piper TTS (lightweight, multi-language)", lifespan=lifespan)
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


class TTSRequest(BaseModel):
    text: str
    description: str | None = None
    speaker_id: str | None = None
    lang: str | None = None  # e.g. "en", "hi" – pick voice for that language
    style: str | None = None  # expressive, calm, neutral, warm, narrative – applied as gain; rate from frontend
    rate: float | None = None  # playback speed (0.5–2). When set, same speed for all languages.


class BatchChunk(BaseModel):
    text: str
    description: str | None = None
    speaker_id: str | None = None
    lang: str | None = None
    style: str | None = None
    rate: float | None = None


class BatchTTSRequest(BaseModel):
    chunks: list[BatchChunk]
    lang: str | None = None  # same lang for whole batch if set
    style: str | None = None  # same style for whole batch if set
    rate: float | None = None  # same playback speed for whole batch


class DetectRequest(BaseModel):
    text: str


class TranslateRequest(BaseModel):
    q: str
    source: str = "en"
    target: str = "en"


class TranslateBatchRequest(BaseModel):
    chunks: list[str] = []
    source: str = "en"
    target: str = "en"


LIBRETRANSLATE_URL = os.environ.get("LIBRETRANSLATE_URL", "https://libretranslate.com/translate")
LINGVA_URL = os.environ.get("LINGVA_URL", "https://lingva.ml").rstrip("/")  # Fallback when MyMemory 429
MYMEMORY_BASE = "https://api.mymemory.translated.net/get"

# LibreTranslate public instance does not support Tamil (ta), Telugu (te), Malayalam (ml), Kannada (kn), etc.
# Targets it does support (from libretranslate.com/languages): en, hi, bn, ar, zh-Hans, zh-Hant, fr, de, es, ...
LIBRE_TARGETS = frozenset(
    "ar az bg bn ca cs da de el en eo es et eu fa fi fr ga gl he hi hu id it ja ko ky lt lv ms nb nl pl pt ro ru sk sl sq sr sv th tl tr uk ur vi zh-hans zh-hant".split()
)

# Single source of truth for "Read in [language]" dropdown: only languages we can translate to (Libre + MyMemory/Argos).
# Piper and Fast modes must show the same list; backend and frontend use this.
_translate_set = frozenset(
    ["en", "hi", "ta", "te", "kn", "ml", "bn", "mr", "gu", "pa", "or", "as", "ne", "ur", "zh"]  # Indic + zh
) | frozenset(
    "ar az bg ca cs da de el eo es et eu fa fi fr ga gl he hu id it ja ko ky lt lv ms nb nl pl pt ro ru sk sl sq sr sv th tl tr uk vi".split()
)
TRANSLATE_TARGETS = sorted(_translate_set)


# Argos package codes sometimes differ from ISO 639-1. Try these alternates when the app sends target lang.
ARGOS_TARGET_ALIASES: dict[str, list[str]] = {
    "pt": ["pt", "pb"],  # Portuguese (Brazil) package is en_pb
    "no": ["nb", "no"],  # Norwegian package is en_nb
    "zh-tw": ["zt", "zh"],  # Chinese traditional is en_zt
}


def _translate_via_argos_sync(q: str, source: str, target: str) -> str | None:
    """Use Argos Translate if the language pair is installed (offline, no rate limits). Returns None if unavailable."""
    import argostranslate.translate
    aliases = ARGOS_TARGET_ALIASES.get(target, [])
    targets_to_try = [target] + [a for a in aliases if a != target]
    for tgt in targets_to_try:
        if tgt == source:
            continue
        try:
            out = argostranslate.translate.translate(q.strip(), source, tgt)
            if out and (out or q).strip():
                return (out or q).strip()
        except Exception:
            continue
    return None


def _translate_via_mymemory_sync(q: str, source: str, target: str) -> str:
    """Fallback: MyMemory from server. On 429, wait 60s and retry once."""
    import time
    import requests
    from urllib.parse import quote
    langpair = f"{source}|{target}"
    url = f"{MYMEMORY_BASE}?q={quote(q)}&langpair={langpair}"
    for attempt in range(2):
        try:
            r = requests.get(url, timeout=30)
            if r.status_code == 429:
                if attempt == 0:
                    logger.info("MyMemory 429, waiting 60s before retry...")
                    time.sleep(60)
                    continue
                raise RuntimeError("MyMemory rate limit")
            r.raise_for_status()
            data = r.json()
            out = (data.get("responseData") or {}).get("translatedText") or ""
            return (out or q).strip()
        except RuntimeError:
            raise
        except Exception as e:
            logger.warning("MyMemory failed %s -> %s: %s", source, target, e)
            raise
    raise RuntimeError("MyMemory rate limit")


def _translate_via_lingva_sync(q: str, source: str, target: str) -> str | None:
    """Lingva (Google-based). Returns None if unavailable. Use when MyMemory hits 429."""
    import requests
    from urllib.parse import quote
    if not q or not q.strip():
        return None
    try:
        # Lingva API: GET /api/v1/{source}/{target}/{encoded_text}
        url = f"{LINGVA_URL}/api/v1/{source}/{target}/{quote(q.strip())}"
        r = requests.get(url, timeout=15)
        if r.status_code != 200:
            return None
        data = r.json()
        out = (data.get("translation") or "").strip()
        return out if out else None
    except Exception as e:
        logger.info("Lingva failed %s -> %s: %s", source, target, e)
        return None


def _translate_chunk_sync(q: str, source: str, target: str) -> str:
    """1) Argos (offline, if package installed) 2) LibreTranslate 3) MyMemory from server."""
    import requests
    if not q or not q.strip():
        return q
    src = (source or "en").strip().lower()[:10]
    tgt = (target or "en").strip().lower()[:10]
    if src == tgt:
        return q
    # 1) Argos Translate (offline, no rate limits) – install with: argospm install translate-en_ta
    argos_out = _translate_via_argos_sync(q, src, tgt)
    if argos_out:
        return argos_out
    # 2) LibreTranslate (supports hi, bn, etc. but not ta, ml, te, kn)
    tgt_lt = "zh-Hans" if tgt in ("zh", "zh-cn") else ("zh-Hant" if tgt == "zh-tw" else tgt)
    if tgt_lt.lower() in LIBRE_TARGETS:
        try:
            payload = {"q": q.strip(), "source": src, "target": tgt_lt}
            r = requests.post(LIBRETRANSLATE_URL, json=payload, headers={"Content-Type": "application/json"}, timeout=30)
            r.raise_for_status()
            data = r.json()
            out = (data.get("translatedText") or "").strip()
            if out:
                return out
        except Exception as e:
            logger.info("LibreTranslate failed for %s -> %s: %s", src, tgt, e)
    # 3) Lingva (Google-based; use when MyMemory 429)
    lingva_out = _translate_via_lingva_sync(q, src, tgt)
    if lingva_out:
        return lingva_out
    # 4) MyMemory from server (rate-limited; for Tamil etc. install Argos: python install_translate_packages.py ta ml)
    return _translate_via_mymemory_sync(q, src, tgt)


@app.post("/tts/translate")
async def tts_translate(req: TranslateRequest):
    """
    Translate text via Argos → LibreTranslate → MyMemory.
    Request: { q, source, target }. Response: { translatedText } or { translatedText, untranslated: true } when all services fail (rate limit, etc.).
    """
    q = (req.q or "").strip()
    if not q:
        return {"translatedText": ""}
    source = (req.source or "en").strip().lower()[:10]
    target = (req.target or "en").strip().lower()[:10]
    if source == target:
        return {"translatedText": q}
    try:
        loop = asyncio.get_event_loop()
        translated = await loop.run_in_executor(
            None, lambda: _translate_chunk_sync(q, source, target)
        )
        return {"translatedText": translated}
    except Exception as e:
        logger.warning("Translate error: %s", e)
        # Return 200 with original text so client can play in original language instead of showing 502
        return {"translatedText": q, "untranslated": True}


# Delay between batch translate chunks when using MyMemory (Tamil etc.). Argos has no rate limit.
BATCH_TRANSLATE_DELAY_SEC = 4.0
BATCH_TRANSLATE_BACKOFF_AFTER_429_SEC = 90.0


@app.post("/tts/translate-batch")
async def tts_translate_batch(req: TranslateBatchRequest):
    """
    Translate many chunks (e.g. for upload-time pre-translation). Returns list of translated strings.
    Server throttles to avoid MyMemory 429. For Tamil, use Pre-translate in small sections or install Argos.
    """
    chunks = [c for c in (req.chunks or []) if (c or "").strip()]
    if not chunks:
        return {"translated": []}
    source = (req.source or "en").strip().lower()[:10]
    target = (req.target or "en").strip().lower()[:10]
    if source == target:
        return {"translated": chunks}
    translated: list[str] = []
    for i, q in enumerate(chunks):
        if i > 0:
            await asyncio.sleep(BATCH_TRANSLATE_DELAY_SEC)
        try:
            loop = asyncio.get_event_loop()
            out = await loop.run_in_executor(None, lambda q=q: _translate_chunk_sync(q, source, target))
            translated.append(out)
        except Exception as e:
            logger.warning("Batch translate chunk %s failed: %s", i, e)
            translated.append(q)
            if "rate limit" in str(e).lower():
                await asyncio.sleep(BATCH_TRANSLATE_BACKOFF_AFTER_429_SEC)
    return {"translated": translated}


@app.post("/tts", response_class=Response)
async def tts(req: TTSRequest):
    load_tts()
    text = (req.text or "").strip()
    if not text:
        raise HTTPException(status_code=400, detail="text is required")
    lang = (req.lang or "").strip() or None
    style = (req.style or "").strip() or None
    rate = req.rate
    loop = asyncio.get_event_loop()
    wav = await loop.run_in_executor(None, lambda: synthesize_sync(text, lang, style, rate))
    return Response(content=wav, media_type="audio/wav")


@app.post("/tts/chunk", response_class=Response)
async def tts_chunk(req: TTSRequest):
    load_tts()
    text = (req.text or "").strip()
    if not text:
        raise HTTPException(status_code=400, detail="text is required")
    lang = (req.lang or "").strip() or None
    style = (req.style or "").strip() or None
    rate = req.rate
    loop = asyncio.get_event_loop()
    wav = await loop.run_in_executor(None, lambda: synthesize_sync(text, lang, style, rate))
    return Response(content=wav, media_type="audio/wav")


@app.post("/tts/batch")
async def tts_batch(req: BatchTTSRequest):
    load_tts()
    if not req.chunks:
        return {"audio_base64": [], "sample_rate": SAMPLE_RATE}
    texts = [(c.text or "").strip() for c in req.chunks if (c.text or "").strip()]
    batch_lang = (req.lang or "").strip() or None
    if not batch_lang and req.chunks and getattr(req.chunks[0], "lang", None):
        batch_lang = (req.chunks[0].lang or "").strip() or None
    batch_style = (req.style or "").strip() or None
    if not batch_style and req.chunks and getattr(req.chunks[0], "style", None):
        batch_style = (req.chunks[0].style or "").strip() or None
    batch_rate = req.rate
    loop = asyncio.get_event_loop()

    def run():
        return [synthesize_sync(t, batch_lang, batch_style, batch_rate) for t in texts]

    wav_list = await loop.run_in_executor(None, run)
    results = [base64.b64encode(w).decode("ascii") for w in wav_list]
    return {"audio_base64": results, "sample_rate": SAMPLE_RATE}


@app.post("/detect")
async def detect(req: DetectRequest):
    try:
        from langdetect import detect as lang_detect, LangDetectException
        code = lang_detect((req.text or "").strip()[:500])
        return {"lang": (code or "en").split("-")[0].lower()}
    except Exception:
        return {"lang": "en"}


@app.get("/health")
async def health():
    return {"status": "ok"}


@app.get("/tts/languages")
async def tts_languages():
    """Return list of loaded language codes (e.g. en, hi, ml, ta). Used by frontend for Read-in options."""
    load_tts()
    langs = set(voices.keys()) if voices else set()
    if not langs and voice:
        langs.add("default")
    return {"languages": sorted(langs) if langs else ["default"]}


@app.get("/tts/translate-languages")
async def tts_translate_languages():
    """Return language codes the server can translate to (LibreTranslate + MyMemory/Argos). Piper and Fast read-in dropdowns use only these."""
    return {"languages": TRANSLATE_TARGETS}


@app.post("/tts/download-voices")
async def tts_download_voices():
    """
    Download one medium voice per language from Hugging Face, then reload TTS.
    Use this when you only have a few languages (e.g. en, hi) and want more for Read-in.
    Returns the new list of loaded languages. May take 2–5 minutes.
    """
    script_dir = os.path.dirname(os.path.abspath(__file__))
    loop = asyncio.get_event_loop()

    def run() -> tuple[int, list[str]]:
        from download_voices import download_default_voices
        downloaded = download_default_voices(script_dir, force_redownload=False)
        _reset_tts()
        if downloaded:
            _try_load_voice_ids(downloaded)
            _discover_and_load_onnx_voices(script_dir)
        if not voices:
            load_tts()
        return len(downloaded), sorted(voices.keys()) if voices else ["default"]

    try:
        downloaded_count, lang_list = await asyncio.wait_for(
            loop.run_in_executor(None, run),
            timeout=600.0,
        )
    except asyncio.TimeoutError:
        raise HTTPException(status_code=504, detail="Download timed out (max 10 min). Try again or run download_voices.py locally.")
    except Exception as e:
        logger.exception("Download voices failed")
        raise HTTPException(status_code=500, detail=str(e))
    return {"downloaded": downloaded_count, "languages": lang_list}


@app.get("/speakers")
async def speakers():
    return {
        "speakers": {"default": "Piper (single voice)"},
        "default": "default",
    }


if __name__ == "__main__":
    import uvicorn
    uvicorn.run(app, host=HOST, port=PORT)
