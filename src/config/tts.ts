/**
 * TTS API base URL for Piper backend.
 * Set VITE_TTS_API_URL in .env (e.g. http://localhost:8765).
 * On device use your machine's LAN IP.
 */

export function getTtsApiUrl(): string {
  const env = typeof import.meta !== 'undefined' && import.meta.env
    ? (import.meta.env as { VITE_TTS_API_URL?: string }).VITE_TTS_API_URL
    : undefined;
  return (env && env.trim()) || 'http://localhost:8765';
}

export const TTS_DEFAULT_DESCRIPTION =
  'A female speaker delivers slightly expressive and animated speech with a moderate speed and pitch. The recording is of very high quality, with the speaker\'s voice sounding clear and very close up.';
