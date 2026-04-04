export function getFilename(path: string): string | null {
  const parts = path.split(/[/\\]/);
  const last = parts.pop();
  if (!last) {
    return null;
  }
  return last;
}
