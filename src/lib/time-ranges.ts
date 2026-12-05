export type TimeRange = {
  startTime: number;
  endTime: number;
};

export function getTotalCoveredSeconds(ranges: TimeRange[]): number {
  const sortedRanges = ranges
    .filter((range) => range.endTime > range.startTime)
    .sort(
      (left, right) =>
        left.startTime - right.startTime || left.endTime - right.endTime,
    );

  if (sortedRanges.length === 0) {
    return 0;
  }

  let totalSeconds = 0;
  let currentStart = sortedRanges[0].startTime;
  let currentEnd = sortedRanges[0].endTime;

  for (const range of sortedRanges.slice(1)) {
    if (range.startTime <= currentEnd) {
      currentEnd = Math.max(currentEnd, range.endTime);
      continue;
    }

    totalSeconds += currentEnd - currentStart;
    currentStart = range.startTime;
    currentEnd = range.endTime;
  }

  return totalSeconds + (currentEnd - currentStart);
}

const MIN_WORK_BLOCK_SECONDS = 15 * 60;

// 分単位で連続している範囲をまとめ、15分以下のブロックを除外する
export function mergeWorkBlocks(ranges: TimeRange[]): TimeRange[] {
  const sortedRanges = ranges
    .filter((range) => range.endTime > range.startTime)
    .sort((left, right) => left.startTime - right.startTime);

  if (sortedRanges.length === 0) {
    return [];
  }

  const merged: TimeRange[] = [];
  let current = { ...sortedRanges[0] };

  for (const range of sortedRanges.slice(1)) {
    if (Math.floor(current.endTime / 60) >= Math.floor(range.startTime / 60)) {
      current.endTime = Math.max(current.endTime, range.endTime);
      continue;
    }

    merged.push(current);
    current = { ...range };
  }
  merged.push(current);

  return merged.filter(
    ({ startTime, endTime }) => endTime - startTime > MIN_WORK_BLOCK_SECONDS,
  );
}
