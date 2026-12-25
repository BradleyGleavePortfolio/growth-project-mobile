// REDO-INSETS-133 PR 2 (agent 133): Weekly report on the progress-details
// reference. Top from the Screen wrapper, no first-person title, rounded
// tokens only, and today's totals stay unknown until the log is read.
import React from 'react';
import * as fs from 'fs';
import * as path from 'path';
import { StyleSheet } from 'react-native';
import { render, waitFor } from '@testing-library/react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import type { NavigationProp, ParamListBase } from '@react-navigation/native';
import { logApi, weightApi } from '../services/api';
import { layout } from '../theme/tokens';
import ReportScreen from '../screens/client/ReportScreen';
import { featureFlags } from '../config/featureFlags';

// Pins EXPO_PUBLIC_FF_CLIENT_PROGRESS_V2 off: this file is the classic Weekly report (ReportScreen.tsx:25 swaps in Week in review).
jest.replaceProperty(featureFlags, 'clientProgressV2', false);

jest.mock('@expo/vector-icons', () => ({ Ionicons: () => null }));
jest.mock('../theme/ThemeProvider', () => ({
  useTheme: () => ({ colors: jest.requireActual('../constants/colors').default, semanticColors: jest.requireActual('../theme/tokens').lightTokens }),
}));
jest.mock('../hooks/useCurrentUser', () => ({
  useCurrentUser: () => ({ id: 'u1', firstName: 'Ada', profile: { current_weight: 180, calorie_target: 1600, primary_goal: 'maintain', ...mockProfile } }),
}));
let mockProfile: object = {};
const mockState = jest.fn();
jest.mock('../api/consultationApi', () => ({ consultationApi: { getState: () => mockState() } }));
// R5m: the server's target (R4 floor, R5 holds) as on Home and Food Log.
let mockServerTargets: { calories: number; protein: number; carbs: number; fat: number } | null = null;
jest.mock('../hooks/useMacroTargets', () => ({ useMacroTargets: () => mockServerTargets }));
const mockCurrentForSelf = jest.fn();
jest.mock('../api/macrosApi', () => ({ macrosApi: { currentForSelf: () => mockCurrentForSelf() } }));
jest.mock('../services/api', () => ({
  logApi: { getDaily: jest.fn() },
  weightApi: { getHistory: jest.fn() },
}));

const navigation = { goBack: jest.fn() as () => void } as NavigationProp<ParamListBase>;
const DEVICES = [
  { name: 'Android 360x800', frame: { x: 0, y: 0, width: 360, height: 800 }, insets: { top: 24, bottom: 16, left: 0, right: 0 } },
  { name: 'iPhone 390x844', frame: { x: 0, y: 0, width: 390, height: 844 }, insets: { top: 47, bottom: 34, left: 0, right: 0 } },
];
const mount = (d: (typeof DEVICES)[number]) => render(
  <SafeAreaProvider initialMetrics={{ frame: d.frame, insets: d.insets }}><ReportScreen navigation={navigation} /></SafeAreaProvider>,
);

beforeEach(() => {
  mockProfile = {};
  mockState.mockReset().mockResolvedValue(null);
  mockServerTargets = null;
  mockCurrentForSelf.mockReset().mockResolvedValue({ data: null });
  jest.mocked(weightApi.getHistory).mockResolvedValue({ data: [] } as Awaited<ReturnType<typeof weightApi.getHistory>>);
});

it.each(DEVICES)('sits insets.top + 12 under the status bar on $name, titled Weekly report', async (d) => {
  jest.mocked(logApi.getDaily).mockResolvedValue({ data: { entries: [] } } as Awaited<ReturnType<typeof logApi.getDaily>>);
  const s = await mount(d);
  await waitFor(() => expect(s.getAllByText('0')).toHaveLength(4));
  expect(StyleSheet.flatten(s.getByTestId('report').props.style).paddingTop).toBe(d.insets.top + layout.statusBarGap);
  expect(s.getByRole('header', { name: 'Weekly report' })).toBeTruthy();
  expect(s.queryByText(/My Report/)).toBeNull();
  expect(s.getByText('Take a screenshot to keep this report.')).toBeTruthy();
  expect(s.getByLabelText('Back')).toBeTruthy();
});

it('shows -- for today, not zero, when the food log cannot be read', async () => {
  jest.mocked(logApi.getDaily).mockRejectedValue(new Error('offline'));
  jest.spyOn(console, 'error').mockImplementation(() => undefined);
  const s = await mount(DEVICES[0]);
  await waitFor(() => expect(logApi.getDaily).toHaveBeenCalled());
  await waitFor(() => expect(s.getAllByText('--').length).toBeGreaterThanOrEqual(4));
  expect(s.queryByText('0')).toBeNull();
});

it('shows no target number while the server target is still loading', async () => {
  mockServerTargets = { calories: 1400, protein: 150, carbs: 200, fat: 60 }; // stale cache
  mockCurrentForSelf.mockReturnValue(new Promise(() => undefined));
  jest.mocked(logApi.getDaily).mockResolvedValue({ data: { entries: [] } } as Awaited<ReturnType<typeof logApi.getDaily>>);
  const s = await mount(DEVICES[0]);
  await waitFor(() => expect(s.getAllByText('0')).toHaveLength(4));
  expect(s.queryByText(/Target:/)).toBeNull();
});

