/**
 * SPEED-13: whose turn it is. On Android every request of the app goes through one OkHttp client, and React Native leaves its limit
 * as it is: five at a time to one server, first come first served. Home asks for about thirty things as it opens, so with a weak
 * signal the day's button waited behind the counts and the small tiles. Here a read that the first picture of a page does not need
 * waits while four requests are on their way. It waits in front of OkHttp's line instead of in it: with a good signal nothing is
 * later than it was. An iPhone has no such limit, and api.ts does not use this there.
 */
import type { AxiosAdapter } from 'axios';

const AT_ONCE = 4;
/** Nobody waits for good. After this it goes out and stands in OkHttp's line, as all did before. */
export const LONGEST_WAIT_MS = 6000;

/** Counts, small tiles and side pages. Not here: the day's food, the workouts, the plan, the roster, and who is blocked. */
const LATER = new RegExp(`^/(${[
  'auth/signup-policy', 'notifications', 'messages/unread-count', 'habits', 'check-ins', 'fasting/history', 'weight/history',
  'v1/wearables', 'v1/clients/me/coach', 'coaches/me/invite-link', 'v1/coach/(churned-clients|packages|money)',
  'coach/(connect|team|broadcasts|command-center/ltv-metrics)',
].join('|')})([/?]|$)`);

export function inTurn(send: AxiosAdapter): AxiosAdapter {
  let onTheirWay = 0;
  const waiting: (() => void)[] = [];
  return async (config) => {
    if (onTheirWay >= AT_ONCE && config.method === 'get' && LATER.test(config.url ?? '')) {
      await new Promise<void>((ok) => {
        const go = () => {
          clearTimeout(limit);
          waiting.splice(waiting.indexOf(go), 1);
          ok();
        };
        const limit = setTimeout(go, LONGEST_WAIT_MS);
        waiting.push(go);
      });
    }
    onTheirWay += 1;
    try {
      return await send(config);
    } finally {
      onTheirWay -= 1;
      if (onTheirWay < AT_ONCE) waiting[0]?.();
    }
  };
}

/** One answer for everybody who asks in the same breath (the parts of one page as it opens). The next breath reads anew. */
export function askedTogether<T>(read: () => Promise<T>): () => Promise<T> {
  let now: Promise<T> | null = null;
  return () => {
    if (!now) {
      now = read();
      setTimeout(() => { now = null; }, 0);
    }
    return now;
  };
}
