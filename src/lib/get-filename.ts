export function getFilename(path: string): string | null {
  const parts = path.split(/[/\\]/);
  if (parts.length === 0) {
    return null;
  }
  return parts[parts.length - 1];
}
