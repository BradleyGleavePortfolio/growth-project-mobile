/**
 * OWN-WORKOUT-M: an own workout that is open, the page it stands on, and what each answer makes of it. Nothing here draws. All of
 * it is kept on the phone at every tap (storage/ownDraft.ts), so it is plain data.
 */
import { nextStep, withAnswer, type RunAnswers, type Step } from '../run/runAnswers';
import type { UnitSystem } from '../run/runLog';
import { instantDay } from '../workout/workoutDay';
import { lastRounds, sameExercise, unitOf, withoutOne, type OwnWorkout, type Past, type Round } from './ownWorkout';

export type OwnPage = 'pick' | 'day' | 'number' | 'hold' | 'rest' | 'run' | 'saved';
/** `fix…`: one that stands already, in round `i`. */
export type Asked = 'n' | 'lb' | 'min' | 'fixN' | 'fixLb' | 'fixMin';
export interface OpenOwn {
  w: OwnWorkout;
  page: OwnPage;
  /** "Do this again": what is left of that day, in its order. */
  left: Round[];
  repeat?: boolean;
  /** The exercise in front, and the weight it is done with. */
  cur?: { x: string; lb: number | null };
  /** `again`: the weight changes in the middle. `only`: nothing but the time is saved. `back`: where Back leads. */
  ask?: { what: Asked; i?: number; again?: boolean; only?: boolean; back: OwnPage };
  /** `i`: one that stands already and has one answer changed. */
  run?: { answers: RunAnswers; step: Step; i?: number; back: OwnPage };
  /** Where "Which day?" leads back to. */
  dayBack?: OwnPage;
  /** The page "Another exercise" was tapped on. */
  back?: OwnPage;
  holdFrom?: number | null;
  restFrom?: number;
  /** It is in the queue or at the server: every change is sent after it. `adding`: one more exercise for it. */
  saved?: boolean;
  adding?: boolean;
}

export const beginOwn = (key: string, live: boolean, now: number, left: Round[] = []): OpenOwn => {
  const w: OwnWorkout = { key, id: null, live, day: instantDay(now), from: live ? now : null, rounds: [], min: null, words: '' };
  const open: OpenOwn = { w, page: 'pick', left, ...(left.length ? { repeat: true } : {}) };
  return left.length ? take(open, left[0].x, 'pick') : open;
};
/** An exercise was chosen: a run has its own questions, a weight is asked for once, before the first number. */
export function take(o: OpenOwn, x: string, back: OwnPage): OpenOwn {
  const unit = unitOf(x);
  if (unit === 'run') {
    const answers: RunAnswers = o.w.live ? { kind: x } : { kind: x, when: 'earlier', hour: { day: o.w.day, began: null } };
    return { ...o, page: 'run', cur: { x, lb: null }, run: { answers, step: nextStep(answers) ?? 'felt', back } };
  }
  const own = o.w.rounds.filter((r) => sameExercise(r.x, x));
  const lb = own[own.length - 1]?.lb ?? null;
  return { ...o, page: 'number', cur: { x: own[0]?.x ?? x, lb }, ask: { what: unit === 'lb' && !own.length ? 'lb' : 'n', back } };
}
const withRound = (o: OpenOwn, round: Round, now: number): OpenOwn => ({
  ...o, w: { ...o.w, rounds: [...o.w.rounds, round] }, left: withoutOne(o.left, round.x), page: 'rest', restFrom: now, holdFrom: null, ask: undefined, run: undefined,
});
export const addRound = (o: OpenOwn, n: number | null, now: number): OpenOwn => (o.cur ? withRound(o, { x: o.cur.x, n, lb: o.cur.lb }, now) : o);

