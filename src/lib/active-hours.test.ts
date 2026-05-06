import { expect, test } from "vitest";
import {
  createActiveRangeForDay,
  formatActiveHourLabel,
  isValidActiveHours,
  normalizeActiveHours,
} from "./active-hours";

test("normalizes invalid active hours to defaults", () => {
  expect(normalizeActiveHours(-1, 30)).toEqual({
    activeStartHour: 0,
    activeEndHour: 24,
  });
  expect(normalizeActiveHours(12, 12)).toEqual({
    activeStartHour: 0,
    activeEndHour: 24,
  });
});

test("normalizes wrapping active hours without falling back", () => {
  expect(normalizeActiveHours(18, 9)).toEqual({
    activeStartHour: 18,
    activeEndHour: 9,
  });
  expect(normalizeActiveHours(22, 6)).toEqual({
    activeStartHour: 22,
    activeEndHour: 6,
  });
});

test("creates a daily active range from configured hours", () => {
  expect(createActiveRangeForDay(86_400, 9, 18)).toEqual({
    startTime: 118_800,
    endTime: 151_200,
  });
});

test("creates a wrapping daily active range when start > end", () => {
  // start=22, end=6 → endTime = dayStart + (24+6)*3600 = 86_400 + 108_000 = 194_400
  expect(createActiveRangeForDay(86_400, 22, 6)).toEqual({
    startTime: 86_400 + 22 * 3600,
    endTime: 86_400 + 30 * 3600,
  });
});

test("formats hour labels including the end-of-day value", () => {
  expect(formatActiveHourLabel(0)).toBe("00:00");
  expect(formatActiveHourLabel(9)).toBe("09:00");
  expect(formatActiveHourLabel(24)).toBe("24:00");
});

test("formats hour labels beyond 24 for wrapping timelines", () => {
  expect(formatActiveHourLabel(25)).toBe("01:00");
  expect(formatActiveHourLabel(27)).toBe("03:00");
});

test("validates wrapping and equal active hours", () => {
  expect(isValidActiveHours(22, 6)).toBe(true);
  expect(isValidActiveHours(8, 8)).toBe(false);
});
