/**
 * START-SHORT, 2: what the sign-up left for later is asked by Home's "Finish your profile", one question at a time and
 * never in the way. The server writes the whole profile from the sign-up answers with every save, so nobody is asked
 * whose profile was changed since.
 */
import React from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { HomeNoticeSlot } from '../HomeNoticeSlot';
import ProfileNudge from '../ProfileNudge';
import { profileAsAnswered } from '../../../lib/consultation/later';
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

/** The answers SIGNED_UP comes from, none of the later ones. */
const ANSWERS: Answers = {
  G1: 'fat_loss', B1: 'female', B2: '1992-04-15', B3: { height_cm: 178, weight_lbs: 172, unit: 'imperial' }, B4: 165, L1: 'moderate',
  T1: 'beginner', T3: 'no', S1: '3', S2: 'morning', S3: 'gym', N1: 'none', N2: ['dairy'], P4: 'no',
};
const DAY = 24 * 60 * 60 * 1000;
let answers: Answers;
/** All that the page asked of the played server and of the phone's storage is answered and drawn, also what it asked because of an answer. No time is counted. */
const asks = [mockState, mockProfile, mockSave, jest.spyOn(AsyncStorage, 'getItem'), jest.spyOn(AsyncStorage, 'setItem')];
const settle = async () => {
  const sent = (): unknown[] => asks.flatMap((ask) => ask.mock.results.map((one) => one.value));
  for (let answered = -1; answered !== sent().length;) {
    const out = sent();
    answered = out.length;
    await act(async () => { await Promise.allSettled(out); });
  }
};
const home = async ({ row = SIGNED_UP, daysAgo = 1 }: { row?: object; daysAgo?: number } = {}) => {
  mockState.mockImplementation(async () => ({ answers, completed: true, completed_at: new Date(Date.now() - daysAgo * DAY).toISOString(), consent_recorded: true }));
  mockProfile.mockResolvedValue({ data: row });
  await setUserCache({ id: 'client-1', email: 'client-1@example.test', role: 'student', profile: row } as unknown as CurrentUser);
  const view = await render(<HomeNoticeSlot><ProfileNudge hasCoachPlan={false} hasTargets /></HomeNoticeSlot>);
  await settle();
  return view;
};
const press = async (...ids: string[]) => { for (const id of ids) { await fireEvent.press(screen.getByTestId(id)); await settle(); } };
const asked = () => ['G2', 'L2', 'T2', 'T4', 'N3', 'N5'].filter((id) => screen.queryByTestId(`later-${id}`));

beforeEach(async () => {
  jest.clearAllMocks();
  await clearUserCache();
  await AsyncStorage.clear();
  answers = { ...ANSWERS };
  mockSave.mockImplementation(async (body: { answers: Answers }) => { Object.assign(answers, body.answers); return {}; });
});

it('one question, then the next: each answer is sent alone', async () => {
  await home();
  expect([asked(), screen.getByText('FINISH YOUR PROFILE') !== null, screen.getByText('Why does your goal matter to you?') !== null]).toEqual([['G2'], true, true]);
  await press('consult-chip-energy', 'consult-chip-family');
  expect(mockSave).not.toHaveBeenCalled();
  await press('later-save');
  expect(asked()).toEqual(['L2']);
  await press('consult-chip-7_8'); // one answer of a few needs no Save
  expect(asked()).toEqual(['T2']);
  expect(mockSave.mock.calls.map(([body]) => body)).toEqual([
    { version: 'consult-v1', answers: { G2: ['energy', 'family'] } }, { version: 'consult-v1', answers: { L2: '7_8' } }]);
});

it('Skip leaves one for good, and nothing is sent for it; after the last the notice is gone', async () => {
  const view = await home();
  await press('later-skip', 'later-skip', 'later-skip', 'later-skip');
  expect(asked()).toEqual(['N3']);
  await view.unmount();
  const again = await home();
  expect(asked()).toEqual(['N3']);
  await press('consult-chip-3', 'later-skip');
  expect(screen.queryByTestId('profile-nudge')).toBeNull();
  expect(mockSave).toHaveBeenCalledTimes(1);
  await again.unmount();
  mockState.mockClear();
  await home();
  expect(mockState).toHaveBeenCalledTimes(1); // the notice is over when a read finds nothing left
});

it('Not now puts it off for three days', async () => {
  const view = await home();
  await press('later-not-now');
  expect(asked()).toEqual([]);
  await view.unmount();
  await home();
  expect(asked()).toEqual([]);
});

it.each<[string, object]>([
  ['the weight', { current_weight_lbs: 168 }], ['the goal', { goal_type: 'maintenance' }], ['the goal weight', { target_weight_lbs: 160 }],
  ['what to avoid', { dietary_restrictions: ['dairy', 'nuts'] }], ['the days', { workout_days_per_week: 4 }], ['the place', { equipment_access: ['home_gym'], has_gym_membership: false }],
])('%s was changed on Edit profile since: nobody is asked, so nothing is written over it', async (_what, changed) => {
  expect([profileAsAnswered(ANSWERS, SIGNED_UP), profileAsAnswered(ANSWERS, { ...SIGNED_UP, ...changed })]).toEqual([true, false]);
  await home({ row: { ...SIGNED_UP, ...changed } });
  expect(asked()).toEqual([]);
});

it('Edit profile saved a new weight while Home stood under it: the question is gone', async () => {
  await home();
  expect(asked()).toEqual(['G2']);
  const row = { ...SIGNED_UP, current_weight_lbs: 168 };
  mockProfile.mockResolvedValue({ data: row });
  await act(async () => { await setUserCache({ id: 'client-1', email: 'client-1@example.test', role: 'student', profile: row } as unknown as CurrentUser); });
  await settle();
  expect(asked()).toEqual([]);
});

it('changed on another phone while the question stood there: the answer is not sent', async () => {
  await home();
  mockProfile.mockResolvedValue({ data: { ...SIGNED_UP, current_weight_lbs: 168 } });
  await press('later-skip', 'consult-chip-7_8');
  expect([mockSave.mock.calls, asked()]).toEqual([[], []]);
});

it('two fast taps on one answer leave the next question standing', async () => {
  await home();
  await press('later-skip');
  const pill = screen.getByTestId('consult-chip-7_8');
  await act(async () => { pill.props.onClick({}); pill.props.onClick({}); });
  await settle();
  expect([asked(), mockSave.mock.calls.length]).toEqual([['T2'], 1]);
});

it('a save that failed says so, keeps the answer and takes it again', async () => {
  await home();
  await press('later-skip');
  mockSave.mockRejectedValueOnce(new Error('no connection'));
  await press('consult-chip-7_8');
  expect([asked(), screen.getByText('Could not save your answer. Try again.') !== null]).toEqual([['L2'], true]);
  await press('consult-chip-7_8');
  expect(asked()).toEqual(['T2']);
});

it('a plan of more than a month ago, or one that cannot be read: nothing is asked', async () => {
  const view = await home({ daysAgo: 31 });
  expect(asked()).toEqual([]);
  await view.unmount();
  await AsyncStorage.clear();
  mockProfile.mockRejectedValue(new Error('no connection'));
  await render(<HomeNoticeSlot><ProfileNudge hasCoachPlan={false} hasTargets /></HomeNoticeSlot>);
  await settle();
  expect(asked()).toEqual([]);
});

it('"No number, just the goal": the questions come before the goal weight', async () => {
  answers.B4 = null;
  await home({ row: { ...SIGNED_UP, target_weight_lbs: null } });
  expect([asked(), screen.queryByText('Add target weight to your profile.')]).toEqual([['G2'], null]);
});
