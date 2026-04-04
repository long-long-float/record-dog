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
