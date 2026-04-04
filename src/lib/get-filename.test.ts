import { expect, test } from "vitest";
import { getFilename } from "./get-filename";

test("extracts filename from path for Windows", () => {
  expect(getFilename("C:\\path\\to\\file.txt")).toBe("file.txt");
  expect(getFilename("C:\\")).toBeNull();
});

test("extracts filename from path for Unix", () => {
  expect(getFilename("/path/to/file.txt")).toBe("file.txt");
  expect(
    getFilename("/Applications/WezTerm.app/Contents/MacOS/wezterm-gui"),
  ).toBe("wezterm-gui");
  expect(getFilename("/")).toBeNull();
});

test("filename from filename", () => {
  expect(getFilename("file.txt")).toBe("file.txt");
});

test("handles empty string", () => {
  expect(getFilename("")).toBeNull();
});
