/**
 * EXERCISE-NAME-M: a coach reads an exercise's name, never its id, on the builder page and in a change of Ask AI.
 * The phone has a name for a saved row before the server answers, and when no name ever comes. Only the network is a
 * stand-in here.
 */
import React from 'react';
import { act, render, within } from '@testing-library/react-native';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import CoachWorkoutBuilderScreen from '../../../../screens/coach/CoachWorkoutBuilderScreen';
import WeekAiSheet from '../../ai-entry/WeekAiSheet';
import CoachExerciseName from '../CoachExerciseName';

const mockName = jest.fn();
const mockWrite = jest.fn();
let mockPlan: object = {};
jest.mock('../../../../services/api', () => ({
  __esModule: true,
  default: {
    get: (url: string) => (url.startsWith('/exercises/') ? mockName(decodeURIComponent(url.slice(11)))
      : url === '/workout-plans/plan-1' ? Promise.resolve({ data: mockPlan }) : Promise.reject({ isAxiosError: true, response: { status: 404 } })),
    post: (...a: unknown[]) => mockWrite('post', ...a), put: (...a: unknown[]) => mockWrite('put', ...a), patch: (...a: unknown[]) => mockWrite('patch', ...a),
  },
}));
jest.mock('../../../../config/featureFlags', () => ({ featureFlags: { mwbAutosave: true }, isFeatureEnabled: () => false }));
jest.mock('../../../../screens/client/wearables/components/useReduceMotion', () => ({ __esModule: true, useReduceMotion: () => true }));
jest.mock('@expo/vector-icons', () => ({ Ionicons: () => null }));
jest.mock('@react-navigation/native', () => ({
  __esModule: true,
  usePreventRemove: jest.fn(),
  useRoute: () => ({ name: 'CoachWorkoutBuilder', params: { planId: 'plan-1' } }),
  useNavigation: () => ({ goBack: jest.fn(), replace: jest.fn(), navigate: jest.fn(), addListener: () => jest.fn() }),
}));

/** Each kind of id a saved workout can hold, and the name the client's own page has for it. */
const KINDS: [string, string, string][] = [
  ['a row of the list', 'seed:push-001', 'Barbell Bench Press'],
  ['words for an id', 'barbell-back-squat', 'Back Squat'],
  ['an old outside id', '0043', 'Exercise'],
  ['a row the list no longer holds', 'seed:legs-999', 'Exercise'],
];
const never = () => new Promise(() => undefined);
const refused = (status: number) => () => Promise.reject({ isAxiosError: true, response: { status } });
const NO_NAME: [string, () => Promise<unknown>][] = [
  ['before the answer', never], ['after a 404', refused(404)], ['after a 503', refused(503)],
  ['with no signal', () => Promise.reject(new Error('Network Error'))],
  ['after an answer without a name', () => Promise.resolve({ data: { name: '' } })],
];
const row = (id: string, props: object = {}) => <CoachExerciseName id={id} fallback={id} prefix="1. " style={{}} {...props} />;
const land = () => act(async () => { await Promise.resolve(); });

beforeEach(() => { jest.clearAllMocks(); mockName.mockImplementation(never); });

describe.each(NO_NAME)('EXERCISE-NAME-M: %s', (_when, answer) => {
  it.each(KINDS)('%s has the name the phone has for it, and the server was asked once', async (_kind, id, name) => {
    mockName.mockImplementation(answer);
    const onName = jest.fn();
    const s = await render(row(id, { onName }));
    await land();
    expect(s.getByText(`1. ${name}`)).toBeTruthy();
    expect(mockName.mock.calls).toEqual([[id]]);
    expect(onName).not.toHaveBeenCalled(); // the page is told only the server's name
  });
});

