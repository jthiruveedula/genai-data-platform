/**
 * A hashing vectoriser — the honest half of /sandbox/'s embedding step.
 *
 * This is a real, classical text-vectorisation technique (the "hashing trick",
 * as in scikit-learn's HashingVectorizer): hash each word into one of a fixed
 * number of buckets, count, L2-normalise, compare with cosine. It is real
 * vector maths on a real unit vector. It is also purely *lexical* — it has
 * never seen a training corpus and knows nothing about meaning, so "car" and
 * "automobile" are as unrelated to it as "car" and "Tuesday".
 *
 * That gap is the point. The sandbox labels this as illustrative and invites
 * the visitor to search for a synonym and watch the ranking collapse, which is
 * the whole reason Module 20 reaches for a learned embedding model instead.
 * Presenting this as a production embedding would be exactly the unsourced
 * claim `validation/sources.yaml` exists to keep off this site.
 */

/** Small enough to render as a legible strip of cells, big enough to rank. */
export const VECTOR_DIMS = 64;

/** FNV-1a, 32-bit. Deterministic across engines — the same text always maps to the same vector. */
function fnv1a(s: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

/** Lowercased word tokens. Unicode-aware, so it is not English-only. */
export function tokenize(text: string): string[] {
  return (text.toLowerCase().match(/[\p{L}\p{N}][\p{L}\p{N}'’]*/gu) ?? []);
}

/**
 * Hash `text` into a unit vector of `dims` dimensions. A second bit of the
 * hash picks the sign, which is the standard trick for keeping collisions from
 * systematically inflating a bucket.
 */
export function vectorize(text: string, dims = VECTOR_DIMS): number[] {
  const v = new Array<number>(dims).fill(0);
  for (const token of tokenize(text)) {
    const h = fnv1a(token);
    const bucket = h % dims;
    const sign = (h >>> 16) & 1 ? -1 : 1;
    v[bucket] += sign;
  }
  const norm = Math.sqrt(v.reduce((sum, x) => sum + x * x, 0));
  if (norm === 0) return v;
  return v.map((x) => x / norm);
}

/** Cosine similarity of two unit vectors — a real dot product, no shortcuts. */
export function cosine(a: number[], b: number[]): number {
  let dot = 0;
  const n = Math.min(a.length, b.length);
  for (let i = 0; i < n; i++) dot += a[i] * b[i];
  return dot;
}

/** How many dimensions actually carry signal — the sparsity the strip shows. */
export function nonZeroCount(v: number[]): number {
  return v.reduce((n, x) => (x !== 0 ? n + 1 : n), 0);
}
