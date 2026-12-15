import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseArgs, summarize, topFunctions } from '../tools/benchstats.mjs';

test('summarize gives mean, minimum and nearest-rank p95 without touching the input', () => {
  const values = Array.from({ length: 20 }, (_, i) => 20 - i); // 20..1, unsorted
  const s = summarize(values);
  assert.equal(s.mean, 10.5);
  assert.equal(s.min, 1);
  assert.equal(s.p95, 19); // 95% of 20 samples is the 19th smallest
  assert.equal(values[0], 20);
  assert.equal(summarize(Array.from({ length: 100 }, (_, i) => i + 1)).p95, 95);
});

test('summarize of an empty list is NaN', () => {
  const s = summarize([]);
  assert.ok(Number.isNaN(s.mean) && Number.isNaN(s.min) && Number.isNaN(s.p95));
});

test('topFunctions ranks by self time, skips engine rows and keeps file and line', () => {
  const frame = (functionName, url = '', lineNumber = -1) => ({ functionName, url, lineNumber });
  const profile = {
    nodes: [
      { id: 1, callFrame: frame('(idle)') },
      { id: 2, callFrame: frame('tick', 'http://127.0.0.1:9/src/a.js', 9) },
      { id: 3, callFrame: frame('other', 'http://127.0.0.1:9/src/b.js', 0) },
    ],
    samples: [2, 1, 2, 3],
    timeDeltas: [0, 2000, 3000, 1000, 4000], // microseconds; sample i lasts timeDeltas[i + 1]
  };
  const rows = topFunctions(profile, 20);
  assert.deepEqual(rows.map((r) => [r.name, r.ms, r.file, r.line]), [
    ['other', 4, 'src/b.js', 1],
    ['tick', 3, 'src/a.js', 10],
  ]);
  assert.equal(rows[0].pct, 40); // 4 ms of a 10 ms profile, idle included
});

test('parseArgs reads the bench options and rejects bad values', () => {
  assert.deepEqual(parseArgs([]), { seconds: 30, seed: 1, headless: false, profile: false });
  assert.deepEqual(parseArgs(['--seconds', '20', '--seed', '0', '--headless', '--profile']), {
    seconds: 20, seed: 0, headless: true, profile: true,
  });
  assert.throws(() => parseArgs(['--seconds', '0']));
  assert.throws(() => parseArgs(['--seed']));
  assert.throws(() => parseArgs(['--seconds', '2.5']));
  assert.throws(() => parseArgs(['--fast']));
});