describe('EXERCISE-NAME-M: the name', () => {
  it.each([['seed:legs-001', '1. Back Squat'], ['0043', '1. Exercise'], ['', '1. Exercise']])('the server\'s name stands once it comes, also in a row that was moved on the way (%s)', async (id, first) => {
    let answer!: (v: object) => void;
    mockName.mockImplementation(() => new Promise((resolve) => { answer = resolve; }));
    const onName = jest.fn();
    const s = await render(row(id, { onName }));
    expect(s.getByText(first)).toBeTruthy();
    await s.rerender(row(id, { onName, prefix: '2. ' }));
    answer({ data: { name: 'High Bar Squat' } });
    await land();
    expect(s.getByText('2. High Bar Squat')).toBeTruthy();
    expect(onName.mock.calls).toEqual([[id, 'High Bar Squat']]);
    expect(mockName).toHaveBeenCalledTimes(1);
  });

  it('a fresh pick keeps the name it was picked with, and nothing is asked', async () => {
    const s = await render(row('seed:legs-001', { fallback: 'Squat, high bar' }));
    expect(s.getByText('1. Squat, high bar')).toBeTruthy();
    expect(mockName).not.toHaveBeenCalled();
  });

  it('a row drawn again with another exercise has that one\'s own name, before and after its answer, and never the first one\'s', async () => {
    let answer!: (v: object) => void;
    mockName.mockImplementation(() => new Promise((resolve) => { answer = resolve; }));
    const s = await render(row('seed:push-001'));
    answer({ data: { name: 'Flat Bench Press' } });
    await land();
    expect(s.getByText('1. Flat Bench Press')).toBeTruthy();
    await s.rerender(row('seed:legs-001'));
    expect(s.getByText('1. Back Squat')).toBeTruthy();
    expect(s.queryByText(/Bench Press/)).toBeNull();
    answer({ data: { name: 'High Bar Squat' } });
    await land();
    expect(s.getByText('1. High Bar Squat')).toBeTruthy();
    expect(s.queryByText(/Bench Press/)).toBeNull();
    expect(mockName.mock.calls).toEqual([['seed:push-001'], ['seed:legs-001']]);
  });
});

describe('EXERCISE-NAME-M: the pages', () => {
  it.each([['before the answers', never], ['with no signal', () => Promise.reject(new Error('Network Error'))]])('the builder page %s: four saved rows, no id among them, one read each and nothing saved', async (_when, answer) => {
    mockName.mockImplementation(answer);
    mockPlan = { id: 'plan-1', coach_id: 'c1', name: 'Leg day', type: 'strength', duration_estimate_minutes: 45, created_at: '', updated_at: '', archived_at: null,
      exercises: KINDS.map(([, id], i) => ({ id: `row-${i}`, workout_plan_id: 'plan-1', exercise_external_id: id, order: i + 1, sets: 3, reps_or_duration_seconds: 8, unit: 'reps', weight_lbs: null, rest_seconds: 60, superset_group_id: null, notes: null })) };
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const s = await render(<QueryClientProvider client={client}><CoachWorkoutBuilderScreen /></QueryClientProvider>);
    await land();
    // BUILDER-ROWS-M: the client's letter stands in a square of its own, beside the name.
    KINDS.forEach(([, , name], i) => ['ABCD'[i], name].forEach((words) => expect(within(s.getByTestId(`row-${i}-header`)).getByText(words)).toBeTruthy()));
    const page = JSON.stringify(s.toJSON());
    KINDS.forEach(([, id]) => expect(page).not.toContain(id));
    expect(mockName.mock.calls.map(([id]) => id)).toEqual(KINDS.map(([, id]) => id));
    expect(mockWrite).not.toHaveBeenCalled();
    client.clear();
  });

  it('Ask AI for a week: a removed exercise in the older answer has its name', async () => {
    const change = { change_id: 'c0', kind: 'removed', op: {}, exercise: null, reason: 'Less for the knee.', warnings: [], before: { exercise_external_id: 'seed:legs-001', sets: 3, reps_or_duration_seconds: 8 }, after: null };
    mockWrite.mockResolvedValue({ data: { draft_id: 'd0', summary: 'One less.', dropped: [], context_used: [], screening_flag: false, changes: [change] } });
    const day = { week_index: 0, day_index: 0, plan_id: 'plan-0', name: 'Legs', type: 'strength' as const, duration_estimate_minutes: null, exercise_count: 4, updated_at: '' };
    const status = { state: 'on' as const, create: true, edit: true, credits: { remaining_pct: 50, resets_at: null }, label: 'Ask AI' };
    const s = await render(<WeekAiSheet action="deload" week={0} days={[day]} status={status} onClose={jest.fn()} onApplied={jest.fn()} />);
    await land();
    expect(s.getByTestId('week-ai-change-plan-0:c0')).toHaveTextContent(/Back Squat/);
    expect(s.queryByText('seed:legs-001')).toBeNull();
  });
});
