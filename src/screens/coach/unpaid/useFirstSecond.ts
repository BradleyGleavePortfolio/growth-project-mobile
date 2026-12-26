import { useLayoutEffect, useRef } from 'react';

/** How long a button that sends takes no tap once it stands there (DECISION 8012567068). */
export const NO_TAP_MS = 1000;

/**
 * For a button that sends at one tap: it may come up under the finger that opened it, and the second of two quick taps would
 * send. A tap in its first second, and a finger that came down in it, is dropped and not kept. `there` names what stands
 * there now (null: nothing); a new name counts again. A screen reader's press has no finger and is only held to the second.
 */
export function useFirstSecond(there: string | number | null) {
  const open = useRef(false);
  const early = useRef(false);
  useLayoutEffect(() => {
    open.current = false;
    if (there === null) return undefined;
    const second = setTimeout(() => { open.current = true; }, NO_TAP_MS);
    return () => clearTimeout(second);
  }, [there]);
  return {
    down: () => { early.current = !open.current; },
    takes: () => {
      const ok = open.current && !early.current;
      early.current = false;
      return ok;
    },
  };
}
