"""
Auto-download Piper voices from rhasspy/piper-voices (Hugging Face).
One medium-quality voice per language so Read-in works for many languages without manual steps.
Tamil (ta) is not in rhasspy/piper-voices; we download it from community repo Jeyaram-K/piper-tamil-voice.
"""
from __future__ import annotations

import json
import logging
import os
from pathlib import Path
from urllib.request import urlopen

logger = logging.getLogger(__name__)

VOICES_JSON_URL = "https://huggingface.co/rhasspy/piper-voices/resolve/main/voices.json?download=true"
# Tamil voice from community (not in rhasspy/piper-voices). Files are in subfolder in repo.
TAMIL_VOICE_ID = "ta_IN-Valluvar-medium"
TAMIL_HF_REPO = "Jeyaram-K/piper-tamil-voice"
TAMIL_HF_ONNX = "ta_IN-Valluvar-medium/ta_IN-Valluvar-medium.onnx"
TAMIL_HF_JSON = "ta_IN-Valluvar-medium/ta_IN-Valluvar-medium.onnx.json"
# Prefer one medium voice per language (ISO 639-1). Fallback to first medium we find for that family.
DEFAULT_LANG_FAMILIES = [
    "en", "hi", "ta", "ml", "ne", "te", "ar", "de", "es", "fr", "it", "pt", "ru", "zh",
    "ja", "ko", "bn", "id", "nl", "pl", "tr", "el", "fa", "vi", "th", "uk", "cs", "sv", "da", "fi", "no",
]


def _get_voices_list() -> dict:
    """Fetch and parse voices.json from Hugging Face."""
    with urlopen(VOICES_JSON_URL, timeout=30) as resp:
        return json.load(resp)


def _pick_one_medium_per_family(voices_dict: dict) -> list[str]:
    """Return a list of voice IDs, one medium-quality per language family."""
    by_family: dict[str, list[tuple[str, str]]] = {}
    for key, data in voices_dict.items():
        if not isinstance(data, dict):
            continue
        lang = data.get("language") or {}
        family = (lang.get("family") or "").strip().lower()
        quality = (data.get("quality") or "").strip().lower()
        if not family or quality != "medium":
            continue
        by_family.setdefault(family, []).append((key, quality))
    result = []
    for family in DEFAULT_LANG_FAMILIES:
        if family not in by_family:
            continue
        # Prefer first medium (already filtered)
        chosen = by_family[family][0][0]
        result.append(chosen)
    return result


def _download_tamil_voice(download_dir: Path, force_redownload: bool = False) -> bool:
    """Download Tamil Piper voice (.onnx + .onnx.json) from community Hugging Face repo. Returns True if present or downloaded."""
    onnx_path = download_dir / f"{TAMIL_VOICE_ID}.onnx"
    json_path = download_dir / f"{TAMIL_VOICE_ID}.onnx.json"
    if onnx_path.is_file() and json_path.is_file() and not force_redownload:
        return True
    try:
        from huggingface_hub import hf_hub_download
    except ImportError:
        logger.warning("Install huggingface_hub to auto-download Tamil voice: pip install huggingface_hub")
        return False
    import shutil
    try:
        for filename in (TAMIL_HF_ONNX, TAMIL_HF_JSON):
            path = hf_hub_download(
                repo_id=TAMIL_HF_REPO,
                filename=filename,
                repo_type="dataset",
                local_dir=str(download_dir),
                force_download=force_redownload,
            )
            if path and os.path.isfile(path):
                src = Path(path)
                if src.resolve().parent != download_dir.resolve():
                    dest = download_dir / src.name
                    shutil.copy2(src, dest)
        if onnx_path.is_file():
            if not json_path.is_file():
                logger.warning("Tamil .onnx.json missing; Piper may fail to load. Re-run download_voices.py.")
            else:
                logger.info("Downloaded Tamil voice: %s (+ .onnx.json)", TAMIL_VOICE_ID)
            return True
    except Exception as e:
        logger.warning("Tamil voice download failed: %s. You can add Tamil manually.", e)
    return False


def download_default_voices(download_dir: Path | str, force_redownload: bool = False) -> list[str]:
    """
    Download one medium voice per language. Uses piper.download_voices.download_voice.
    Returns list of voice IDs that were successfully downloaded or already present.
    """
    try:
        from piper.download_voices import download_voice
    except ImportError:
        logger.warning("piper.download_voices not available; skip auto-download")
        return []

    download_dir = Path(download_dir)
    download_dir.mkdir(parents=True, exist_ok=True)

    try:
        voices_dict = _get_voices_list()
    except Exception as e:
        logger.warning("Could not fetch voices.json: %s", e)
        # Fallback fixed list (all known to exist in rhasspy/piper-voices)
        voice_ids = [
            "en_US-lessac-medium",
            "hi_IN-pratham-medium",
            "ml_IN-arjun-medium",
            "ne_NP-chitwan-medium",
            "te_IN-maya-medium",
            "ar_JO-kareem-medium",
            "de_DE-thorsten-medium",
            "es_ES-sharvard-medium",
            "fr_FR-siwis-medium",
            "it_IT-riccardo-medium",
            "pt_BR-faber-medium",
            "ru_RU-denis-medium",
        ]
    else:
        voice_ids = _pick_one_medium_per_family(voices_dict)
        if not voice_ids:
            voice_ids = ["en_US-lessac-medium", "hi_IN-pratham-medium"]

    # Tamil is not in rhasspy/piper-voices; download from community repo only (do not pass to piper.download_voice)
    tamil_ok = False
    has_ta = any((v or "").lower().startswith("ta_") for v in voice_ids)
    if not has_ta:
        tamil_ok = _download_tamil_voice(download_dir, force_redownload)

    downloaded = []
    for vid in voice_ids:
        try:
            download_voice(vid, download_dir, force_redownload=force_redownload)
            downloaded.append(vid)
        except Exception as e:
            logger.warning("Failed to download %s: %s", vid, e)
    if tamil_ok:
        downloaded.append(TAMIL_VOICE_ID)
    return downloaded


if __name__ == "__main__":
    import sys
    logging.basicConfig(level=logging.INFO)
    dest = Path(sys.argv[1]) if len(sys.argv) > 1 else Path(__file__).resolve().parent
    out = download_default_voices(dest, force_redownload="--force" in sys.argv)
    print(f"Downloaded or present: {len(out)} voices -> {dest}")
    for v in out:
        print(f"  {v}")
