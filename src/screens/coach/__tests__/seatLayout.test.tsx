/**
 * BUILDER-SAVE-M: the workout builder as a phone lays it out (testSupport/phoneScreen.ts), with the app's real icons. A browser
 * turns a row that a phone squeezes, so no web picture shows a word that is broken by its letters.
 */
import React from 'react';
import * as RN from 'react-native';
import { act, fireEvent, render, within } from '@testing-library/react-native';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { SafeAreaInsetsContext } from 'react-native-safe-area-context';
import CoachWorkoutBuilderScreen from '../CoachWorkoutBuilderScreen';
import { authEvents } from '../../../utils/authEvents';
import { builderRows } from '../../../testSupport/builderRows';
import { onPhone, type Part, type Placed } from '../../../testSupport/phoneScreen';
import { typography } from '../../../theme/tokens';

const { openRow } = builderRows({ act, fireEvent, within });

const mockRow = (id: string, unit: string, more = {}) => ({ id, workout_plan_id: 'w1', exercise_external_id: id, order: 1, sets: 3, reps_or_duration_seconds: 45, unit, rest_seconds: 120, weight_lbs: null, superset_group_id: null, notes: null, ...more });
const mockLong = 'Pause for one count on the chest, elbows tucked, and keep the shoulder blades together all the way up.';
/** The plan is read once; every other request is on its way for good, so a save never has its answer. */
let mockReads = 0;
jest.mock('../../../services/api', () => {
  const onItsWay = () => new Promise(() => undefined);
  return { __esModule: true, default: {
    get: async () => { mockReads += 1; return mockReads > 1 ? onItsWay() : { data: { id: 'w1', name: 'Push day A', type: 'strength', duration_estimate_minutes: 45, exercises: [mockRow('seed:push-001', 'reps', { weight_lbs: 187.5, sets: 100, reps_or_duration_seconds: 9999, rest_seconds: 3585, notes: mockLong }), mockRow('seed:pull-001', 'reps', { superset_group_id: 'g', weight_lbs: 1987.5 }), mockRow('seed:push-003', 'reps', { superset_group_id: 'g' }), mockRow('seed:core-001', 'seconds', { superset_group_id: 'g', reps_or_duration_seconds: 3600, notes: mockLong })] } }; },
    patch: onItsWay, put: onItsWay, post: onItsWay,
  } };
});
jest.mock('../../../api/exerciseLibraryApi', () => ({ exerciseLibraryApi: { getById: async (id: string) => ({ data: { id, name: 'Single Arm Dumbbell Overhead Triceps Extension' } }) } }));
jest.mock('../../../api/aiBuilderApi', () => ({ ...jest.requireActual('../../../api/aiBuilderApi'), aiBuilderApi: { getStatus: async () => ({ state: 'on', create: true, edit: true, credits: { remaining_pct: 50, resets_at: null }, label: '' }) } }));
jest.mock('../../../config/featureFlags', () => ({ featureFlags: { mwbAutosave: true }, isFeatureEnabled: () => false }));
jest.mock('@react-native-community/netinfo', () => ({ __esModule: true, default: { addEventListener: () => () => undefined, fetch: async () => ({ isConnected: true }) } }));
jest.mock('@react-navigation/native', () => ({
  useRoute: () => ({ name: 'B', params: { planId: 'w1' } }),
  useNavigation: () => ({ goBack: () => undefined, addListener: () => () => undefined }),
}));
// The engine is built once, by the first case.
jest.setTimeout(120_000);

type Phone = { width: number; height: number; fontScale: number };
let client: QueryClient;
const open = async (phone: Phone) => {
  jest.spyOn(RN, 'useWindowDimensions').mockReturnValue({ ...phone, scale: 3 });
  const page = await render(
    <SafeAreaInsetsContext.Provider value={{ top: 47, bottom: 34, left: 0, right: 0 }}>
      <QueryClientProvider client={client}><CoachWorkoutBuilderScreen /></QueryClientProvider>
    </SafeAreaInsetsContext.Provider>,
  );
  await act(async () => { await new Promise((r) => setTimeout(r, 20)); });
  return page;
};
/** The helper stops at marginStart. In a language read from the left it is marginLeft. */
const known = (part: Part | string): Part | string => {
  if (typeof part === 'string') return part;
  const { marginStart, ...style } = (RN.StyleSheet.flatten(part.props.style as object) ?? {}) as Record<string, unknown>;
  return { ...part, props: { ...part.props, style: marginStart === undefined ? style : { ...style, marginLeft: marginStart } }, children: part.children?.map(known) ?? null };
};
const lay = (page: { toJSON: () => unknown }, phone: Phone) => onPhone([page.toJSON()].flat().map((part) => known(part as Part) as Part), phone);
/** This part and all that is drawn in it. */
const partsOf = (part: Part): Part[] => [part, ...(part.children ?? []).flatMap((c) => (typeof c === 'string' ? [] : partsOf(c)))];
const words = (p: Placed) => (p.part.children ?? []).join('');
const lines = (p: Placed, scale: number) => Math.round(p.height / (typography.body.lineHeight * scale));

beforeEach(() => { mockReads = 0; client = new QueryClient({ defaultOptions: { queries: { gcTime: Infinity } } }); });
afterEach(async () => { await act(async () => { authEvents.emit('logout'); }); client.clear(); jest.restoreAllMocks(); });

const box = (p: Placed) => [Math.round(p.x), Math.round(p.y), Math.round(p.width), Math.round(p.height)].join(',');
it.each([320, 360, 390, 430].flatMap((width) => [1, 1.3, 2].map((fontScale) => [width, fontScale] as const)))('seat layout %d wide, text %d', async (width, fontScale) => {
  const phone = { width, height: 844, fontScale };
  const page = await open(phone);
  const out: string[] = [];
  const small: string[] = [];
  const look = (where: string) => {
    const placed = lay(page, phone);
    for (const p of placed) {
      const w = words(p).trim();
      if (w && (p.x < -0.5 || p.x + p.width > width + 0.5 || p.width < 1)) out.push(`${where}: "${w.slice(0, 40)}" ${box(p)}`);
      const l = String(p.part.props.accessibilityLabel ?? '');
      if (/^(Increase|Decrease|Move|Swap|Back)/.test(l) && (p.width < 43.5 || p.height < 43.5)) small.push(`${where}: ${l} ${box(p)}`);
      if (/^(Increase|Decrease|Move|Swap)/.test(l) && (p.x < 0 || p.x + p.width > width)) out.push(`${where}: ${l} ${box(p)}`);
    }
    return placed;
  };
  const list = look('list');
  const rows = [0, 1, 2, 3].map((i) => list.find((p) => p.part.props.testID === `row-${i}-header`)!);
  for (const i of [0, 1, 3]) {
    await openRow(page, i);
    const placed = look(`page ${i}`);
    const num = placed.filter((p) => ['Rounds', 'Sets', 'Reps', 'Seconds', 'Load in pounds'].includes(String(p.part.props.accessibilityLabel)));
    if (width === 320) console.info('SEAT', width, fontScale, i, num.map((p) => `${p.part.props.accessibilityLabel}=${p.part.props.value} ${box(p)}`).join(' | '));
  }
  expect({ out, small, rows: rows.map((r) => r.height >= 44 && r.x >= 0 && r.x + r.width <= width) }).toEqual({ out: [], small: [], rows: [true, true, true, true] });
});
