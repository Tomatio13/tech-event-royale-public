/**
 * event-day-plan Skill の直接実行の並列制限（detectConflictLimiter.ts と対称）。
 *
 * OpenWeather/ES への同時リクエストを抑えるため、最大2並列・待ち1.5s の
 * 簡易セマフォ。溢れた場合は null を返し Planner 通常経路へフォールバックする。
 */
const MAX_CONCURRENT_EVENT_DAY_PLAN = 2;
const EVENT_DAY_PLAN_SLOT_WAIT_MS = 1_500;

type LimiterState = {
  active: number;
  waiters: Array<() => void>;
};

function getLimiterState(): LimiterState {
  const globalStore = globalThis as typeof globalThis & {
    __terEventDayPlanLimiter?: LimiterState;
  };

  if (!globalStore.__terEventDayPlanLimiter) {
    globalStore.__terEventDayPlanLimiter = {
      active: 0,
      waiters: [],
    };
  }

  return globalStore.__terEventDayPlanLimiter;
}

async function acquireSlot(timeoutMs: number): Promise<boolean> {
  const state = getLimiterState();
  if (state.active < MAX_CONCURRENT_EVENT_DAY_PLAN) {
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

export async function withEventDayPlanSlot<T>(
  task: () => Promise<T>,
): Promise<T | null> {
  const acquired = await acquireSlot(EVENT_DAY_PLAN_SLOT_WAIT_MS);
  if (!acquired) return null;

  try {
    return await task();
  } finally {
    releaseSlot();
  }
}
