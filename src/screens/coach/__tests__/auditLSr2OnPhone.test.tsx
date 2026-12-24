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
let mockParams: object = {};
let mockGive: 'yes' | 'no' = 'yes';
jest.mock('../../../services/api', () => {
  const onItsWay = () => new Promise(() => undefined);
  return { __esModule: true, default: {
    get: async () => { mockReads += 1; return mockReads > 1 ? onItsWay() : { data: { id: 'w1', name: 'Push day A', type: 'strength', duration_estimate_minutes: 45, exercises: [mockRow('bench', 'reps'), mockRow('plank', 'seconds')] } }; },
    patch: onItsWay, put: onItsWay, post: async () => { if (mockGive === 'no') throw new Error('no line'); return { data: { id: 'a1' } }; },
  } };
});
jest.mock('../../../api/exerciseLibraryApi', () => ({ exerciseLibraryApi: { getById: async (id: string) => ({ data: { id, name: `Name ${id}` } }) } }));
jest.mock('../../../api/aiBuilderApi', () => ({ ...jest.requireActual('../../../api/aiBuilderApi'), aiBuilderApi: { getStatus: async () => ({ state: 'on', create: true, edit: true, credits: { remaining_pct: 50, resets_at: null }, label: '' }) } }));
jest.mock('../../../config/featureFlags', () => ({ featureFlags: { mwbAutosave: true }, isFeatureEnabled: () => false }));
jest.mock('@react-native-community/netinfo', () => ({ __esModule: true, default: { addEventListener: () => () => undefined } }));
jest.mock('@react-navigation/native', () => ({
  useRoute: () => ({ name: 'B', params: { planId: 'w1', ...mockParams } }),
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

beforeEach(() => { mockParams = {}; mockGive = 'yes'; mockReads = 0; client = new QueryClient({ defaultOptions: { queries: { gcTime: Infinity } } }); });
afterEach(async () => { await act(async () => { authEvents.emit('logout'); }); client.clear(); jest.restoreAllMocks(); });
const say = (line: string) => process.stdout.write(`\u25CF ${line}\n`);
const SIZES = [320, 360, 390].flatMap((width) => [1, 1.3, 2].map((fontScale) => [width, fontScale] as const));
const r = Math.round;

it.each(SIZES)('AUDIT LS round 2: the number rows, %d wide, text %d', async (width, fontScale) => {
  const phone = { width, height: 844, fontScale };
  const placed = lay(await open(phone), phone);
  const out: string[] = [];
  for (const i of [0, 1]) {
    const card = placed.find((p) => p.part.props.testID === `row-${i}-steppers`) as Placed;
    const inside = placed.filter((p) => p !== card && p.y >= card.y - 0.5 && p.y + p.height <= card.y + card.height + 0.5 && p.x >= card.x - 0.5);
    const labels = inside.filter((p) => /^(Sets|Reps|Seconds|Rest)/.test(words(p)));
    const buttons = inside.filter((p) => /^(Increase|Decrease) /.test(String(p.part.props.accessibilityLabel)));
    labels.forEach((l) => {
      const plus = buttons.filter((b) => b.y > l.y - 60 * fontScale).slice(0, 2);
      const under = plus[0] && plus[0].y >= l.y + l.height - 1;
      out.push(`${words(l)} ${r(l.width)}x${r(l.height)} ${lines(l, fontScale)}line ${under ? 'buttons under it' : 'buttons beside it'}`);
      expect([words(l), lines(l, fontScale), l.x >= card.x - 0.5, l.x + l.width <= card.x + card.width + 0.5]).toEqual([words(l), 1, true, true]);
    });
    expect([labels.length, buttons.length]).toEqual([3, 6]);
    buttons.forEach((b) => expect([r(b.width), r(b.height), b.x >= 0, b.x + b.width <= card.x + card.width + 0.5]).toEqual([44, 44, true, true]));
    // No button lies over a word or over another button.
    const over = (a: Placed, b: Placed) => a.x + a.width > b.x + 0.5 && b.x + b.width > a.x + 0.5 && a.y + a.height > b.y + 0.5 && b.y + b.height > a.y + 0.5;
    for (const l of labels) for (const b of buttons) expect(over(l, b)).toBe(false);
    for (const b of buttons) for (const c of buttons) if (b !== c) expect(over(b, c)).toBe(false);
  }
  say(`rows ${width} text ${fontScale}: card ${out.join(' / ')}`);
});

it.each(SIZES)('AUDIT LS round 2: "Saving" at the top of a workout opened again, %d wide, text %d', async (width, fontScale) => {
  const height = width === 390 ? 844 : 640;
  const phone = { width, height, fontScale };
  const first = await open(phone);
  await act(async () => { await fireEvent.press(first.getByTestId('builder-save')); });
  await first.unmount();
  const page = await open(phone);
  const pill = page.getByTestId('mwb-autosave-pill');
  expect([pill.props.accessibilityLabel, pill.props.accessibilityRole, pill.props.accessibilityLiveRegion, pill.props.accessibilityState]).toEqual(['Saving\u2026', 'text', 'polite', { busy: true }]);
  const placed = lay(page, phone);
  const word = placed.find((p) => words(p) === 'Saving\u2026') as Placed;
  const title = placed.find((p) => words(p) === 'Edit workout plan') as Placed;
  const ai = placed.filter((p) => words(p) === 'Ask AI')[0];
  say(`pill ${width}x${height} text ${fontScale}: word x${r(word.x)}-${r(word.x + word.width)} y${r(word.y)}-${r(word.y + word.height)}; title x${r(title.x)}-${r(title.x + title.width)} y${r(title.y)}-${r(title.y + title.height)}${ai ? `; Ask AI x${r(ai.x)}-${r(ai.x + ai.width)} y${r(ai.y)}-${r(ai.y + ai.height)}` : ''}`);
  expect([word.x >= 0, word.x + word.width <= width, word.y > 47, word.y + word.height < height]).toEqual([true, true, true, true]);
});

const PHONES = [[360, 640], [375, 667], [390, 844]].flatMap(([width, height]) => [1, 1.3, 2].map((fontScale) => [width, height, fontScale] as const));
it.each(PHONES)('AUDIT LS round 2: the bar at the foot, %d by %d, text %d, at rest, while it saves and opened again', async (width, height, fontScale) => {
  const phone = { width, height, fontScale }; const out: string[] = [];
  const foot = (page: { toJSON: () => unknown }, when: string) => {
    const placed = lay(page, phone);
    const bar = placed.find((p) => p.part.props.testID === 'ai-prompt-bar') as Placed;
    const word = placed.find((p) => words(p) === 'Ask AI to change this workout') as Placed;
    out.push(`${when} y${r(bar.y)}-${r(bar.y + bar.height)}`);
    expect([bar.height >= 44, bar.y > 0, bar.y + bar.height <= height + 0.5, word.x >= 0, word.x + word.width <= width + 0.5, word.y + word.height <= height]).toEqual([true, true, true, true, true, true]);
  };
  const first = await open(phone); foot(first, 'rest');
  await act(async () => { await fireEvent.press(first.getByTestId('builder-save')); }); foot(first, 'saves');
  await first.unmount(); foot(await open(phone), 'opened again');
  say(`foot ${width}x${height} text ${fontScale}: ${out.join(', ')}`);
});
it.each(PHONES.flatMap((p) => (['yes', 'no'] as const).map((give) => [...p, give] as const)))('AUDIT LS round 2: the answer of Assign for today, %d by %d, text %d, %s', async (width, height, fontScale, give) => {
  mockParams = { clientId: 'c1', clientName: 'Alexandrina Montgomery' }; mockGive = give;
  const phone = { width, height, fontScale }; const page = await open(phone);
  await act(async () => { await fireEvent.press(page.getByTestId('client-copy-assign')); }); await act(async () => { await new Promise((done) => setTimeout(done, 20)); });
  const placed = lay(page, phone);
  const button = placed.find((p) => p.part.props.testID === 'client-copy-assign') as Placed;
  const note = placed.find((p) => p.part.props.testID === 'client-copy-note') as Placed;
  const foot = placed.find((p) => p.part.props.testID === 'ai-prompt-bar') as Placed;
  say(`assign ${give} ${width}x${height} text ${fontScale}: button y${r(button.y)}-${r(button.y + button.height)}, answer y${r(note.y)}-${r(note.y + note.height)}, foot from ${r(foot.y)}: ${note.y + note.height <= foot.y ? 'in sight' : 'BELOW THE FOOT'}; "${words(note)}"`);
  expect(words(note)).toMatch(give === 'yes' ? /^Assigned/ : /not assigned/);
});
