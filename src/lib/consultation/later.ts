/**
 * START-SHORT, 2: the questions the sign-up no longer asks (LATER_QUESTIONS), put by Home one at a time once the plan
 * stands. Pure rules; the card is components/home/LaterQuestion.tsx.
 */
import { LATER_QUESTIONS } from './definitions';
import { hasValue } from './engine';
import type { Answers, MeasureAnswer, ScreenDef } from './types';

/** Home asks for so long after the plan was made. Somebody who signed up long ago is left alone. */
const ASK_FOR_MS = 30 * 24 * 60 * 60 * 1000;

type Row = Readonly<Record<string, unknown>>;
const near = (a: unknown, b: unknown) => typeof a === 'number' && typeof b === 'number' && Math.abs(a - b) < 0.05;
const sameList = (a: unknown, b: readonly unknown[]) => Array.isArray(a) && [...a].sort().join() === [...b].sort().join();
const list = (v: unknown): string[] => (Array.isArray(v) ? (v as string[]) : []);

/**
 * Does the profile still say what the sign-up answers said? With each answer it is sent, the server writes the whole
 * profile from all of them again (growth-project-backend src/onboarding/consultation-answers.ts,
 * profileFieldsFromAnswers), the inputs of the daily targets too. So a later answer goes out only while that changes
 * nothing: somebody who changed the weight or the goal on Edit profile keeps it, and is not asked. Anything missing or
 * not understood counts as changed.
 */
export function profileAsAnswered(a: Answers, p: Row): boolean {
  const body = a.B3 as MeasureAnswer | undefined;
  const place = a.S3 === 'gym' ? ['full_gym'] : a.S3 === 'none' ? ['bodyweight_only'] : [a.S3 === 'mix' ? 'full_gym' : 'home_gym', ...list(a.S3b)];
  return (
    p.sex === a.B1 &&
    String(p.date_of_birth).slice(0, 10) === a.B2 &&
    near(p.height_cm, body?.height_cm) && near(p.current_weight_lbs, body?.weight_lbs) &&
    (typeof a.B4 !== 'number' || near(p.target_weight_lbs, a.B4)) &&
    p.activity_level === a.L1 && p.goal_type === a.G1 && p.workout_experience === a.T1 &&
    p.dietary_pattern === a.N1 && sameList(p.dietary_restrictions, list(a.N2).filter((x) => x !== 'nothing')) &&
    p.workout_days_per_week === Number(a.S1) &&
    (!hasValue(a.N3) || p.meals_per_day === Number(a.N3)) &&
    (!hasValue(a.S2) || p.preferred_training_time === a.S2) &&
    sameList(p.injuries, a.T3 === 'no' ? [] : list(a.T3_areas)) &&
    p.has_gym_membership === (a.S3 === 'gym' || a.S3 === 'mix') && sameList(p.equipment_access, place)
  );
}

/** What Home still asks: no answer at the server, and not skipped on this phone. Nothing once the plan is a month old. */
export function laterQuestions(answers: Answers, completedAt: string | null | undefined, skipped: readonly string[], now: number): ScreenDef[] {
  const made = Date.parse(completedAt ?? '');
  if (!(now - made < ASK_FOR_MS)) return [];
  return LATER_QUESTIONS.filter((q) => !hasValue(answers[q.id]) && !skipped.includes(q.id));
}
