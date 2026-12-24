/**
 * KITCHEN-M: the Kitchen page in the owner's picked Style 2 Menu (PICK #ALM-P2, #ALM-E26; frames S2_* on ctx#610), with
 * the owner's "Log food" button, and its coachless version. The real screen mounts with the API mocked at its edge
 * (services/api, mealTemplatesApi), at 390 x 844 with the phone's text at 100 percent and at 320 x 568 at 130 percent.
 * Each test sets every switch it could read, so it passes in the required run and in "All switches on" alike. The clock
 * is set once per test (a system time only; react-query's and waitFor's timers stay real). Fixtures are fictional
 * (client Jordan, coach Sam); today is Tuesday 2026-10-13.
 */
import fs from 'fs';
import path from 'path';
import React from 'react';
import { Dimensions, StyleSheet } from 'react-native';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react-native';
import { QueryClient, QueryClientProvider, dehydrate, hydrate } from '@tanstack/react-query';
import NetInfo from '@react-native-community/netinfo';

let mockDims = { width: 390, height: 844, scale: 2, fontScale: 1 };
jest.mock('react-native/Libraries/Utilities/useWindowDimensions', () => ({ __esModule: true, default: () => mockDims }));
jest.mock('../../../../theme/ThemeProvider', () => {
  const sc = jest.requireActual('../../../../theme/tokens').lightTokens;
  return { useTheme: () => ({ semanticColors: sc, colors: { ...jest.requireActual('../../../../constants/colors').default } }) };
});
jest.mock('@expo/vector-icons', () => ({ Ionicons: ({ size }: { size: number }) => jest.requireActual('react').createElement(jest.requireActual('react-native').View, { style: { width: size, height: size } }) }));
jest.mock('react-native/Libraries/Components/RefreshControl/RefreshControl', () => {
  const React = require('react');
  return { __esModule: true, default: (props: object) => React.createElement(require('react-native').View, { ...props }) };
});
jest.mock('../../../../components/StatusBarBand', () => ({ useStatusBarBand: () => undefined }));
jest.mock('../../../../components/FadeInView', () => ({ __esModule: true, default: ({ children }: { children: React.ReactNode }) => children }));
const mockListeners: Record<string, Array<() => void>> = {};
const mockParent = { navigate: jest.fn() };
const mockNav = {
  navigate: jest.fn(), goBack: jest.fn(), getParent: jest.fn(() => mockParent),
  addListener: jest.fn((event: string, cb: () => void) => { (mockListeners[event] ??= []).push(cb); return () => undefined; }),
};
jest.mock('@react-navigation/native', () => ({ useNavigation: () => mockNav }));
const mockFlags: Record<string, boolean> = {};
jest.mock('../../../../config/featureFlags', () => ({
  featureFlags: new Proxy({}, { get: (_t, key: string) => mockFlags[key] ?? false }),
}));
// STORE-ROWS-M: false is the app of today; the tests of the recipe count and the two rows turn it true themselves.
let mockRecipesReady = false;
jest.mock('../../../../config/recipesAvailability', () => ({ get RECIPES_READY() { return mockRecipesReady; } }));
let mockUser: { id: string; coach_id?: string | null } = { id: 'jordan', coach_id: 'sam' };
jest.mock('../../../../hooks/useCurrentUser', () => ({ useCurrentUser: () => mockUser }));
let mockNet = { isOnline: true, isInternetReachable: true as boolean | null };
jest.mock('../../../../hooks/useNetworkStatus', () => ({
  ...jest.requireActual('../../../../hooks/useNetworkStatus'), useNetworkStatus: () => mockNet,
}));
jest.mock('../../../../utils/date', () => ({ ...jest.requireActual('../../../../utils/date'), getTodayString: () => '2026-10-13' }));
const mockGet = jest.fn();
const mockPost = jest.fn();
jest.mock('../../../../services/api', () => ({
  __esModule: true,
  default: { get: (...a: unknown[]) => mockGet(...a), post: (...a: unknown[]) => mockPost(...a) },
  logApi: { getDaily: (date: string) => mockGet('/log/daily', date) },
  recipesApi: { list: () => mockGet('/recipes') },
  listsApi: { getList: (type: string) => mockGet(`/lists/${type}`) },
}));
jest.mock('../../../../api/mealTemplatesApi', () => ({ mealTemplatesApi: { todayForClient: (d: string) => mockGet('/me/meal-plan/today', d) } }));
const mockHaptics: Record<string, jest.Mock> = {};
jest.mock('../../../../ui/haptics/haptics.service', () => ({
  HapticService: new Proxy({}, { get: (_t, key: string) => (mockHaptics[key] ??= jest.fn(async () => undefined)) }),
}));
const mockTrack = jest.fn();
jest.mock('../../../../lib/analytics', () => ({ track: (...a: unknown[]) => mockTrack(...a) }));
const mockInvalidate = jest.fn();
jest.mock('../../../../services/queryClient', () => ({ queryClient: { invalidateQueries: (...a: unknown[]) => mockInvalidate(...a) } }));
jest.mock('../../../../lib/userCache', () => ({ readUserCacheSync: () => ({ id: 'jordan' }) }));
const mockStore = { selectedDate: '2026-10-13', setSelectedDate: jest.fn(), loadDayData: jest.fn(async () => undefined), refreshShownDay: jest.fn() };
jest.mock('../../../../store/clientStore', () => ({ useClientStore: Object.assign(() => mockStore, { getState: () => mockStore }) }));
const mockEnqueue = jest.fn();
jest.mock('../../../../services/foodLogQueue', () => ({ ...jest.requireActual('../../../../services/foodLogQueue'), enqueue: (...a: unknown[]) => mockEnqueue(...a) }));

