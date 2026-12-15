// Pure helpers for tools/bench.mjs: option parsing, summary statistics and the profile ranking.

// Parses the bench options; throws on unknown flags and on numbers that are not whole.
export function parseArgs(argv) {
  const opts = { seconds: 30, seed: 1, headless: false, profile: false };
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '--headless') {
      opts.headless = true;
    } else if (arg === '--profile') {
      opts.profile = true;
    } else if (arg === '--seconds' || arg === '--seed') {
      const min = arg === '--seconds' ? 1 : 0;
      const value = Number(argv[++i]);
      if (!Number.isInteger(value) || value < min) throw new Error(`${arg} needs a whole number, at least ${min}`);
      opts[arg.slice(2)] = value;
    } else {
      throw new Error(`unknown option: ${arg}`);
    }
  }
  return opts;
}

// Mean, minimum and 95th percentile (nearest rank) of a list; NaN for an empty list.
export function summarize(values) {
  if (values.length === 0) return { mean: NaN, min: NaN, p95: NaN };
  const sorted = [...values].sort((a, b) => a - b);
  const mean = sorted.reduce((sum, v) => sum + v, 0) / sorted.length;
  return { mean, min: sorted[0], p95: sorted[Math.ceil(0.95 * sorted.length) - 1] };
}

// Ranks a V8 CPU profile (the result of Profiler.stop) by self time. Engine rows such as "(idle)" are left out
// of the ranking but still count in the total, so a percentage is a share of the whole profile.
export function topFunctions(profile, count = 20) {
  const frames = new Map(profile.nodes.map((node) => [node.id, node.callFrame]));
  const rows = new Map();
  let total = 0;
  profile.samples.forEach((id, i) => {
    const ms = (profile.timeDeltas[i + 1] ?? 0) / 1000; // a sample lasts until the next one
    total += ms;
    const frame = frames.get(id);
    if (!frame || frame.functionName.startsWith('(')) return;
    const key = `${frame.functionName}|${frame.url}|${frame.lineNumber}`;
    const row = rows.get(key) ?? {
      name: frame.functionName || '(anonymous)',
      file: frame.url.replace(/^https?:\/\/[^/]+\//, '') || '-',
      line: frame.lineNumber >= 0 ? frame.lineNumber + 1 : null,
      ms: 0,
    };
    row.ms += ms;
    rows.set(key, row);
  });
  return [...rows.values()]
    .sort((a, b) => b.ms - a.ms)
    .slice(0, count)
    .map((row) => ({ ...row, pct: total > 0 ? (row.ms / total) * 100 : 0 }));
}
