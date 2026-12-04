/**
 * Given a click/tap coordinate inside a paragraph or caption container whose word
 * spans carry `data-word-idx="N"`, returns the exact nearest word index under
 * the pointer/thumb.
 *
 * Prevents mobile taps on inter-word spaces, line-height gaps, or block margins
 * from bubbling up with `wordIndex === undefined` and jumping back to word 0.
 */
export function findNearestWordIndex(
  container: HTMLElement | null,
  clientX: number,
  clientY: number
): number | undefined {
  if (!container) return undefined;
  const spans = container.querySelectorAll<HTMLElement>("[data-word-idx]");
  if (spans.length === 0) return undefined;

  let bestIdx: number | undefined;
  let bestScore = Number.POSITIVE_INFINITY;

  for (let i = 0; i < spans.length; i++) {
    const el = spans[i];
    const rect = el.getBoundingClientRect();
    if (rect.width === 0 && rect.height === 0) continue;

    const dx =
      clientX < rect.left
        ? rect.left - clientX
        : clientX > rect.right
        ? clientX - rect.right
        : 0;
    const dy =
      clientY < rect.top
        ? rect.top - clientY
        : clientY > rect.bottom
        ? clientY - rect.bottom
        : 0;

    // Weight vertical distance higher so taps stay locked to the intended line
    const score = dx * dx + dy * 3 * (dy * 3);
    if (score < bestScore) {
      bestScore = score;
      const parsed = Number.parseInt(el.dataset.wordIdx || "", 10);
      if (Number.isFinite(parsed)) {
        bestIdx = parsed;
      }
      if (score === 0) break;
    }
  }

  return bestIdx;
}
