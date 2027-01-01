/**
 * REFINE-2-3: on Roman's drafts page the coach sees which workout he approves, and that an answer was taken.
 * The real page, hooks, api files and stores. Made up are services/api (the server), the roster read for plan changes,
 * who is signed in, where the page leads and the window.
 */
import React from 'react';
import { AccessibilityInfo } from 'react-native';
import { act, fireEvent, render, waitFor, within } from '@testing-library/react-native';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';

const mockWindow = { width: 412, height: 915, scale: 3, fontScale: 1 };
jest.mock('react-native/Libraries/Utilities/useWindowDimensions', () => ({ __esModule: true, default: () => mockWindow }));
jest.mock('../../../theme/ThemeProvider', () => ({
  useTheme: () => ({ colors: new Proxy({}, { get: () => '#000000' }), semanticColors: jest.requireActual('../../../theme/tokens').lightTokens, colorScheme: 'light' }),
}));
jest.mock('../../../ui/haptics/haptics.service', () => ({ HapticService: new Proxy({}, { get: () => async () => undefined }) }));
const mockUser = { id: 'coach-1', role: 'coach', email: 'coach@example.org' };
jest.mock('../../../hooks/useCurrentUser', () => ({ useCurrentUser: () => mockUser }));
const mockPatch = jest.fn();
const mockGet = jest.fn();
const mockGetClients = jest.fn();
jest.mock('../../../services/api', () => ({
  __esModule: true,
  default: { patch: (...a: unknown[]) => mockPatch(...a), post: jest.fn(), get: (...a: unknown[]) => mockGet(...a) },
  coachApi: { getClients: (...a: unknown[]) => mockGetClients(...a), getUnreadCounts: async () => ({ data: { by_client: {} } }) },
}));
jest.mock('../../../api/programsApi', () => ({ programsApi: { assignableClients: async () => [{ id: 'client-3', name: 'Ben Carter', email: '' }] } }));
jest.mock('../../../ui/layout/Screen', () => ({
  ...jest.requireActual('../../../ui/layout/Screen'),
  useScreenInsets: () => ({ top: 47, bottom: 34, left: 0, right: 0 }),
}));
const mockNavigate = jest.fn();
const mockFocus = { on: true };
jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useNavigation: () => ({ navigate: mockNavigate, canGoBack: () => false, goBack: jest.fn() }),
  useIsFocused: () => mockFocus.on,
}));

import PendingAiDraftsScreen from '../PendingAiDraftsScreen';
import { featureFlags } from '../../../config/featureFlags';
import { useCoachStore } from '../../../store/coachStore';
import { useBlockedUsersStore } from '../../../store/blockedUsersStore';
import { useClosedClientsStore } from '../../../store/closedClientsStore';
import { setUserCache } from '../../../lib/userCache';
import { drawn } from '../../../testSupport/answers';

const PLAN = '0b9f1c52-6a55-4a8e-9a53-0d3c1f6a7e11';
const UNKNOWN = '5f0c8a1e-2f44-4b1d-8f0a-77d0f2a9c001';
const row = (n: number, id: string) => ({ id: `r${n}`, workout_plan_id: PLAN, exercise_external_id: id, order: n, sets: 3, reps_or_duration_seconds: 10, weight_lbs: null, rest_seconds: 60, superset_group_id: null, notes: null });
const plan = (ids: string[], more: object = {}) => ({ id: PLAN, coach_id: 'coach-1', name: 'Hotel gym, dumbbells only', type: 'strength', archived_at: null, exercises: ids.map((id, i) => row(i, id)), ...more });
const FIVE = ['goblet-squat', 'push-up', 'dumbbell-row', 'plank', 'dead-bug'];
const client = (n: number, name: string) => ({ id: `client-${n}`, name, email: null, role: 'student', created_at: '2026-10-01T00:00:00.000Z', archived_at: null });
const draft = (id: string, n = 1, capability = 'draft.assign_workout', payload: object = { workoutPlanId: PLAN, clientId: `client-${n}`, notificationBody: 'A short one.' }) => ({
  id, capability, status: 'pending', subject_user_id: `client-${n}`, tenant_coach_id: 'coach-1', created_at: '2026-12-22T09:00:00.000Z', payload,
});
const nudge = (id: string, n: number) => draft(id, n, 'draft.send_notification', { clientId: `client-${n}`, kind: 'coach_nudge', body: 'Two left.' });
const calories = (id: string) => ({ ...draft(id, 3, 'client_path_change', { kind: 'set_calorie_target', target_id: 't1', from_kcal: 2100, to_kcal: 2250, sources: [] }), rationale: 'Hungry in the evenings.' });
const refused = (status: number, message: string) => ({ isAxiosError: true, message: 'x', response: { status, data: { statusCode: status, message, error: 'Forbidden' } } });
const later = <T,>() => { let yes!: (v: T) => void; let no!: (e: unknown) => void; const p = new Promise<T>((a, b) => { yes = a; no = b; }); return { p, yes, no }; };

