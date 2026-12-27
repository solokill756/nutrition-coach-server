/** The outermost `{…}` in a model's reply, without code fences or words around it. Not parsed yet. */
export function extractJsonObject(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed) {
    return null;
  }

  // Plain searches: a regular expression for this took seconds on a fence that is never closed.
  const open = trimmed.indexOf("```");
  const close = open < 0 ? -1 : trimmed.indexOf("```", open + 3);
  const candidate = close < 0 ? trimmed : trimmed.slice(open + 3, close);
  const start = candidate.indexOf("{");
  const end = candidate.lastIndexOf("}");
  if (start < 0 || end <= start) {
    return null;
  }
  return candidate.slice(start, end + 1);
}
