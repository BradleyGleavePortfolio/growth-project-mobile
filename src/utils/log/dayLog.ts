/**
 * The one way a page reads and counts a day of food. MEAL-AGAIN-M: whether an answer of the server for a day holds a food it has
 * saved since (utils/log/answeredFood). DAY-READ-REST-M: every page's read of the day (`dayLogQuery`), and what it then says.
 */
import type { QueryClient } from '@tanstack/react-query';
import { logApi } from '../../services/api';
import { entryOfFoodLog, foodLogFromDailyEntry, type DailyLogEntry } from './dailyEntry';
import type { PastDay } from './foodDay';
import { withAnsweredFoods, type AnsweredFood } from './queuedDay';

/** One step per food the server took or gave back: a count and not a clock (a save and a read can fall in one millisecond). */
let step = 0;
export const stepNow = () => step;
export const nextStep = () => (step += 1);
const askedAt = new WeakMap<object, number>();
/** The step a log was asked at; one that is not known (one kept from the last start) is older than any food held. */
export const stepOf = (log: unknown) => askedAt.get(log as object) ?? -1;
export const setStepOf = (log: unknown, asked: number) => { if (log && typeof log === 'object') askedAt.set(log, asked); };

/** The day as a page reads it by itself. An answer that a save or a Remove overtook is asked again, so an old one never lands last. */
export async function readDayLog(date: string, client?: QueryClient): Promise<unknown> {
  const asked = step;
  const { data } = await logApi.getDaily(date);
  setStepOf(data, asked);
  if (asked === step) return data;
  try {
    return await readDayLog(date, client);
  } catch (err) {
    // While no page holds a log of the day, the overtaken answer stands: it knows when it was asked, so what changed since is added to it.
    if (!client || client.getQueryData(['food', 'log', date]) !== undefined) throw err;
    return data;
  }
}

/** Every page's read of a day: one key, one call, and the answer itself, not a copy of it (`stepOf` knows it by what it is). */
export const dayLogQuery = (date: string) => ({
  queryKey: ['food', 'log', date],
  queryFn: ({ client }: { client: QueryClient }) => readDayLog(date, client),
  structuralSharing: false,
});

/**
 * FOOD-DAYS: these days, each the one before the last, as the server has them; null for one that could not be read. One question when
 * the server answers it whole (`before`); else the first answer is that day alone, and the others are asked one by one.
 */
export async function readDays(dates: string[]): Promise<Array<PastDay | null>> {
  const ask = (date: string, days?: number) => logApi.getDaily(date, days).then(({ data }) => data ?? {}, () => null);
  const first = await ask(dates[0], dates.length);
  const before: PastDay[] | null = Array.isArray(first?.before) ? first.before : null;
  const others = before ? dates.slice(1).map((date) => before.find((d) => d.date === date) ?? null) : await Promise.all(dates.slice(1).map((date) => ask(date)));
  return [first, ...others].map((day, i) => day && { date: dates[i], entries: day.entries ?? [] });
}

type DayLog = { entries?: DailyLogEntry[] } & Record<string, unknown>;
const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : 0);
const entriesOf = (read: unknown) => { const list = (read as DayLog | null | undefined)?.entries; return Array.isArray(list) ? list : []; };

/** `read`, the server's log of `date`, with what it has saved or taken out since. With no read yet: the foods it has saved. */
export function answeredDay(date: string, read: unknown, answered: AnsweredFood[]) {
  const day = (read ?? {}) as DayLog;
  const totals = { calories: num(day.total_calories), protein: num(day.total_protein_g), carbs: num(day.total_carbs_g), fat: num(day.total_fat_g) };
  return withAnsweredFoods(entriesOf(read).map((e) => foodLogFromDailyEntry(e, date)), totals, answered.filter((a) => a.gone || a.step > stepOf(read)), date);
}

/** The same as a log again, for the phone to keep; `read` itself when nothing has changed since. */
export function answeredLog(date: string, read: object, answered: AnsweredFood[]): object {
  const { foodLogs, dailyTotals: t } = answeredDay(date, read, answered);
  const held = entriesOf(read);
  if (foodLogs.length === held.length && foodLogs.every((l, i) => l.id === held[i].id)) return read;
  const next = { ...read, entries: foodLogs.map((l) => held.find((e) => e.id === l.id) ?? entryOfFoodLog(l)),
    total_calories: t.calories, total_protein_g: t.protein, total_carbs_g: t.carbs, total_fat_g: t.fat };
  setStepOf(next, stepOf(read));
  return next;
}
