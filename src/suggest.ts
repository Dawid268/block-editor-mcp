/** Edit distance, enough to turn "buton" into "button". */
function distance(a: string, b: string): number {
  let row = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i += 1) {
    const next = [i];
    for (let j = 1; j <= b.length; j += 1) {
      next.push(Math.min(row[j]! + 1, next[j - 1]! + 1, row[j - 1]! + (a[i - 1] === b[j - 1] ? 0 : 1)));
    }
    row = next;
  }
  return row[b.length]!;
}

/** "Similar: x." when something is close, otherwise the whole list. */
export function suggest(wanted: string, available: string[], label = 'Available'): string {
  const q = wanted.toLowerCase();
  const similar = q === '' ? [] : available.filter((name) => {
    const n = name.toLowerCase();
    return n.includes(q) || q.includes(n) || distance(q, n) <= Math.max(1, Math.floor(n.length / 4));
  });
  if (similar.length > 0) return `Similar: ${similar.join(', ')}.`;
  return `${label}: ${available.join(', ') || 'none'}.`;
}