let held: { id: string }[];
let plans: () => Promise<unknown>;
const drop = (id: string) => { held = held.filter((d) => d.id !== id); };
const planReads = () => mockGet.mock.calls.filter(([path]) => String(path).startsWith('/workout-plans/')).length;

let qc: QueryClient;
type View = Awaited<ReturnType<typeof render>>;
const page = () => <QueryClientProvider client={qc}><PendingAiDraftsScreen /></QueryClientProvider>;
const open = async (testID: string) => {
  const view = await render(page());
  await waitFor(() => expect(view.getByTestId(testID)).toBeTruthy());
  await drawn(qc);
  return view;
};
const press = async (view: View, testID: string) => { await act(async () => { fireEvent.press(view.getByTestId(testID)); }); await drawn(qc); };
const done = (view: View) => (view.queryByTestId('pending-ai-drafts-done-text')?.props.children ?? null) as string | null;
const said = () => jest.mocked(AccessibilityInfo.announceForAccessibility).mock.calls.map(([words]) => words);

beforeEach(async () => {
  qc = new QueryClient({ defaultOptions: { queries: { retry: false, retryDelay: 1 } } });
  jest.replaceProperty(featureFlags, 'clientPathCopilot', true);
  mockFocus.on = true;
  await setUserCache(mockUser);
  useCoachStore.getState().reset();
  useBlockedUsersStore.setState({ userId: 'coach-1', hydrated: true, blocked: [] });
  useClosedClientsStore.setState({ bySource: {} });
  held = [];
  plans = async () => ({ data: plan(FIVE) });
  mockNavigate.mockReset();
  mockGet.mockReset().mockImplementation(async (path: string) => {
    if (path.startsWith('/workout-plans/')) return plans();
    if (path.startsWith('/ai/gateway/drafts')) return { data: { items: [...held], next_cursor: null } };
    throw refused(404, 'Not found');
  });
  mockGetClients.mockReset().mockResolvedValue({ data: [client(1, 'Omar Haddad'), client(2, 'Maya Ortiz'), client(3, 'Ben Carter')] });
  mockPatch.mockReset().mockImplementation(async (path: string) => { drop(path.split('/').pop() as string); return { data: {} }; });
  jest.mocked(AccessibilityInfo.announceForAccessibility).mockClear();
});
afterEach(() => { qc.clear(); jest.restoreAllMocks(); });

describe('which workout is approved', () => {
  it('its name and its exercises stand on the card, and a tap there opens that workout', async () => {
    held = [draft('a')];
    const view = await open('ai-draft-workout-a');
    const box = within(view.getByTestId('ai-draft-workout-a'));
    expect(box.getByText('Hotel gym, dumbbells only')).toBeTruthy();
    expect(box.getByText('Goblet Squat, Push Up, Dumbbell Row and 2 more')).toBeTruthy();
    expect(view.getByText(/A short one\./)).toBeTruthy();
    await press(view, 'ai-draft-workout-a');
    expect(mockNavigate.mock.calls).toEqual([['CoachWorkoutBuilder', { planId: PLAN }]]);
  });

  it('two drafts with the same workout: one read, and no further one when the page draws again', async () => {
    held = [draft('a'), draft('b', 2)];
    const view = await open('ai-draft-workout-b');
    expect(view.getAllByText('Hotel gym, dumbbells only')).toHaveLength(2);
    await view.rerender(page());
    await drawn(qc);
    expect(planReads()).toBe(1);
  });

  it('an exercise known by its id alone is counted, never shown as an id', async () => {
    held = [draft('a')];
    plans = async () => ({ data: plan(['goblet-squat', UNKNOWN, 'push-up', 'plank']) });
    const view = await open('ai-draft-workout-a');
    expect(view.getByText('Goblet Squat, Push Up and 2 more')).toBeTruthy();
    await view.unmount();
    qc.clear();
    plans = async () => ({ data: plan([UNKNOWN]) });
    const bare = await open('ai-draft-workout-a');
    expect(bare.getByText('1 exercise')).toBeTruthy();
  });

  it.each<[string, () => Promise<unknown>]>([
    ['not read yet', () => new Promise(() => undefined)],
    ['the read failed', async () => { throw refused(500, 'down'); }],
    ['the workout was taken out', async () => ({ data: plan(FIVE, { archived_at: '2026-12-30T00:00:00.000Z' }) })],
  ])('%s: the card says what it said before, and Approve works', async (_name, answer) => {
    held = [draft('a')];
    plans = answer;
    const view = await open('ai-draft-approve-a');
    expect(view.queryByTestId('ai-draft-workout-a')).toBeNull();
    expect(view.getByText(/^Workout · /)).toBeTruthy();
    expect(view.queryByText(new RegExp(PLAN))).toBeNull();
    await press(view, 'ai-draft-approve-a');
    expect(mockPatch.mock.calls[0][1]).toMatchObject({ decision: 'approved' });
  });
});

