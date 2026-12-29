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
 * the visitor to search for a synonym and watch the ranking stop meaning
 * anything (zero, or noise from unrelated words that share a bucket), which is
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

/**
 * Lowercased word tokens. Unicode-aware (combining marks included), so it is
 * not English-only. Possessives and closing quotes are dropped, so "night's"
 * and "night" are the same word.
 */
export function tokenize(text: string): string[] {
  return (text.toLowerCase().match(/[\p{L}\p{N}][\p{L}\p{M}\p{N}'’]*/gu) ?? []).map((t) => t.replace(/['’]+s?$/u, ""));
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

/**
 * Whether two texts have a word in common. A non-zero cosine does not prove
 * it: with only `VECTOR_DIMS` buckets, unrelated words regularly collide.
 */
export function sharesWord(a: string, b: string): boolean {
  const words = new Set(tokenize(a));
  return tokenize(b).some((t) => words.has(t));
}

export interface RankedChunk {
  /** Zero-based position in the document. */
  i: number;
  text: string;
  score: number;
}

/**
 * Describe a ranking (highest score first) without calling a hash collision a
 * match: the top chunk is a match only if it contains a word from the query.
 */
export function describeRanking(query: string, ranked: RankedChunk[]): string {
  if (ranked.length === 0) return "No chunks to search — the document is empty.";
  if (tokenize(query).length === 0) return `"${query}" contains no words to search for.`;

  const best = ranked[0];
  const sharing = ranked.filter((r) => sharesWord(query, r.text));
  if (sharing.length === 0) {
    const scores = ranked.some((r) => r.score !== 0)
      ? "the non-zero cosines are hash collisions, different words landing in the same bucket"
      : "every cosine is zero";
    return `No chunk shares a word with "${query}" — ${scores}. A learned embedding model could still find a related chunk; a word-counting one cannot.`;
  }
  if (sharing[0] === best && best.score > 0) {
    const present = new Set(tokenize(best.text));
    const missing = [...new Set(tokenize(query))].filter((t) => !present.has(t));
    const caveat = missing.length ? ` It does not contain: ${missing.join(", ")}.` : "";
    return `Top match for "${query}": chunk ${best.i + 1}, cosine ${best.score.toFixed(4)}.${caveat}`;
  }
  if (sharing[0] !== best) {
    return `Chunk ${best.i + 1} ranks first but shares no word with "${query}" \u2014 its score is a hash collision. The highest-ranked chunk that does is chunk ${sharing[0].i + 1}, cosine ${sharing[0].score.toFixed(4)}.`;
  }
  return `Chunk ${sharing[0].i + 1} shares a word with "${query}", but hash collisions distort its score (cosine ${sharing[0].score.toFixed(4)}), so this ranking is not reliable.`;
}
