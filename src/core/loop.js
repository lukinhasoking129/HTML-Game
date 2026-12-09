// Fixed-step game loop. Only startLoop touches the browser (requestAnimationFrame).
export const STEP = 1 / 60;

// Pure: how many fixed steps to run for this frame, and the leftover time.
export function advance(acc, frameDt, step = STEP, maxSteps = 5) {
  const total = acc + Math.min(Math.max(frameDt, 0), 0.25);
  const steps = Math.floor(total / step);
  if (steps > maxSteps) return { steps: maxSteps, acc: 0 }; // e.g. hidden tab: drop the backlog
  return { steps, acc: total - steps * step };
}

export function startLoop({ update, render }) {
  let acc = 0;
  let last = null;
  let running = true;
  let rafId = 0;

  const frame = (now) => {
    if (!running) return;
    if (last === null) last = now;
    const frameDt = (now - last) / 1000;
    last = now;
    const r = advance(acc, frameDt, STEP);
    acc = r.acc;
    for (let i = 0; i < r.steps; i++) update(STEP);
    render(acc / STEP);
    rafId = requestAnimationFrame(frame);
  };

  rafId = requestAnimationFrame(frame);
  return {
    stop() {
      running = false;
      cancelAnimationFrame(rafId);
    },
  };
}