describe('what was approved, and for whom', () => {
  it('only after the server took it: one line, spoken once; the next answer takes its place', async () => {
    held = [draft('a'), nudge('b', 2)];
    const answer = later<unknown>();
    mockPatch.mockReturnValueOnce(answer.p);
    const view = await open('ai-draft-approve-b');
    await press(view, 'ai-draft-approve-a');
    expect([done(view), said()]).toEqual([null, []]);
    await act(async () => { drop('a'); answer.yes({ data: {} }); });
    await waitFor(() => expect(done(view)).toBe('Sent to Omar'));
    await drawn(qc);
    expect([done(view), said()]).toEqual(['Sent to Omar', ['Sent to Omar']]);
    await press(view, 'ai-draft-approve-b');
    await waitFor(() => expect(done(view)).toBe('Sent to Maya'));
    expect(said()).toEqual(['Sent to Omar', 'Sent to Maya']);
  });

  it('a calorie change is sent to nobody: the line is the change, with the name', async () => {
    held = [calories('c')];
    const view = await open('path-draft-approve');
    await press(view, 'path-draft-approve');
    await waitFor(() => expect(done(view)).toBe('Ben · Calorie target 2,100 to 2,250 kcal'));
    expect(said()).toEqual(['Ben · Calorie target 2,100 to 2,250 kcal']);
  });

  it('the coach changed the number: the line has his, and not the old one, which the server may have read anew', async () => {
    held = [calories('c')];
    const view = await open('path-draft-edit');
    await press(view, 'path-draft-edit');
    await act(async () => { fireEvent.changeText(view.getByTestId('path-draft-kcal'), '2300'); });
    await press(view, 'path-draft-confirm');
    await waitFor(() => expect(done(view)).toBe('Ben · Calorie target 2,300 kcal'));
  });

  it('failed, decided before and turned down: no line, and an older one goes', async () => {
    held = [nudge('first', 1), draft('a'), nudge('b', 2), nudge('c', 2), calories('d')];
    const view = await open('path-draft-decline');
    await press(view, 'ai-draft-approve-first');
    await waitFor(() => expect(done(view)).toBe('Sent to Omar'));
    mockPatch.mockRejectedValueOnce(refused(500, 'down'));
    await press(view, 'ai-draft-approve-a');
    await waitFor(() => expect(view.getByTestId('ai-draft-failed-a')).toBeTruthy());
    expect(done(view)).toBeNull();
    mockPatch.mockImplementationOnce(async () => { drop('b'); throw refused(403, 'Draft already approved'); });
    await press(view, 'ai-draft-approve-b');
    await waitFor(() => expect(view.queryByTestId('ai-draft-approve-b')).toBeNull());
    await press(view, 'ai-draft-reject-c');
    await waitFor(() => expect(view.queryByTestId('ai-draft-reject-c')).toBeNull());
    await press(view, 'path-draft-decline');
    await press(view, 'path-draft-confirm');
    await waitFor(() => expect(view.queryByTestId('path-draft-decline')).toBeNull());
    expect([done(view), said().filter((words) => words.startsWith('Sent'))]).toEqual([null, ['Sent to Omar']]);
  });

  it('two quickly one after the other: each is spoken when it was taken, and a Reject tapped before does not take the line', async () => {
    held = [draft('a'), nudge('b', 2), nudge('c', 2)];
    const [one, two, three] = [later<unknown>(), later<unknown>(), later<unknown>()];
    mockPatch.mockReturnValueOnce(one.p).mockReturnValueOnce(two.p).mockReturnValueOnce(three.p);
    const view = await open('ai-draft-approve-c');
    await press(view, 'ai-draft-approve-a');
    await press(view, 'ai-draft-approve-b');
    await press(view, 'ai-draft-reject-c');
    await act(async () => { drop('b'); two.yes({ data: {} }); });
    await act(async () => { drop('a'); one.yes({ data: {} }); });
    await act(async () => { drop('c'); three.yes({ data: {} }); });
    await drawn(qc);
    expect(said()).toEqual(['Sent to Maya', 'Sent to Omar']);
    expect(done(view)).toBe('Sent to Omar');
  });

  it('taken, and the next list still holds the draft: the card says it did not go, and the line goes', async () => {
    held = [draft('a'), nudge('b', 2)];
    mockPatch.mockResolvedValue({ data: {} });
    const view = await open('ai-draft-approve-a');
    await press(view, 'ai-draft-approve-a');
    await waitFor(() => expect(view.getByTestId('ai-draft-failed-a')).toBeTruthy());
    expect(done(view)).toBeNull();
  });

  it('left and opened again: the line is gone; an answer that comes after that has its line', async () => {
    held = [draft('a'), nudge('b', 2)];
    const first = await open('ai-draft-approve-b');
    await press(first, 'ai-draft-approve-a');
    await waitFor(() => expect(done(first)).toBe('Sent to Omar'));
    mockFocus.on = false;
    await first.rerender(page());
    mockFocus.on = true;
    await first.rerender(page());
    expect(done(first)).toBeNull();
    const answer = later<unknown>();
    mockPatch.mockReturnValueOnce(answer.p);
    await press(first, 'ai-draft-approve-b');
    await first.unmount();
    const again = await open('ai-draft-approve-b');
    expect(done(again)).toBeNull();
    await act(async () => { drop('b'); answer.yes({ data: {} }); });
    await waitFor(() => expect(done(again)).toBe('Sent to Maya'));
    expect(said()).toEqual(['Sent to Omar', 'Sent to Maya']);
  });

  it('further down the list the line stays in sight, and is read by a screen reader once', async () => {
    held = [draft('a'), nudge('b', 2)];
    const view = await open('ai-draft-approve-b');
    const list = view.getByTestId('pending-ai-drafts-list');
    await act(async () => { fireEvent(view.getByTestId('pending-ai-drafts-top'), 'layout', { nativeEvent: { layout: { x: 0, y: 180, width: 364, height: 90 } } }); });
    await press(view, 'ai-draft-approve-a');
    await waitFor(() => expect(done(view)).toBe('Sent to Omar'));
    const lineAt = (y: number) => act(async () => { fireEvent(view.getByTestId('pending-ai-drafts-done'), 'layout', { nativeEvent: { layout: { x: 0, y, width: 364, height: 40 } } }); });
    await lineAt(36);
    const strip = () => view.queryByTestId('pending-ai-drafts-done-strip', { includeHiddenElements: true });
    expect(strip()).toBeNull();
    const scrollTo = (y: number) => act(async () => {
      fireEvent.scroll(list, { nativeEvent: { contentOffset: { x: 0, y }, contentSize: { width: 412, height: 2000 }, layoutMeasurement: { width: 412, height: 800 } } });
    });
    // LO-1458 C1: the strip comes the moment the line (its top at 180 + 36) leaves the view, not with the end of its block.
    await scrollTo(216);
    expect(strip()).toBeNull();
    await scrollTo(217);
    expect(strip()).toBeTruthy();
    await lineAt(56);
    expect(strip()).toBeNull();
    await lineAt(36);
    expect(strip()).toBeTruthy();
    await scrollTo(400);
    expect(strip()).toBeTruthy();
    // LO-1458 B1: a tap on the line must not reach the Approve of the card that is hidden under it.
    expect(strip()?.props.pointerEvents ?? 'auto').toBe('auto');
    expect(view.queryAllByText('Sent to Omar')).toHaveLength(1);
    await scrollTo(0);
    expect(strip()).toBeNull();
  });
});

it('"4 drafts to review" stays and counts every card; no tiles stand under it', async () => {
  held = [draft('a'), nudge('b', 2), nudge('c', 2), calories('d')];
  const view = await open('path-draft-approve');
  expect(view.getByText('4 drafts to review')).toBeTruthy();
  expect([view.queryByTestId('pending-ai-drafts-kinds'), view.queryByText('Nudges'), view.queryByText('Workout')].map(Boolean)).toEqual([false, false, false]);
});
