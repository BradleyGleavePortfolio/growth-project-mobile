/**
 * homeTiles — the numbers inside the Home tiles (UI-1 rings and tiles). Pure, so
 * every rule is unit tested: real data only, "—" while a read is pending, failed
 * or empty (today's Home placeholder), and Sleep and Steps say "Connect" without
 * Health: only once the client's connections list none connected.
 */
import { formatCount, formatHm } from './homeRings';
import { clockOf } from '../../../utils/log/foodTimeline';
import { weightPeriod, weightTrend } from '../../progress/weightTrend';
import { ENERGY_LABELS, MOOD_LABELS } from '../../../screens/client/habits/constants';
import * as P from '../../../screens/client/progress/progressV2';
import type { WeightLog } from '../../../types';
import type { NotKnown } from '../../../utils/log/notKnown';

/** value: serif number; small: muted text after it; sub: muted foot lines; progress: bar (null = no bar). */
export interface TileView { value: string; small: string; sub: string; progress: number | null }

const DASH: TileView = { value: '—', small: '', sub: '', progress: null };
/** FIRST-WEEK-M: a read that answered with nothing. The tile says what a tap does; a dash is only for "not known". */
export const TILE_PROMPT = { weight: 'Log weight', habits: 'Start with one', checkIn: 'Check in' } as const;
const ML_PER_OZ = 29.5735;
const one = (n: number): string => String(Math.round(n * 10) / 10);
const frac = (n: number, of: number): number => (of > 0 ? Math.max(0, Math.min(1, n / of)) : 0);

/** Carbs against the target, with the fat under it (RINGS-TODAY-M; Protein has its ring). The lighter start (simple macro mode) has no such tile. */
export function carbsTile(i: { ready: boolean; carbs?: number; fat?: number; target?: number; fatTarget?: number; notKnown?: NotKnown | null }): TileView {
  const target = i.target && i.target > 0 ? Math.round(i.target) : 0;
  const small = target ? `of ${formatCount(target)}` : '';
  if (!i.ready) return { ...DASH, small };
  const carbs = Math.max(0, Math.round(i.carbs ?? 0));
  const fatOf = i.fatTarget && i.fatTarget > 0 ? ` of ${formatCount(i.fatTarget)}` : '';
  // QUICK-ADD: a sum that leaves a food out says so.
  const without = i.notKnown ? `\nWithout ${i.notKnown.foods} ${i.notKnown.foods === 1 ? 'food' : 'foods'}` : '';
  return { value: `${carbs} g`, small, sub: `Fat ${Math.max(0, Math.round(i.fat ?? 0))} g${fatOf}${without}`, progress: target ? frac(carbs, target) : null };
}

/** 'unknown': a read is still pending or failed, so the tile shows "—", never "Connect". */
export type SleepSource = 'health' | 'checkin' | 'none' | 'unknown';
export type ReadState = 'pending' | 'failed' | 'ok';

/** Last night: the recovery with the sleep under it, else the hours, from Health or from today's check-in. */
export function sleepTile(input: {
  recovery: number | null;
  asleepMin: number | null;
  checkInHours: number | null | undefined;
  reads: { health: ReadState; checkIn: ReadState };
  /** noHealthSource: the one state that may say "Connect" (and opens Connections). */
  noSource: boolean;
}): TileView & { source: SleepSource } {
  if (input.recovery !== null) {
    const sub = input.asleepMin !== null ? `${formatHm(input.asleepMin)} asleep` : '';
    return { value: `${Math.round(input.recovery)}%`, small: 'recovered', sub, progress: null, source: 'health' };
  }
  const asleep = (hours: number, source: SleepSource) => ({ value: `${one(hours)} h`, small: 'asleep', sub: '', progress: null, source });
  if (input.asleepMin !== null) return asleep(input.asleepMin / 60, 'health');
  if (input.reads.health === 'pending') return { ...DASH, source: 'unknown' };
  // Health answered with no sleep, or failed: the check-in's verified hours still count.
  const hours = typeof input.checkInHours === 'number' && input.checkInHours > 0 ? input.checkInHours : null;
  if (hours !== null) return asleep(hours, 'checkin');
  // A connected client with nothing for last night keeps the dash, never "Connect".
  if (input.reads.health !== 'ok' || input.reads.checkIn !== 'ok' || !input.noSource) return { ...DASH, source: 'unknown' };
  return { ...DASH, value: 'Connect', source: 'none' };
}

/** Water against the Food log's goal (Settings, starter goal by default), in the client's units. */
export function waterTile(i: { ready: boolean; oz: number; goalOz: number; metric: boolean }): TileView {
  const goal = i.metric ? `of ${formatCount(i.goalOz * ML_PER_OZ)} ml` : `of ${formatCount(i.goalOz)} oz`;
  if (!i.ready) return { ...DASH, small: goal };
  // Day reads round to ounces, so a converted ml total is approximate (as on the Food log).
  const value = i.metric ? `≈ ${formatCount(i.oz * ML_PER_OZ)}` : one(i.oz);
  return { value, small: goal, sub: '', progress: null };
}

