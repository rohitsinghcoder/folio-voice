import type { ArticleBlock, BlockTiming, WordTiming } from "@/types/article";

export interface TranscribedWord {
  text: string;
  start: number;
  end: number;
}

interface SourceWord {
  raw: string;
  norm: string;
  spokenAliases: string[];
  isStopword: boolean;
  blockId: string;
  wordIndexInBlock: number;
  weight: number;
}

const COMMON_STOPWORDS = new Set([
  "a",
  "an",
  "and",
  "are",
  "as",
  "at",
  "be",
  "by",
  "for",
  "from",
  "in",
  "is",
  "it",
  "of",
  "on",
  "or",
  "that",
  "the",
  "this",
  "to",
  "was",
  "were",
  "with",
]);

const NUMBER_WORDS: Record<string, string> = {
  "0": "zero",
  "1": "one",
  "2": "two",
  "3": "three",
  "4": "four",
  "5": "five",
  "6": "six",
  "7": "seven",
  "8": "eight",
  "9": "nine",
  "10": "ten",
  "11": "eleven",
  "12": "twelve",
  "13": "thirteen",
  "14": "fourteen",
  "15": "fifteen",
  "16": "sixteen",
  "17": "seventeen",
  "18": "eighteen",
  "19": "nineteen",
  "20": "twenty",
  "30": "thirty",
  "40": "forty",
  "50": "fifty",
  "60": "sixty",
  "70": "seventy",
  "80": "eighty",
  "90": "ninety",
  "100": "hundred",
  "1000": "thousand",
  "1st": "first",
  "2nd": "second",
  "3rd": "third",
  "4th": "fourth",
  "5th": "fifth",
};

const WORD_TO_NUMBER: Record<string, string> = Object.fromEntries(
  Object.entries(NUMBER_WORDS).map(([k, v]) => [v, k])
);

/**
 * Unicode-aware token normalization (preserves accented Latin, CJK, Cyrillic, Devanagari, etc.)
 */
