/** Review of HOME-NUMBERS-M, LS lens: "Assign to a client" with the keyboard up, laid out by the phone's own engine. */
import React from 'react';
import { DeviceEventEmitter, Dimensions, Keyboard, Platform, ScrollView, TextInput, View } from 'react-native';
import { SafeAreaInsetsContext } from 'react-native-safe-area-context';
import { act, fireEvent, render, screen } from '@testing-library/react-native';

type Row = Record<string, any>;
const LIMITS = [{ kind: 'named', names: ['nut allergy', 'dairy allergy'] }, { kind: 'none' }, { kind: 'not_said' }];
const clients = (n: number) => Array.from({ length: n }, (_, i) => ({ id: `c${i}`, name: `Client${i} Chen`, email: '', limits: LIMITS[i % 3] }));
const mockRoster: Row = { data: [], isFetchedAfterMount: true, isError: false, isFetching: false, isLoading: false, refetch: jest.fn() };
const mockMeal = { id: 'm1', name: 'Bowl', calories_kcal: 1840, protein_g: 48, carbs_g: 50, fats_g: 20, archived_at: null };
const mockPlan = { id: 'p1', name: 'Lean week', notes: null, slots: [{ id: 's1', meal_template_id: 'm1', slot_label: 'lunch', order: 0, meal_template: mockMeal }] };
jest.mock('../../../../hooks/usePrograms', () => ({ useAssignableClients: () => mockRoster }));
jest.mock('../../../../hooks/useMacros', () => ({ useCurrentMacrosForClient: (id?: string) => ({ data: id ? { calories_kcal: 1900 } : undefined }) }));
jest.mock('../../../../hooks/useMealTemplates', () => ({ useDailyMealPlan: () => ({ data: mockPlan }), useMealPlanRuns: () => ({ runs: [], error: null }),
  useAssignDailyMealPlan: () => ({ isPending: false, error: null, mutateAsync: jest.fn() }) }));
jest.mock('@tanstack/react-query', () => ({ ...jest.requireActual('@tanstack/react-query'), useQueries: () => [], useIsFetching: () => 0, useQueryClient: () => ({}) }));
jest.mock('../../../../services/api', () => ({ __esModule: true, default: {}, foodApi: {}, coachApi: {} }));
jest.mock('../../../../theme/ThemeProvider', () => ({ useTheme: () => ({ colors: require('../../../../constants/colors').default,
  tokens: require('../../../../theme/tokens').default, semanticColors: require('../../../../theme/tokens').lightTokens }) }));
jest.mock('@react-navigation/native', () => ({ useNavigation: () => ({}), usePreventRemove: () => undefined, useFocusEffect: () => undefined }));

import MealPlanAssign from '../MealPlanAssignScreen';
import { onPhone, type Part } from '../../../../testSupport/phoneScreen';

jest.setTimeout(600000);
const isPage = (part: Part) => /ScrollView/.test(part.type) && !part.props.horizontal;
afterEach(() => jest.restoreAllMocks());

async function open(n: number, [width, height, top, bottom, keys]: readonly number[], fontScale: number) {
  mockRoster.data = clients(n);
  const size = { width, height, scale: 3, fontScale };
  Dimensions.set({ window: size, screen: size });
  const view = await render(<SafeAreaInsetsContext.Provider value={{ top, bottom, left: 0, right: 0 }}>
    <MealPlanAssign {...({ route: { params: { planId: 'p1' } }, navigation: { navigate: jest.fn(), goBack: jest.fn() } } as any)} />
  </SafeAreaInsetsContext.Provider>);
  const lay = () => {
    const tree = { type: 'View', props: { style: { flex: 1 } }, children: [screen.toJSON() as unknown as Part].flat() } as Part;
    const all = onPhone([tree], size);
    const page = all.find((a) => isPage(a.part))!;
    const inner = page.part.children!.filter((c): c is Part => typeof c !== 'string' && c.type === 'View').pop()!;
    const box = all.find((a) => a.part === inner)!;
    return { all, page, tall: box.height, search: all.find((a) => a.part.props.accessibilityLabel === 'Search')!,
      rows: all.filter((a) => /^client-/.test(String(a.part.props.testID))), foot: all.find((a) => a.part.props.testID === 'assign-submit')! };
  };
  const state = { y: 0, up: false, now: lay() };
  const area = () => { let at = view.getByLabelText('Your clients'); while (!/ScrollView/.test(String(at.type))) at = at.parent!; return at; };
  const end = () => (state.up ? height - keys : state.now.page.y + state.now.page.height); // the page's inset ends its room at the keyboard
  const most = () => Math.max(0, state.now.tall - (end() - state.now.page.y));
  const go = async (to: number) => { state.y = Math.max(0, Math.min(to, most())); await fireEvent.scroll(area(), { nativeEvent: { contentOffset: { x: 0, y: state.y } } }); };
  let asked: number | null = null;
  jest.spyOn(Keyboard, 'isVisible').mockImplementation(() => state.up);
  jest.spyOn(ScrollView.prototype, 'scrollTo').mockImplementation(((at: { y: number }) => { asked = at.y; }) as never);
  jest.spyOn(TextInput.prototype as unknown as { measureLayout: unknown } as never, 'measureLayout' as never)
    .mockImplementation(((_w: unknown, done: (x: number, y: number, w: number, h: number) => void) => done(24, state.now.search.y - state.now.page.y, 300, state.now.search.height)) as never);
  const settle = async () => { while (asked !== null) { const to = asked; asked = null; await go(to); } };
  return {
    view, state, most,
    scroll: go,
    keyboard: async (up: boolean) => {
      state.up = up;
      if (up) await fireEvent(view.getByLabelText('Search'), 'focus'); else await fireEvent(view.getByLabelText('Search'), 'blur');
      await act(async () => { DeviceEventEmitter.emit(up ? 'keyboardDidShow' : 'keyboardDidHide', { endCoordinates: { screenX: 0, screenY: height - keys, width, height: keys }, duration: 0, easing: 'keyboard' }); });
      await settle();
      await go(state.y);
    },
    change: async (does: () => Promise<unknown>) => {
      await does();
      state.now = lay();
      state.y = Math.min(state.y, most());
      await fireEvent(area(), 'contentSizeChange', width, state.now.tall);
      await settle();
    },
    /** The rows whose middle a finger can meet over the keyboard. */
    seen: () => state.now.rows.filter((r) => { const middle = r.y + r.height / 2 - state.y; return middle >= state.now.page.y && middle <= end(); }).map((r) => String(r.part.props.testID)),
    searchAt: () => state.now.search.y - state.y - state.now.page.y,
  };
}
const PHONES = [[320, 568, 20, 0, 253], [375, 667, 20, 0, 260], [390, 844, 47, 34, 336], [440, 956, 62, 34, 346]] as const;

