// Seeded PRNG (mulberry32): the same seed always gives the same sequence.
export function createRng(seed) {
  let a = seed >>> 0;

  const next = () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };

  const range = (lo, hi) => lo + (hi - lo) * next();
  const int = (lo, hiInclusive) => lo + Math.floor(next() * (hiInclusive - lo + 1));
  const pick = (arr) => arr[int(0, arr.length - 1)];
  const chance = (p) => next() < p;

  // entries: [item, weight][]; zero-weight items are never picked.
  const weighted = (entries) => {
    let total = 0;
    for (const [, w] of entries) total += w;
    let r = next() * total;
    let last;
    for (const [item, w] of entries) {
      if (w <= 0) continue;
      last = item;
      if (r < w) return item;
      r -= w;
    }
    return last; // float rounding fallback
  };

  return { next, range, int, pick, chance, weighted };
}
