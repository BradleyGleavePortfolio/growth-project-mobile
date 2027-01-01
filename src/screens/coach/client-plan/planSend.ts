/**
 * PLAN-DAY-SEND-M: sending one changed day of one client, as plain functions: which key goes with which request, and what
 * a refusal means for the page. Nothing is kept for later and nothing is sent by itself.
 */
import { asRecord, errorStatus, type ApiErrorLike } from '../../../types/common';
import { generateIdempotencyKey } from '../../../utils/idempotency';
import type { LaterChoice } from './planLater';
import type { MoveBody, PlanDay, PlanWeek, SaveBody } from './planTypes';
import { dateWords, mondayOf } from './planWeek';

export const DID_NOT_SAVE = 'That did not save. Check your connection, then try again.';

/** PLAN-DAY-LATER-M: the card that asks which days the change is for. */
export const JUST_THIS_DAY = 'Just this day';
export const KEEPS_ITS_OWN = 'A workout with its own numbers keeps them.';
export const TOO_MANY = 'More than 200 workouts are planned, so only this day changes.';
export function laterWords(choice: LaterChoice, nameOf: (exerciseId: string) => string): { title: string; under: string } {
  const title = choice.kind === 'program'
    ? (choice.weekday ? `Every ${choice.weekday} from now on` : 'This workout in later weeks')
    : `Every workout with ${choice.exercise ? nameOf(choice.exercise) : 'these exercises'}`;
  const n = choice.ids.length;
  return { title, under: `${n} later ${n === 1 ? 'workout' : 'workouts'}, until ${dateWords(choice.until)}` };
}

/** How many later days a sent change reached, and how many of the chosen ones stayed. */
export interface Reached { later: number; stayed: number }
const stayWords = (n: number): string => (n === 1 ? '1 stays as it was.' : n ? `${n} stay as they were.` : '');
export const reachedWords = ({ later, stayed }: Reached): string => [
  later === 1 ? 'This day and 1 later one are changed.' : later ? `This day and ${later} later ones are changed.` : '', stayWords(stayed),
].filter(Boolean).join(' ');
/** PLAN-DAY-UNDO-M: the first tap had no answer but was saved, and the second one asked for more. */
export const firstSavedWords = ({ later, stayed }: Reached): string => [
  `Your first change was saved on this day${later ? ` and ${later} later ${later === 1 ? 'one' : 'ones'}` : ''}.`, stayWords(stayed), 'Now make the new change again.',
].filter(Boolean).join(' ');
/** What the page says when a sent change went back. */
export const takenBackWords = (stayed: number): string => ['Your change is taken back.', stayWords(stayed)].filter(Boolean).join(' ');
/** What the page says after a change reached the client: its large line and the sentences under it, those about later days first. */
export const sentWords = (first: string | null, { later, stayed }: Reached = { later: 0, stayed: 0 }): string[] => [
  `Changed for ${first ?? 'your client'}`,
  ...(later || stayed ? [reachedWords({ later, stayed })] : []),
  `${first ?? 'Your client'} sees the change the next time this workout opens. Done days and a workout in progress stay as they were.`,
];

export const leftOutWords = (first: string | null): string => `${first ?? 'Your client'} left this day out.`;

/** The keys of requests that have no answer yet, each by its request. */
export type OpenKeys = Record<string, string>;
/**
 * One key for one request: sent again after a lost answer, the server knows it and changes the day once. With an answer the
 * page forgets them all: a day set back by hand has the text of an older version again, and must not get its old answer.
 */
export function keyFor(open: OpenKeys, dayId: string, body: SaveBody | MoveBody): string {
  const request = JSON.stringify([dayId, body]);
  return (open[request] ??= generateIdempotencyKey());
}
/** A request that got its answer is over: made once more it is a new one, with a new key. */
export const answered = (open: OpenKeys, dayId: string, body: MoveBody): void => { delete open[JSON.stringify([dayId, body])]; };

/**
 * The requests with later days that got no answer yet, without the one with `key`, each as a question: its key tells the
 * server which one is meant, and as its version fits no day the server can say what it did then, and never do it now.
 */
export const unanswered = (open: OpenKeys, dayId: string, key: string): Array<{ body: SaveBody; key: string }> =>
  Object.entries(open).map(([request, its]) => ({ of: JSON.parse(request) as [string, SaveBody], key: its }))
    .filter(({ of: [id, body], key: its }) => id === dayId && body.also && its !== key)
    .map(({ of: [, body], key: its }) => ({ body: { ...body, version: 'asked' }, key: its }));
/** Whether the lost first request did all that the second one asks: the same change of the day, and every later day of it. */
export const sameChange = (did: SaveBody, all: SaveBody): boolean =>
  JSON.stringify([did.exercises, did.note]) === JSON.stringify([all.exercises, all.note]) && (all.also ?? []).every((id) => did.also?.includes(id));

/** Why the open day stays as it is, by what it is now. */
export function stateLine(state: PlanDay['state'] | 'gone', first: string | null, name?: string): string {
  switch (state) {
    case 'gone': return `${name || 'This workout'} is no longer on ${first ? `${first}'s` : "your client's"} plan.`;
    case 'done': return `${first ?? 'Your client'} has finished this workout, so it stays as it was.`;
    case 'left_out': return leftOutWords(first);
    default: return 'This day was changed somewhere else. Here it is now.';
  }
}

const codeOf = (error: unknown): unknown => asRecord((error as ApiErrorLike).response?.data)?.code;
export const refusedAs = (error: unknown): unknown => (errorStatus(error) === 409 ? codeOf(error) : null);
/**
 * The line of a refusal that ends the change: the week is read again and shows the day as it is. Null for everything else,
 * a code nobody knows too: then the change stays and can be sent again. One that is gone is named: another may stand there.
 */
export function refusalLine(error: unknown, first: string | null, name?: string): string | null {
  // Not the day but the workout that was to be added is gone, from the coach's own library.
  if (errorStatus(error) === 404 && codeOf(error) === 'saved_workout_not_found') return 'That saved workout is no longer in your library.';
  if (errorStatus(error) === 404) return stateLine('gone', first, name);
  switch (refusedAs(error)) {
    case 'day_changed': return 'This day was changed somewhere else a moment ago. Here it is now. Make your change again.';
    case 'day_done': return stateLine('done', first);
    case 'day_left_out': return stateLine('left_out', first);
    default: return null;
  }
}

/** The kept week with the day as the server gave it back; without it when the client has moved it to another week since. */
export const withDay = (w: PlanWeek, day: PlanDay): PlanWeek => ({
  ...w,
  days: w.days.map((d) => (d.id === day.id ? day : d))
    .filter((d) => d.id !== day.id || mondayOf(d.day) === w.week_start)
    .sort((a, b) => a.day.localeCompare(b.day)),
});
