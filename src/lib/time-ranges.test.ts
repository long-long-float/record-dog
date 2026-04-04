import { expect, test } from "vitest";
import { getTotalCoveredSeconds } from "./time-ranges";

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
