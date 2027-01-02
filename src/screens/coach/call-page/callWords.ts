/** CALL-PAGE: the facts and the words of the page before the call, as plain functions. Days are the client's own, as the server counted them. */
import type { CallPage } from '../../../api/callPageApi';
import { formatDayLabel, sessionHours } from '../../../calendar/calendarTime';
import { formatWeight } from '../../../components/progress/progressFormat';
import { dated, dayAt, sameDay } from '../calendar/calendarWeek';
import { num } from '../meals/mealUi';
import { notKnownLine } from '../../../utils/log/notKnown';

/** YYYY-MM-DD as that calendar day, wherever the phone is. */
const onPhone = (day: string) => new Date(Number(day.slice(0, 4)), Number(day.slice(5, 7)) - 1, Number(day.slice(8, 10)));
const YEAR = 300 * 86_400_000;
/** What never breaks in two at the end of a line. */
const whole = (words: string) => words.replace(/ /g, '\u00A0');
/** "Dec 31", with its year once that was long ago. */
export const dayWords = (at: Date, now: Date) => whole(`${dated(at)}${+now - +at > YEAR ? `, ${at.getFullYear()}` : ''}`);
const day = (iso: string, now: Date) => dayWords(onPhone(iso), now);

/** "Dec 25 to 31", "Dec 28 to Jan 3". */
export function periodWords({ from, to }: CallPage['period']): string {
  const [a, b] = [onPhone(from), onPhone(to)];
  return `${dated(a)} to ${a.getMonth() === b.getMonth() ? b.getDate() : dated(b)}`;
}

/** "Today, 1:00 to 1:30 PM". */
export function sessionWords(session: CallPage['next_session'], now: Date): string {
  if (!session) return 'No session booked';
  const start = new Date(session.start_at);
  const when = sameDay(start, now) ? 'Today' : sameDay(start, dayAt(now, 1)) ? 'Tomorrow' : formatDayLabel(start);
  return `${when}, ${sessionHours(session.start_at, session.end_at)}`;
}

/** `part`: how much of the bar is full, null when there is nothing to hold it against. */
export interface NumberRow { label: string; words: string; percent: string | null; part: number | null }
/** One thing the page tells: a line (`says`) or its numbers, with what belongs under them. */
export interface Told { says?: string; rows?: NumberRow[]; big?: string; percent?: string; part?: number; under?: string[] }

const share = (is: number, of: number) => ({ percent: `${Math.round((is / of) * 100)}%`, part: Math.min(1, is / of) });
const MACROS = [['Protein', 'protein_g', ' g'], ['Carbs', 'carbs_g', ' g'], ['Fat', 'fat_g', ' g'], ['Calories', 'calories', '']] as const;

export function macrosTold({ shares, food, targets }: CallPage, who: string): Told {
  if (!shares.food || !food) return { says: `${who} does not share food.` };
  if (!food.average) return { says: 'Nothing logged on these seven days.' };
  const { average, logged_days: n, foods_without_number: no } = food;
  const left = notKnownLine(no && { carbs: no.carbs_g, fat: no.fat_g });
  return {
    under: [n >= 7 ? 'Average of all 7 days' : n === 1 ? 'The 1 day logged, of 7' : `Average of the ${n} days logged, of 7`, ...(targets ? [] : ['No targets set']), ...(left ? [left] : [])],
    rows: MACROS.map(([label, key, unit]) => {
      const [is, of] = [average[key], targets?.[key]];
      return { label, words: `${num(is)}${of ? ` of ${num(of)}` : ''}${unit}`, ...(of ? share(is, of) : { percent: null, part: null }) };
    }),
  };
}

export function movementsTold({ shares, movements: m }: CallPage, who: string): Told {
  if (!shares.workouts || !m) return { says: `${who} does not share workouts.` };
  const left = m.days_not_known ? [`${m.days_not_known === 1 ? '1 finished workout' : `${m.days_not_known} finished workouts`} could not be held against the plan and ${m.days_not_known === 1 ? 'is' : 'are'} not counted.`] : [];
  if (!m.planned) return left.length ? { under: left } : { says: 'Nothing planned on these seven days.' };
  return { big: `${m.done} of ${m.planned} done`, ...share(m.done, m.planned), under: [...(m.partly ? [`${m.partly} more partly done.`] : []), ...left] };
}

export function weightTold({ shares, weight }: CallPage, who: string, now: Date): Told {
  if (!shares.weight) return { says: `${who} does not share weigh-ins.` };
  if (!weight) return { says: 'No weigh-in yet.' };
  const { latest, before } = weight;
  const tenths = before ? Math.round(latest.weight_lbs * 10) - Math.round(before.weight_lbs * 10) : 0;
  const change = !before ? 'The first weigh-in.' : tenths === 0 ? `The same as on ${day(before.date, now)}.`
    : `${whole(`${formatWeight(Math.abs(tenths) / 10)} lb`)} ${tenths < 0 ? 'less' : 'more'} than on ${day(before.date, now)}.`;
  return { big: `${formatWeight(latest.weight_lbs)} lb`, under: [`${day(latest.date, now)}. ${change}`] };
}

export const checkInDay = (checkIn: { date: string }, now: Date) => day(checkIn.date, now);
