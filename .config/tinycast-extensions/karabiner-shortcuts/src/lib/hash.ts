const offsetBasis = 0x811c9dc5;
const prime = 0x01000193;

/**
 * Hashes a text with 32-bit FNV-1a over its UTF-16 code units and returns 8 hex digits. It keys
 * caches and stored state (family ids, the grouping cache), so it only has to be stable and fast,
 * not cryptographic.
 */
export function fnv1a(text: string): string {
  let hash = offsetBasis;
  for (let i = 0; i < text.length; i++) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, prime);
  }
  return (hash >>> 0).toString(16).padStart(8, "0");
}
