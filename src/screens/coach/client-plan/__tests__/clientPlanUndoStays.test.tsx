/**
 * PLAN-DAY-UNDO-M, review: while the request of the arrow runs, the page stays, as it does while Send runs
 * (clientPlanSend.test.tsx, "while it runs nothing moves"). Otherwise a lost answer is told to nobody: the client still
 * has the change, and the arrow that could take it back is gone with the page.
 */
import React from 'react';
import { AccessibilityInfo, AppState, Text } from 'react-native';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { NavigationContainer, StackActions, createNavigationContainerRef } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import api from '../../../../services/api';
import { HapticService } from '../../../../ui/haptics/haptics.service';
import ClientPlanScreen from '../ClientPlanScreen';
import type { PlanDay, PlanRow, PlanWeek } from '../planTypes';

jest.mock('../../../../services/api', () => ({ __esModule: true, default: { get: jest.fn(), put: jest.fn(), post: jest.fn() } }));
jest.mock('../../../../hooks/useExerciseNames', () => ({ ...jest.requireActual('../../../../hooks/useExerciseNames'), useExerciseNames: () => ({ names: { squat: 'Back squat' }, loading: false, bodyWeight: {} }) }));
jest.mock('../../../../lib/userCache', () => ({ readUserCache: async () => ({ id: 'sam', name: 'Sam Carter' }), onUserCacheChange: () => () => undefined }));

const squat = (order: number, reps: number): PlanRow => ({
  order, exercise_external_id: 'squat', key: 'squat', sets: 3, reps_or_duration_seconds: reps, unit: 'reps', weight_lbs: null, rest_seconds: 120,
  superset_group_id: null, notes: null, alternatives: 0, was: reps === 10 ? null : { reps_or_duration_seconds: 10 }, added: false,
});
const tuesday = (n: number, reps: number): PlanDay => ({
  id: 'tue', day: '2026-10-13', name: 'Full body A', type: 'strength', program: null, program_day: null, state: 'open', can_change: true,
  version: `v${n}`, note: null, kept_earlier: false, exercises: [squat(n, reps)], removed: [],
});
const NOT_SAVED = 'That did not save. Check your connection, then try again.';
const [get, put, post] = [api.get, api.put, api.post] as jest.Mock[];
const Stack = createNativeStackNavigator();
const Elsewhere = () => <Text>Elsewhere</Text>;
const tap = (label: string | RegExp) => fireEvent.press(screen.getByLabelText(label));
const tick = (ms = 100) => act(async () => { await jest.advanceTimersByTimeAsync(ms); });

beforeEach(() => {
  jest.clearAllMocks();
  jest.useFakeTimers({ now: new Date('2031-02-03T04:05:06Z') });
  jest.spyOn(AccessibilityInfo, 'announceForAccessibility').mockImplementation(() => undefined);
  jest.spyOn(HapticService, 'success').mockResolvedValue(undefined);
  jest.spyOn(AppState, 'addEventListener').mockImplementation(() => ({ remove: () => undefined }) as never);
});
afterEach(async () => { await cleanup(); jest.useRealTimers(); jest.restoreAllMocks(); });

it('while a sent change is taken back the page stays, a lost answer is told there, and the arrow still takes it back', async () => {
  let stands = tuesday(1, 10);
  get.mockImplementation(async () => ({ data: { week_start: '2026-10-12', today: '2026-10-13', can: ['save', 'later', 'undo'], days: [stands], ahead: [], ahead_complete: true } satisfies PlanWeek }));
  put.mockImplementation(async () => { stands = tuesday(2, 11); return { data: { change_id: 'c1', day: stands, changed: ['tue'], stayed: [] } }; });
  const nav = createNavigationContainerRef();
  const client = new QueryClient();
  await render(
    <QueryClientProvider client={client}>
      <NavigationContainer ref={nav} initialState={{ routes: [{ name: 'Clients' }, { name: 'ClientPlan', params: { clientId: 'c1', clientName: 'Jordan Reyes' } }] }}>
        <Stack.Navigator screenOptions={{ headerShown: false }}>
          <Stack.Screen name="Clients" component={Elsewhere} /><Stack.Screen name="ClientPlan" component={ClientPlanScreen as React.ComponentType} />
        </Stack.Navigator>
      </NavigationContainer>
    </QueryClientProvider>,
  );
  await waitFor(() => expect(screen.getByTestId('plan-day-title')).toHaveTextContent('Full body A'));
  await tap(/^Back squat, 3 sets of/);
  await tap('Increase reps');
  await fireEvent.press(screen.getByTestId('plan-exercise-done'));
  await fireEvent.press(screen.getByTestId('plan-send'));
  await tick();

  let lose: () => void = () => undefined;
  post.mockImplementationOnce(() => new Promise((_, no) => { lose = () => no(Object.assign(new Error('timeout of 30000ms exceeded'), { code: 'ECONNABORTED' })); }));
  await tap('Undo last change');
  await tick(10_000); // no signal: the request runs, and the client still has 3 sets of 11
  const seen = () => ({ page: screen.queryAllByTestId('plan-day-title').length, theOneBefore: screen.queryAllByText('Elsewhere').length });
  await tap('Back');
  expect(seen()).toEqual({ page: 1, theOneBefore: 0 });
  await act(async () => { nav.dispatch(StackActions.popToTop()); });
  expect(seen()).toEqual({ page: 1, theOneBefore: 0 });
  await act(async () => lose());
  await tick();
  expect(AccessibilityInfo.announceForAccessibility).toHaveBeenLastCalledWith(NOT_SAVED);
  expect(screen.getByTestId('plan-send-card')).toHaveTextContent(NOT_SAVED);

  post.mockImplementationOnce(async () => { stands = tuesday(3, 10); return { data: { back: ['tue'], stayed: [] } }; });
  await tap('Undo last change');
  await tick();
  expect(screen.getByTestId('plan-send-card')).toHaveTextContent('Your change is taken back.');
  const [first, second] = post.mock.calls.map(([, , config]) => config.headers['Idempotency-Key']);
  expect(second).toBe(first);
  await tap('Back'); // with an answer the way is free again
  expect(seen()).toEqual({ page: 0, theOneBefore: 1 });
  client.clear();
});
