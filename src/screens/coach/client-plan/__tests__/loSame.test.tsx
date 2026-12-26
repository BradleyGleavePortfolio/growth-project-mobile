/** LO: with a server that does not say "later" the page of this change and the page of main draw, send, read and say the same, to the letter. */
import React from 'react';
import { AccessibilityInfo, Alert, AppState, ScrollView } from 'react-native';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { NavigationContainer, createNavigationContainerRef } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import api from '../../../../services/api';
import Before from '../../client-plan-base/ClientPlanScreen';
import After from '../ClientPlanScreen';

jest.mock('../../../../services/api', () => ({ __esModule: true, default: { get: jest.fn(), put: jest.fn() } }));
jest.mock('../../../../utils/idempotency', () => { let n = 0; return { ...jest.requireActual('../../../../utils/idempotency'), generateIdempotencyKey: () => `key-${(n += 1)}`, mockAnew: () => { n = 0; } }; });
jest.mock('../../../../hooks/useExerciseNames', () => ({ ...jest.requireActual('../../../../hooks/useExerciseNames'), useExerciseNames: () => ({ names: { squat: 'Back squat', bench: 'Bench press' }, loading: false, bodyWeight: {} }) }));
jest.mock('../../../../lib/userCache', () => ({ readUserCache: async () => ({ id: 'sam', name: 'Sam Carter' }), onUserCacheChange: () => () => undefined }));
const row = (order: number, id: string, reps = 10) => ({ order, exercise_external_id: id, key: id, sets: 3, reps_or_duration_seconds: reps, unit: 'reps', weight_lbs: 100, rest_seconds: 120, superset_group_id: null, notes: null, alternatives: 0, was: null, added: false });
const day = (version: string, reps: number, note: string | null = null) => ({ id: 'tue', day: '2026-10-13', name: 'Full body A', type: 'strength', program: { id: 'p', name: 'Base', week: 1, weeks: 6 }, program_day: 2, state: 'open', can_change: true, version, note, kept_earlier: false, removed: [], exercises: [row(1, 'squat', reps), row(2, 'bench')] });
const AHEAD = ['2026-10-13', '2026-10-20', '2026-10-27'].map((d, i) => ({ id: i ? `tue${i + 1}` : 'tue', day: d, program_id: 'p', program_day: 2, keys: ['squat', 'bench'] }));
const Stack = createNativeStackNavigator();
/** The tree as text, every prop in it: a function is "fn", an object inside itself is "round", the names the navigator makes up are left out. */
const flat = (v: unknown, up: unknown[] = []): unknown => {
  if (typeof v === 'function') return 'fn';
  if (typeof v !== 'object' || v === null) return typeof v === 'string' ? v.replace(/ClientPlan-[\w-]+/g, 'ClientPlan-key').replace(/[_:]r[\w]*[_:]/g, 'rid') : v;
  if (up.includes(v) || up.length > 14) return 'round';
  if (Array.isArray(v)) return v.map((x) => flat(x, [...up, v]));
  const kin = '$$typeof' in v || v.constructor !== Object ? {} : v;
  return Object.fromEntries(Object.entries('type' in v && 'children' in v ? { type: (v as { type: unknown }).type, props: (v as { props: unknown }).props, children: (v as { children: unknown }).children } : kin).map(([k, x]) => [k, flat(x, k === 'children' ? [] : [...up, v])]));
};
const film = async (Page: React.ComponentType, ahead_complete: boolean) => {
  (jest.requireMock('../../../../utils/idempotency') as { mockAnew: () => void }).mockAnew();
  const client = new QueryClient({ defaultOptions: { queries: { staleTime: 30_000, retry: 2 } } });
  const get = (api.get as jest.Mock).mockReset(); const put = (api.put as jest.Mock).mockReset();
  let now = day('v1', 10);
  get.mockImplementation(async () => ({ data: { week_start: '2026-10-12', today: '2026-10-13', can: ['save'], days: [now], ahead: AHEAD, ahead_complete } }));
  const say = jest.spyOn(AccessibilityInfo, 'announceForAccessibility').mockReset().mockImplementation(() => undefined);
  const toTop = jest.spyOn((ScrollView as unknown as { prototype: Record<string, jest.Mock> }).prototype, 'scrollTo').mockClear();
  const frames: string[] = [];
  const shot = async (what: string) => { await act(async () => { await jest.advanceTimersByTimeAsync(100); }); frames.push(`${what} ${JSON.stringify(flat(screen.toJSON()))} reads ${get.mock.calls.length} tops ${toTop.mock.calls.length} said ${JSON.stringify(say.mock.calls)} sent ${JSON.stringify(put.mock.calls)}`); };
  await render(<QueryClientProvider client={client}><NavigationContainer ref={createNavigationContainerRef()} initialState={{ routes: [{ name: 'ClientPlan', params: { clientId: 'c1', clientName: 'Jordan Reyes' } }] }}><Stack.Navigator screenOptions={{ headerShown: false }}><Stack.Screen name="ClientPlan" component={Page} /></Stack.Navigator></NavigationContainer></QueryClientProvider>);
  await waitFor(() => expect(screen.getByTestId('plan-day-title')).toHaveTextContent('Full body A'));
  await shot('open');
  const more = async () => { await fireEvent.press(screen.getByLabelText(/^Back squat, 3 sets of/)); await fireEvent.press(screen.getByLabelText('Increase reps')); await fireEvent.press(screen.getByTestId('plan-exercise-done')); };
  const send = () => fireEvent.press(screen.getByTestId('plan-send'));
  await more(); await shot('changed');
  put.mockRejectedValueOnce(Object.assign(new Error('timeout'), { code: 'ECONNABORTED' })); await send(); await shot('no answer');
  put.mockImplementationOnce(async () => { now = day('v2', 11); return { data: { change_id: 'c', day: now, changed: ['tue'], stayed: [] } }; }); await send(); await shot('sent');
  await more(); await shot('changed again');
  put.mockRejectedValueOnce(Object.assign(new Error('no'), { response: { status: 409, data: { code: 'day_changed' } } })); await send(); await shot('refused');
  await fireEvent.press(screen.getByTestId('plan-note-open')); await fireEvent.changeText(screen.getByTestId('plan-note-box'), 'Easy'); await fireEvent.press(screen.getByTestId('plan-note-done')); await shot('note');
  await fireEvent.press(screen.getByLabelText('Undo last change')); await shot('undone');
  await cleanup(); client.clear();
  return frames;
};
beforeEach(() => { jest.useFakeTimers({ now: new Date('2026-10-13T15:00:00Z') }); jest.spyOn(Alert, 'alert').mockImplementation(() => undefined); jest.spyOn(AppState, 'addEventListener').mockImplementation(() => ({ remove: () => undefined }) as never); });
afterEach(() => { jest.useRealTimers(); });
it.each([true, false])('the same frames, requests, reads and spoken words (all days named: %s)', async (complete) => {
  const before = await film(Before as React.ComponentType, complete);
  const after = await film(After as React.ComponentType, complete);
  expect(before.length).toBe(8);
  console.log('LO SAME', before.map((f) => `${f.split(' ')[0]} ${f.length}`).join(', '), before[1].includes('Jordan gets this when you tap Send.'), before[3].includes('Changed for Jordan'), before[5].includes('Here it is now'), 'the two with a later answer differ:', before[0] !== before[1]);
  expect(before[7].split('"Idempotency-Key"').length).toBe(4);
  after.forEach((f, i) => expect(f).toBe(before[i]));
});
