export interface WeightedBucketItem {
  pageIndex: number;
  sectionIndex: number;
  wordCount: number;
}

export interface MergedBucket<T extends WeightedBucketItem> {
  key: string;
  pageIndex: number;
  sectionIndex: number;
  totalWords: number;
  items: T[];
}

/**
 * Allocates `targetTotalWords` proportionally across buckets by word capacity using the
 * Largest Remainder Method (Hamilton apportionment), breaking remainder ties evenly across
 * the full document so early pages never receive systematically larger shares.
 */
export function allocateWordQuotasByBucket(
  capacities: number[],
  targetTotalWords: number
): number[] {
  const n = capacities.length;
  if (n === 0) return [];

  const safeCaps = capacities.map((c) => Math.max(0, Math.floor(Number.isFinite(c) ? c : 0)));
  const totalCap = safeCaps.reduce((sum, c) => sum + c, 0);
  const target = Math.max(0, Math.min(totalCap, Math.round(targetTotalWords)));

  if (target === 0 || totalCap === 0) {
    return new Array<number>(n).fill(0);
  }
  if (target === totalCap) {
    return [...safeCaps];
  }

  const quotas = new Array<number>(n).fill(0);
  const remainders: Array<{ index: number; rem: number; hasRoom: boolean }> = [];

  let allocated = 0;
  for (let i = 0; i < n; i++) {
    const cap = safeCaps[i];
    if (cap === 0) {
      remainders.push({ index: i, rem: -1, hasRoom: false });
      continue;
    }
    const raw = (cap / totalCap) * target;
    const base = Math.min(cap, Math.floor(raw));
    quotas[i] = base;
    allocated += base;
    remainders.push({
      index: i,
      rem: raw - Math.floor(raw),
      hasRoom: base < cap,
    });
  }

  let leftover = target - allocated;
  if (leftover <= 0) return quotas;

  // Compute an even-spread priority order so exact remainder ties distribute across the document
  // (e.g., pages 0, 3, 6 instead of pages 0, 1, 2)
  const spreadScore = (idx: number): number => {
    if (n <= 1) return 0;
    // Van der Corput-like deterministic bit-reversal / golden-ratio spacing in [0, 1)
    const frac = ((idx * 0.61803398875) % 1 + 1) % 1;
    return frac;
  };

  const candidates = remainders
    .filter((r) => r.hasRoom)
    .sort((a, b) => {
      const diff = b.rem - a.rem;
      if (Math.abs(diff) > 1e-9) return diff;
      return spreadScore(a.index) - spreadScore(b.index);
    });

  let cursor = 0;
  while (leftover > 0 && candidates.length > 0) {
    const pick = candidates[cursor % candidates.length];
    if (quotas[pick.index] < safeCaps[pick.index]) {
      quotas[pick.index] += 1;
      leftover -= 1;
    }
    cursor += 1;
    if (cursor > candidates.length * 4) break;
  }

  return quotas;
}

/**
 * Groups items into ordered `(pageIndex, sectionIndex)` buckets and merges very small
 * same-page sub-sections into an adjacent bucket on the same page to prevent tiny stub
 * highlights while guaranteeing every page remains its own independent bucket(s).
 */
