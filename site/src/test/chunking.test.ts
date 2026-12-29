import { describe, expect, it } from 'vitest';
import {
  chunkText,
  countWords,
  duplicatedChars,
  estimateTokens,
  normalizeOptions,
  overlaySegments,
  type Strategy,
} from '../lib/chunking';
import { cosine, describeRanking, nonZeroCount, sharesWord, tokenize, vectorize, VECTOR_DIMS } from '../lib/hashvector';
import { SANDBOX_DOCS, SANDBOX_DEFAULTS } from '../data/sandboxDocs';

// The /sandbox/ page claims the chunking it renders is real. That claim is only
// as good as these invariants: a splitter that silently drops a paragraph, or
// reports an overlap it did not produce, would put an unsourced number on a
// site whose whole mechanic is sourced numbers. So the properties below are
// asserted across every strategy and every preloaded document rather than
// spot-checked on one happy path.
const STRATEGIES: Strategy[] = ['fixed', 'recursive', 'sentence'];

describe('estimateTokens', () => {
  it('is zero for empty input', () => {
    expect(estimateTokens('')).toBe(0);
  });

  it('uses the ~4-characters-per-token ratio for latin text', () => {
    expect(estimateTokens('abcd')).toBe(1);
    expect(estimateTokens('abcde')).toBe(2);
    expect(estimateTokens('a'.repeat(400))).toBe(100);
  });

  it('charges CJK roughly one token per character, not one per four', () => {
    // The naive chars/4 rule under-counts CJK by ~4x, which would make a
    // Japanese chunk look like it fits a budget it blows.
    expect(estimateTokens('東京都水道局')).toBe(6);
    expect(estimateTokens('한국어')).toBe(3);
  });

  it('counts an astral character once, not twice', () => {
    // '🙂' is two UTF-16 code units; iterating codepoints keeps it one unit of
    // text rather than inflating the estimate.
    expect(estimateTokens('🙂')).toBe(1);
    expect(estimateTokens('🙂🙂🙂🙂')).toBe(1);
  });
});

describe('countWords', () => {
  it('counts unicode words, not just ascii runs', () => {
    expect(countWords('')).toBe(0);
    expect(countWords('the policy renews')).toBe(3);
    expect(countWords("don't split contractions")).toBe(3);
    expect(countWords('café naïve')).toBe(2);
  });
});

describe('normalizeOptions', () => {
  it('keeps overlap strictly below size so the fixed splitter always advances', () => {
    expect(normalizeOptions({ strategy: 'fixed', size: 100, overlap: 100 }).overlap).toBe(99);
    expect(normalizeOptions({ strategy: 'fixed', size: 100, overlap: 5000 }).overlap).toBe(99);
  });

  it('floors a chunk at one character and an overlap at zero', () => {
    expect(normalizeOptions({ strategy: 'fixed', size: 0, overlap: -50 })).toEqual({
      strategy: 'fixed',
      size: 1,
      overlap: 0,
    });
  });
});

