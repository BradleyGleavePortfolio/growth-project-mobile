/**
 * LO lens, growth-project-mobile#1203 round 3. The walker meets the waits of a step one after the other, each on the page
 * that stands there at that moment. After "Send to Sam" the first wait ("2 of 4 done") is met by the summary, the second
 * (train-start) by any Train: one that still counts 1 of 4, or one that never ends its loading.
 */
import React from 'react';
import { render, waitFor } from '@testing-library/react-native';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';

jest.mock('@expo/vector-icons', () => ({ Ionicons: () => null }));
jest.mock('@react-navigation/native', () => ({ useNavigation: () => ({ navigate: jest.fn() }), useFocusEffect: () => undefined }));
jest.mock('../../src/components/StatusBarBand', () => ({ useStatusBarBand: () => undefined }));
jest.mock('../../src/components/workout/RefusedWorkoutCard', () => () => null);
let mockRows = [];
jest.mock('../../src/hooks/useWorkoutBuilder', () => ({ ...jest.requireActual('../../src/hooks/useWorkoutBuilder'), useMyWorkoutAssignments: () => ({ data: mockRows }) }));
jest.mock('../../src/hooks/useCalendar', () => ({ useMyCoaches: () => ({ data: [{ coach_id: 'coach', name: 'Sam Carter' }] }) }));
jest.mock('../../src/hooks/useExerciseNames', () => ({ useExerciseNames: () => ({ names: { bench: 'Bench Press' }, loading: false }) }));
jest.mock('../../src/hooks/useReducedMotion', () => ({ useReducedMotion: () => true }));
jest.mock('../../src/storage/activeWorkoutSession', () => ({ loadActiveWorkoutSession: async () => null }));
jest.mock('@expo-google-fonts/cormorant-garamond', () => ({ CormorantGaramond_400Regular_Italic: 1, useFonts: () => [true] }));

import WorkoutSummaryC5 from '../../src/screens/client/active-workout/WorkoutSummaryC5';
import { TrainDay, TrainMasthead } from '../../src/screens/client/train/TrainToday';
import { StyleBBubble } from '../../src/components/messaging/StyleBThread';
import { TROUBLE, roadsOf } from '../ios-walk/roads';

const TODAY = '2026-05-02';
const row = (id, day, completed_at = null, skipped_at = null) => ({ id, workout_plan_id: 'p', client_id: 'c1', assigned_by_coach_id: 'coach',
  scheduled_for: day, completed_at, skipped_at, post_rpe: null, post_notes: null, snapshot_source: true, snapshot: { plan_name: 'Upper body', plan_type: 'strength' },
  workout_plan: { id: 'p', name: 'Upper body', type: 'strength', duration_estimate_minutes: 45, exercises: [] },
  exercises: [{ exercise_external_id: 'bench', order: 1, sets: 3, reps_or_duration_seconds: 8, weight_lbs: 135, rest_seconds: 90, superset_group_id: null, notes: null }] });
const week = (done) => [row('a', '2026-04-27', null, '2026-05-02T17:00:00Z'), row('b', '2026-04-29', '2026-04-29T18:00:00Z'),
  row('today', TODAY, done), row('c', '2026-05-03')];
const STALE = week(null);
const RIGHT = week('2026-05-02T17:00:00Z');

function read(node, found = { ids: [], lines: [] }) {
  if (Array.isArray(node)) node.forEach((n) => read(n, found));
  else if (typeof node === 'string') found.lines.push(node);
  else if (node) {
    const { testID, accessibilityLabel, value, placeholder } = node.props;
    if (testID) found.ids.push(testID);
    found.lines.push(...[accessibilityLabel, value, placeholder].filter((x) => typeof x === 'string'));
    read(node.children ?? [], found);
  }
  return found;
}
const whole = (words, line) => new RegExp(`^(?:${words})$`, 'i').test(line);
const met = (what, page) => (typeof what === 'object' && what.id !== undefined
  ? page.ids.some((id) => whole(what.id, id)) : page.lines.some((line) => whole(typeof what === 'string' ? what : what.text, line)));