import { forgetSaveKeys } from '../../../../utils/log/saveKey';
import { onPhone, type Part, type Placed } from '../../../../testSupport/phoneScreen';
import KitchenScreen from '../KitchenScreen';
import { WORDS } from '../kitchen';

const SRC = path.resolve(__dirname, '..', '..', '..', '..');
const HIDDEN = { includeHiddenElements: true } as const;

// ---------- fixtures (fictional: client Jordan, coach Sam) ----------
let k = 0;
const food = (name: string, calories: number, protein: number, m: number, qty: number | null, unit: string | null, truth: string | null = 'ok') => {
  k += 1;
  return { id: `i${k}`, saved_meal_id: 'm', food_item_id: `f${k}`, quantity_multiplier: m, original_quantity: qty, original_unit: unit,
    position: k, food_item: { id: `f${k}`, name, calories, protein_g: protein, carbs_g: 0, fat_g: 0 }, ...(truth === null ? {} : { food_truth: truth }) };
};
const meal = (id: string, name: string, items: unknown[] | undefined) =>
  ({ id, user_id: 'jordan', name, created_at: '2026-10-01', updated_at: '2026-10-01', ...(items ? { items } : {}) });
const MEALS = (truth: string | null = 'held') => [
  meal('m1', 'Usual breakfast', [food('Greek yoghurt, plain', 59, 12, 2.0, 200, 'g'), food('Rolled oats', 379, 13.2, 0.5, 50, 'g'),
    food('Blueberries', 57, 0.7, 0.8, 80, 'g'), food('Honey', 314, 0.3, 0.21, 1, 'tsp')]),
  meal('m2', 'Post-gym shake', [food('Whey', 240, 26, 1, 1, 'scoop'), food('Banana', 100, 4, 1, 1, 'medium')]),
  meal('m3', 'Friday wrap', [food('Chicken wrap', 565, 38, 1, null, null)]),
  meal('m4', 'Pantry bar', [food('Oat bar', 190, 6, 1, null, null), food('Mystery bar', 250, 9, 1, null, null, truth)]),
  meal('m5', 'Old cereal', [food('Old flakes', 0, 0, 1, 40, 'g', 'legacy_zero')]),
  meal('m6', 'Gone lunch', []),
];
const slot = (id: string, label: string, name: string, kcal: number, order: number) => ({ id, daily_meal_plan_id: 'dp',
  meal_template_id: `t-${id}`, slot_label: label, order, time_of_day: null, meal_template: { id: `t-${id}`, coach_id: 'sam', name,
    calories_kcal: kcal, protein_g: 30, carbs_g: 40, fats_g: 12, fiber_g: null, items: null, description: null, created_at: '2026-10-01', archived_at: null } });