/** An answer to a run: the next question, the round, or the one answer that was changed. */
export function answerRun(o: OpenOwn, patch: Partial<RunAnswers>, system: UnitSystem, now: number): OpenOwn {
  if (!o.run) return o;
  const answers = { ...withAnswer(o.run.answers, patch, now), system };
  if (o.run.i !== undefined) {
    const { i, back } = o.run;
    return { ...o, run: undefined, page: back, w: { ...o.w, rounds: o.w.rounds.map((r, at) => (at === i ? { ...r, run: answers } : r)) } };
  }
  const step = patch.clock && !patch.clock.stoppedAt && o.run.step === 'clock' ? 'clock' : nextStep(answers);
  return step ? { ...o, run: { ...o.run, answers, step } } : endRun({ ...o, run: { ...o.run, answers } }, now);
}
/** "Finish" on a question of a run: the rest of it is not known. */
export const endRun = (o: OpenOwn, now: number): OpenOwn => {
  const answers = o.run?.answers;
  return answers?.kind ? withRound(o, { x: answers.kind, n: null, lb: null, run: answers }, now) : o;
};

/** A number of a round that stands. The weight goes for all that stood with it. */
export function fixed(rounds: readonly Round[], what: 'fixN' | 'fixLb', i: number, value: number | null): Round[] {
  const { x, lb } = rounds[i];
  const own = rounds.flatMap((r, at) => (sameExercise(r.x, x) ? [at] : []));
  let to = own.indexOf(i);
  while (own[to + 1] !== undefined && rounds[own[to + 1]].lb === lb) to += 1;
  const all = what === 'fixN' ? [i] : own.slice(own.indexOf(i), to + 1);
  return rounds.map((r, at) => (all.includes(at) ? { ...r, ...(what === 'fixN' ? { n: value } : { lb: value }) } : r));
}

/** A number to take with one tap: the day that is done again, the last time, else the one just done. */
export function offered(o: OpenOwn, past: readonly Past[], what: 'n' | 'lb'): { value: number; last: boolean } | null {
  if (!o.cur) return null;
  const { x } = o.cur;
  const own = o.w.rounds.filter((r) => sameExercise(r.x, x));
  const before = o.left.find((r) => sameExercise(r.x, x)) ?? lastRounds(past, x)[own.length];
  const last = what === 'lb' && own.length ? null : before?.[what];
  if (last) return { value: last, last: true };
  const now = own[own.length - 1]?.[what];
  return now ? { value: now, last: false } : null;
}
/** Longer than a rest: the workout was over, and only "Finish" was forgotten. */
const LEFT_OPEN_MS = 2 * 60 * 60_000;
/** What the clock says of one that ran in the app, in whole minutes; never less than its runs took. Of nothing but runs it is their time. */
export function ranFor({ w, restFrom }: OpenOwn, now: number): number | null {
  const ran = w.rounds.reduce((sum, { run }) => sum + (run?.seconds ?? 0), 0) * 1000;
  const onlyRuns = ran > 0 && w.rounds.every(({ run }) => run);
  const end = restFrom && now - restFrom > LEFT_OPEN_MS ? restFrom : now;
  const long = onlyRuns ? ran : w.live && w.from !== null ? Math.max(ran, end - w.from) : null;
  return long === null ? null : Math.min(1440, Math.max(1, Math.round(long / 60_000)));
}
/** Another day, and of a run that was written down the same. */
export const onDayOf = (o: OpenOwn, day: string): OpenOwn => {
  const moved = (run: RunAnswers): RunAnswers => (run.hour ? { ...run, hour: { day, began: null } } : run);
  return {
    ...o, page: o.dayBack ?? 'pick', dayBack: undefined, w: { ...o.w, day, rounds: o.w.rounds.map((r) => (r.run && day !== o.w.day ? { ...r, run: moved(r.run) } : r)) },
    ...(o.run ? { run: { ...o.run, answers: moved(o.run.answers) } } : {}),
  };
};
/** A saved one, opened on its page. */
export const openOwn = (w: OwnWorkout): OpenOwn => ({ w, page: 'saved', left: [], saved: true });
/** Something to come back to. */
export const hasWork = (o: OpenOwn | null): o is OpenOwn => !!o && !o.saved && (o.w.rounds.length > 0 || o.page !== 'pick');