const stepOf = (page) => roadsOf('client').flatMap((road) => road.steps).find((step) => step.page === page);
const waitsOf = (step) => {
  const press = step.do.map((command) => 'tapOn' in command).lastIndexOf(true);
  return step.do.slice(press + 1).flatMap((command) => (command.extendedWaitUntil ? [command.extendedWaitUntil.visible] : []));
};
/** The pages as they come after the press, the last one stays: each wait is met by the page that stands there or by a later one. */
function greenAlong(waits, pages) {
  let at = 0;
  for (const what of waits) {
    while (at < pages.length && !met(what, pages[at])) at += 1;
    if (at === pages.length) return false;
  }
  return !pages.at(-1).lines.some((line) => new RegExp(TROUBLE, 'i').test(line));
}

const inApp = (page) => <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>{page}</QueryClientProvider>;
async function summary() {
  mockRows = STALE;
  return read((await render(inApp(<WorkoutSummaryC5 assignmentId="today" today={TODAY} minutes={0} sets={1} volume={1120} lines={[]} effort={null} note=""
    onEffort={() => {}} onNote={() => {}} onSend={() => {}} onTryAgain={() => {}} onBack={() => {}} status="sending" sentKey="k" />))).toJSON());
}
async function train(rows, state) {
  mockRows = rows;
  const next = rows.find((r) => !r.completed_at && !r.skipped_at);
  const view = await render(inApp(<><TrainMasthead rows={rows} today={TODAY} state={state} />
    <TrainDay workout={state === 'loading' ? null : next} rows={rows} hasAny state={state} coachless={false} coachId="coach" userId="c1" onStart={() => {}} onRetry={() => {}} today={TODAY} /></>));
  await waitFor(() => expect(view.getByTestId('train-start')).toBeTruthy());
  return read(view.toJSON());
}
const both = (step) => [waitsOf(step), [...waitsOf(step)].reverse()];

it('control: Train with the workout counted is green, the summary alone is red, in either order of the waits', async () => {
  const [now, turned] = both(stepOf('workout-sent'));
  const [sum, right] = [await summary(), await train(RIGHT, 'ready')];
  expect([greenAlong(now, [sum, right]), greenAlong(turned, [sum, right])]).toEqual([true, true]);
  expect([greenAlong(now, [sum]), greenAlong(turned, [sum])]).toEqual([false, false]);
});

it('LO r3, 1a: with the two waits turned round, a Train that still counts 1 of 4 is red, and so is one that never ends its loading', async () => {
  const [, turned] = both(stepOf('workout-sent'));
  const sum = await summary();
  expect([greenAlong(turned, [sum, await train(STALE, 'ready')]), greenAlong(turned, [sum, await train([], 'loading')])]).toEqual([false, false]);
});

it('LO r3, 1b: as they stand, a Train that still counts 1 of 4 after the workout was sent is red', async () => {
  const [now] = both(stepOf('workout-sent'));
  const stale = await train(STALE, 'ready');
  expect(stale.lines).toContain('1 of 4 done');
  expect(greenAlong(now, [await summary(), stale])).toBe(false);
});

it('LO r3, 1c: as they stand, a Train that never ends its loading is red', async () => {
  const [now] = both(stepOf('workout-sent'));
  const loading = await train([], 'loading');
  expect(loading.ids).toContain('train-day-loading');
  expect(greenAlong(now, [await summary(), loading])).toBe(false);
});

it('LO r3, 2: a message of the client that is still on its way, without "Sent" under it, does not count as sent', async () => {
  const body = stepOf('message-typed').do.find((command) => command.inputText).inputText;
  // MessagesScreen gives the bubble of a message on its way the state "sent" without showSent.
  const page = read((await render(<StyleBBubble message={{ id: 'pending_1', body, created_at: '2026-05-02T17:00:00Z', pending: true }} isMe state="sent" showSent={false}
    groupEnd animateIn={false} reduceMotion onLongPress={() => {}} onRetry={() => {}} />)).toJSON());
  expect(page.lines).not.toContain('Sent');
  expect(greenAlong(waitsOf(stepOf('message-sent')), [page])).toBe(false);
});
