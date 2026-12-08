const ALLOWED_STATIC_TAGS = new Set(['home', 'glossary', 'search-index']);
const DATASET_TAG_RE = /^dataset:[a-z0-9][a-z0-9-]{0,63}$/;

/** Perbandingan constant-time sederhana untuk runtime Edge/Workers tanpa bocor timing. */
export function constantTimeEqual(a: string, b: string): boolean {
  const enc = new TextEncoder();
  const aBytes = enc.encode(a);
  const bBytes = enc.encode(b);
  const maxLen = Math.max(aBytes.length, bBytes.length);
  let diff = aBytes.length ^ bBytes.length;
  for (let i = 0; i < maxLen; i++) {
    diff |= (aBytes[i] ?? 0) ^ (bBytes[i] ?? 0);
  }
  return diff === 0;
}

/** Memastikan tag revalidasi termasuk dalam daftar whitelist resmi SINERGI. */
export function isAllowedRevalidateTag(tag: string): boolean {
  return ALLOWED_STATIC_TAGS.has(tag) || DATASET_TAG_RE.test(tag);
}
