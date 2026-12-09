// Spatial hash grid: each entity lives in the cell of its centre.
// shortcut: cell keys pack cx and cy into 16 bits each, so cells must stay within +-32768 (world within +-2M at cellSize 64); widen the key if the world grows.
const keyOf = (cx, cy) => (cx & 0xffff) * 65536 + (cy & 0xffff);

export class SpatialGrid {
  constructor(cellSize = 64) {
    this.cellSize = cellSize;
    this.cells = new Map();
    this.maxRadius = 0;
  }

  clear() {
    this.cells.clear();
    this.maxRadius = 0;
  }

  insert(e) {
    const k = keyOf(Math.floor(e.x / this.cellSize), Math.floor(e.y / this.cellSize));
    let bucket = this.cells.get(k);
    if (!bucket) {
      bucket = [];
      this.cells.set(k, bucket);
    }
    bucket.push(e);
    if (e.radius > this.maxRadius) this.maxRadius = e.radius;
  }

  // Returns entities whose centre is within r + e.radius of (x, y).
  query(x, y, r, out = []) {
    const cs = this.cellSize;
    const reach = r + this.maxRadius;
    const x0 = Math.floor((x - reach) / cs);
    const x1 = Math.floor((x + reach) / cs);
    const y0 = Math.floor((y - reach) / cs);
    const y1 = Math.floor((y + reach) / cs);
    for (let cx = x0; cx <= x1; cx++) {
      for (let cy = y0; cy <= y1; cy++) {
        const bucket = this.cells.get(keyOf(cx, cy));
        if (!bucket) continue;
        for (const e of bucket) {
          const lim = r + e.radius;
          const dx = e.x - x;
          const dy = e.y - y;
          if (dx * dx + dy * dy <= lim * lim) out.push(e);
        }
      }
    }
    return out;
  }

  // Closest match from query(x, y, maxR), skipping entities rejected by filter.
  nearest(x, y, maxR, filter) {
    let best = null;
    let bestD = Infinity;
    for (const e of this.query(x, y, maxR)) {
      if (filter && !filter(e)) continue;
      const dx = e.x - x;
      const dy = e.y - y;
      const d = dx * dx + dy * dy;
      if (d < bestD) {
        bestD = d;
        best = e;
      }
    }
    return best;
  }
}
