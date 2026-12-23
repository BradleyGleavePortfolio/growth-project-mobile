/**
 * BUILDER-SAVE-M: the workout builder as a phone lays it out (testSupport/phoneScreen.ts), with the app's real icons. A browser
 * turns a row that a phone squeezes, so no web picture shows a word that is broken by its letters.
 */
import React from 'react';
import * as RN from 'react-native';
import { act, fireEvent, render } from '@testing-library/react-native';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { SafeAreaInsetsContext } from 'react-native-safe-area-context';
import CoachWorkoutBuilderScreen from '../CoachWorkoutBuilderScreen';
import { authEvents } from '../../../utils/authEvents';
import { onPhone, type Part, type Placed } from '../../../testSupport/phoneScreen';
import { typography } from '../../../theme/tokens';

const mockRow = (id: string, unit: string) => ({ id, workout_plan_id: 'w1', exercise_external_id: id, order: 1, sets: 3, reps_or_duration_seconds: 45, unit, rest_seconds: 120, weight_lbs: null, superset_group_id: null, notes: null });
/** The plan is read once; every other request is on its way for good, so a save never has its answer. */
let mockReads = 0;
let mockPlanId: string | undefined = 'w1';
let mockRefuse = false;
let mockParams: object = {};
jest.mock('../../../services/api', () => {
  const onItsWay = () => new Promise(() => undefined);
  return { __esModule: true, default: {
    get: async () => { mockReads += 1; return mockReads > 1 ? onItsWay() : { data: { id: 'w1', name: 'Push day A', type: 'strength', duration_estimate_minutes: 45, exercises: [mockRow('bench', 'reps'), mockRow('plank', 'seconds')] } }; },
    patch: onItsWay, put: onItsWay, post: () => (mockRefuse ? Promise.reject({ isAxiosError: true, code: 'ERR_NETWORK', message: 'no' }) : onItsWay()),
  } };
});
jest.mock('../../../api/exerciseLibraryApi', () => ({ exerciseLibraryApi: { getById: async (id: string) => ({ data: { id, name: `Name ${id}` } }) } }));
jest.mock('../../../api/aiBuilderApi', () => ({ ...jest.requireActual('../../../api/aiBuilderApi'), aiBuilderApi: { getStatus: async () => ({ state: 'on', create: true, edit: true, credits: { remaining_pct: 50, resets_at: null }, label: '' }) } }));
jest.mock('../../../config/featureFlags', () => ({ featureFlags: { mwbAutosave: true }, isFeatureEnabled: () => false }));
jest.mock('@react-native-community/netinfo', () => ({ __esModule: true, default: { addEventListener: () => () => undefined } }));
jest.mock('@react-navigation/native', () => ({
  useRoute: () => ({ name: 'B', params: { planId: mockPlanId, ...mockParams } }),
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
const words = (p: Placed) => (p.part.children ?? []).join('');
const lines = (p: Placed, scale: number) => Math.round(p.height / (typography.body.lineHeight * scale));

beforeEach(() => { mockReads = 0; mockPlanId = 'w1'; mockRefuse = false; mockParams = {}; client = new QueryClient({ defaultOptions: { queries: { gcTime: Infinity } } }); });
afterEach(async () => { await act(async () => { authEvents.emit('logout'); }); client.clear(); jest.restoreAllMocks(); });


// ---------------------------------------------------------------- LO-1165-2: my own measures
const SIZES = [320, 360, 390].flatMap((width) => [1, 1.3, 2].map((fontScale) => [width, fontScale] as const));
const FEET = ([[360, 640], [375, 667], [390, 844]] as const).flatMap(([w, h]) => [1, 1.3, 2].map((s) => [w, h, s] as const));
const byId = (placed: Placed[], id: string) => placed.find((p) => p.part.props.testID === id);
const rowsOf = (placed: Placed[], scale: number) => {
  const labels = placed.filter((p) => /^(Sets|Reps|Seconds|Rest \(s\))$/.test(words(p)) && p.part.type === 'Text');
  return labels.map((l) => {
    const minus = placed.filter((p) => /^Decrease /.test(String(p.part.props.accessibilityLabel)) && p.y + p.height > l.y).sort((a, b) => a.y - b.y)[0];
    return `${words(l)} ${Math.round(l.width)}x${lines(l, scale)}${minus.y >= l.y + l.height - 0.5 ? ' turned' : ''}`;
  });
};
it.each(SIZES)('number rows %d wide, text %d', async (width, fontScale) => {
  const phone = { width, height: 844, fontScale };
  const page = await open(phone);
  const now = lay(page, phone);
  // The control: the label as it was, with flexShrink 1. The engine must show the break the audits found.
  const old = (part: Part | string): Part | string => {
    if (typeof part === 'string') return part;
    const style = (RN.StyleSheet.flatten(part.props.style as object) ?? {}) as Record<string, unknown>;
    const isLabel = part.type === 'Text' && /^(Sets|Reps|Seconds|Rest \(s\))$/.test((part.children ?? []).join('')) && style.flexGrow === 1;
    return { ...part, props: isLabel ? { ...part.props, style: { ...style, flexShrink: 1 } } : part.props, children: part.children?.map(old) ?? null };
  };
  const before = onPhone([page.toJSON()].flat().map((p) => old(known(p as Part) as Part) as Part), phone);
  console.info(`LO-ROWS ${width} ${fontScale * 100}: now ${rowsOf(now, fontScale).join(', ')} | before ${rowsOf(before, fontScale).join(', ')}`);
  // Nothing drawn on the page stands past the glass, the rows aside for what the control shows.
  const out = now.filter((p) => p.part.type === 'Text' && p.width > 0 && (p.x < -0.5 || p.x + p.width > width + 0.5)).map((p) => `${words(p)} ${Math.round(p.x)}..${Math.round(p.x + p.width)}`);
  console.info(`LO-GLASS ${width} ${fontScale * 100}: ${out.join('; ') || 'nothing past the edge'}`);
  expect(rowsOf(now, fontScale).every((r) => /x1( turned)?$/.test(r))).toBe(true);
});
const foot = (placed: Placed[], height: number, id: string) => { const b = byId(placed, id); return b ? `${Math.round(b.y)}..${Math.round(b.y + b.height)}${b.y + b.height <= height ? '' : ' UNDER THE EDGE'}` : 'none'; };
it.each(FEET)('the foot %d by %d, text %d', async (width, height, fontScale) => {
  const phone = { width, height, fontScale };
  let placed = lay(await open(phone), phone);
  const edit = foot(placed, height, 'ai-prompt-bar');
  mockPlanId = undefined; mockRefuse = true;
  const page = await open(phone);
  await act(async () => { await fireEvent.press(page.getByTestId('ai-prompt-bar')); await new Promise((r) => setTimeout(r, 60)); });
  placed = lay(page, phone);
  const said = foot(placed, height, 'ai-save-error'); const bar = foot(placed, height, 'ai-prompt-bar');
  console.info(`LO-FOOT ${width}x${height} ${fontScale * 100}: edit ${edit}; new, not saved: answer ${said}, bar ${bar}`);
  expect([edit, said, bar].some((t) => /none|UNDER/.test(t))).toBe(false);
});
it.each([[320, 640], [360, 640], [375, 667], [390, 844]].flatMap(([w, h]) => [1, 1.3, 2].map((s) => [w, h, s] as const)))('"Saving" on a client\'s copy opened again %d by %d, text %d', async (width, height, fontScale) => {
  mockParams = { clientId: 'c1', clientName: 'Maximiliane Oberhuber' };
  const phone = { width, height, fontScale };
  const first = await open(phone);
  await act(async () => { await fireEvent.press(first.getByTestId('builder-save')); });
  await first.unmount();
  const page = await open(phone); const placed = lay(page, phone);
  const p = placed.find((q) => words(q) === 'Saving…') as Placed;
  console.info(`LO-PILL ${width}x${height} ${fontScale * 100}: ${Math.round(p.x)}..${Math.round(p.x + p.width)} of ${width}, ${Math.round(p.y)}..${Math.round(p.y + p.height)} of ${height}`);
  expect(p.x >= 0 && p.x + p.width <= width && p.y + p.height <= height).toBe(true);
});