it('shows the server calorie target over the locally saved one', async () => {
  mockCurrentForSelf.mockResolvedValue({ data: { calories_kcal: 2000, protein_g: 150, carbs_g: 200, fats_g: 60 } });
  jest.mocked(logApi.getDaily).mockResolvedValue({ data: { entries: [] } } as Awaited<ReturnType<typeof logApi.getDaily>>);
  const s = await mount(DEVICES[0]);
  await waitFor(() => expect(s.getByText('Target: 2000 kcal / day')).toBeTruthy());
  expect(s.queryByText('Target: 1600 kcal / day')).toBeNull();
});

it('keeps the saved calorie target once the server confirms it has none', async () => {
  jest.mocked(logApi.getDaily).mockResolvedValue({ data: { entries: [] } } as Awaited<ReturnType<typeof logApi.getDaily>>);
  const s = await mount(DEVICES[0]);
  await waitFor(() => expect(s.getByText('Target: 1600 kcal / day')).toBeTruthy());
});

it.each([183, 177])('a %s lb weigh-in after 180 reads in the same colour: no red for a gain (C8 found 1)', async (lbs) => {
  jest.mocked(weightApi.getHistory).mockResolvedValue({ data: [{ id: 'w1', date: '2026-10-17', weight_lbs: lbs }] } as Awaited<ReturnType<typeof weightApi.getHistory>>);
  jest.mocked(logApi.getDaily).mockResolvedValue({ data: { entries: [] } } as Awaited<ReturnType<typeof logApi.getDaily>>);
  const s = await mount(DEVICES[0]);
  const change = await waitFor(() => s.getByTestId('report-weight-change'));
  expect(StyleSheet.flatten(change.props.style).color).toBe(jest.requireActual('../constants/colors').default.primary);
});

it('US-UNITS-M: a weigh-in stands beside its day, month first', async () => {
  jest.mocked(weightApi.getHistory).mockResolvedValue({ data: [{ id: 'w1', date: '2026-10-17T00:00:00.000Z', weight_lbs: 178.9 }] } as Awaited<ReturnType<typeof weightApi.getHistory>>);
  jest.mocked(logApi.getDaily).mockResolvedValue({ data: { entries: [] } } as Awaited<ReturnType<typeof logApi.getDaily>>);
  const s = await mount(DEVICES[1]);
  expect(await s.findByText('October 17, 2026')).toBeTruthy();
  expect(s.getByText('178.9 lbs')).toBeTruthy();
  expect(s.queryByText(/2026-10/)).toBeNull();
});

it('uses the rounded tokens only and the shared wrapper', () => {
  const src = fs.readFileSync(path.join(__dirname, '..', 'screens', 'client', 'ReportScreen.tsx'), 'utf8')
    .replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '');
  expect(src.match(/borderRadius:\s*\d/g)).toBeNull();
  expect(src).toMatch(/import \{ Screen \} from '\.\.\/\.\.\/ui'/);
  expect(src).not.toMatch(/paddingTop:\s*56/);
});

/** SMALL-TRUTHS-3-M, 1. Whose calories the server holds (engine.ts, caloriesHeld) is not told to eat less, or more. */
describe('the general guidance', () => {
  const HOLD = 'This is set to hold your weight steady.';
  const [LESS, MORE, NEITHER] = [/caloric deficit .* HIIT cardio/, /^Keep surplus calories clean/, /^Maintain consistent nutrition habits/];
  const answers = (more: object) => ({ answers: { B2: '1990-01-01', ...more }, completed: true });
  const child = { dob: `${new Date().getUTCFullYear() - 16}-01-01` };
  it.each<[string, object, () => unknown, string | RegExp]>([
    ['a yes on the safety page, to lose', { primary_goal: 'lose_moderate' }, async () => answers({ P7: 'yes' }), HOLD],
    ['a yes on the safety page, to gain', { primary_goal: 'gain' }, async () => answers({ P1: 'yes' }), HOLD],
    ['under 18, to lose', { primary_goal: 'lose_fast', ...child }, async () => answers({}), HOLD],
    ['under 18, to gain', { primary_goal: 'gain', ...child }, async () => answers({}), MORE],
    ['no yes, to lose', { primary_goal: 'lose_moderate' }, async () => answers({ P7: 'no' }), LESS],
    ['no safety page yet, to lose', { primary_goal: 'lose_moderate' }, async () => null, LESS],
    ['the safety answers cannot be read, to lose', { primary_goal: 'lose_moderate' }, async () => { throw new Error('offline'); }, NEITHER],
    ['the safety answers are on their way, to lose', { primary_goal: 'lose_moderate' }, () => new Promise(() => undefined), NEITHER],
  ])('%s', async (_name, profile, state, words) => {
    mockProfile = profile;
    mockState.mockImplementation(state);
    jest.mocked(logApi.getDaily).mockResolvedValue({ data: { entries: [] } } as Awaited<ReturnType<typeof logApi.getDaily>>);
    const s = await mount(DEVICES[1]);
    expect(await s.findByText(words)).toBeTruthy();
    for (const other of [HOLD, LESS, MORE, NEITHER].filter((w) => w !== words)) expect(s.queryByText(other)).toBeNull();
  });
});
