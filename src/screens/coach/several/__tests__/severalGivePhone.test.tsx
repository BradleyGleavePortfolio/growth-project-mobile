/**
 * SEVERAL-GIVE-M on a phone: the pages that give something to the picked are laid out by the phone's own engine
 * (testSupport/phoneScreen) at 320, 375 and 390 wide with text at 100, 130 and 200 percent. Nothing is cut or stands over
 * the edge, everything to tap is 44 or more, and the foot keeps its height and is in sight without a scroll.
 */
import React from 'react';
import { SafeAreaInsetsContext } from 'react-native-safe-area-context';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, cleanup, render, screen } from '@testing-library/react-native';
import { ALL_THREE, NEVER_ASKED, SIGNED_UP } from '../../../../lib/__fixtures__/savedProfileRows';
import { onPhone, type Part, type Placed } from '../../../../testSupport/phoneScreen';

const mockPhone = { width: 390, height: 844, fontScale: 1, scale: 3 };
jest.mock('react-native/Libraries/Utilities/useWindowDimensions', () => ({ __esModule: true, default: () => mockPhone }));
const edges = () => ({ top: mockPhone.height < 700 ? 20 : 47, bottom: mockPhone.height < 700 ? 0 : 34, left: 0, right: 0 });
jest.mock('../../../../config/featureFlags', () => {
  const real = jest.requireActual('../../../../config/featureFlags');
  return { ...real, featureFlags: { ...real.featureFlags, mwbPrograms: true, mealPlansV2: true } };
});
jest.mock('@react-navigation/native', () => ({ ...jest.requireActual('@react-navigation/native'), useNavigation: () => ({ goBack: jest.fn(), dispatch: jest.fn() }),
  useFocusEffect: (effect: () => undefined | (() => void)) => require('react').useEffect(effect, [effect]) }));
const LONG = 'Maximiliana Alexandrovna Featherstonehaugh-Wollstonecraftson'; // 60 letters
const mockMeal = { id: 'm1', name: 'Bowl', calories_kcal: 2050, protein_g: 48, carbs_g: 50, fats_g: 20 };
const mockPlans = Array.from({ length: 9 }, (_, i) => ({ id: `p${i}`, name: i ? `Day plan ${i} for a long training day` : 'Lean week', slots: i === 2 ? [] : [{ id: 's', order: 0, slot_label: 'lunch', meal_template: mockMeal }] }));
const mockGet = async (url: string) => ({ data: url === '/coach/daily-meal-plans' ? mockPlans
  : url === '/coach/daily-meal-plans/p0/assignments' ? [{ id: 'a', client_id: 'c2', starts_on: '2026-10-01', ends_on: null }]
    : url === '/coach/daily-meal-plans/p1/assignments' ? [{ id: 'b', client_id: 'c3', starts_on: '2026-10-01', ends_on: null }]
      : url.endsWith('/assignments') ? [] : url.startsWith('/coach/daily-meal-plans/') ? mockPlans[0] : { items: [], next_cursor: null } });
const mockRoster: unknown[] = [];
jest.mock('../../../../services/api', () => ({ __esModule: true, default: { get: (url: string) => mockGet(url), post: () => new Promise(() => undefined) }, coachApi: { getClients: async () => ({ data: mockRoster }) } }));
jest.mock('../../../../components/StatusBarBand', () => ({ ForestStatusBar: () => null }));
jest.mock('@react-native-community/datetimepicker', () => ({ __esModule: true, default: () => null }));

import { useGiving } from '../../../../store/givingStore';
import MealPlanAssignScreen from '../../meals/MealPlanAssignScreen';
import { GivenLine } from '../GivenLine';
import type { Run } from '../giving';
import GiveWorkoutScreen from '../GiveWorkoutScreen';
import SeveralActionsScreen from '../SeveralActionsScreen';
import SeveralChooseScreen from '../SeveralChooseScreen';
import SeveralGivenScreen from '../SeveralGivenScreen';

const row = (id: string, name: string, profile: object) => ({ id, name, email: `${id}@example.com`, archived_at: null, profile });
mockRoster.push(row('c1', 'Maya Chen', { ...SIGNED_UP, dietary_restrictions: ['nuts', 'dairy'] }), row('c2', 'Ana Lopez', { ...SIGNED_UP, ...ALL_THREE, dietary_restrictions: [] }),
  row('c3', LONG, { ...SIGNED_UP, ...ALL_THREE, dietary_restrictions: [] }), row('c4', 'Omar Reyes', { ...NEVER_ASKED, dietary_restrictions: [] }));
