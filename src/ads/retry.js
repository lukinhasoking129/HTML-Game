// Tries again later, waiting longer each time: 5 s, 10 s, 20 s, up to 5 minutes. One try waits at a time.
export function createRetry({ first = 5000, longest = 300000 } = {}) {
  let wait = first;
  let timer = null;

  return {
    // Runs fn after the next wait. A try that is already waiting stays, and the new one is dropped.
    later(fn) {
      if (timer !== null) return;
      timer = setTimeout(() => {
        timer = null;
        fn();
      }, wait);
      wait = Math.min(longest, wait * 2);
    },
    // Call after a success: nothing waits, and the next failure starts from the shortest wait.
    reset() {
      clearTimeout(timer);
      timer = null;
      wait = first;
    },
  };
}
