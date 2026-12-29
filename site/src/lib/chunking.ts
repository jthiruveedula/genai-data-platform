/**
 * Real chunking, executed in the browser — the engine behind /sandbox/.
 *
 * Module 15 teaches fixed-size, recursive, semantic and layout-aware splitting
 * as concepts. This is the first two as runnable code, plus sentence-boundary
 * splitting, so the sandbox can show actual boundaries over a visitor's actual text instead of an
 * illustration of what boundaries would look like.
 *
 * Every span is a `[start, end)` character offset into the source string,
 * never a detached substring: the overlay has to paint boundaries *on the
 * original text*, which is impossible once a splitter has thrown its offsets
 * away — the reason most splitter implementations can't render what they did.
 */

export type Strategy = "fixed" | "recursive" | "sentence";

export interface Chunk {
  /** Inclusive character offset into the source text. */
  start: number;
  /** Exclusive character offset into the source text. */
  end: number;
  text: string;
  tokens: number;
}

export interface ChunkOptions {
  strategy: Strategy;
  /** Target maximum chunk length, in characters. */
  size: number;
  /** Requested overlap between adjacent chunks, in characters. */
  overlap: number;
}

/** A `[start, end)` half-open range. */
type Span = [number, number];

/**
 * Separator ladder for the recursive strategy, coarsest first — the same order
 * LangChain's RecursiveCharacterTextSplitter uses. The empty string is the
 * terminal case: "no natural break left, cut at the size limit".
 */
const SEPARATORS = ["\n\n", "\n", ". ", " ", ""] as const;

/**
 * A sentence terminator plus any closing punctuation, at a whitespace or
 * end-of-text boundary — or a bare newline, which ends a sentence in practice
 * even where the writer left the full stop off (headings, list items). CJK
 * terminators are included so a Japanese paragraph is not read as one
 * enormous sentence.
 */
const SENTENCE_END = /[.!?…。！？]+[)"'\]”’]*(?=\s|$)|\n+/gu;

/**
 * Codepoint ranges where one character is roughly one token for every current
 * BPE tokenizer — CJK ideographs, kana, Hangul. Everything else averages out
 * near the familiar ~4-characters-per-token rule of thumb.
 */
const CJK = /[　-〿぀-ヿ㐀-䶿一-鿿豈-﫿ｦ-ﾟ가-힯]/u;

/**
 * Character-ratio token estimate. Deliberately NOT a tokenizer: shipping a
 * real BPE vocabulary is a multi-megabyte download for a number only ever used
 * to answer "is this chunk roughly the right size", and it would still be the
 * wrong vocabulary for whichever model the visitor actually runs. Labelled as
 * an estimate everywhere it surfaces.
 */
export function estimateTokens(text: string): number {
  if (!text) return 0;
  let cjk = 0;
  let other = 0;
  // Iterating the string (rather than indexing it) walks codepoints, so an
  // emoji or any astral character counts once instead of twice.
  for (const ch of text) {
    if (CJK.test(ch)) cjk++;
    else other++;
  }
  return cjk + Math.ceil(other / 4);
}