const PLAN = { date: '2026-10-13', assignments: [{ id: 'a1', daily_meal_plan_id: 'dp', client_id: 'jordan', assigned_by_coach_id: 'sam',
  starts_on: '2026-10-01', ends_on: null, created_at: '2026-10-01', daily_meal_plan: { id: 'dp', coach_id: 'sam', name: 'Cut', notes: null,
    created_at: '2026-10-01', archived_at: null, slots: [slot('s1', 'breakfast', 'Oats and berries', 420, 0),
      slot('s2', 'lunch', 'Chicken bowl', 560, 1), slot('s3', 'dinner', 'Salmon, potatoes and green beans', 620, 2)] } }] };
const ate = (id: string, mealType: string, name: string, slotId: string) => ({ id, food_item_id: `f-${id}`, user_id: 'jordan', meal_type: mealType,
  quantity_multiplier: 1, food_item: { id: `f-${id}`, name, calories: 400, protein_g: 30 }, plan_slot_id: slotId });
const DAY = (eaten = 2) => ({ entries: [ate('e1', 'breakfast', 'Oats and berries', 's1'), ate('e2', 'lunch', 'Chicken bowl', 's2'),
  ate('e3', 'dinner', 'Salmon, potatoes and green beans', 's3')].slice(0, eaten) });
const GROCERY = [...['Milk', 'Eggs', 'Spinach', 'Rice'].map((name, i) => ({ id: `g${i}`, name, quantity: 1, is_checked: false, added_at: '2026-10-12' })),
  { id: 'g9', name: 'Oats', quantity: 1, is_checked: true, added_at: '2026-10-12' }];
const SHOPPING = [{ id: 'p1', name: 'Paper towels', quantity: 1, is_checked: false, added_at: '2026-10-12' },
  { id: 'p2', name: 'Soap', quantity: 1, is_checked: false, added_at: '2026-10-12' }];
const RECIPES = Array.from({ length: 12 }, (_, i) => ({ id: `r${i}`, title: `Recipe ${i}`, created_by_id: i < 2 ? 'sam' : 'kitchen' }));

type Answer = unknown | (() => unknown);
let server: Record<string, Answer>;
const fail = (status?: number, message = '') => () => Promise.reject(status ? Object.assign(new Error(message), { response: { status, data: { message } } }) : new Error('Network Error'));
const ok = (data: unknown) => Promise.resolve({ data });
function answer(url: string) {
  const a = server[url];
  if (typeof a === 'function') return (a as () => unknown)();
  return a === undefined ? fail(500)() : ok(a);
}
const reads = (url: string) => mockGet.mock.calls.filter((c) => c[0] === url).length;
const posts = () => mockPost.mock.calls;
const COACH_READS = ['/v1/clients/me/coach', '/me/meal-plan/today', '/log/daily'];

function setClock(h: number, m: number) {
  jest.useFakeTimers({ doNotFake: ['hrtime', 'nextTick', 'performance', 'queueMicrotask', 'requestAnimationFrame', 'cancelAnimationFrame',
    'requestIdleCallback', 'cancelIdleCallback', 'setImmediate', 'clearImmediate', 'setInterval', 'clearInterval', 'setTimeout', 'clearTimeout'] });
  jest.setSystemTime(new Date(2026, 9, 13, h, m));
}