const IDS = ['c1', 'c2', 'c3', 'c4'];
const nav = { navigate: jest.fn(), goBack: jest.fn(), dispatch: jest.fn(), popTo: jest.fn() } as never;
const route = (params: object) => ({ key: 'k', name: 'x', params }) as never;
const run = (more: Partial<Run> = {}): Run => ({ key: 1, name: 'Lean week', from: '2027-01-11', seen: false, send: jest.fn(), after: jest.fn(), refusal: () => undefined, had: { c2: 'Has it until Jan 17' },
  people: [{ id: 'c4', name: 'Omar Reyes' }, { id: 'c1', name: 'Maya Chen' }, { id: 'c3', name: LONG }, { id: 'c2', name: 'Ana Lopez' }],
  results: { c4: { client_id: 'c4', status: 'failed', message: 'This client was not assigned because of a server problem. Try again, or contact support with reference 0b0c5a52-1f4e-4a7e-9a53-6d1f4c0c8d11.' },
    c3: { client_id: 'c3', status: 'failed', message: 'Something went wrong. Not given.' }, c1: { client_id: 'c1', status: 'assigned', also_on: { name: 'Cutting', ends_on: '2027-01-17' } } }, ...more });
const SIZES = [320, 375, 390].flatMap((width) => [1, 1.3, 2].map((text) => [width, text] as const));
let qc: QueryClient;

async function lay(page: React.ReactElement, width: number, text: number, tall = width === 390 ? 844 : width === 375 ? 667 : 568): Promise<Placed[]> {
  Object.assign(mockPhone, { width, height: tall, fontScale: text });
  qc = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity } } });
  await render(<SafeAreaInsetsContext.Provider value={edges()}><QueryClientProvider client={qc}>{page}</QueryClientProvider></SafeAreaInsetsContext.Provider>);
  await act(async () => { for (let i = 0; i < 10; i += 1) await new Promise((r) => setTimeout(r, 0)); });
  return again();
}
const again = (lines = true) => onPhone([screen.toJSON()].flat().map((p) => (lines ? p : uncapped(p as unknown as Part))) as unknown as Part[], { ...mockPhone, insets: edges() });
/** The same page with as many lines as each text wants. */
const uncapped = (p: Part): Part => ({ ...p, props: { ...p.props, numberOfLines: undefined }, children: p.children?.map((c) => (typeof c === 'string' ? c : uncapped(c))) ?? null });
const at = (laid: Placed[], id: string) => laid.find((p) => p.part.props.testID === id)!;
const said = (p: Part): string => (p.children ?? []).map((c) => (typeof c === 'string' ? c : said(c))).join('');
/** No word cut, none over an edge; everything to tap is 44 by 44. The start days run out of the page on purpose. */
function whole(laid: Placed[]) {
  const wrong: string[] = [];
  const strip = new Set(laid.filter((p) => p.part.type === 'RCTScrollView' && p.part.props.horizontal).flatMap(function all({ part }: { part: Part }): Part[] { return [part, ...(part.children ?? []).flatMap((c) => (typeof c === 'string' ? [] : all({ part: c })))]; }));
  again(false).forEach((free, i) => { if (free.part.type === 'Text' && free.height > laid[i].height + 1) wrong.push(`cut: ${said(free.part)}`); });
  for (const p of laid) {
    if (p.part.type === 'Text' && said(p.part).trim() && (p.x < -0.5 || p.x + p.width > mockPhone.width + 0.5) && !strip.has(p.part)) wrong.push(`over the edge: ${said(p.part)}`);
    if (p.part.props.accessibilityRole === 'button' && (p.height < 43.9 || p.width < 43.9)) wrong.push(`small: ${String(p.part.props.accessibilityLabel)} ${p.width}x${p.height}`);
  }
  return wrong;
}
const footIn = (laid: Placed[], id: string) => { const f = at(laid, id); return f.y >= 0 && f.y + f.height <= mockPhone.height + 0.5 && f.height >= 53.9; };

afterEach(async () => { await cleanup(); qc?.clear(); useGiving.setState({ runs: [] }); });

