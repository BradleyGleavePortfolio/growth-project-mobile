/**
 * #FOODAVG, the one rule of every food average in the app: the mean of the days with food that are over. Today is still
 * being logged, so it never joins; no such day yet: null, and the page says no average.
 */
export function finishedMean<T>(days: ReadonlyArray<readonly [day: string, food: T]>, today: string, of: (food: T) => number): number | null {
  const over = days.filter(([day]) => day < today);
  return over.length > 0 ? Math.round(over.reduce((sum, [, food]) => sum + of(food), 0) / over.length) : null;
}
