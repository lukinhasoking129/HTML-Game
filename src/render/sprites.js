// Loads the SVG sprites and pre-renders them at the exact pixel size they are drawn at.
export const WORLD_SCALE = 0.64; // world height of a sprite = viewBox height x this

export async function loadSprites(names) {
  const loaded = await Promise.all(
    names.map(async (name) => {
      const url = 'assets/' + name + '.svg';
      const res = await fetch(url);
      if (!res.ok) throw new Error('Could not load ' + url);
      const text = await res.text();
      const [, , vbW, vbH] = text.match(/viewBox="([^"]+)"/)[1].trim().split(/\s+/).map(Number);
      const img = new Image();
      img.src = url;
      await img.decode();
      return [name, { img, vbW, vbH }];
    }),
  );
  return new Map(loaded);
}

export function createSpriteCache(sprites, dpr) {
  const cache = new Map();

  const worldSize = (name) => {
    const s = sprites.get(name);
    const h = s.vbH * WORLD_SCALE;
    return { w: h * (s.vbW / s.vbH), h };
  };

  return {
    worldSize,
    // worldHeight is the sprite's height in world units; the canvas is drawn at its exact pixel size.
    get(name, worldHeight, zoom, white = false) {
      const s = sprites.get(name);
      const hPx = Math.max(1, Math.round(worldHeight * zoom * dpr));
      const key = name + '|' + hPx + '|' + white;
      let c = cache.get(key);
      if (c) return c;
      const wPx = Math.max(1, Math.round(hPx * (s.vbW / s.vbH)));
      c = document.createElement('canvas');
      c.width = wPx;
      c.height = hPx;
      const g = c.getContext('2d');
      g.drawImage(s.img, 0, 0, wPx, hPx);
      if (white) {
        g.globalCompositeOperation = 'source-in'; // keep the shape, paint it white
        g.fillStyle = '#ffffff';
        g.fillRect(0, 0, wPx, hPx);
      }
      cache.set(key, c);
      return c;
    },
    clear() {
      cache.clear();
    },
  };
}