describe.each(SIZES)('%s wide, text at %s', (width, text) => {
  it('what to do, with the rows that give', async () => {
    const laid = await lay(<SeveralActionsScreen navigation={nav} route={route({ ids: IDS })} />, width, text);
    expect([whole(laid), at(laid, 'several-program').height >= 66, at(laid, 'several-meal-plan').height >= 66]).toEqual([[], true, true]);
  });

  it('the list to choose from, with its search', async () => {
    const laid = await lay(<SeveralChooseScreen navigation={nav} route={route({ kind: 'meal', ids: IDS })} />, width, text);
    expect(whole(laid)).toEqual([]);
    expect(at(laid, 'choose-search').height).toBeGreaterThanOrEqual(44);
    expect(at(laid, 'choose-p8')).toBeTruthy();
  });

  it('the meal plan for four: the food limits stand in sight before the press', async () => {
    const laid = await lay(<MealPlanAssignScreen navigation={nav} route={route({ planId: 'p0', clientIds: IDS })} />, width, text);
    expect(whole(laid)).toEqual([]);
    expect(footIn(laid, 'give-submit')).toBe(true);
    const names = laid.find((p) => p.part.type === 'Text' && /^Food limits\. Maya: .*Omar has not said yet\.$/.test(said(p.part)))!;
    // The tab bar takes 60 of the page's height. Where the names would go under the foot, their short form stands over the button.
    const short = laid.filter((p) => p.part.type === 'Text' && /^Maya: .*Omar has not said yet\.$/.test(said(p.part)));
    if (short.length) expect([short[0].y >= 0, short[0].y + short[0].height <= at(laid, 'give-submit').y]).toEqual([true, true]);
    else expect(names.y + names.height).toBeLessThanOrEqual(at(laid, 'give-submit').y - 72);
    expect(short).toHaveLength(text === 2 || (width < 390 && text === 1.3) ? 1 : 0);
  });

  it('the workout for four', async () => {
    const laid = await lay(<GiveWorkoutScreen navigation={nav} route={route({ planId: 'w1', name: 'Upper body, the long one with every warm-up set', clientIds: IDS })} />, width, text);
    expect([whole(laid), footIn(laid, 'give-submit')]).toEqual([[], true]);
  });

  it('who got it: two failed, one is on another plan, one had it; and the same while it runs', async () => {
    useGiving.setState({ runs: [run()] });
    const page = <SeveralGivenScreen navigation={nav} route={route({ run: 1 })} />;
    let laid = await lay(page, width, text);
    expect(whole(laid)).toEqual([]);
    expect([footIn(laid, 'given-done'), at(laid, 'given-again').y >= 0, at(laid, 'given-again').y + at(laid, 'given-again').height <= at(laid, 'given-done').y + 0.5]).toEqual([true, true, true]);
    // Beside or over "Try again" the words keep their room: the button takes a line of its own first.
    expect(laid.find((p) => String(p.part.props.accessibilityLabel).startsWith(`${LONG}, `))!.width).toBeGreaterThanOrEqual(189);
    // The answer is in sight without a scroll: the title, and who failed first.
    expect(at(laid, 'given-title').y + at(laid, 'given-title').height).toBeLessThan(at(laid, 'given-again').y);
    if (width > 320 && text < 2) expect(at(laid, 'person-c4').y).toBeLessThan(at(laid, 'given-again').y);
    await act(async () => useGiving.setState({ runs: [run({ results: {}, going: { ids: Array.from({ length: 120 }, (_, i) => `n${i}`), upTo: 100 } })] }));
    laid = again();
    expect([whole(laid), footIn(laid, 'given-done')]).toEqual([[], true]);
  });

  it('the quiet line on the client list', async () => {
    useGiving.setState({ runs: [run()] });
    const laid = await lay(<GivenLine onOpen={jest.fn()} />, width, text);
    expect(whole(laid)).toEqual([]);
  });
});

// AUDIT LO 8096083978, C1: on these six the names stood under the foot, whole or in part. The tab bar's 60 are taken off.
it.each([[320, 568, 1.118], [360, 640, 1.235], [360, 640, 1.3], [320, 693, 1.353], [375, 667, 1.353], [393, 852, 1.786]])('%s by %s, text at %s: the food limits stand in sight before the press', async (width, tall, text) => {
  await lay(<MealPlanAssignScreen navigation={nav} route={route({ planId: 'p0', clientIds: IDS })} />, width, text, tall);
  const room = tall - 60;
  const laid = onPhone([screen.toJSON()].flat() as unknown as Part[], { ...mockPhone, height: room, insets: { ...edges(), bottom: 0 } });
  const button = at(laid, 'give-submit');
  const find = (words: RegExp) => laid.find((p) => p.part.type === 'Text' && words.test(said(p.part)));
  const short = find(/^Maya: .*Omar has not said yet\.$/);
  const names = short ?? find(/^Food limits\. Maya: .*Omar has not said yet\.$/)!;
  expect(names.y).toBeGreaterThanOrEqual(0);
  expect(names.y + names.height).toBeLessThanOrEqual(short ? button.y : button.y - 12);
  expect(button.y + button.height).toBeLessThanOrEqual(room + 0.5);
});
