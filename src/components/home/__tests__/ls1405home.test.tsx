import React from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { HomeNoticeSlot } from '../HomeNoticeSlot';
import ProfileNudge from '../ProfileNudge';
import { profileAsAnswered } from '../../../lib/consultation/later';
import { LATER_QUESTIONS } from '../../../lib/consultation/definitions';
import { clearUserCache, setUserCache } from '../../../lib/userCache';
import { SIGNED_UP } from '../../../lib/__fixtures__/savedProfileRows';
import type { Answers } from '../../../lib/consultation/types';
import type { CurrentUser } from '../../../hooks/useCurrentUser';

jest.mock('@react-navigation/native', () => ({ NavigationContext: require('react').createContext(undefined), useNavigation: () => ({ navigate: jest.fn() }) }));
const mockState = jest.fn(), mockProfile = jest.fn(), mockSave = jest.fn();
jest.mock('../../../services/api', () => ({ __esModule: true, default: {}, authApi: {}, profileApi: { get: () => mockProfile() } }));
jest.mock('../../../api/consultationApi', () => ({ consultationApi: { getState: () => mockState(), save: (body: unknown) => mockSave(body) } }));
jest.mock('../../../services/queryClient', () => ({ queryClient: { invalidateQueries: jest.fn() } }));
jest.mock('../../../services/sentry', () => ({ setSentryUser: jest.fn() }));
jest.mock('../../../lib/analytics', () => ({ track: jest.fn() }));

const ANSWERS: Answers = { G1: 'fat_loss', B1: 'female', B2: '1992-04-15', B3: { height_cm: 178, weight_lbs: 172, unit: 'imperial' }, B4: 165, L1: 'moderate', T1: 'beginner', T3: 'no', S1: '3', S2: 'morning', S3: 'gym', N1: 'none', N2: ['dairy'], P1: 'no', P2: 'no', P3: 'no', P4: 'yes', P5: 'no', P6: 'no', P7: 'no' };
let answers: Answers;
const settle = () => act(async () => { await new Promise((r) => setTimeout(r, 0)); });
const home = async (row: object = SIGNED_UP) => {
  mockState.mockImplementation(async () => ({ answers, completed: true, completed_at: new Date(Date.now() - 864e5).toISOString(), consent_recorded: true }));
  mockProfile.mockImplementation(async () => ({ data: { ...row, ...(answers.N3 === undefined ? {} : { meals_per_day: Number(answers.N3) }) } }));
  await setUserCache({ id: 'client-1', email: 'client-1@example.test', role: 'student', profile: row } as unknown as CurrentUser);
  const view = await render(<HomeNoticeSlot><ProfileNudge hasCoachPlan={false} hasTargets /></HomeNoticeSlot>);
  await settle();
  return view;
};
const press = async (...ids: string[]) => { for (const id of ids) { await fireEvent.press(screen.getByTestId(id)); await settle(); } };
const asked = () => ['G2', 'L2', 'T2', 'T4', 'N3', 'N5'].filter((id) => screen.queryByTestId(`later-${id}`));
beforeEach(async () => {
  jest.clearAllMocks(); await clearUserCache(); await AsyncStorage.clear(); answers = { ...ANSWERS };
  mockSave.mockImplementation(async (body: { answers: Answers }) => { Object.assign(answers, body.answers); return {}; });
});

it('slow signal: a wrong tap put right while the first is on its way: what stands chosen is what is saved', async () => {
  await home(); await press('later-skip');
  let go: () => void = () => undefined;
  mockSave.mockImplementationOnce((body: { answers: Answers }) => new Promise((r) => { go = () => { Object.assign(answers, body.answers); r({}); }; }));
  await press('consult-chip-lt_6'); await press('consult-chip-7_8');
  const seen = ['lt_6', '7_8'].filter((v) => screen.getByTestId(`consult-chip-${v}`).props.accessibilityState.selected);
  await act(async () => { go(); }); await settle();
  process.stdout.write(`HOME corrected: shown ${seen}, saved ${JSON.stringify(mockSave.mock.calls.map(([b]) => b.answers))}, now asks ${asked()}\n`);
  expect([answers.L2]).toEqual(seen);
});

it('Save pressed, one more chosen while it is on its way', async () => {
  await home();
  let go: () => void = () => undefined;
  mockSave.mockImplementationOnce((body: { answers: Answers }) => new Promise((r) => { go = () => { Object.assign(answers, body.answers); r({}); }; }));
  await press('consult-chip-energy', 'later-save', 'consult-chip-family');
  await act(async () => { go(); }); await settle();
  process.stdout.write(`HOME many: saved ${JSON.stringify(answers.G2)}, now asks ${asked()}\n`);
});

it('the whole row of six with a slow and a lost answer: the health answers and all else stay', async () => {
  await home(); const before = JSON.stringify(ANSWERS);
  await press('consult-chip-energy', 'later-save');
  mockSave.mockImplementationOnce(async (b: { answers: Answers }) => { Object.assign(answers, b.answers); throw new Error('reply lost'); });
  await press('consult-chip-7_8'); expect(asked()).toEqual(['L2']); await press('consult-chip-7_8');
  await press('consult-chip-weights', 'later-save', 'consult-chip-30_45', 'consult-chip-4', 'consult-chip-time', 'later-save');
  expect(asked()).toEqual([]);
  const { G2, L2, T2, T4, N3, N5, ...rest } = answers;
  expect([JSON.stringify(rest), G2, L2, T2, T4, N3, N5]).toEqual([before, ['energy'], '7_8', ['weights'], '30_45', '4', ['time']]);
  expect(mockSave.mock.calls.every(([b]) => Object.keys(b.answers).length === 1)).toBe(true);
});

