/** AIB-FINISH-127 job 6 "Template to client": the client's copy, Ask AI with client_id, and Assign after the adjustment. */
import React from 'react';
import { act, fireEvent, render, waitFor, within } from '@testing-library/react-native';
import { lightTokens } from '../../../../theme/tokens';
import { WorkoutsTab } from '../../../../screens/coach/client-detail/WorkoutsTab';
import { copyWorkoutForClient } from '../AdjustForClient';
import { ClientCopyBar } from '../ClientCopyBar';
import AiBuilderSheet from '../../ai-builder/AiBuilderSheet';
import { useAiBuilder } from '../../ai-builder/useAiBuilder';

const mockApi = { get: jest.fn(), post: jest.fn(), put: jest.fn(), patch: jest.fn() };
jest.mock('../../../../services/api', () => ({
  __esModule: true,
  default: { get: (...a: unknown[]) => mockApi.get(...a), post: (...a: unknown[]) => mockApi.post(...a), put: (...a: unknown[]) => mockApi.put(...a), patch: (...a: unknown[]) => mockApi.patch(...a) },
}));
jest.mock('react-native/Libraries/Modal/Modal', () => jest.requireActual('../../../../testSupport/phoneWindows').MODAL_THAT_SAYS);
jest.mock('expo-haptics', () => ({
  impactAsync: jest.fn(async () => undefined), selectionAsync: jest.fn(async () => undefined), notificationAsync: jest.fn(async () => undefined),
  ImpactFeedbackStyle: { Light: 'light', Medium: 'medium' }, NotificationFeedbackType: { Success: 'success', Warning: 'warning', Error: 'error' },
}));
jest.mock('../../../../screens/client/wearables/components/useReduceMotion', () => ({ useReduceMotion: () => true }));
jest.mock('../../../../theme/ThemeProvider', () => ({ useTheme: () => ({ semanticColors: jest.requireActual('../../../../theme/tokens').lightTokens }) }));
let mockAutosaveFlag = true;
jest.mock('../../../../config/featureFlags', () => {
  const actual = jest.requireActual('../../../../config/featureFlags');
  const featureFlags = Object.defineProperty({ ...actual.featureFlags }, 'mwbAutosave', { get: () => mockAutosaveFlag }); // live, not read once
  return { ...actual, featureFlags };
});
function mockSavedWorkouts() { // a declaration, so the hoisted factory can reach it
  const saved = { id: 'w1', name: 'Push day', type: 'strength', duration_estimate_minutes: 45, exercise_count: 2, updated_at: '2026-10-06T00:00:00Z' };
  return { data: { pages: [{ items: [saved], next_cursor: null }] }, isLoading: false, error: mockListError };
}
let mockListError: Error | null = null;
jest.mock('../../../../hooks/usePrograms', () => ({ useSavedWorkouts: () => mockSavedWorkouts(), useRefreshSavedWorkouts: () => () => undefined }));
const mockAssign = jest.fn();
jest.mock('../../../../hooks/useWorkoutBuilder', () => ({ useAssignWorkoutPlan: () => ({ mutateAsync: mockAssign, isPending: false }) }));

const httpError = (status: number) => Object.assign(new Error(`HTTP ${status}`), { isAxiosError: true, response: { status, data: {} } });
const STATUS_ON = { state: 'on', create: true, edit: true, credits: { remaining_pct: 80, resets_at: null }, label: 'AI-suggested, coach-approved' };
const row = (id: string, order: number, extra: object = {}) => ({
  id, workout_plan_id: 'w1', exercise_external_id: `ex-${id}`, order, sets: 3, reps_or_duration_seconds: 8, weight_lbs: null, rest_seconds: 90, superset_group_id: null, notes: null, ...extra,
});
const PLAN = { id: 'w1', coach_id: 'coach-1', name: 'Push day', type: 'strength', duration_estimate_minutes: 45, created_at: '', updated_at: '', archived_at: null,
  exercises: [row('b', 2, { weight_lbs: 95, notes: 'Pause at the bottom' }), row('a', 1)] };
type Screen = Awaited<ReturnType<typeof render>>;
const press = (s: Screen, id: string) => act(async () => { fireEvent.press(s.getByTestId(id)); });
const fake = <T,>(v: unknown): T => v as T; // test seam: proxies stand in for theme colors and styles
type TabProps = Parameters<typeof WorkoutsTab>[0];
const renderTab = (onOpenClientCopy?: (id: string) => void) => render(
  <WorkoutsTab workoutSessions={[]} clientName="Sam Lee" onOpenClientCopy={onOpenClientCopy}
    colors={fake<TabProps['colors']>(new Proxy({}, { get: () => '#123456' }))} styles={fake<TabProps['styles']>(new Proxy({}, { get: () => ({}) }))} />,
);

beforeEach(() => {
  [jest.clearAllMocks(), (mockAutosaveFlag = true), (mockListError = null)];
  mockApi.get.mockImplementation((url: string) => Promise.resolve({ data: url.includes('workout-builder/status') ? STATUS_ON : PLAN }));
  mockApi.post.mockResolvedValue({ data: { ...PLAN, id: 'copy-1', exercises: [] } });
  mockApi.put.mockResolvedValue({ data: [] });
});
import { onPhone, type Part } from '../../../../testSupport/phoneScreen';
it('attack: the row "Adjust a saved workout" with a long first name', async () => {
  const out: string[] = [];
  for (const name of ['Sam Lee', 'Christopher Lee', 'Maximiliana-Alexandra Lee']) {
    const s = await render(<WorkoutsTab workoutSessions={[]} clientName={name} onOpenClientCopy={jest.fn()} onBuildWithAi={jest.fn()}
      colors={fake<TabProps['colors']>(new Proxy({}, { get: () => '#123456' }))} styles={fake<TabProps['styles']>(new Proxy({}, { get: () => ({}) }))} />);
    await waitFor(() => expect(s.getByTestId('workouts-adjust-with-ai')).toBeTruthy());
    for (const id of ['workouts-adjust-with-ai', 'workouts-build-with-ai']) {
      const row = (s.getByTestId(id) as unknown as { toJSON: () => Part }).toJSON();
      const narrower = (p: Part): Part => ({ ...p, props: p.type === 'Image' ? { ...p.props, style: { width: 20, height: 20 } } : p.props, children: p.children?.map((c) => (typeof c === 'string' ? c : narrower(c))) ?? null });
      for (const width of [320, 360, 393]) for (const fontScale of [1, 1.3, 2]) for (const [what, tree] of [['face24', row], ['sign20', narrower(row)]] as const) {
        const text = onPhone([tree], { width: width - 48, height: 500, fontScale }).find((x) => x.part.type === 'Text');
        if (text) out.push(['ENTRYROW', id.slice(9, 14), name.split(' ')[0], width, fontScale, what, 'x' + Math.round(text.x), 'w' + Math.round(text.width), 'h' + Math.round(text.height), text.x < -0.5 || text.x + text.width > width - 48 + 0.5 ? 'OUT' : 'in'].join(' '));
      }
    }
    await s.unmount();
  }
  console.log(out.join('\n'));
}, 300000);