export function normalizeToken(word: string): string {
  return word
    .normalize("NFKC")
    .toLowerCase()
    .replace(/['’]s\b/g, "s")
    .replace(/[^\p{L}\p{N}]/gu, "");
}

function buildSpokenAliases(raw: string, norm: string): string[] {
  const aliases: string[] = [];
  if (raw === "&") aliases.push("and");
  if (raw === "%" || raw.endsWith("%")) aliases.push("percent");
  if (raw.startsWith("$")) aliases.push("dollars", "dollar");
  if (norm && NUMBER_WORDS[norm]) aliases.push(NUMBER_WORDS[norm]);
  if (norm && WORD_TO_NUMBER[norm]) aliases.push(WORD_TO_NUMBER[norm]);
  if (/^e\.?g\.?$/i.test(raw)) aliases.push("example");
  if (/^i\.?e\.?$/i.test(raw)) aliases.push("that");
  if (/^vs\.?$/i.test(raw)) aliases.push("versus");
  if (/^fig\.?$/i.test(raw)) aliases.push("figure");
  if (/^dr\.?$/i.test(raw)) aliases.push("doctor");
  return aliases;
}

function estimateWeight(word: string): number {
  const letters = word.replace(/[^\p{L}\p{N}]/gu, "").length;
  let w = Math.max(1.5, letters * 0.65);
  if (/[.!?]["”']?$/.test(word)) w += 3.8;
  else if (/[,;:—–-]["”']?$/.test(word)) w += 1.6;
  return w;
}

export function splitBlockWords(text: string): string[] {
  return text.trim().split(/\s+/).filter(Boolean);
}

/**
 * Parse Google duration strings like "0s", "0.500s", "12.345s" into float seconds.
 */
export function parseOffsetSeconds(offset: unknown): number {
  if (typeof offset === "number" && Number.isFinite(offset)) return offset;
  if (typeof offset === "string") {
    const cleaned = offset.trim().replace(/s$/i, "");
    const num = Number.parseFloat(cleaned);
    if (Number.isFinite(num)) return num;
  }
  return 0;
}

/**
 * Extract TranscribedWord[] from a gemini-3.5-transcribe Interaction response.
 */
export function extractTranscribedWords(interaction: any): TranscribedWord[] {
  const words: TranscribedWord[] = [];
  const steps = Array.isArray(interaction?.steps) ? interaction.steps : [];

  for (const step of steps) {
    const contents = Array.isArray(step?.content) ? step.content : [];
    for (const part of contents) {
      const annotations = Array.isArray(part?.annotations)
        ? part.annotations
        : [];
      for (const ann of annotations) {
        if (ann?.type === "word_info" && typeof ann?.text === "string") {
          const start = parseOffsetSeconds(ann.start_offset);
          const end = Math.max(start, parseOffsetSeconds(ann.end_offset));
          words.push({
            text: ann.text,
            start,
            end,
          });
        }
      }
    }
  }

  return words;
}

function boundedEditDistance(a: string, b: string, maxDist: number): number {
  const lenA = a.length;
  const lenB = b.length;
  if (Math.abs(lenA - lenB) > maxDist) return maxDist + 1;

  let prev = new Array<number>(lenB + 1);
  let curr = new Array<number>(lenB + 1);
  for (let j = 0; j <= lenB; j++) prev[j] = j;

  for (let i = 1; i <= lenA; i++) {
    curr[0] = i;
    let rowMin = i;
    const chA = a[i - 1];
    for (let j = 1; j <= lenB; j++) {
      const cost = chA === b[j - 1] ? 0 : 1;
      const val = Math.min(
        prev[j] + 1,
        curr[j - 1] + 1,
        prev[j - 1] + cost
      );
      curr[j] = val;
      if (val < rowMin) rowMin = val;
    }
    if (rowMin > maxDist) return maxDist + 1;
    const tmp = prev;
    prev = curr;
    curr = tmp;
  }

  return prev[lenB];
}

function rawTokenSimilarity(a: string, b: string): number {
  if (!a || !b) return 0;
  if (a === b) return 1;

  const maxLen = Math.max(a.length, b.length);
  const minLen = Math.min(a.length, b.length);

  if (a.includes(b) || b.includes(a)) {
    const ratio = minLen / maxLen;
    if (ratio >= 0.55) return ratio;
  }

  if (maxLen <= 2) return 0;

  let prefix = 0;
  while (prefix < minLen && a[prefix] === b[prefix]) prefix++;
  if (prefix / maxLen >= 0.65) return 0.78;

  // Allow small ASR spelling diffs on longer technical terms / proper nouns
  if (maxLen >= 4) {
    const maxDist = maxLen >= 7 ? 2 : 1;
    const dist = boundedEditDistance(a, b, maxDist);
    if (dist <= maxDist) {
      return Math.max(0.65, 1 - dist / maxLen);
    }
  }

  return 0;
}

function sourceToTranscribedSimilarity(sw: SourceWord, trNorm: string): number {
  let best = rawTokenSimilarity(sw.norm, trNorm);
  if (best >= 0.99 || sw.spokenAliases.length === 0) return best;

  for (const alias of sw.spokenAliases) {
    const sim = rawTokenSimilarity(alias, trNorm);
    if (sim > best) best = sim;
  }
  return best;
}

const OP_NONE = 0;
const OP_SKIP_SRC = 1;
const OP_SKIP_TR = 2;
const OP_MATCH_1_1 = 3;
const OP_MATCH_1_2 = 4;
const OP_MATCH_2_1 = 5;

/**
 * Globally optimal banded Needleman–Wunsch alignment that maps transcribed word timestamps
 * monotonically onto the exact original ArticleBlocks.
 *
 * Handles:
 * - Technical expansions (numbers, symbols, acronyms) without stopword cursor hijacking
 * - 1-to-2 splits ("pretraining" <-> "pre" + "training", "GPT-4o" <-> "GPT" + "4o")
 * - 2-to-1 merges ("fine" + "tuning" <-> "finetuning")
 * - Non-Latin Unicode scripts & accented words
 * - Code blocks (skipped from spoken word sync cleanly)
 */
export function alignWordsToBlocks(
  blocks: ArticleBlock[],
  transcribed: TranscribedWord[],
  totalDuration: number
): {
  wordTimings: WordTiming[];
  blockTimings: BlockTiming[];
  alignmentSource: "gemini-transcribe" | "estimated";
} {
  const sourceWords: SourceWord[] = [];
  for (const block of blocks) {
    // Code blocks aren't sent to TTS narration
    if (block.type === "code") continue;
    const tokens = splitBlockWords(block.text);
    tokens.forEach((raw, idx) => {
      const norm = normalizeToken(raw);
      sourceWords.push({
        raw,
        norm,
        spokenAliases: buildSpokenAliases(raw, norm),
        isStopword: COMMON_STOPWORDS.has(norm),
        blockId: block.id,
        wordIndexInBlock: idx,
        weight: estimateWeight(raw),
      });
    });
  }

  if (sourceWords.length === 0) {
    return {
      wordTimings: [],
      blockTimings: computeBlockTimings(blocks, [], Math.max(1, totalDuration)),
      alignmentSource: "estimated",
    };
  }

  // Fallback if transcribe returned too few words
  if (transcribed.length < Math.max(2, Math.floor(sourceWords.length * 0.25))) {
    return buildEstimatedAlignment(blocks, sourceWords, totalDuration);
  }

  const N = sourceWords.length;
  const M = transcribed.length;
  const trNorm = transcribed.map((w) => normalizeToken(w.text));

  // Band width scales automatically with length skew so (N, M) is always centered in-band
  const halfBand = Math.min(Math.max(N, M), Math.max(44, Math.abs(M - N) + 32));
  const rowWidth = halfBand * 2 + 1;
  const baseJ = new Int32Array(N + 1);
  for (let i = 0; i <= N; i++) {
    baseJ[i] = Math.round((i * M) / N) - halfBand;
  }

  const NEG_INF = -1e9;
  const dp = new Float32Array((N + 1) * rowWidth);
  dp.fill(NEG_INF);
  const bt = new Uint8Array((N + 1) * rowWidth);

  const getScore = (i: number, j: number): number => {
    const col = j - baseJ[i];
    if (col < 0 || col >= rowWidth) return NEG_INF;
    return dp[i * rowWidth + col];
  };

  const setCell = (i: number, j: number, score: number, op: number) => {
    const col = j - baseJ[i];
    const idx = i * rowWidth + col;
    dp[idx] = score;
    bt[idx] = op;
  };

  const SKIP_SRC_PENALTY = 0.45;
  const SKIP_TR_PENALTY = 0.35;

  setCell(0, 0, 0, OP_NONE);
  const maxInitJ = Math.min(M, baseJ[0] + rowWidth - 1);
  for (let j = 1; j <= maxInitJ; j++) {
    setCell(0, j, -SKIP_TR_PENALTY * j, OP_SKIP_TR);
  }

  for (let i = 1; i <= N; i++) {
    const sw = sourceWords[i - 1];
    const swPrev = i >= 2 ? sourceWords[i - 2] : null;
    const jStart = Math.max(0, baseJ[i]);
    const jEnd = Math.min(M, baseJ[i] + rowWidth - 1);
    const skipSrcCost = sw.norm ? SKIP_SRC_PENALTY : 0.05;
    const matchWeight = sw.isStopword ? 1.65 : 2.65;

    for (let j = jStart; j <= jEnd; j++) {
      let bestScore = NEG_INF;
      let bestOp = OP_NONE;

      // 1) Skip source word
      const sSkipSrc = getScore(i - 1, j);
      if (sSkipSrc > NEG_INF / 2) {
        const cand = sSkipSrc - skipSrcCost;
        if (cand > bestScore) {
          bestScore = cand;
          bestOp = OP_SKIP_SRC;
        }
      }

      // 2) Skip transcribed word
      if (j >= 1) {
        const sSkipTr = getScore(i, j - 1);
        if (sSkipTr > NEG_INF / 2) {
          const cand = sSkipTr - SKIP_TR_PENALTY;
          if (cand > bestScore) {
            bestScore = cand;
            bestOp = OP_SKIP_TR;
          }
        }
      }

      // 3) 1-to-1 match
      if (j >= 1 && (sw.norm || sw.spokenAliases.length > 0)) {
        const sDiag = getScore(i - 1, j - 1);
        if (sDiag > NEG_INF / 2) {
          const sim = sourceToTranscribedSimilarity(sw, trNorm[j - 1]);
          if (sim >= 0.65) {
            const cand = sDiag + sim * matchWeight;
            if (cand > bestScore) {
              bestScore = cand;
              bestOp = OP_MATCH_1_1;
            }
          }
        }
      }

      // 4) 1-to-2 match (e.g., "pretraining" <-> "pre" + "training", "GPT-4o" <-> "GPT" + "4o")
      if (j >= 2 && sw.norm.length >= 4) {
        const s12 = getScore(i - 1, j - 2);
        if (s12 > NEG_INF / 2) {
          const mergedTr = trNorm[j - 2] + trNorm[j - 1];
          if (mergedTr.length >= 4) {
            const sim = rawTokenSimilarity(sw.norm, mergedTr);
            if (sim >= 0.82) {
              const cand = s12 + sim * 3.0;
              if (cand > bestScore) {
                bestScore = cand;
                bestOp = OP_MATCH_1_2;
              }
            }
          }
        }
      }

      // 5) 2-to-1 match (e.g., "fine" + "tuning" <-> "finetuning")
      if (i >= 2 && j >= 1 && swPrev && swPrev.norm && sw.norm) {
        const s21 = getScore(i - 2, j - 1);
        if (s21 > NEG_INF / 2 && trNorm[j - 1].length >= 4) {
          const mergedSrc = swPrev.norm + sw.norm;
          const sim = rawTokenSimilarity(mergedSrc, trNorm[j - 1]);
          if (sim >= 0.82) {
            const cand = s21 + sim * 3.0;
            if (cand > bestScore) {
              bestScore = cand;
              bestOp = OP_MATCH_2_1;
            }
          }
        }
      }

      setCell(i, j, bestScore, bestOp);
    }
  }

  // Backtrack optimal path from (N, M)
  const matchedStart: Array<number | null> = new Array(N).fill(null);
  const matchedEnd: Array<number | null> = new Array(N).fill(null);
  let matchedCount = 0;

  let bi = N;
  let bj = M;
  while (bi > 0 || bj > 0) {
    const col = bj - baseJ[bi];
    const op =
      col >= 0 && col < rowWidth ? bt[bi * rowWidth + col] : OP_NONE;

    if (op === OP_MATCH_1_1 && bi >= 1 && bj >= 1) {
      matchedStart[bi - 1] = transcribed[bj - 1].start;
      matchedEnd[bi - 1] = transcribed[bj - 1].end;
      matchedCount++;
      bi -= 1;
      bj -= 1;
    } else if (op === OP_MATCH_1_2 && bi >= 1 && bj >= 2) {
      matchedStart[bi - 1] = transcribed[bj - 2].start;
      matchedEnd[bi - 1] = transcribed[bj - 1].end;
      matchedCount++;
      bi -= 1;
      bj -= 2;
    } else if (op === OP_MATCH_2_1 && bi >= 2 && bj >= 1) {
      const trWord = transcribed[bj - 1];
      const w1 = sourceWords[bi - 2].weight;
      const w2 = sourceWords[bi - 1].weight;
      const splitRatio = w1 / (w1 + w2 || 1);
      const midTime = trWord.start + (trWord.end - trWord.start) * splitRatio;
      matchedStart[bi - 2] = trWord.start;
      matchedEnd[bi - 2] = Number(midTime.toFixed(3));
      matchedStart[bi - 1] = Number(midTime.toFixed(3));
      matchedEnd[bi - 1] = trWord.end;
      matchedCount += 2;
      bi -= 2;
      bj -= 1;
    } else if (op === OP_SKIP_SRC && bi >= 1) {
      bi -= 1;
    } else if (op === OP_SKIP_TR && bj >= 1) {
      bj -= 1;
    } else {
      // Defensive escape
      if (bi > 0) bi -= 1;
      else if (bj > 0) bj -= 1;
      else break;
    }
  }

  // If DP matched fewer than 25% of source words, fall back cleanly to estimated timing
  if (matchedCount < Math.max(2, Math.floor(N * 0.25))) {
    return buildEstimatedAlignment(blocks, sourceWords, totalDuration);
  }

  // Interpolate unmatched spans cleanly between neighboring monotonic anchors
  const safeDuration =
    totalDuration > 0
      ? totalDuration
      : transcribed[transcribed.length - 1]?.end || 1;

  const wordTimings: WordTiming[] = new Array(N);

  let idx = 0;
  while (idx < N) {
    if (matchedStart[idx] !== null && matchedEnd[idx] !== null) {
      wordTimings[idx] = {
        word: sourceWords[idx].raw,
        start: matchedStart[idx]!,
        end: matchedEnd[idx]!,
        blockId: sourceWords[idx].blockId,
        wordIndexInBlock: sourceWords[idx].wordIndexInBlock,
      };
      idx++;
      continue;
    }

    const runStart = idx;
    while (idx < N && matchedStart[idx] === null) {
      idx++;
    }
    const runEnd = idx - 1;

    const prevEnd = runStart > 0 ? wordTimings[runStart - 1].end : 0;
    const nextStart =
      idx < N && matchedStart[idx] !== null ? matchedStart[idx]! : safeDuration;

    const span = Math.max(0.05, nextStart - prevEnd);
    let totalWeight = 0;
    for (let k = runStart; k <= runEnd; k++) {
      totalWeight += sourceWords[k].weight;
    }

    let cursor = prevEnd;
    for (let k = runStart; k <= runEnd; k++) {
      const share = (sourceWords[k].weight / (totalWeight || 1)) * span;
      const wStart = cursor;
      const wEnd = Math.min(nextStart, cursor + share);
      wordTimings[k] = {
        word: sourceWords[k].raw,
        start: Number(wStart.toFixed(3)),
        end: Number(Math.max(wStart + 0.02, wEnd).toFixed(3)),
        blockId: sourceWords[k].blockId,
        wordIndexInBlock: sourceWords[k].wordIndexInBlock,
      };
      cursor = wEnd;
    }
  }

  const blockTimings = computeBlockTimings(blocks, wordTimings, safeDuration);
  return {
    wordTimings,
    blockTimings,
    alignmentSource: "gemini-transcribe",
  };
}

function buildEstimatedAlignment(
  blocks: ArticleBlock[],
  sourceWords: SourceWord[],
  totalDuration: number
): {
  wordTimings: WordTiming[];
  blockTimings: BlockTiming[];
  alignmentSource: "estimated";
} {
  const safeDuration = Math.max(1, totalDuration);
  const totalWeight = sourceWords.reduce((sum, w) => sum + w.weight, 0) || 1;
  let cursor = 0;

  const wordTimings: WordTiming[] = sourceWords.map((sw) => {
    const share = (sw.weight / totalWeight) * safeDuration;
    const start = cursor;
    const end = Math.min(safeDuration, cursor + share);
    cursor = end;
    return {
      word: sw.raw,
      start: Number(start.toFixed(3)),
      end: Number(Math.max(start + 0.02, end).toFixed(3)),
      blockId: sw.blockId,
      wordIndexInBlock: sw.wordIndexInBlock,
    };
  });

  const blockTimings = computeBlockTimings(blocks, wordTimings, safeDuration);
  return {
    wordTimings,
    blockTimings,
    alignmentSource: "estimated",
  };
}

function computeBlockTimings(
  blocks: ArticleBlock[],
  wordTimings: WordTiming[],
  totalDuration: number
): BlockTiming[] {
  const byBlock = new Map<string, { start: number; end: number }>();

  for (const wt of wordTimings) {
    const cur = byBlock.get(wt.blockId);
    if (!cur) {
      byBlock.set(wt.blockId, { start: wt.start, end: wt.end });
    } else {
      cur.start = Math.min(cur.start, wt.start);
      cur.end = Math.max(cur.end, wt.end);
    }
  }

  let lastEnd = 0;
  return blocks.map((b) => {
    const found = byBlock.get(b.id);
    if (found) {
      lastEnd = found.end;
      return {
        blockId: b.id,
        start: Number(found.start.toFixed(3)),
        end: Number(found.end.toFixed(3)),
      };
    }
    return {
      blockId: b.id,
      start: Number(lastEnd.toFixed(3)),
      end: Number(Math.min(totalDuration, lastEnd + 0.2).toFixed(3)),
    };
  });
}