describe('chunkText — invariants that hold for every strategy', () => {
  const CASES = SANDBOX_DOCS.map((d) => [d.id, d.text] as const);

  for (const strategy of STRATEGIES) {
    for (const [id, text] of CASES) {
      for (const [size, overlap] of [
        [320, 60],
        [120, 0],
        [1200, 400],
        [40, 20],
      ] as const) {
        it(`${strategy}/${id} size=${size} overlap=${overlap}: covers the whole document, in order`, () => {
          const chunks = chunkText(text, { strategy, size, overlap });
          expect(chunks.length).toBeGreaterThan(0);
          expect(chunks[0].start).toBe(0);
          expect(chunks[chunks.length - 1].end).toBe(text.length);

          for (let i = 0; i < chunks.length; i++) {
            expect(chunks[i].end).toBeGreaterThan(chunks[i].start);
            expect(chunks[i].text).toBe(text.slice(chunks[i].start, chunks[i].end));
            if (i > 0) {
              // Starts advance, and no gap opens between one chunk's end and
              // the next chunk's start — every character is retrievable.
              expect(chunks[i].start).toBeGreaterThan(chunks[i - 1].start);
              expect(chunks[i].start).toBeLessThanOrEqual(chunks[i - 1].end);
            }
          }
        });

        it(`${strategy}/${id} size=${size} overlap=${overlap}: respects the size budget`, () => {
          for (const c of chunkText(text, { strategy, size, overlap })) {
            // +1: a boundary may snap forward by one code unit to avoid
            // splitting a surrogate pair. See snapForward in chunking.ts.
            expect(c.end - c.start).toBeLessThanOrEqual(size + 1);
          }
        });
      }
    }
  }

  it('returns nothing for empty input rather than one empty chunk', () => {
    for (const strategy of STRATEGIES) {
      expect(chunkText('', { strategy, size: 320, overlap: 60 })).toEqual([]);
    }
  });

  it('handles a single character', () => {
    for (const strategy of STRATEGIES) {
      expect(chunkText('x', { strategy, size: 320, overlap: 60 })).toEqual([
        { start: 0, end: 1, text: 'x', tokens: 1 },
      ]);
    }
  });

  it('terminates on a document far larger than the sandbox cap', () => {
    const huge = 'The premium is recalculated at renewal. '.repeat(4000); // ~160k chars
    for (const strategy of STRATEGIES) {
      const chunks = chunkText(huge, { strategy, size: 500, overlap: 100 });
      expect(chunks[chunks.length - 1].end).toBe(huge.length);
      expect(chunks.length).toBeLessThan(huge.length); // i.e. it made progress
    }
  });

  it('never cuts an astral character in half', () => {
    // A lone surrogate is not valid text: it renders as U+FFFD and would be
    // handed to the embedding step as garbage.
    const emoji = '🙂'.repeat(200);
    for (const strategy of STRATEGIES) {
      for (const c of chunkText(emoji, { strategy, size: 31, overlap: 7 })) {
        expect(c.text).not.toMatch(/[\uD800-\uDBFF](?![\uDC00-\uDFFF])/);
        expect(c.text).not.toMatch(/(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/);
      }
    }
  });

  it('chunks CJK text without needing whitespace to cut on', () => {
    const cjk = '保険料は更新時に再計算されます。'.repeat(30);
    for (const strategy of STRATEGIES) {
      const chunks = chunkText(cjk, { strategy, size: 100, overlap: 20 });
      expect(chunks.map((c) => c.text).join('').length).toBeGreaterThanOrEqual(cjk.length);
      expect(chunks[chunks.length - 1].end).toBe(cjk.length);
    }
  });
});

describe('chunkText — fixed', () => {
  const text = 'abcdefghij'.repeat(10); // 100 chars

  it('produces exactly the requested overlap, because it will cut mid-word', () => {
    const chunks = chunkText(text, { strategy: 'fixed', size: 30, overlap: 10 });
    expect(chunks.map((c) => [c.start, c.end])).toEqual([
      [0, 30],
      [20, 50],
      [40, 70],
      [60, 90],
      [80, 100],
    ]);
  });

  it('does not emit a duplicate trailing chunk when the text divides evenly', () => {
    const chunks = chunkText(text, { strategy: 'fixed', size: 25, overlap: 0 });
    expect(chunks.map((c) => [c.start, c.end])).toEqual([
      [0, 25],
      [25, 50],
      [50, 75],
      [75, 100],
    ]);
  });

  it('degrades to one chunk per character at the clamped extreme', () => {
    const chunks = chunkText('abcd', { strategy: 'fixed', size: 1, overlap: 99 });
    expect(chunks.map((c) => c.text)).toEqual(['a', 'b', 'c', 'd']);
  });
});

describe('chunkText — recursive', () => {
  it('prefers a paragraph break over a mid-sentence cut', () => {
    const doc = `${'a'.repeat(90)}\n\n${'b'.repeat(90)}\n\n${'c'.repeat(90)}`;
    const chunks = chunkText(doc, { strategy: 'recursive', size: 100, overlap: 0 });
    // Each 90-char paragraph fits; two do not. So every chunk is exactly one
    // paragraph, and no chunk mixes letters.
    expect(chunks).toHaveLength(3);
    for (const c of chunks) {
      expect(new Set(c.text.replace(/\s/g, '')).size).toBe(1);
    }
  });

  it('falls through to a hard cut when a single unbroken run exceeds the size', () => {
    const doc = 'z'.repeat(250);
    const chunks = chunkText(doc, { strategy: 'recursive', size: 100, overlap: 0 });
    expect(chunks.map((c) => c.end - c.start)).toEqual([100, 100, 50]);
  });

  it('snaps overlap to whole structural units, so actual overlap never exceeds the request', () => {
    const doc = SANDBOX_DOCS[1].text;
    const chunks = chunkText(doc, { strategy: 'recursive', size: 320, overlap: 60 });
    for (let i = 1; i < chunks.length; i++) {
      const actual = chunks[i - 1].end - chunks[i].start;
      expect(actual).toBeGreaterThanOrEqual(0);
      expect(actual).toBeLessThanOrEqual(60);
    }
  });
});

describe('chunkText — sentence', () => {
  it('cuts only at sentence boundaries while sentences fit the budget', () => {
    const doc = 'One fine day. Two fine days. Three fine days. Four fine days.';
    const chunks = chunkText(doc, { strategy: 'sentence', size: 30, overlap: 0 });
    for (const c of chunks) {
      expect(c.text.trim()).toMatch(/\.$/);
    }
  });

  it('treats a bare newline as a sentence end, which is what a heading really is', () => {
    const doc = 'Preconditions\nThe OCR must be up.\nStart the batch.';
    const chunks = chunkText(doc, { strategy: 'sentence', size: 20, overlap: 0 });
    // No full stop after the heading, yet it is still its own unit — and the
    // greedy packer only merges neighbours that fit, so all three survive.
    expect(chunks.map((c) => c.text.trim())).toEqual([
      'Preconditions',
      'The OCR must be up.',
      'Start the batch.',
    ]);
  });

  it('hard-splits a single sentence longer than the budget rather than blowing it', () => {
    const doc = `${'word '.repeat(60)}end.`;
    const chunks = chunkText(doc, { strategy: 'sentence', size: 80, overlap: 0 });
    expect(chunks.length).toBeGreaterThan(1);
    for (const c of chunks) expect(c.end - c.start).toBeLessThanOrEqual(81);
  });
});

describe('overlaySegments', () => {
  const text = 'abcdefghij'.repeat(10);

  it('partitions the text exactly — segments rejoin into the source', () => {
    const chunks = chunkText(text, { strategy: 'fixed', size: 30, overlap: 10 });
    const segments = overlaySegments(text, chunks);
    expect(segments.map((s) => s.text).join('')).toBe(text);
    for (let i = 1; i < segments.length; i++) {
      expect(segments[i].start).toBe(segments[i - 1].end);
    }
  });

  it('tags each segment with every chunk that owns it', () => {
    const chunks = chunkText(text, { strategy: 'fixed', size: 30, overlap: 10 });
    const segments = overlaySegments(text, chunks);
    for (const seg of segments) {
      for (const idx of seg.chunks) {
        expect(chunks[idx].start).toBeLessThanOrEqual(seg.start);
        expect(chunks[idx].end).toBeGreaterThanOrEqual(seg.end);
      }
      expect(seg.chunks.length).toBeGreaterThan(0);
    }
    // A 30/10 split over 100 chars overlaps in four 10-char windows.
    expect(segments.filter((s) => s.chunks.length > 1)).toHaveLength(4);
  });

  it('reports one whole segment, owned by nobody, when there are no chunks', () => {
    expect(overlaySegments(text, [])).toEqual([{ start: 0, end: 100, text, chunks: [] }]);
  });

  it('is empty for empty text', () => {
    expect(overlaySegments('', [])).toEqual([]);
  });

  it('counts duplicated characters as the real storage cost of overlap', () => {
    const chunks = chunkText(text, { strategy: 'fixed', size: 30, overlap: 10 });
    // Four overlap windows of ten characters each.
    expect(duplicatedChars(overlaySegments(text, chunks))).toBe(40);
    const noOverlap = chunkText(text, { strategy: 'fixed', size: 25, overlap: 0 });
    expect(duplicatedChars(overlaySegments(text, noOverlap))).toBe(0);
  });
});

describe('hashing vectoriser', () => {
  it('tokenizes unicode words and drops punctuation', () => {
    expect(tokenize('The policy renews — twice!')).toEqual(['the', 'policy', 'renews', 'twice']);
  });

  it('treats possessives and quoted words as the word itself', () => {
    expect(tokenize("the previous night's run, night’s end, the 'grace' period, don't")).toEqual([
      'the', 'previous', 'night', 'run', 'night', 'end', 'the', 'grace', 'period', "don't",
    ]);
  });

  it('keeps combining marks, so different words stay different', () => {
    expect(sharesWord('की', 'का')).toBe(false);
  });

  it('is deterministic: the same text always produces the same vector', () => {
    expect(vectorize('renewal premium notice')).toEqual(vectorize('renewal premium notice'));
  });

  it('returns a unit vector of the advertised width', () => {
    const v = vectorize('the premium is recalculated at renewal');
    expect(v).toHaveLength(VECTOR_DIMS);
    const norm = Math.sqrt(v.reduce((s, x) => s + x * x, 0));
    expect(norm).toBeCloseTo(1, 10);
  });

  it('returns an all-zero vector for text with no words, and scores it zero', () => {
    const v = vectorize('   ...   ');
    expect(nonZeroCount(v)).toBe(0);
    expect(cosine(v, vectorize('premium'))).toBe(0);
  });

  it('scores a chunk against itself at 1', () => {
    const v = vectorize(SANDBOX_DOCS[0].text.slice(0, 200));
    expect(cosine(v, v)).toBeCloseTo(1, 10);
  });

  it('ranks a lexical overlap above an unrelated string — real cosine, real ranking', () => {
    const chunk = vectorize('written notice is effective on the date it is received by the administrator');
    const overlapping = vectorize('when is written notice effective');
    const unrelated = vectorize('quarterly gpu capacity planning');
    expect(cosine(chunk, overlapping)).toBeGreaterThan(cosine(chunk, unrelated));
  });

  it('is blind to synonyms — the failure the page tells visitors to go and find', () => {
    // This assertion is the honest label made executable: a learned embedding
    // model would score these two as close. This vectoriser cannot, and the
    // page says so rather than pretending otherwise.
    const chunk = vectorize('the automobile was repaired');
    expect(cosine(chunk, vectorize('the car was fixed'))).toBeLessThanOrEqual(
      cosine(chunk, vectorize('the automobile was repaired')),
    );
    expect(cosine(vectorize('car'), vectorize('automobile'))).toBe(0);
  });
});

describe('ranking message', () => {
  const rank = (query: string, texts: string[]) =>
    texts
      .map((text, i) => ({ i, text, score: cosine(vectorize(query), vectorize(text)) }))
      .sort((a, b) => b.score - a.score);
  const policy = chunkText(SANDBOX_DOCS[0].text, SANDBOX_DEFAULTS).map((c) => c.text);

  it('names a top match only when that chunk contains a query word', () => {
    expect(describeRanking('administrator', rank('administrator', policy))).toMatch(/^Top match for "administrator"/);
  });

  it.each(['xylophone', 'banana', 'giraffe'])('calls out hash collisions for the absent word "%s"', (word) => {
    const ranked = rank(word, policy);
    expect(policy.some((t) => sharesWord(word, t))).toBe(false);
    expect(ranked.some((r) => r.score !== 0)).toBe(true);
    const message = describeRanking(word, ranked);
    expect(message).toContain('hash collisions');
    expect(message).not.toMatch(/Top match|every cosine is zero/);
  });

  it('says every cosine is zero only when it is', () => {
    expect(describeRanking('car', rank('car', ['automobile']))).toContain('every cosine is zero');
  });

  it('names the collision, and the real match below it', () => {
    const message = describeRanking('alpha', [
      { i: 0, text: 'unrelated', score: 0.35 },
      { i: 1, text: 'alpha beta', score: 0.2 },
    ]);
    expect(message).toMatch(/^Chunk 1 ranks first but shares no word/);
    expect(message).toContain('chunk 2, cosine 0.2000');
  });

  it('does not call a cancelled score a top match', () => {
    const message = describeRanking('alpha', [{ i: 0, text: 'alpha beta', score: 0 }]);
    expect(message).toMatch(/^Chunk 1 shares a word .* hash collisions distort/);
  });

  it('says which query words the top match lacks', () => {
    const message = describeRanking('the banana', [{ i: 0, text: 'the policy', score: 0.5 }]);
    expect(message).toMatch(/^Top match .* It does not contain: banana\.$/);
  });

  it('finds "night" in the runbook sample, which only says "night\'s"', () => {
    const doc = SANDBOX_DOCS.find((d) => d.text.includes("night's"))!;
    const texts = chunkText(doc.text, SANDBOX_DEFAULTS).map((c) => c.text);
    expect(describeRanking('night', rank('night', texts))).not.toContain('No chunk shares');
  });

  it('handles a query with no words and an empty document', () => {
    expect(describeRanking('!!!', rank('!!!', ['some text']))).toContain('no words');
    expect(describeRanking('word', [])).toContain('document is empty');
  });
});

describe('sandbox sample documents', () => {
  it('has unique ids and a default that resolves to one of them', () => {
    const ids = SANDBOX_DOCS.map((d) => d.id);
    expect(new Set(ids).size).toBe(ids.length);
    expect(ids).toContain(SANDBOX_DEFAULTS.docId);
  });

  it('keeps every sample short enough to chunk into more than one piece at the defaults', () => {
    for (const doc of SANDBOX_DOCS) {
      const chunks = chunkText(doc.text, {
        strategy: SANDBOX_DEFAULTS.strategy,
        size: SANDBOX_DEFAULTS.size,
        overlap: SANDBOX_DEFAULTS.overlap,
      });
      expect(chunks.length, doc.id).toBeGreaterThan(1);
    }
  });
});