async function mount() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity } } });
  await render(<QueryClientProvider client={client}><KitchenScreen /></QueryClientProvider>);
  await screen.findByTestId('kitchen-log-food');
  return client;
}
const settle = () => waitFor(() => expect(screen.queryByTestId('kitchen-loading')).toBeNull());
async function openSheet(name: string) {
  await fireEvent.press(screen.getByTestId(`kitchen-meal-${MEALS().find((m) => m.name === name)!.id}`));
  return screen.getByTestId('kitchen-sheet');
}
const pressAdd = async () => { await fireEvent.press(screen.getByTestId('kitchen-add')); };
const focus = async () => { await act(async () => { (mockListeners.focus ?? []).forEach((cb) => cb()); }); };
type JsonNode = { type: string; props: Record<string, unknown>; children: Array<JsonNode | string> | null };
function allWords(): string {
  const out: string[] = [];
  const walk = (node: JsonNode | JsonNode[] | string | null) => {
    if (!node) return;
    if (typeof node === 'string') { out.push(node); return; }
    if (Array.isArray(node)) { node.forEach(walk); return; }
    for (const key of ['accessibilityLabel', 'accessibilityHint']) if (typeof node.props[key] === 'string') out.push(node.props[key] as string);
    (node.children ?? []).forEach(walk);
  };
  walk(screen.toJSON() as JsonNode | JsonNode[] | null);
  return out.join(' | ');
}

beforeEach(() => {
  jest.useRealTimers();
  setClock(8, 0);
  mockDims = { width: 390, height: 844, scale: 2, fontScale: 1 };
  Object.assign(mockFlags, { youTabV2: true, foodPlanChecklist: true, clientTimelineV2: true, clientPathCopilot: true, romanChat: true });
  mockUser = { id: 'jordan', coach_id: 'sam' };
  mockNet = { isOnline: true, isInternetReachable: true };
  (NetInfo as unknown as { __reset: () => void }).__reset();
  for (const key of Object.keys(mockListeners)) delete mockListeners[key];
  mockGet.mockReset().mockImplementation((url: string) => answer(url));
  mockPost.mockReset();
  [mockNav.navigate, mockNav.goBack, mockParent.navigate, mockTrack, mockInvalidate, mockStore.setSelectedDate, mockStore.loadDayData, mockStore.refreshShownDay, mockEnqueue]
    .forEach((f) => f.mockClear());
  Object.values(mockHaptics).forEach((f) => f.mockClear());
  forgetSaveKeys();
  server = {
    '/me/foods/saved-meals': MEALS(), '/lists/grocery': GROCERY, '/lists/shopping': SHOPPING, '/recipes': RECIPES,
    '/me/meal-plan/today': PLAN, '/log/daily': DAY(), '/v1/clients/me/coach': { name: 'Sam Rivera' },
  };
  mockRecipesReady = false;
});
afterEach(() => jest.useRealTimers());


const said = (p: Part | string): string => (typeof p === 'string' ? p : (p.children ?? []).map(said).join(''));
const flat = (p: Part) => (StyleSheet.flatten(p.props.style as object) ?? {}) as Record<string, unknown>;
type Size = { width: number; height: number; fontScale: number };
const cutWords = (text: Placed, size: Size) => said(text.part).split(' ').filter((word) => {
  const alone = onPhone([{ type: 'View', props: { style: { flexDirection: 'row' } }, children: [{ ...text.part, props: { ...text.part.props, style: { ...flat(text.part), flex: undefined } }, children: [word] }] }], { ...size, width: 4000 });
  return alone[alone.length - 1].width > text.width + 0.5;
});
const all = (size: Size) => { const t = screen.toJSON() as unknown as Part | Part[]; return onPhone(Array.isArray(t) ? t : [t], size); };
const inside = (row: Placed, p: Placed) => p.x >= row.x - 0.5 && p.x + p.width <= row.x + row.width + 0.5 && p.y >= row.y - 0.5 && p.y + p.height <= row.y + row.height + 0.5;
const under = (parts: Placed[], row: Placed) => { const ids: Part[] = []; const walk = (p: Part | string) => { if (typeof p !== 'string') { ids.push(p); (p.children ?? []).forEach(walk); } }; walk(row.part); return parts.filter((p) => ids.includes(p.part)); };

