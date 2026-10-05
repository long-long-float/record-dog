import { expect, test } from "vitest";
import { getWeekDays } from "./week";

function toDateStrings(days: Date[]): string[] {
  return days.map(
    (day) => `${day.getFullYear()}-${day.getMonth() + 1}-${day.getDate()}`,
  );
}

test("starts the week on Tuesday by default", () => {
  // 2026-10-05 is Monday
  const days = getWeekDays(new Date(2026, 9, 5, 13, 30));

  expect(toDateStrings(days)).toEqual([
    "2026-9-29",
    "2026-9-30",
    "2026-10-1",
    "2026-10-2",
    "2026-10-3",
    "2026-10-4",
    "2026-10-5",
  ]);
});

test("returns the same day first when the date is Tuesday", () => {
  const days = getWeekDays(new Date(2026, 9, 6, 23, 59));

  expect(toDateStrings(days)[0]).toBe("2026-10-6");
  expect(toDateStrings(days)[6]).toBe("2026-10-12");
});

test("returns days at midnight", () => {
  const days = getWeekDays(new Date(2026, 9, 7, 13, 30));

  for (const day of days) {
    expect(day.getHours()).toBe(0);
    expect(day.getMinutes()).toBe(0);
  }
});

test("supports other week start days", () => {
  const days = getWeekDays(new Date(2026, 9, 7), 0);

  expect(toDateStrings(days)[0]).toBe("2026-10-4");
});
