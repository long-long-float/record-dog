import { expect, test } from "vitest";
import { getTotalCoveredSeconds, mergeWorkBlocks } from "./time-ranges";

test("returns 0 for empty ranges", () => {
  expect(getTotalCoveredSeconds([])).toBe(0);
});

test("sums non-overlapping ranges", () => {
  expect(
    getTotalCoveredSeconds([
      { startTime: 60, endTime: 120 },
      { startTime: 180, endTime: 300 },
    ]),
  ).toBe(180);
});

test("merges overlapping and nested ranges", () => {
  expect(
    getTotalCoveredSeconds([
      { startTime: 60, endTime: 300 },
      { startTime: 120, endTime: 240 },
      { startTime: 180, endTime: 360 },
    ]),
  ).toBe(300);
});

test("ignores invalid ranges", () => {
  expect(
    getTotalCoveredSeconds([
      { startTime: 60, endTime: 60 },
      { startTime: 120, endTime: 90 },
      { startTime: 180, endTime: 240 },
    ]),
  ).toBe(60);
});

test("mergeWorkBlocks returns no blocks for empty ranges", () => {
  expect(mergeWorkBlocks([])).toEqual([]);
});

test("mergeWorkBlocks merges ranges continuous at minute granularity", () => {
  expect(
    mergeWorkBlocks([
      { startTime: 0, endTime: 610 },
      { startTime: 650, endTime: 1200 },
    ]),
  ).toEqual([{ startTime: 0, endTime: 1200 }]);
});

test("mergeWorkBlocks keeps ranges separated by a minute or more apart", () => {
  expect(
    mergeWorkBlocks([
      { startTime: 0, endTime: 1000 },
      { startTime: 1080, endTime: 2100 },
    ]),
  ).toEqual([
    { startTime: 0, endTime: 1000 },
    { startTime: 1080, endTime: 2100 },
  ]);
});

test("mergeWorkBlocks merges overlapping ranges regardless of order", () => {
  expect(
    mergeWorkBlocks([
      { startTime: 600, endTime: 1500 },
      { startTime: 0, endTime: 3000 },
    ]),
  ).toEqual([{ startTime: 0, endTime: 3000 }]);
});

test("mergeWorkBlocks excludes blocks of 15 minutes or less", () => {
  expect(
    mergeWorkBlocks([
      { startTime: 0, endTime: 900 },
      { startTime: 3600, endTime: 4501 },
    ]),
  ).toEqual([{ startTime: 3600, endTime: 4501 }]);
});

test("mergeWorkBlocks judges the 15 minutes after merging", () => {
  expect(
    mergeWorkBlocks([
      { startTime: 0, endTime: 600 },
      { startTime: 600, endTime: 1200 },
    ]),
  ).toEqual([{ startTime: 0, endTime: 1200 }]);
});

test("mergeWorkBlocks ignores invalid ranges", () => {
  expect(
    mergeWorkBlocks([
      { startTime: 60, endTime: 60 },
      { startTime: 5000, endTime: 1000 },
    ]),
  ).toEqual([]);
});
