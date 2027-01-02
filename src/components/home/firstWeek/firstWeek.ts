/**
 * FIRST-WEEK-HOME: "Your first week" on Home, one thing a day. Pure rules. A workout of today is the day's one thing. On a day
 * without one a new thing is asked, in this order, each on one day only and only while the client has nothing of it yet.
 * A thing that was not done is not asked again and nothing says so: its tile goes on offering it.
 */

/** What Home's tiles can lack, by the key of the tile that asks for it (HomeTiles). */
export type WeekAsk = 'weight' | 'checkin' | 'connect' | 'habits';
export type WeekThing = 'meal' | WeekAsk;
/** true: nothing there yet; false: there is something; missing: not known. */
export type Missing = Partial<Record<WeekAsk, boolean>>;
export const WEEK_DAYS = 7;
const ORDER: readonly WeekThing[] = ['meal', 'weight', 'checkin', 'connect', 'habits'];

/** What this phone keeps, all days YYYY-MM-DD: the first day, which thing was asked on which, the day whose thing is done, the day of a "Not now". */
export interface WeekKept { from: string; asked: Partial<Record<WeekThing, string>>; done?: string; off?: string }

/** What Home knows of today. */
export interface WeekNow {
  /** left: one to start or to go on with. */
  workout?: 'left' | 'done';
  /** eaten: a meal of today is logged; next: Home's button names one. */
  meal?: 'eaten' | 'next';
  missing: Missing;
  /** Waited long enough: a read without an answer is passed over. */
  sure: boolean;
}

/** 1 to 7, or null outside the first week. */
export function weekDay(from: string, today: string): number | null {
  const day = Math.round((Date.parse(today) - Date.parse(from)) / 86_400_000) + 1;
  return day >= 1 && day <= WEEK_DAYS ? day : null;
}

/** Today's one thing; 'done' once it is; 'reading' while a read may still change it; null: nothing new is asked today. */
export function weekStep(kept: WeekKept, today: string, { workout, meal, missing, sure }: WeekNow): WeekThing | 'workout' | 'done' | 'reading' | null {
  if (workout === 'left') return 'workout';
  if (workout === 'done' || kept.done === today) return 'done';
  const asked = ORDER.find((thing) => kept.asked[thing] === today);
  if (asked) {
    if (asked === 'meal' ? meal === 'eaten' : missing[asked] === false) return 'done';
    return kept.off === today || (asked === 'meal' && !meal) ? null : asked;
  }
  for (const thing of ORDER) {
    if (kept.asked[thing]) continue;
    if (thing === 'meal' ? meal : missing[thing]) return thing;
    if (thing !== 'meal' && missing[thing] === undefined && !sure) return 'reading';
  }
  return null;
}
