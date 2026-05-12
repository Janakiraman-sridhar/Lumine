/**
 * Split text into sentences for TTS chunking.
 */

const SENTENCE_END = /[.!?।\n]+/g;

export function splitSentences(text: string, maxChunkChars: number = 300): string[] {
  const t = (text || '').trim();
  if (!t) return [];
  const parts = t.split(SENTENCE_END).map((p) => p.trim()).filter(Boolean);
  const chunks: string[] = [];
  let current = '';
  for (const p of parts) {
    const next = current ? `${current} ${p}` : p;
    if (next.length <= maxChunkChars) {
      current = next;
    } else {
      if (current) chunks.push(current);
      if (p.length > maxChunkChars) {
        chunks.push(...splitLong(p, maxChunkChars));
        current = '';
      } else {
        current = p;
      }
    }
  }
  if (current) chunks.push(current);
  return chunks;
}

function splitLong(s: string, max: number): string[] {
  const out: string[] = [];
  for (let i = 0; i < s.length; i += max) {
    out.push(s.slice(i, i + max));
  }
  return out;
}