/** Words, for the document meter. Unicode-aware, so not English-only. */
export function countWords(text: string): number {
  return (text.match(/[\p{L}\p{N}][\p{L}\p{N}'’-]*/gu) ?? []).length;
}

/**
 * Clamp control values to something the splitters can honour: a chunk holds at
 * least one character, and an overlap at or above the chunk size would make
 * the fixed splitter never advance.
 */
export function normalizeOptions(opts: ChunkOptions): ChunkOptions {
  const size = Math.max(1, Math.floor(opts.size));
  const overlap = Math.min(Math.max(0, Math.floor(opts.overlap)), size - 1);
  return { strategy: opts.strategy, size, overlap };
}

/** Fixed-size: cut every `size - overlap` characters, ignoring content. */
function fixedSpans(length: number, size: number, overlap: number): Span[] {
  const step = Math.max(1, size - overlap);
  const spans: Span[] = [];
  for (let start = 0; start < length; start += step) {
    const end = Math.min(length, start + size);
    spans.push([start, end]);
    if (end >= length) break;
  }
  return spans;
}

/**
 * Split `[start, end)` down the separator ladder until every piece fits in
 * `size`. Separators stay attached to the piece they end, so concatenating the
 * atoms reproduces the source exactly.
 */
function atomize(text: string, start: number, end: number, size: number, sepIndex: number): Span[] {
  if (end - start <= size) return [[start, end]];

  const sep = SEPARATORS[sepIndex];
  if (sep === undefined || sep === "") {
    const spans: Span[] = [];
    for (let s = start; s < end; s += size) spans.push([s, Math.min(end, s + size)]);
    return spans;
  }

  const pieces: Span[] = [];
  let cursor = start;
  let idx = text.indexOf(sep, cursor);
  while (idx !== -1 && idx < end) {
    const pieceEnd = Math.min(end, idx + sep.length);
    if (pieceEnd > cursor) pieces.push([cursor, pieceEnd]);
    cursor = pieceEnd;
    idx = text.indexOf(sep, cursor);
  }
  if (cursor < end) pieces.push([cursor, end]);

  // Separator absent, or it only handed back the range we came in with — drop
  // to the next, finer separator rather than recursing on ourselves forever.
  if (pieces.length <= 1) return atomize(text, start, end, size, sepIndex + 1);
  return pieces.flatMap(([s, e]) => atomize(text, s, e, size, sepIndex + 1));
}

/** Sentence spans across `[start, end)`, trailing whitespace absorbed. */
function sentenceSpans(text: string, start: number, end: number): Span[] {
  const spans: Span[] = [];
  const re = new RegExp(SENTENCE_END.source, SENTENCE_END.flags);
  re.lastIndex = start;
  let cursor = start;
  let m: RegExpExecArray | null;
  while ((m = re.exec(text)) !== null) {
    if (m.index >= end) break;
    let e = Math.min(end, m.index + m[0].length);
    while (e < end && /\s/.test(text[e])) e++;
    if (e > cursor) spans.push([cursor, e]);
    cursor = e;
    re.lastIndex = e;
    if (e >= end) break;
  }
  if (cursor < end) spans.push([cursor, end]);
  return spans;
}

/**
 * Greedily pack atoms into chunks of at most `size`, then begin the next chunk
 * at the atom boundary that gets closest to `overlap` characters WITHOUT
 * exceeding it.
 *
 * The consequence is deliberate, and the page states it: for the structural
 * strategies overlap snaps to whole units (paragraphs, sentences), so the
 * overlap you actually get is at most the overlap you asked for and is often
 * less. Only the fixed splitter hits the requested figure exactly, because
 * only the fixed splitter is willing to cut mid-word.
 */
function mergeAtoms(atoms: Span[], size: number, overlap: number): Span[] {
  if (atoms.length === 0) return [];
  const chunks: Span[] = [];
  const lastEnd = atoms[atoms.length - 1][1];
  let i = 0;

  while (i < atoms.length) {
    let j = i;
    let end = atoms[i][1];
    while (j + 1 < atoms.length && atoms[j + 1][1] - atoms[i][0] <= size) {
      j++;
      end = atoms[j][1];
    }
    chunks.push([atoms[i][0], end]);
    if (end >= lastEnd) break;

    let next = j + 1;
    if (overlap > 0) {
      for (let k = i + 1; k <= j; k++) {
        if (end - atoms[k][0] <= overlap) {
          next = k;
          break;
        }
      }
    }
    // `next` is always greater than `i`, so a pathological atom cannot stall
    // the loop.
    i = next;
  }

  return chunks;
}

/**
 * Never cut between the two halves of a surrogate pair. Every strategy works
 * in UTF-16 code units (as does every text splitter in the wild), so a cut can
 * land inside an emoji or any astral character and hand the embedding step a
 * lone surrogate. Snapping every boundary forward past a low surrogate costs a
 * chunk at most one character over its size limit and keeps coverage exact,
 * because adjacent boundaries snap identically.
 */
function snapForward(text: string, idx: number): number {
  const code = text.charCodeAt(idx);
  return code >= 0xdc00 && code <= 0xdfff ? idx + 1 : idx;
}

/** Split `text` into chunks. Pure, deterministic, no I/O. */
export function chunkText(text: string, opts: ChunkOptions): Chunk[] {
  const { strategy, size, overlap } = normalizeOptions(opts);
  if (text.length === 0) return [];

  let spans: Span[];
  if (strategy === "fixed") {
    spans = fixedSpans(text.length, size, overlap);
  } else if (strategy === "recursive") {
    spans = mergeAtoms(atomize(text, 0, text.length, size, 0), size, overlap);
  } else {
    // Sentences first; a single sentence longer than the limit falls back to
    // the word-then-character ladder rather than blowing the size budget.
    const atoms = sentenceSpans(text, 0, text.length).flatMap(([s, e]) =>
      e - s <= size ? ([[s, e]] as Span[]) : atomize(text, s, e, size, 3),
    );
    spans = mergeAtoms(atoms, size, overlap);
  }

  return spans
    .map(([rawStart, rawEnd]) => {
      const start = snapForward(text, rawStart);
      const end = snapForward(text, rawEnd);
      const slice = text.slice(start, end);
      return { start, end, text: slice, tokens: estimateTokens(slice) };
    })
    .filter((c) => c.end > c.start);
}

export interface Segment {
  start: number;
  end: number;
  text: string;
  /** Zero-based indices of every chunk covering this segment. */
  chunks: number[];
}

/**
 * Flatten (possibly overlapping) chunks into a non-overlapping run of segments
 * covering the whole text, each tagged with which chunks own it. This is what
 * lets the page paint boundaries over the visitor's real text, and show
 * overlap as text belonging to two chunks at once.
 */
export function overlaySegments(text: string, chunks: Chunk[]): Segment[] {
  if (text.length === 0) return [];
  if (chunks.length === 0) return [{ start: 0, end: text.length, text, chunks: [] }];

  const cuts = new Set<number>([0, text.length]);
  for (const c of chunks) {
    if (c.start > 0 && c.start < text.length) cuts.add(c.start);
    if (c.end > 0 && c.end < text.length) cuts.add(c.end);
  }
  const bounds = [...cuts].sort((a, b) => a - b);

  const segments: Segment[] = [];
  for (let i = 0; i < bounds.length - 1; i++) {
    const start = bounds[i];
    const end = bounds[i + 1];
    if (end <= start) continue;
    // ponytail: linear scan per segment. The textarea is capped, so chunk
    // counts stay in the low hundreds and an interval tree buys nothing.
    const owners: number[] = [];
    for (let c = 0; c < chunks.length; c++) {
      if (chunks[c].start < end && chunks[c].end > start) owners.push(c);
    }
    segments.push({ start, end, text: text.slice(start, end), chunks: owners });
  }
  return segments;
}

/** Characters carried by more than one chunk — the real storage cost of overlap. */
export function duplicatedChars(segments: Segment[]): number {
  return segments.reduce((sum, s) => (s.chunks.length > 1 ? sum + (s.end - s.start) : sum), 0);
}