export function groupItemsIntoPageSectionBuckets<T extends WeightedBucketItem>(
  items: T[],
  minWordsPerBucket = 45
): MergedBucket<T>[] {
  if (items.length === 0) return [];

  const byPage = new Map<number, Map<number, T[]>>();
  for (const item of items) {
    let secMap = byPage.get(item.pageIndex);
    if (!secMap) {
      secMap = new Map<number, T[]>();
      byPage.set(item.pageIndex, secMap);
    }
    const list = secMap.get(item.sectionIndex) ?? [];
    list.push(item);
    secMap.set(item.sectionIndex, list);
  }

  const pageIndices = [...byPage.keys()].sort((a, b) => a - b);
  const result: MergedBucket<T>[] = [];

  for (const pageIndex of pageIndices) {
    const secMap = byPage.get(pageIndex)!;
    const secIndices = [...secMap.keys()].sort((a, b) => a - b);

    const pageBuckets: MergedBucket<T>[] = secIndices.map((sectionIndex) => {
      const secItems = secMap.get(sectionIndex)!;
      const totalWords = secItems.reduce((sum, it) => sum + it.wordCount, 0);
      return {
        key: `${pageIndex}:${sectionIndex}`,
        pageIndex,
        sectionIndex,
        totalWords,
        items: [...secItems],
      };
    });

    if (pageBuckets.length <= 1 || minWordsPerBucket <= 0) {
      result.push(...pageBuckets);
      continue;
    }

    // Merge undersized same-page buckets into their adjacent neighbor on the same page
    const merged: MergedBucket<T>[] = [];
    for (const bucket of pageBuckets) {
      if (merged.length === 0) {
        merged.push(bucket);
        continue;
      }
      const prev = merged[merged.length - 1];
      if (prev.totalWords < minWordsPerBucket || bucket.totalWords < minWordsPerBucket) {
        prev.items.push(...bucket.items);
        prev.totalWords += bucket.totalWords;
      } else {
        merged.push(bucket);
      }
    }
    result.push(...merged);
  }

  return result;
}

/**
 * Selects whole sentence items evenly across all `(pageIndex, sectionIndex)` buckets using a
 * Bresenham cumulative-quota walk in document order.
 *
 * - Single-bucket documents pick strictly by highest `scoreOf` (preserving classic ranking).
 * - Multi-page / multi-section documents spread highlights evenly from first page/section
 *   through the last page/section proportionally by word count.
 * - Total highlighted words match `targetTotalWords` as closely as whole sentences permit.
 */
