/**
 * Whole numbers for the parts of a total, so the parts add up to it. Rounding each part on its own does not: 5.5 and 4
 * round to 6 and 4 = 10, while the score, rounded once, goes up by 9 or 10 (largest-remainder rounding).
 */
export function shareOut(parts: Record<string, number>, total: number): Record<string, number> {
  const ids = Object.keys(parts);
  const out: Record<string, number> = Object.fromEntries(ids.map((id) => [id, Math.floor(parts[id])]));
  let left = total - ids.reduce((sum, id) => sum + out[id], 0);
  const byRemainder = [...ids].sort((a, b) => parts[b] - Math.floor(parts[b]) - (parts[a] - Math.floor(parts[a])));
  for (const id of byRemainder) {
    if (left <= 0) break;
    if (parts[id] - Math.floor(parts[id]) > 0) {
      out[id] += 1;
      left -= 1;
    }
  }
  return out;
}
