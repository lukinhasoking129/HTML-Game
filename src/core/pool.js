// Object pool: objects are created once up front and reused; no allocation per frame.
export function createPool(factory, capacity) {
  const free = [];
  for (let i = 0; i < capacity; i++) free.push(factory());

  const items = []; // live objects only
  const indexOf = new Map(); // live object -> its index in items, for O(1) release

  return {
    items,
    spawn() {
      const obj = free.pop();
      if (obj === undefined) return null;
      indexOf.set(obj, items.length);
      items.push(obj);
      return obj;
    },
    release(obj) {
      const idx = indexOf.get(obj);
      if (idx === undefined) return; // not alive, ignore
      const last = items.pop();
      if (last !== obj) {
        items[idx] = last;
        indexOf.set(last, idx);
      }
      indexOf.delete(obj);
      free.push(obj);
    },
    get count() {
      return items.length;
    },
  };
}
