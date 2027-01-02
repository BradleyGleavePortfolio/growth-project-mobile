/**
 * REFINE-2-1, 2: the sign-up leaves "How many times do you usually eat in a day?" for Home (LATER_QUESTIONS, N3).
 * What is answered there is what Settings shows, also in the same start of the app and after a switch was turned.
 */
import React from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { act, fireEvent, render, renderHook, screen, waitFor } from '@testing-library/react-native';
import { HomeNoticeSlot } from '../HomeNoticeSlot';
import ProfileNudge from '../ProfileNudge';
import { resetSettingsAtSignOut, SETTINGS_KEY, useSettings, type ClientSettings } from '../../../hooks/useSettings';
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

let answers: Answers;
let row: Record<string, unknown>;

beforeEach(async () => {
  jest.clearAllMocks();
  await clearUserCache();
  await AsyncStorage.clear();
  resetSettingsAtSignOut();
  answers = {
    G1: 'fat_loss', B1: 'female', B2: '1992-04-15', B3: { height_cm: 178, weight_lbs: 172, unit: 'imperial' }, B4: 165, L1: 'moderate',
    T1: 'beginner', T3: 'no', S1: '3', S2: 'morning', S3: 'gym', N1: 'none', N2: ['dairy'], P4: 'no',
    G2: ['energy'], L2: '7_8', T2: 'x', T4: 'x',
  };
  row = { ...SIGNED_UP, meals_per_day: null };
  mockState.mockImplementation(async () => ({ answers, completed: true, completed_at: new Date().toISOString(), consent_recorded: true }));
  mockProfile.mockImplementation(async () => ({ data: { ...row } }));
  // As the server does (consultation-answers.ts, profileFieldsFromAnswers): the answer is on the profile with the save.
  mockSave.mockImplementation(async (body: { answers: Answers }) => {
    Object.assign(answers, body.answers);
    if (body.answers.N3) row.meals_per_day = Number(body.answers.N3);
    return {};
  });
  await setUserCache({ id: 'client-1', email: 'client-1@example.test', role: 'student', profile: row } as unknown as CurrentUser);
});

const onPhone = async () => JSON.parse((await AsyncStorage.getItem(SETTINGS_KEY)) ?? '{}') as Partial<ClientSettings>;
/** Home is open (it reads the settings), and the client answers 3. */
async function homeAnswersThree(before?: (home: ReturnType<typeof useSettings>) => void) {
  const home = await renderHook(() => useSettings());
  await waitFor(() => expect(mockProfile).toHaveBeenCalled());
  await act(async () => { before?.(home.result.current); });
  await render(<HomeNoticeSlot><ProfileNudge hasCoachPlan={false} hasTargets /></HomeNoticeSlot>);
  await waitFor(() => screen.getByTestId('later-N3'));
  await fireEvent.press(screen.getByTestId('consult-chip-3'));
  await waitFor(() => expect(screen.queryByTestId('later-N3')).toBeNull()); // saved: the next question, or none
  expect(mockSave).toHaveBeenCalledTimes(1);
  expect(row.meals_per_day).toBe(3);
  return home;
}
/** Settings is opened, and has read what the phone keeps. */
async function settingsPage() {
  const page = await renderHook(() => useSettings());
  await waitFor(() => expect(page.result.current.loaded).toBe(true));
  return page.result.current.settings;
}

it('answered 3 on Home: Settings, opened next, says 3', async () => {
  const home = await homeAnswersThree();
  expect(home.result.current.settings.mealsPerDay).toBe(3); // a page that is open sees it at once
  expect(await settingsPage()).toMatchObject({ mealsPerDay: 3 });
});

it('a switch was turned before the answer: Settings says 3 after the next start of the app too', async () => {
  const home = await homeAnswersThree((s) => s.updateSetting('fastingAlerts', false));
  await home.unmount();
  resetSettingsAtSignOut(); // the app starts again; what the phone keeps stays
  expect(await onPhone()).toMatchObject({ mealsPerDay: 3, fastingAlerts: false });
  expect(await settingsPage()).toMatchObject({ mealsPerDay: 3, fastingAlerts: false });
});