/**
 * The newest weigh-in of the client's one line of weights (progress/oneWeight.ts, oldest first), with the words and the line of its trend
 * over 30 days: number, words and line are those of Progress over Month (ONE-NEWEST-WEIGHT-M). Not `whole` yet: the number alone,
 * and with no number a dash: a scale may still answer (FIRST-WEEK-M).
 */
export function weightTile(line: WeightLog[] | null, unit: P.WeightUnit, today: string, whole = true): TileView & { points: number[] } {
  const newest = line?.at(-1);
  if (!line || !newest) return { ...DASH, ...(line && whole ? { value: TILE_PROMPT.weight } : null), points: [] };
  const days = whole ? weightPeriod(weightTrend(P.samplesOf(line), P.dayX(today)), '30D') : [];
  // Two weigh-ins make a trend, and one of them is of these 30 days: nobody's month is drawn without a weigh-in in it.
  const drawn = (days.at(-1)?.count ?? 0) > 1 && days.some((d) => d.weight !== undefined);
  const change = drawn ? P.trendSentence(line, '30D', unit, today) : null;
  return {
    value: P.one(P.toUnit(newest.weight, unit)), small: unit, progress: null, points: drawn ? days.map((d) => d.y) : [],
    // It is the trend that went down, not the number above it (ProgressV2's words, trendMove). A gain or no change shows the number and the line only.
    sub: change?.startsWith('Down') ? `Trend down${change.slice(4, -1)}` : '',
  };
}

/** "A", "A and B", "A, B and C". */
const list = (names: string[]): string =>
  names.length < 2 ? (names[0] ?? '') : `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`;

/** A GET /habits row: the client's own and coach-set habits (HB1); rows without a plan count every day. */
export interface HabitRow {
  id: string;
  name: string;
  schedule_kind?: string | null;
  /** 0 = Sunday ... 6 = Saturday. */
  schedule_days?: number[] | null;
  times_per_week?: number | null;
  starts_on?: string | null;
  logs?: ReadonlyArray<{ date: string; completed?: boolean | null }> | null;
}

const utcDay = (day: string): Date => new Date(`${day}T00:00:00Z`);

/**
 * #HABITS-CONCEPT (the ring): today's ring holds the habits planned for today only. A habit
 * counts from its start day, on its chosen days, or (times a week) until this week's count is
 * met before today; Monday starts the week.
 */
export function plannedToday(h: HabitRow, today: string): boolean {
  if (h.starts_on && h.starts_on.slice(0, 10) > today) return false;
  if (h.schedule_kind === 'days') return (h.schedule_days ?? []).includes(utcDay(today).getUTCDay());
  if (h.schedule_kind === 'times_per_week' && h.times_per_week) {
    const monday = utcDay(today);
    monday.setUTCDate(monday.getUTCDate() - ((monday.getUTCDay() + 6) % 7));
    const start = monday.toISOString().slice(0, 10);
    const done = new Set((h.logs ?? []).filter((l) => l.completed).map((l) => l.date.slice(0, 10))
      .filter((day) => day >= start && day < today));
    return done.size < h.times_per_week;
  }
  return true;
}

export function habitsTile(
  rows: ReadonlyArray<HabitRow> | null | undefined,
  logs: ReadonlyArray<{ habit_id: string; completed: boolean }> | null | undefined,
  today: string,
): TileView {
  if (!rows || !logs) return DASH;
  if (rows.length === 0) return { ...DASH, value: TILE_PROMPT.habits };
  const doneIds = new Set(logs.filter((l) => l.completed).map((l) => l.habit_id));
  // A habit ticked today stays in today's ring even on a day it was not planned.
  const habits = rows.filter((h) => doneIds.has(h.id) || plannedToday(h, today));
  if (habits.length === 0) return DASH;
  const done = habits.filter((h) => doneIds.has(h.id)).map((h) => h.name.trim());
  const open = habits.filter((h) => !doneIds.has(h.id)).map((h) => h.name.trim());
  const sub = [done.length ? `${list(done)} done.` : '', open.length ? `${list(open)} open.` : ''].filter(Boolean).join(' ');
  return { value: String(done.length), small: `of ${habits.length}`, sub, progress: null };
}

/** Today's check-in: the mood, or "Done" (the Calendar's word) for one without it, over the energy and the sleep it holds.
 *  undefined: not read; null: there is none today. */
