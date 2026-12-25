// Smooth value noise. Pure: the same input always gives the same output.

// A number from 0 to 1 for a pair of whole numbers.
function hash(i, seed) {
  let h = (Math.imul(i, 374761393) + Math.imul(seed, 668265263)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967295;
}

const ease = (u) => u * u * (3 - 2 * u);

// Noise along a line, from -1 to 1: a new random value at each whole t, with a smooth curve between them.
export function noise1(t, seed = 0) {
  const i = Math.floor(t);
  const a = hash(i, seed);
  return (a + (hash(i + 1, seed) - a) * ease(t - i)) * 2 - 1;
}

// A square tile of size x size values from 0 to 1 whose edges meet, so it can repeat. cells: how many lumps fit across it;
// octaves: each one adds lumps half the size and half as strong.
export function noiseTile(size, cells, octaves, seed) {
  const out = new Float32Array(size * size);
  let total = 0;
  for (let o = 0, n = cells, amp = 1; o < octaves; o++, n *= 2, amp /= 2) {
    total += amp;
    const at = (x, y) => hash((y % n) * n + (x % n), seed + o);
    for (let j = 0; j < size; j++) {
      const v = (j / size) * n;
      const y0 = Math.floor(v);
      const fy = ease(v - y0);
      for (let i = 0; i < size; i++) {
        const u = (i / size) * n;
        const x0 = Math.floor(u);
        const fx = ease(u - x0);
        const top = at(x0, y0) * (1 - fx) + at(x0 + 1, y0) * fx;
        const low = at(x0, y0 + 1) * (1 - fx) + at(x0 + 1, y0 + 1) * fx;
        out[j * size + i] += (top * (1 - fy) + low * fy) * amp;
      }
    }
  }
  for (let i = 0; i < out.length; i++) out[i] /= total;
  return out;
}
