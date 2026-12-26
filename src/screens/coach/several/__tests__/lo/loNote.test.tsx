/**
 * SEVERAL-GIVE-M on a phone: the pages that give something to the picked are laid out by the phone's own engine
 * (testSupport/phoneScreen) at 320, 375 and 390 wide with text at 100, 130 and 200 percent. Nothing is cut or stands over
 * the edge, everything to tap is 44 or more, and the foot keeps its height and is in sight without a scroll.
 */
import React from 'react';
import { SafeAreaInsetsContext } from 'react-native-safe-area-context';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, cleanup, render, screen } from '@testing-library/react-native';
import { ALL_THREE, NEVER_ASKED, SIGNED_UP } from '../../../../../lib/__fixtures__/savedProfileRows';
import { onPhone, type Part, type Placed } from '../../../../../testSupport/phoneScreen';

const mockPhone = { width: 390, height: 844, fontScale: 1, scale: 3 };
jest.mock('react-native/Libraries/Utilities/useWindowDimensions', () => ({ __esModule: true, default: () => mockPhone }));
const edges = () => ({ top: mockPhone.height < 700 ? 20 : 47, bottom: mockPhone.height < 700 ? 0 : 34, left: 0, right: 0 });
jest.mock('../../../../../config/featureFlags', () => {
  const real = jest.requireActual('../../../../../config/featureFlags');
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
jest.mock('../../../../../services/api', () => ({ __esModule: true, default: { get: (url: string) => mockGet(url), post: () => new Promise(() => undefined) }, coachApi: { getClients: async () => ({ data: mockRoster }) } }));
jest.mock('../../../../../components/StatusBarBand', () => ({ ForestStatusBar: () => null }));
jest.mock('@react-native-community/datetimepicker', () => ({ __esModule: true, default: () => null }));

import { useGiving } from '../../../../../store/givingStore';
import MealPlanAssignScreen from '../../../meals/MealPlanAssignScreen';
import { GivenLine } from '../../GivenLine';
import type { Run } from '../../giving';
import GiveWorkoutScreen from '../../GiveWorkoutScreen';
import SeveralActionsScreen from '../../SeveralActionsScreen';
import SeveralChooseScreen from '../../SeveralChooseScreen';
import SeveralGivenScreen from '../../SeveralGivenScreen';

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

async function lay(page: React.ReactElement, width: number, text: number, tall?: number): Promise<Placed[]> {
  Object.assign(mockPhone, { width, height: tall ?? (width === 390 ? 844 : width === 375 ? 667 : 568), fontScale: text });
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

const BAR = 60; // the tab bar over the foot (CoachNavigator.tsx, tabBarStyle)
const texts = (laid: Placed[], from: number, to: number) => laid.filter((p) => p.part.type === 'Text' && said(p.part).trim() && p.y >= from && p.y + p.height <= to).map((p) => said(p.part));
const bar = (page: React.ReactElement, width: number, text: number, tall?: number) => lay(page, width, text, tall).then(() => {
  mockPhone.height -= BAR; // what is left for the page
  const laid = onPhone([screen.toJSON()].flat() as unknown as Part[], { ...mockPhone, insets: { ...edges(), bottom: 0 } });
  return laid;
});
const PHONES = [[320, 568], [320, 693], [360, 640], [375, 667], [375, 812], [390, 844], [393, 852], [402, 874], [430, 932]] as const;
describe.each(PHONES)('LO r2 note %s by %s', (width, tall) => {
  it.each([1, 1.118, 1.235, 1.3, 1.353, 1.5, 1.786, 2.143, 2.643, 3.143])('text at %s: the food limits are in sight before the press', async (text) => {
    const page = <MealPlanAssignScreen navigation={nav} route={route({ planId: 'p0', clientIds: IDS })} />;
    const laid = await bar(page, width, text, tall);
    const press = at(laid, 'give-submit');
    const long = laid.find((p) => p.part.type === 'Text' && /^Food limits\. Maya: /.test(said(p.part)))!;
    const short = laid.find((p) => p.part.type === 'Text' && /^Maya: /.test(said(p.part)));
    const foot = press.y - 12;
    const seen = short ? short.y >= 0 && short.y + Math.min(short.height, tall * 0.3) <= press.y : long.y + long.height <= foot;
    const some = short ? true : long.y + 20 * text <= foot;
    process.stdout.write(`##[error]N ${width}x${tall} x${text}: ${short ? `short ${Math.round(short.y)}..${Math.round(short.y + short.height)}` : `long ${Math.round(long.y)}..${Math.round(long.y + long.height)}`} foot ${Math.round(foot)} button ends ${Math.round(press.y + press.height)} of ${mockPhone.height} ${seen ? 'SEEN' : some ? 'IN PART' : 'OUT OF SIGHT'}\n`);
    expect([seen, press.y + press.height <= mockPhone.height + 0.5]).toEqual([true, true]);
  });
});
describe.each([320, 375, 390].flatMap((w) => [1, 1.3, 2, 3.143].map((t) => [w, t] as const)))('LO r2 whole %s at %s', (width, text) => {
  it('the meal plan page and the result with two of one name and a long email', async () => {
    const was = mockRoster.splice(0);
    mockRoster.push(...['one', 'two'].map((n) => ({ ...(was[0] as object), id: `c${n === 'one' ? 1 : 2}`, name: LONG, email: `maximiliana.featherstonehaugh-wollstonecraftson.${n}@averylongcompanyname.example.com` })));
    const laid = await lay(<MealPlanAssignScreen navigation={nav} route={route({ planId: 'p0', clientIds: ['c1', 'c2'] })} />, width, text);
    const one = whole(laid);
    mockRoster.splice(0); mockRoster.push(...was);
    expect(one).toEqual([]);
  });
});