it.each(PHONES.flatMap((phone) => [1, 1.3, 2].map((text) => [phone[0], phone[1], text, phone] as const)))(
  '%i by %i, text times %d: search, pick, clear, search again, no result', async (_w, height, text, phone) => {
    const away = jest.spyOn(Keyboard, 'dismiss').mockImplementation(() => undefined);
    const p = await open(45, phone, text);
    const type = (words: string) => p.change(() => fireEvent.changeText(p.view.getByLabelText('Search'), words) as unknown as Promise<unknown>);
    await p.keyboard(true);
    expect(p.searchAt()).toBeCloseTo(12, 0); // on top, 12 under the edge
    expect(p.seen()[0]).toBe('client-c0');
    await type('Client44');
    expect(p.seen()).toEqual(['client-c44']);
    expect(p.searchAt()).toBeGreaterThanOrEqual(0); // what is typed is in sight too
    await p.change(() => fireEvent.press(p.view.getByTestId('client-c44')) as unknown as Promise<unknown>);
    expect(away).toHaveBeenCalledTimes(1);
    await p.keyboard(false);
    expect(p.seen()).toEqual(['client-c44']); // the picked one is in sight with the keyboard away
    expect(p.state.now.foot.y + p.state.now.foot.height).toBeLessThanOrEqual(height);
    await p.keyboard(true);
    await type('');
    expect(p.state.now.rows).toHaveLength(45);
    expect(p.searchAt()).toBeGreaterThanOrEqual(0);
    await type('Client1');
    expect(p.seen()[0]).toBe('client-c1');
    await type('nobody');
    expect(p.seen()).toEqual([]);
    expect(p.searchAt()).toBeGreaterThanOrEqual(0);
    expect(p.searchAt()).toBeLessThan(height - phone[4] - phone[2]);
    await p.view.unmount();
  });

it('a pick that is already on also puts the keyboard away and picks nothing new', async () => {
  const away = jest.spyOn(Keyboard, 'dismiss').mockImplementation(() => undefined);
  const p = await open(3, PHONES[2], 1);
  await p.change(() => fireEvent.press(p.view.getByTestId('client-c1')) as unknown as Promise<unknown>);
  await p.change(() => fireEvent.press(p.view.getByTestId('client-c1')) as unknown as Promise<unknown>);
  expect(away).toHaveBeenCalledTimes(2);
  expect(p.view.getByTestId('client-c1').props.accessibilityState).toEqual({ checked: true });
});

it.each([[1, 1], [30, 1], [90, 1.3]])('a coach reads on through %i results by hand; nothing pulls the page back', async (n, text) => {
  const p = await open(n + 10, PHONES[2], text);
  await p.keyboard(true);
  const before = Math.min(p.most(), p.state.y + 400);
  await p.scroll(before);
  await p.change(async () => { mockRoster.data = [...mockRoster.data]; });
  expect(p.state.y).toBe(before);
});

it('Android: the same page ends its room at the keyboard, once', async () => {
  const os = Platform.OS;
  Object.defineProperty(Platform, 'OS', { configurable: true, get: () => 'android' });
  jest.spyOn(View.prototype, 'measure').mockImplementation((answer) => answer(0, 0, 360, 700, 0, 24));
  const p = await open(45, [360, 800, 24, 24, 296], 1);
  await p.keyboard(true);
  expect(p.seen()[0]).toBe('client-c0');
  Object.defineProperty(Platform, 'OS', { configurable: true, get: () => os });
});