export function selectWholeSentencesEvenly<T extends WeightedBucketItem>(params: {
  buckets: MergedBucket<T>[];
  targetTotalWords: number;
  usedIds: Set<string>;
  getId: (item: T) => string;
  scoreOf: (item: T) => number;
  minScore?: number;
  preferOrderTieBreak?: (a: T, b: T) => number;
}): {
  selected: T[];
  assignedWords: number;
} {
  const {
    buckets,
    targetTotalWords,
    usedIds,
    getId,
    scoreOf,
    minScore = -Infinity,
    preferOrderTieBreak,
  } = params;

  const target = Math.round(targetTotalWords);
  if (target <= 0 || buckets.length === 0) {
    return { selected: [], assignedWords: 0 };
  }

  // Filter each bucket to unused, eligible-score items
  const availableByBucket: T[][] = buckets.map((b) =>
    b.items.filter((item) => !usedIds.has(getId(item)) && scoreOf(item) >= minScore)
  );
  const capacities = availableByBucket.map((list) =>
    list.reduce((sum, item) => sum + item.wordCount, 0)
  );
  const totalAvailable = capacities.reduce((sum, c) => sum + c, 0);
  if (totalAvailable === 0) {
    return { selected: [], assignedWords: 0 };
  }

  const effectiveTarget = Math.min(target, totalAvailable);

  const compareItems = (a: T, b: T): number => {
    const scoreDiff = scoreOf(b) - scoreOf(a);
    if (scoreDiff !== 0) return scoreDiff;
    if (preferOrderTieBreak) return preferOrderTieBreak(a, b);
    return 0;
  };

  // Single bucket fast path: preserve exact quality-ranked selection
  if (buckets.length === 1) {
    const ranked = [...availableByBucket[0]].sort(compareItems);
    const selected: T[] = [];
    let assigned = 0;
    for (const item of ranked) {
      if (assigned >= effectiveTarget) break;
      selected.push(item);
      usedIds.add(getId(item));
      assigned += item.wordCount;
    }
    return { selected, assignedWords: assigned };
  }

  // Proportional floating-point quota walk across buckets in document order (Bresenham distribution)
  const selected: T[] = [];
  const selectedByBucket = new Array<number>(buckets.length).fill(0);
  const quotas = allocateWordQuotasByBucket(capacities, effectiveTarget);
  const remainingLists = availableByBucket.map((list) => [...list].sort(compareItems));

  let cumulativeTarget = 0;
  let assigned = 0;

  for (let bIdx = 0; bIdx < buckets.length; bIdx++) {
    const cap = capacities[bIdx];
    if (cap === 0) continue;

    cumulativeTarget += quotas[bIdx];
    const remaining = remainingLists[bIdx];
    if (remaining.length === 0) continue;

    const bucketDesired = Math.max(0, cumulativeTarget - assigned);
    if (bucketDesired <= 0) continue;

    let bucketAssigned = 0;

    // Pick highest-scoring items inside this bucket until approaching bucketDesired
    while (remaining.length > 0) {
      const needed = bucketDesired - bucketAssigned;
      if (needed <= 0) break;

      // For the boundary pick, prefer the highest-scoring item that fits within or moves us
      // closer to bucketDesired than stopping (so a single huge sentence doesn't starve the next page)
      let bestIdx = -1;
      for (let i = 0; i < remaining.length; i++) {
        const wc = remaining[i].wordCount;
        const errIfSkip = Math.abs(needed);
        const errIfTake = Math.abs(needed - wc);
        if (wc <= needed || errIfTake < errIfSkip) {
          bestIdx = i;
          break;
        }
      }

      if (bestIdx === -1) break;

      const [chosen] = remaining.splice(bestIdx, 1);
      selected.push(chosen);
      usedIds.add(getId(chosen));
      bucketAssigned += chosen.wordCount;
      assigned += chosen.wordCount;
      selectedByBucket[bIdx] += chosen.wordCount;
    }
  }

  // Top-up pass: if whole-sentence rounding left us below effectiveTarget, fill from the
  // most under-represented buckets first (never dumping all leftover words on Page 1)
  while (assigned < effectiveTarget) {
    const shortfall = effectiveTarget - assigned;
    let bestBucketIdx = -1;
    let bestItemIdx = -1;
    let bestDeficitRatio = -Infinity;
    let bestScore = -Infinity;

    for (let bIdx = 0; bIdx < buckets.length; bIdx++) {
      const list = remainingLists[bIdx];
      if (list.length === 0) continue;

      const q = Math.max(1, quotas[bIdx]);
      const deficitRatio = (quotas[bIdx] - selectedByBucket[bIdx]) / q;

      // Choose the best-scoring item that doesn't wildly overshoot shortfall if a better fit exists
      let pickIdx = 0;
      if (shortfall > 0) {
        let foundFitting = -1;
        for (let i = 0; i < list.length; i++) {
          if (list[i].wordCount <= shortfall + 4) {
            foundFitting = i;
            break;
          }
        }
        if (foundFitting !== -1) {
          pickIdx = foundFitting;
        }
      }

      const itemScore = scoreOf(list[pickIdx]);
      if (
        deficitRatio > bestDeficitRatio + 1e-6 ||
        (Math.abs(deficitRatio - bestDeficitRatio) <= 1e-6 && itemScore > bestScore)
      ) {
        bestBucketIdx = bIdx;
        bestItemIdx = pickIdx;
        bestDeficitRatio = deficitRatio;
        bestScore = itemScore;
      }
    }

    if (bestBucketIdx === -1 || bestItemIdx === -1) break;

    const chosen = remainingLists[bestBucketIdx].splice(bestItemIdx, 1)[0];
    // Only take a boundary sentence if it gets us closer to effectiveTarget (or we have 0 words)
    if (
      assigned > 0 &&
      Math.abs(effectiveTarget - (assigned + chosen.wordCount)) > Math.abs(effectiveTarget - assigned)
    ) {
      break;
    }

    selected.push(chosen);
    usedIds.add(getId(chosen));
    assigned += chosen.wordCount;
    selectedByBucket[bestBucketIdx] += chosen.wordCount;
  }

  return { selected, assignedWords: assigned };
}

/**
 * Checks whether a parsed block marks a new logical document section (heading element or
 * heading-classed paragraph), allowing distribution helpers to track `(pageIndex, sectionIndex)`.
 */
export function isSectionHeadingBlock(openTag: string, lowerTag: string): boolean {
  return /^h[1-6]$/.test(lowerTag) || /\bdoc-h[1-6]\b/i.test(openTag);
}
