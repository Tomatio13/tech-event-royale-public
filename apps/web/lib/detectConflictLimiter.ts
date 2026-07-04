const MAX_CONCURRENT_DETECT_CONFLICT = 2;
const DETECT_CONFLICT_SLOT_WAIT_MS = 1_500;

type LimiterState = {
  active: number;
  waiters: Array<() => void>;
};

function getLimiterState(): LimiterState {
  const globalStore = globalThis as typeof globalThis & {
    __terDetectConflictLimiter?: LimiterState;
  };

  if (!globalStore.__terDetectConflictLimiter) {
    globalStore.__terDetectConflictLimiter = {
      active: 0,
      waiters: [],
    };
  }

  return globalStore.__terDetectConflictLimiter;
}

async function acquireSlot(timeoutMs: number): Promise<boolean> {
  const state = getLimiterState();
  if (state.active < MAX_CONCURRENT_DETECT_CONFLICT) {
    state.active += 1;
    return true;
  }

  return await new Promise<boolean>((resolve) => {
    let settled = false;
    let releaseWaiter: (() => void) | null = null;

    const timer = setTimeout(() => {
      if (settled) return;
      settled = true;
      if (releaseWaiter) {
        const index = state.waiters.indexOf(releaseWaiter);
        if (index >= 0) state.waiters.splice(index, 1);
      }
      resolve(false);
    }, timeoutMs);

    releaseWaiter = () => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      state.active += 1;
      resolve(true);
    };

    state.waiters.push(releaseWaiter);
  });
}

function releaseSlot(): void {
  const state = getLimiterState();
  state.active = Math.max(0, state.active - 1);
  const next = state.waiters.shift();
  if (next) next();
}

export async function withDetectConflictSlot<T>(
  task: () => Promise<T>,
): Promise<T | null> {
  const acquired = await acquireSlot(DETECT_CONFLICT_SLOT_WAIT_MS);
  if (!acquired) return null;

  try {
    return await task();
  } finally {
    releaseSlot();
  }
}
