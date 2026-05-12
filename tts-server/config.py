"""TTS server config: Piper (lightweight, fast, Hindi + English voices)."""
import os

# Path to Piper .onnx voice model. Download with: python -m piper.download_voices <voice_id>
# Examples: en_US-lessac-medium, hi_IN-rohan-medium (Hindi)
PIPER_VOICE_PATH = os.environ.get("PIPER_VOICE_PATH", "")
# If set, download this voice on first run (e.g. hi_IN-rohan-medium) and use it
PIPER_VOICE = os.environ.get("PIPER_VOICE", "hi_IN-rohan-medium")
# Comma-separated voice IDs to load (multiple languages). Download with: python -m piper.download_voices <id>
# Tamil: ta_IN-Valluvar-medium (downloaded by download_voices.py from community repo if not in rhasspy)
PIPER_VOICES_CSV = os.environ.get(
    "PIPER_VOICES",
    "en_US-lessac-medium,hi_IN-rohan-medium,ta_IN-Valluvar-medium,"
    "hi_IN-pratham-medium,hi_IN-priyamvada-medium,ml_IN-arjun-medium,ml_IN-meera-medium,"
    "ne_NP-chitwan-medium,ne_NP-google-medium",
)
PIPER_VOICE_EN = os.environ.get("PIPER_VOICE_EN", "en_US-lessac-medium")
PIPER_VOICE_HI = os.environ.get("PIPER_VOICE_HI", "hi_IN-rohan-medium")
# Use CUDA for Piper if available (requires onnxruntime-gpu)
PIPER_USE_CUDA = os.environ.get("PIPER_USE_CUDA", "0").strip().lower() in ("1", "true", "yes")
# If set, auto-download one medium voice per language at startup when no voices are found
PIPER_AUTO_DOWNLOAD = os.environ.get("PIPER_AUTO_DOWNLOAD", "1").strip().lower() in ("1", "true", "yes")
# Host/port
HOST = os.environ.get("TTS_HOST", "0.0.0.0")
PORT = int(os.environ.get("TTS_PORT", "8765"))
