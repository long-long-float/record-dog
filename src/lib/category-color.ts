export const DEFAULT_CATEGORY_COLOR = "#22c55e";

const CATEGORY_COLOR_PATTERN = /^#[0-9a-f]{6}$/i;

export function normalizeCategoryColor(color: string): string {
  const normalized = color.trim();

  if (!CATEGORY_COLOR_PATTERN.test(normalized)) {
    throw new Error("カテゴリ色が不正です。");
  }

  return normalized.toLowerCase();
}

export function getCategoryColor(color?: string | null): string {
  if (!color) {
    return DEFAULT_CATEGORY_COLOR;
  }

  try {
    return normalizeCategoryColor(color);
  } catch {
    return DEFAULT_CATEGORY_COLOR;
  }
}