void [fs, path, within, dehydrate, hydrate, act, fireEvent, waitFor, WORDS, SRC, HIDDEN, openSheet, pressAdd, posts, COACH_READS];
jest.setTimeout(300000);
describe('LS attack: the Kitchen', () => {
  const sizes = [[360, 640], [375, 667], [390, 844], [320, 568]].flatMap(([w, h2]) => [1, 1.3, 1.5, 2].flatMap((f) => (['sam', null] as const).map((c) => [w, h2, f, c] as const)));
  it.each(sizes)('%sx%s at %s, coach %s: the two rows lie as on main, no new word is cut', async (width, height, fontScale, coachId) => {
    const size = { width, height, scale: 3, fontScale };
    const look = async (ready: boolean) => {
      mockRecipesReady = ready;
      mockUser = { id: 'jordan', coach_id: coachId };
      mockDims = size;
      Dimensions.set({ window: size, screen: size });
      await mount();
      await settle();
      await waitFor(() => expect(screen.getByLabelText('Grocery list, 4 to get')).toBeTruthy());
      const parts = all(size);
      const rows = parts.filter((p) => /^kitchen-row-(Grocery list|Food this week)$/.test(String(p.part.props.testID)));
      const out = rows.map((r) => ({ id: String(r.part.props.testID).slice(12), high: Math.round(r.height), outside: under(parts, r).filter((p) => !inside(r, p)).length,
        texts: under(parts, r).filter((p) => p.part.type === 'Text' && !/^.$/u.test(said(p.part))).map((p) => `${said(p.part)}: ${Math.round(p.width)} wide, cut [${cutWords(p, size).join(' ')}]`) }));
      const line = parts.find((p) => p.part.type === 'Text' && /^Your meals/.test(said(p.part)))!;
      const lineCut = cutWords(line, size);
      await screen.unmount();
      return { rows: out, lineCut };
    };
    const [now, before] = [await look(false), await look(true)];
    process.stdout.write(`LSROW ${width}x${height}@${fontScale} ${coachId}: ${JSON.stringify(now)}\n`);
    expect(now.lineCut).toEqual([]);
    expect(now.rows.map((r) => r.id)).toEqual(['Grocery list', 'Food this week']);
    expect(now.rows.map((r) => r.outside)).toEqual([0, 0]);
    expect(now.rows.every((r) => r.high >= 44)).toBe(true);
    expect(now.rows.map((r) => r.texts)).toEqual(before.rows.map((r) => r.texts));
  });

  it('recipes kept on the phone from before, and a change of the saved allergies: nothing of them is drawn, counted or read', async () => {
    const client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity } } });
    client.setQueryData(['recipes'], RECIPES);
    await render(<QueryClientProvider client={client}><KitchenScreen /></QueryClientProvider>);
    await screen.findByTestId('kitchen-log-food');
    await settle();
    await act(async () => { await client.invalidateQueries({ queryKey: ['recipes'] }); await client.refetchQueries({ queryKey: ['recipes'] }); });
    await focus(); await focus();
    expect(allWords()).not.toMatch(/recipe|prep/i);
    expect(reads('/recipes')).toBe(0);
  });

  it('the constant turned true with the page not yet drawn: the four rows, the count and the old line are back', async () => {
    mockRecipesReady = true;
    await mount();
    await settle();
    await waitFor(() => expect(screen.getByLabelText('Recipes, 12, 2 from Sam')).toBeTruthy());
    expect(screen.getAllByTestId(/^kitchen-row-/).map((r) => r.props.testID.slice(12))).toEqual(['Recipes', 'Grocery list', 'Prep guide', 'Food this week']);
    expect(screen.getByText('Your meals, recipes and grocery list.')).toBeTruthy();
  });
});
