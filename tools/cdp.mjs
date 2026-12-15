// Shared helpers for the tools that drive a Chromium-based browser over the DevTools protocol.
import { spawnSync } from 'node:child_process';

export const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

// Polls the DevTools HTTP endpoint for a page target and returns its WebSocket URL.
// failed() may return an Error to stop early (for example when the browser process did not start).
export async function findPageTarget(port, timeoutMs = 10_000, failed = () => null) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    const err = failed();
    if (err) throw err;
    try {
      const targets = await (await fetch(`http://127.0.0.1:${port}/json`)).json();
      const page = targets.find((t) => t.type === 'page' && t.webSocketDebuggerUrl);
      if (page) return page.webSocketDebuggerUrl;
    } catch {
      // the browser is not listening yet
    }
    await sleep(200);
  }
  throw new Error(`no page target on port ${port} within ${timeoutMs / 1000} s`);
}

// Minimal CDP client: commands by id, and one-shot waits for events.
export function connect(wsUrl) {
  const ws = new WebSocket(wsUrl);
  const pending = new Map();
  const waiters = new Map();
  let nextId = 1;
  ws.onmessage = (ev) => {
    const msg = JSON.parse(ev.data);
    if (msg.id !== undefined) {
      const call = pending.get(msg.id);
      if (!call) return;
      pending.delete(msg.id);
      if (msg.error) call.reject(new Error(`${call.method}: ${msg.error.message}`));
      else call.resolve(msg.result);
    } else if (msg.method && waiters.has(msg.method)) {
      waiters.get(msg.method)();
      waiters.delete(msg.method);
    }
  };
  ws.onclose = () => {
    for (const call of pending.values()) call.reject(new Error('DevTools socket closed'));
    pending.clear();
  };
  const open = new Promise((resolve, reject) => {
    ws.onopen = resolve;
    ws.onerror = () => reject(new Error('could not open the DevTools socket'));
  });
  return {
    open,
    send(method, params = {}) {
      return new Promise((resolve, reject) => {
        const id = nextId++;
        pending.set(id, { resolve, reject, method });
        ws.send(JSON.stringify({ id, method, params }));
      });
    },
    once(event) {
      return new Promise((resolve) => waiters.set(event, resolve));
    },
    close() {
      ws.close();
    },
  };
}

// Kills a process and, on Windows, its children too (the browser starts helper processes).
export function killProcessTree(pid) {
  if (process.platform === 'win32') {
    spawnSync('taskkill', ['/PID', String(pid), '/T', '/F'], { stdio: 'ignore' });
  } else {
    try { process.kill(pid, 'SIGKILL'); } catch { /* already gone */ }
  }
}