export function checkInTile(checkIn: unknown): TileView {
  const c = (checkIn ?? null) as { mood?: number | null; energy?: number | null; sleep_hours?: number | string | null } | null;
  if (!c) return checkIn === null ? { ...DASH, value: TILE_PROMPT.checkIn } : DASH;
  const mood = typeof c.mood === 'number' ? MOOD_LABELS[c.mood] : undefined;
  const energy = typeof c.energy === 'number' ? ENERGY_LABELS[c.energy] : undefined;
  const slept = Number(c.sleep_hours);
  const parts = [energy ? `energy ${energy.toLowerCase()}` : '', slept > 0 ? `slept ${one(slept)}\u00a0h` : ''].filter(Boolean).join(', ');
  return { value: mood || 'Done', small: '', sub: parts ? parts.charAt(0).toUpperCase() + parts.slice(1) : '', progress: null };
}

/** Today's steps from Health against the Starter goal (5,000, owner 10-07); "Connect" with no Health source. */
export function stepsTile(i: { today: number | null; connected: boolean; goal: number; source: string | null }): TileView {
  if (i.today === null) return i.connected ? DASH : { value: 'Connect', small: '', sub: '', progress: null };
  const sub = `Of ${formatCount(i.goal)}${i.source ? `, ${i.source}` : ''}`;
  return { value: formatCount(i.today), small: '', sub, progress: frac(i.today, i.goal) };
}

/** A GET /fasting/history row: the server's snake_case fields, and the legacy ones the Fasting screen also reads. */
export interface FastRow {
  start_time?: string | null; startTime?: string | null; end_time?: string | null; endTime?: string | null;
  protocol?: string | null; target_hours?: number | null; targetHours?: number | null;
}

const MIN_MS = 60_000;
const HOUR_MS = 3_600_000;

/**
 * FASTING-TILE-M (#ALM-E94): the running fast (the row with no end time) against its target, else the last fast
 * (the newest start) and, only while the fast's own protocol holds it ("16:8"), when its eating window closes: the
 * server keeps no window end. Elapsed is now minus the start, never a clock difference. `next` is the time in ms until
 * the view changes: the next whole minute of a running fast, or the window closing (at most an hour ahead); null when
 * nothing moves. `prompt` is true when the tile offers its "Start fast" pill: with no fast (W1), and after the last fast
 * once no eating window is open (W5: it has closed, or the protocol holds none; #ALM-E107).
 */
export function fastingTile(rows: ReadonlyArray<FastRow> | null, now: number): TileView & { prompt: boolean; next: number | null } {
  if (!rows) return { ...DASH, prompt: false, next: null };
  const fasts = rows.map((r) => {
    const end = r.end_time || r.endTime;
    return {
      start: Date.parse(r.start_time || r.startTime || ''),
      end: end ? Date.parse(end) : null,
      // The Fasting screen's target (FastingScreen.tsx:92): the server keeps the hours in `protocol`.
      hours: r.target_hours || r.targetHours || Number(r.protocol?.split(':')[0]) || 16,
      eat: Number(r.protocol?.split(':')[1]),
    };
  }).filter((f) => Number.isFinite(f.start) && (f.end === null || Number.isFinite(f.end)));
  const newest = <T extends { start: number }>(list: T[]): T | undefined => list.reduce<T | undefined>((a, b) => (a && a.start >= b.start ? a : b), undefined);
  const running = newest(fasts.filter((f) => f.end === null));
  if (running) {
    const ms = Math.max(0, now - running.start);
    const min = Math.floor(ms / MIN_MS);
    const target = Math.round(running.hours * 60);
    const sub = min >= target ? 'Target reached' : `${formatHm(target - min)} left`;
    return { value: formatHm(min), small: `of ${running.hours} h`, sub, progress: frac(min, target), prompt: false, next: MIN_MS - (ms % MIN_MS) };
  }
  const last = newest(fasts);
  // OR-1211-1 R1: no fast (W1) has no value; the tile's "Start fast" pill (HomeTiles) is its only call, so it is spoken "Fasting".
  // #ALM-E107: the last fast offers the same pill once no eating window is open (W5); while one is open (W4) it does not.
  if (!last || last.end === null) return { value: '', small: '', sub: '', progress: null, prompt: true, next: null };
  const closes = last.eat > 0 ? last.end + last.eat * HOUR_MS : NaN;
  // One test drives the words, the pill and the clock: a NaN close (no eating hours) is never open.
  const open = now < closes;
  const at = new Date(closes);
  const sub = open ? `Last fast. Window closes ${clockOf(at.getHours() * 60 + at.getMinutes())}.` : 'Last fast.';
  return { value: formatHm(Math.floor((last.end - last.start) / MIN_MS)), small: '', sub, progress: null, prompt: !open, next: open ? Math.min(closes - now, HOUR_MS) : null };
}
