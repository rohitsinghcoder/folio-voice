import type { ArticleBlock, BlockTiming, WordTiming } from "@/types/article";

export interface TranscribedWord {
  text: string;
  start: number;
  end: number;
}

interface SourceWord {
  raw: string;
  norm: string;
  blockId: string;
  wordIndexInBlock: number;
  weight: number;
}

function normalizeToken(word: string): string {
  return word
    .toLowerCase()
    .replace(/['’]s\b/g, "s")
    .replace(/[^a-z0-9]/g, "");
}

function estimateWeight(word: string): number {
  const letters = word.replace(/[^a-zA-Z0-9]/g, "").length;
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
      const annotations = Array.isArray(part?.annotations) ? part.annotations : [];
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

function tokenSimilarity(a: string, b: string): number {
  if (!a || !b) return 0;
  if (a === b) return 1;
  if (a.includes(b) || b.includes(a)) {
    return Math.min(a.length, b.length) / Math.max(a.length, b.length);
  }
  // Quick character overlap / prefix similarity for small ASR diffs (e.g., pretraining vs pre-training)
  const maxLen = Math.max(a.length, b.length);
  if (maxLen <= 2) return 0;
  let prefix = 0;
  const minLen = Math.min(a.length, b.length);
  while (prefix < minLen && a[prefix] === b[prefix]) prefix++;
  if (prefix / maxLen >= 0.65) return 0.75;
  return 0;
}

/**
 * Align transcribed word timestamps monotonically onto the exact original ArticleBlocks,
 * so the reader displays crisp original text (acronyms, model names, punctuation)
 * while highlighting every word in exact sync with the audio.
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
    const tokens = splitBlockWords(block.text);
    tokens.forEach((raw, idx) => {
      sourceWords.push({
        raw,
        norm: normalizeToken(raw),
        blockId: block.id,
        wordIndexInBlock: idx,
        weight: estimateWeight(raw),
      });
    });
  }

  if (sourceWords.length === 0) {
    return {
      wordTimings: [],
      blockTimings: [],
      alignmentSource: "estimated",
    };
  }

  // Fallback if transcribe returned too few words
  if (transcribed.length < Math.max(2, Math.floor(sourceWords.length * 0.25))) {
    return buildEstimatedAlignment(blocks, sourceWords, totalDuration);
  }

  const trNorm = transcribed.map((w) => normalizeToken(w.text));

  // Monotonic windowed alignment with anchor matching
  const matchedStart: Array<number | null> = new Array(sourceWords.length).fill(null);
  const matchedEnd: Array<number | null> = new Array(sourceWords.length).fill(null);

  let trCursor = 0;
  const maxLookahead = 14;
  const maxSrcLookahead = 6;

  for (let i = 0; i < sourceWords.length; i++) {
    const sw = sourceWords[i];
    if (!sw.norm) continue;

    // 1) Try matching sw against upcoming transcribed words
    let bestJ = -1;
    let bestScore = 0;
    const limitJ = Math.min(transcribed.length, trCursor + maxLookahead);

    for (let j = trCursor; j < limitJ; j++) {
      // Check exact or high similarity
      const sim = tokenSimilarity(sw.norm, trNorm[j]);
      // Prefer closer matches slightly
      const distPenalty = (j - trCursor) * 0.03;
      const score = sim - distPenalty;

      if (sim >= 0.72 && score > bestScore) {
        bestScore = score;
        bestJ = j;
        if (sim === 1 && j === trCursor) break;
      }

      // Check 2-word merge (e.g., "pretraining" -> "pre" + "training", "GPT-3.5" -> "GPT" + "3.5")
      if (j + 1 < limitJ) {
        const merged = trNorm[j] + trNorm[j + 1];
        const mergedSim = tokenSimilarity(sw.norm, merged);
        if (mergedSim >= 0.85 && mergedSim - distPenalty > bestScore) {
          matchedStart[i] = transcribed[j].start;
          matchedEnd[i] = transcribed[j + 1].end;
          trCursor = j + 2;
          bestJ = -2; // already handled
          break;
        }
      }
    }

    if (bestJ === -2) continue;

    if (bestJ !== -1) {
      // Guard against jumping far ahead when a closer source word actually owns bestJ
      let stolenByNext = false;
      if (bestJ - trCursor >= 3) {
        for (let k = i + 1; k < Math.min(sourceWords.length, i + maxSrcLookahead); k++) {
          if (sourceWords[k].norm === trNorm[trCursor]) {
            stolenByNext = true;
            break;
          }
        }
      }
      if (!stolenByNext) {
        matchedStart[i] = transcribed[bestJ].start;
        matchedEnd[i] = transcribed[bestJ].end;
        trCursor = bestJ + 1;
      }
    }
  }

  // Interpolate any unmatched words cleanly between neighboring anchors
  const safeDuration =
    totalDuration > 0
      ? totalDuration
      : transcribed[transcribed.length - 1]?.end || 1;

  const wordTimings: WordTiming[] = new Array(sourceWords.length);

  let idx = 0;
  while (idx < sourceWords.length) {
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

    // Find run of unmatched words [runStart .. runEnd]
    const runStart = idx;
    while (idx < sourceWords.length && matchedStart[idx] === null) {
      idx++;
    }
    const runEnd = idx - 1;

    const prevEnd = runStart > 0 ? wordTimings[runStart - 1].end : 0;
    const nextStart =
      idx < sourceWords.length && matchedStart[idx] !== null
        ? matchedStart[idx]!
        : safeDuration;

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