/** growth-project-backend src/onboarding/consultation-answers.ts at the live commit, profileFieldsFromAnswers. */
function serverFields(a: Answers): Record<string, unknown> {
  const out: Record<string, unknown> = {}; const r1 = (n: number) => Math.round(n * 10) / 10;
  out.sex = a.B1; out.date_of_birth = `${a.B2}T00:00:00.000Z`;
  const b3 = a.B3 as { height_cm: number; weight_lbs: number }; out.height_cm = b3.height_cm; out.current_weight_lbs = r1(b3.weight_lbs);
  if (typeof a.B4 === 'number') out.target_weight_lbs = r1(a.B4);
  out.activity_level = a.L1; out.goal_type = a.G1; out.workout_experience = a.T1; out.dietary_pattern = a.N1;
  out.dietary_restrictions = (a.N2 as string[]).filter((x) => x !== 'nothing'); out.workout_days_per_week = Number(a.S1);
  if (a.N3 !== undefined) out.meals_per_day = Number(a.N3); if (typeof a.S2 === 'string') out.preferred_training_time = a.S2;
  if (a.T3 === 'no') out.injuries = []; else if (Array.isArray(a.T3_areas)) out.injuries = a.T3_areas;
  out.has_gym_membership = a.S3 === 'gym' || a.S3 === 'mix';
  out.equipment_access = a.S3 === 'gym' ? ['full_gym'] : a.S3 === 'none' ? ['bodyweight_only'] : a.S3 === 'mix' ? ['full_gym', ...((a.S3b as string[]) ?? [])] : ['home_gym', ...((a.S3b as string[]) ?? [])];
  return out;
}
it('20,000 people: whoever is asked has nothing written over but the answer given', () => {
  let n = 0, askedCount = 0; const one = <T,>(x: readonly T[]) => x[Math.floor(Math.random() * x.length)]; const bad: string[] = [];
  const edits: [string, () => unknown][] = [['current_weight_lbs', () => 100 + Math.round(Math.random() * 1500) / 10], ['height_cm', () => 150 + Math.floor(Math.random() * 50)], ['target_weight_lbs', () => one([null, 140, 150.5])], ['goal_type', () => one(['fat_loss', 'maintenance', 'performance'])],
    ['dietary_restrictions', () => one([[], ['nuts'], ['dairy', 'Nut Allergy'], ['dairy']])], ['dietary_pattern', () => one(['none', 'vegan', null])], ['workout_days_per_week', () => one([2, 3, 4, 6])], ['activity_level', () => one(['light', 'moderate'])], ['injuries', () => one([[], ['knee'], ['knee', 'hip']])],
    ['equipment_access', () => one([['full_gym'], [], ['home_gym', 'dumbbells']])], ['has_gym_membership', () => one([true, false])], ['meals_per_day', () => one([null, 2, 5])], ['preferred_training_time', () => one(['evening', 'morning', null])], ['sex', () => one(['male', 'female'])], ['date_of_birth', () => one(['1990-01-01T00:00:00.000Z', '1992-04-15T00:00:00.000Z'])], ['workout_experience', () => one(['beginner', 'advanced'])]];
  for (; n < 20000; n += 1) {
    const S3 = one(['gym', 'mix', 'home_some', 'none']); const T3 = one(['yes', 'no']);
    const a: Answers = { ...ANSWERS, S3, T3, B4: one([165, null, 150.3]) as never, N2: one([['nothing'], ['dairy'], ['dairy', 'nuts']]), ...(S3 === 'home_some' ? { S3b: ['dumbbells', 'barbell'] } : {}), ...(T3 === 'yes' ? { T3_areas: one([['knee'], ['knee', 'hip']]) } : {}) };
    if (Math.random() < 0.3) delete a.S2; if (Math.random() < 0.3) a.N3 = '3'; if (a.B4 === null) delete a.B4;
    const row: Record<string, unknown> = { ...SIGNED_UP, target_weight_lbs: null, meals_per_day: null, preferred_training_time: null, ...serverFields(a) };
    for (let i = Math.floor(Math.random() * 3); i > 0; i -= 1) { const [k, f] = one(edits); row[k] = f(); }
    if (!profileAsAnswered(a, row)) continue;
    askedCount += 1;
    const q = one(LATER_QUESTIONS.filter((x) => a[x.id] === undefined)); const given = one(q.options ?? []).value;
    const after = { ...row, ...serverFields({ ...a, [q.id]: q.single ? given : [given] }) };
    for (const k of Object.keys(after)) { const [x, y] = [row[k], after[k]].map((v) => JSON.stringify(Array.isArray(v) ? [...v].sort() : v)); if (x !== y && !(k === 'meals_per_day' && q.id === 'N3')) bad.push(`${k}: ${x} -> ${y} after ${q.id}`); }
  }
  process.stdout.write(`HOME people ${n}, asked ${askedCount}, written over ${bad.length}: ${bad.slice(0, 4)}\n`);
  expect(bad).toEqual([]);
});
