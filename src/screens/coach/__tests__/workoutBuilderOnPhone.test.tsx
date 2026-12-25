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

const mockRow = (id: string, unit: string) => ({ id, workout_plan_id: 'w1', exercise_external_id: id, order: 1, sets: 3, reps_or_duration_seconds: 45, unit, rest_seconds: 120, weight_lbs: null, superset_group_id: null, notes: null });
/** The plan is read once; every other request is on its way for good, so a save never has its answer. */
let mockReads = 0;
jest.mock('../../../services/api', () => {
  const onItsWay = () => new Promise(() => undefined);
  return { __esModule: true, default: {
    get: async () => { mockReads += 1; return mockReads > 1 ? onItsWay() : { data: { id: 'w1', name: 'Push day A', type: 'strength', duration_estimate_minutes: 45, exercises: [mockRow('bench', 'reps'), mockRow('plank', 'seconds')] } }; },
    patch: onItsWay, put: onItsWay, post: onItsWay,
  } };
});
jest.mock('../../../api/exerciseLibraryApi', () => ({ exerciseLibraryApi: { getById: async (id: string) => ({ data: { id, name: `Name ${id}` } }) } }));
jest.mock('../../../api/aiBuilderApi', () => ({ ...jest.requireActual('../../../api/aiBuilderApi'), aiBuilderApi: { getStatus: async () => ({ state: 'on', create: true, edit: true, credits: { remaining_pct: 50, resets_at: null }, label: '' }) } }));
jest.mock('../../../config/featureFlags', () => ({ featureFlags: { mwbAutosave: true }, isFeatureEnabled: () => false }));
jest.mock('@react-native-community/netinfo', () => ({ __esModule: true, default: { addEventListener: () => () => undefined, fetch: async () => ({ isConnected: true }) } }));
jest.mock('@react-navigation/native', () => ({
  usePreventRemove: jest.fn(),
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

it.each([320, 360, 390].flatMap((width) => [1, 1.3, 2].map((fontScale) => [width, fontScale] as const)))('%d wide, text %d: the word beside each number stands on one line, and its buttons are whole on the card', async (width, fontScale) => {
  const phone = { width, height: 844, fontScale };
  const page = await open(phone);
  const onCard = async (i: number) => {
    await openRow(page, i);
    const placed = lay(page, phone);
    const card = placed.find((p) => p.part.props.testID === `row-${i}-steppers`) as Placed;
    // COACH-BUILDER-C-M: only the card's own parts. The Ask AI bar is pinned over the page that scrolls, so it can stand at the same place.
    const own = new Set(partsOf(card.part));
    const inside = placed.filter((p) => own.has(p.part) && p.x >= card.x && p.x + p.width <= card.x + card.width && p.y >= card.y && p.y + p.height <= card.y + card.height);
    return {
      words: inside.filter((p) => /^[A-Z]/.test(words(p))).map((p) => [words(p), lines(p, fontScale)]),
      buttons: inside.filter((p) => /^(Increase|Decrease) /.test(String(p.part.props.accessibilityLabel))).map((p) => [Math.round(p.width), Math.round(p.height)]),
    };
  };
  const buttons = Array(8).fill([44, 44]);
  expect([await onCard(0), await onCard(1)]).toEqual([
    { words: [['Sets', 1], ['Reps', 1], ['Load in lb', 1], ['Rest', 1]], buttons },
    { words: [['Sets', 1], ['Seconds', 1], ['Load in lb', 1], ['Rest', 1]], buttons },
  ]);
});

it.each([[390, 844, 1], [375, 667, 1], [375, 667, 1.3], [360, 640, 1], [360, 640, 1.3]])('%d by %d, text %d: a workout opened again while its save runs says "Saving" in sight, whole, with no scroll', async (width, height, fontScale) => {
  const phone = { width, height, fontScale };
  const first = await open(phone);
  await act(async () => { await fireEvent.press(first.getByTestId('builder-save')); });
  await first.unmount();
  const placed = lay(await open(phone), phone);
  const said = placed.filter((p) => words(p) === 'Saving').map((p) => ({
    lines: Math.round(p.height / (typography.bodySmall.lineHeight * fontScale)), inSight: p.y > 47 && p.y + p.height < height / 2 && p.x >= 0 && p.x + p.width <= width,
  }));
  expect(said).toEqual([{ lines: 1, inSight: true }]);
});
