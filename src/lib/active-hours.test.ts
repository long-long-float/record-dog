import { expect, test } from "vitest";
import {
  createActiveRangeForDay,
  formatActiveHourLabel,
  normalizeActiveHours,
} from "./active-hours";

test("normalizes invalid active hours to defaults", () => {
  expect(normalizeActiveHours(18, 9)).toEqual({
    activeStartHour: 0,
    activeEndHour: 24,
  });
  expect(normalizeActiveHours(-1, 30)).toEqual({
    activeStartHour: 0,
    activeEndHour: 24,
  });
});

test("creates a daily active range from configured hours", () => {
  expect(createActiveRangeForDay(86_400, 9, 18)).toEqual({
    startTime: 118_800,
    endTime: 151_200,
  });
});

test("formats hour labels including the end-of-day value", () => {
  expect(formatActiveHourLabel(0)).toBe("00:00");
  expect(formatActiveHourLabel(9)).toBe("09:00");
  expect(formatActiveHourLabel(24)).toBe("24:00");
});
