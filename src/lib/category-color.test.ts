import { expect, test } from "vitest";
import {
  DEFAULT_CATEGORY_COLOR,
  getCategoryColor,
  normalizeCategoryColor,
} from "./category-color";

test("normalizes valid category colors", () => {
  expect(normalizeCategoryColor(" #A1B2C3 ")).toBe("#a1b2c3");
});

test("rejects invalid category colors", () => {
  expect(() => normalizeCategoryColor("green")).toThrow(
    "Invalid category color.",
  );
  expect(() => normalizeCategoryColor("#123")).toThrow(
    "Invalid category color.",
  );
});

test("falls back to the default category color", () => {
  expect(getCategoryColor()).toBe(DEFAULT_CATEGORY_COLOR);
  expect(getCategoryColor(null)).toBe(DEFAULT_CATEGORY_COLOR);
  expect(getCategoryColor("not-a-color")).toBe(DEFAULT_CATEGORY_COLOR);
});
