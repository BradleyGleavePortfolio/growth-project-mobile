import { useEffect, useMemo, useReducer } from 'react';
import { AppState } from 'react-native';

export const startOfToday = () => new Date(new Date().setHours(0, 0, 0, 0));

/**
 * The start of today, new on every draw. While `open`, the sheet that asks is drawn again when the day turns and when the
 * phone comes back to the app: a sheet left open over midnight has the new today, never yesterday.
 */
export function useToday(open = true): Date {
  const [drawn, draw] = useReducer((n: number) => n + 1, 0);
  const start = startOfToday().getTime();
  useEffect(() => {
    if (!open) return undefined;
    const today = new Date(start);
    const turns = new Date(today.getFullYear(), today.getMonth(), today.getDate() + 1).getTime();
    const timer = setTimeout(draw, turns - Date.now());
    const back = AppState.addEventListener('change', () => { if (startOfToday().getTime() !== start) draw(); });
    return () => {
      clearTimeout(timer);
      back.remove();
    };
  }, [open, start, drawn]); // `drawn`: a timer that ends a moment early is set once more
  return useMemo(() => new Date(start), [start]);
}
