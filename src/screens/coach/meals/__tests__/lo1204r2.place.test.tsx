/**
 * LO lens, round 2 of growth-project-mobile#1204: what a coach sees after a pick, wherever the page stands. The page is laid out by
 * the phone's own engine and moved by React Native 0.85.3's own rule, as in foodLimits.place.test.tsx, whose helpers these are.
 * Here the question is the outcome: are the words of the picked client's limits in sight, at the row or in the note, before the press?
 * And the iPhone keyboard: with the search in use the shared Screen brings the box over the footer when the page grows
 * (useFieldInView, onContentSizeChange). React Native tells the page's new size (ShadowTree.cpp, emitLayoutEvents) before the change
 * is drawn and the page held, so that scroll comes last.
 */
import React from 'react';
import { AccessibilityInfo, DeviceEventEmitter, Dimensions, ScrollView, TextInput } from 'react-native';
import { SafeAreaInsetsContext } from 'react-native-safe-area-context';
import { act, fireEvent, render, screen } from '@testing-library/react-native';

type Row = Record<string, any>;
const LIMITS = [{ kind: 'named', names: ['nut allergy', 'dairy allergy'] }, { kind: 'none' }, { kind: 'not_said' },
  { kind: 'named', names: ['vegan', 'nut allergy', 'peanut allergy', 'shellfish allergy', 'soy', 'sesame', 'gluten-free'] }];
const clients = (n: number) => Array.from({ length: n }, (_, i) => ({ id: `c${i}`, name: `Client${i} Chen`, email: '', limits: LIMITS[i % 4] }));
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

jest.mock('@react-native-community/datetimepicker', () => ({ __esModule: true, default: () => require('react').createElement(require('react-native').View, { style: { height: 340 } }) }));

import MealPlanAssign from '../MealPlanAssignScreen';
import { onPhone, type Part, type Placed } from '../../../../testSupport/phoneScreen';

jest.setTimeout(600000);
const ends = (p: Placed) => p.y + p.height;
const partsIn = (part: Part): Part[] => [part, ...(part.children ?? []).flatMap((c) => (typeof c === 'string' ? [] : partsIn(c)))];
const isPage = (part: Part) => /ScrollView/.test(part.type) && !part.props.horizontal;

/** The page on a phone of this size: where every part of it lies, how far it is scrolled, and what a finger does to it. */
async function open(n: number, [width, height, top, bottom]: readonly number[], fontScale: number) {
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
    const of = (part: Part) => all.find((a) => a.part === part)!;
    return { all, page, long: box.height - page.height, parts: (inner.children as Part[]).map(of),
      rows: all.filter((a) => /^client-/.test(String(a.part.props.testID))), note: all.find((a) => a.part.props.testID === 'food-limits') };
  };
  let now = lay();
  let y = 0;
  const area = () => { let at = view.getByLabelText('Your clients'); while (!/ScrollView/.test(String(at.type))) at = at.parent!; return at; };
  const page = {
    view, area, relay: () => { now = lay(); }, get now() { return now; }, get y() { return y; },
    scroll: async (to: number) => { y = to; await fireEvent.scroll(area(), { nativeEvent: { contentOffset: { x: 0, y } } }); },
    /** As the phone tells it: the part under the finger first, then the page. */
    touch: async (on: 'list' | 'top') => { if (on === 'list') await fireEvent(view.getByLabelText('Your clients'), 'touchStart'); await fireEvent(area(), 'touchStart'); },
    /** The rows a finger can meet: their middle is in sight. */
    inSight: () => now.rows.filter((r) => { const middle = r.y + r.height / 2 - y; return middle >= now.page.y && middle <= ends(now.page); }),
    /** What the change does to the page, by React Native's rule; then the page hears where it is and how high its parts are. */
    settle: async (change: () => Promise<unknown>) => {
      const was = now;
      const from = (area().props as Row).maintainVisibleContentPosition?.minIndexForVisible as number | undefined;
      const inContent = (p: Placed) => ends(p) - was.page.y > y;
      const held = from === undefined ? undefined : was.parts.findIndex((p, i) => i >= from && (inContent(p) || i === was.parts.length - 1));
      await change();
      now = lay();
      if (held !== undefined) await page.scroll(y + now.parts[held].y - was.parts[held].y);
      const over = view.queryByTestId('over-the-list');
      if (over) await fireEvent(over, 'layout', { nativeEvent: { layout: { height: now.all.find((a) => a.part.props.testID === 'over-the-list')!.height } } });
    },
    pick: async (id: string) => { await page.touch('list'); await page.settle(() => fireEvent.press(view.getByTestId(id))); },
    /** Where a row stands on the glass. */
    at: (id: string) => now.rows.find((r) => r.part.props.testID === id)!.y - y,
  };
  return page;
}
const idOf = (r: Placed) => String(r.part.props.testID);
const PHONES = [[375, 667, 20, 0], [390, 844, 47, 34]] as const;


const lineOf = (text: number) => 20 * text;
/** The first line of these words stands in sight. */
const seen = (p: Awaited<ReturnType<typeof open>>, words: Placed | undefined, text: number) =>
  !!words && words.y - p.y >= p.now.page.y - 1 && words.y - p.y + lineOf(text) <= ends(p.now.page) + 1;
const textIn = (p: Awaited<ReturnType<typeof open>>, of: Placed, words: RegExp) => {
  const from = p.now.all.indexOf(of);
  return p.now.all.slice(from).find((a) => a.part.type === 'Text' && a.y >= of.y - 1 && ends(a) <= ends(of) + 1 && words.test(JSON.stringify(a.part.children)));
};
const WORDS = /[Nn]ut allergy|not said yet/;
/** Are the limits of the picked client in sight, at the row or in the note? */
const inSightNow = (p: Awaited<ReturnType<typeof open>>, id: string, text: number) => {
  const row = p.now.rows.find((r) => r.part.props.testID === id)!;
  return { row: seen(p, textIn(p, row, WORDS), text), note: !!p.now.note && seen(p, textIn(p, p.now.note, /./), text) };
};
const speaks = (id: string) => [0, 2, 3].includes(Number(id.replace('client-c', '')) % 4);

it.each(PHONES.flatMap((phone) => [1, 1.3, 2].map((text) => [phone[0], phone[1], text, phone] as const)))(
  'LO2-1 %i by %i, text times %d: wherever the page stands, the picked client’s limits are in sight before the press, at a first and at a second pick', async (_w, _h, text, phone) => {
    const wrong: string[] = []; let picks = 0; let jumps = 0;
    const probe = await open(45, phone, text);
    const mast = probe.now.parts[0].height; const long = probe.now.long;
    await probe.view.unmount();
    for (const start of [0, 0.05, 0.1, 0.15, 0.2, 0.25, 0.3, 0.4, 0.55, 0.7, 0.85, 1, 1.3].map((f) => Math.min(long, Math.round(f * mast)))) for (const order of [[0, 1, 0], [1, 0, 1]]) {
      const p = await open(45, phone, text);
      await p.scroll(start);
      for (const which of order) {
        const there = p.inSight().filter((r) => speaks(idOf(r)) && inSightNow(p, idOf(r), text).row); // its words can be read before the tap
        if (!there.length) continue;
        const id = idOf(there[which ? there.length - 1 : 0]);
        const before = p.at(id);
        await p.pick(id);
        picks += 1;
        const moved = Math.round(p.at(id) - before);
        if (Math.abs(moved) > 1) jumps += 1;
        const now = inSightNow(p, id, text);
        if (!now.row && !now.note) wrong.push(`page at ${start} of ${Math.round(mast)}, then ${Math.round(p.y)}: ${id} moved ${moved}, neither the row nor the note is in sight`);
      }
      await p.view.unmount();
    }
    console.log(`LO2-1 ${phone[0]} x${text}: green top ${Math.round(mast)}, ${picks} picks, ${jumps} moved, ${wrong.length} out of sight`);
    expect(wrong).toEqual([]);
  });

it.each(PHONES)('LO2-2 %i by %i: with the calendar of an iPhone left open, the limits are still in sight after a pick', async (...phone) => {
  const wrong: string[] = []; let picks = 0; let over = 0;
  for (let start = 300; start <= 620; start += 20) for (const last of [false, true]) {
    const p = await open(45, phone, 1);
    await p.touch('top');
    await p.settle(() => fireEvent.press(p.view.getByLabelText('Pick a start date')));
    over = p.now.parts[1].height;
    await p.scroll(start);
    const there = p.inSight().filter((r) => speaks(idOf(r)) && inSightNow(p, idOf(r), 1).row);
    if (there.length) {
      const id = idOf(there[last ? there.length - 1 : 0]);
      const before = p.at(id);
      await p.pick(id);
      picks += 1;
      const now = inSightNow(p, id, 1);
      if (!now.row && !now.note) wrong.push(`page at ${start}, then ${Math.round(p.y)}: ${id} moved ${Math.round(p.at(id) - before)}`);
    }
    await p.view.unmount();
  }
  console.log(`LO2-2 ${phone[0]}: what is open is ${Math.round(over)} high, ${picks} picks, ${wrong.length} out of sight`);
  expect(picks).toBeGreaterThan(2);
  expect(wrong).toEqual([]);
});

/** A client is looked for: the keyboard is up, the search in use, what it found stands under it. Then one is picked. */
async function pickFound([width, height, top, , keyboard]: readonly number[], text: number, find: string, down: number) {
  const p = await open(45, [width, height - keyboard, top, 0], text);
  const to: number[] = [];
  jest.spyOn(AccessibilityInfo, 'isReduceMotionEnabled').mockResolvedValue(true);
  jest.spyOn(ScrollView.prototype, 'scrollTo').mockImplementation((place) => { to.push((place as { y: number }).y); });
  const box = () => p.now.all.find((a) => a.part.props.accessibilityLabel === 'Search')!;
  jest.spyOn(TextInput.State, 'currentlyFocusedInput').mockReturnValue({ measureLayout: (_to: unknown, done: (x: number, y: number, w: number, h: number) => void) => done(24, box().y - p.now.page.y, 342, box().height) } as never);
  try {
    await p.touch('top');
    await fireEvent(p.area(), 'layout', { nativeEvent: { layout: { x: 0, y: 0, width, height: p.now.page.height } } });
    await act(async () => { DeviceEventEmitter.emit('keyboardDidShow', { endCoordinates: { screenX: 0, screenY: height - keyboard, width, height: keyboard }, duration: 0, easing: 'keyboard' }); });
    if (to.length) await p.scroll(to[to.length - 1]);
    await p.settle(() => fireEvent.changeText(p.view.getByLabelText('Search'), find));
    const from = Math.min(p.y, p.now.long);
    await p.scroll(from + (p.now.long - from) * down);
    const there = p.inSight().filter((r) => speaks(idOf(r)) && inSightNow(p, idOf(r), text).row);
    if (!there.length) return undefined;
    const id = idOf(there[0]);
    const before = p.at(id); const was = p.y; const parts = p.now.parts;
    to.length = 0;
    await p.touch('list');
    const from2 = (p.area().props as Row).maintainVisibleContentPosition?.minIndexForVisible as number;
    const held = parts.findIndex((part, i) => i >= from2 && (ends(part) > was || i === parts.length - 1));
    await fireEvent.press(p.view.getByTestId(id));
    p.relay();
    // The page hears its new size while it still thinks it stands where it stood; the phone has held the list when the scroll it asks for comes.
    await fireEvent(p.area(), 'contentSizeChange', width, p.now.page.height + p.now.long);
    const kept = was + p.now.parts[held].y - parts[held].y;
    await p.scroll(to.length ? to[to.length - 1] : kept);
    const now = inSightNow(p, id, text);
    return { moved: Math.round(p.at(id) - before), ...now, say: `"${find}" page ${Math.round(was)}, held ${Math.round(kept)}, sent to ${to.map(Math.round).join() || '-'}: moved ${Math.round(p.at(id) - before)}, row ${now.row}, note ${now.note}` };
  } finally {
    await act(async () => { DeviceEventEmitter.emit('keyboardDidHide', {}); });
    jest.restoreAllMocks();
    await p.view.unmount();
  }
}
const KEYED = [[375, 667, 20, 0, 260], [390, 844, 47, 34, 336]].flatMap((phone) => [1, 1.3].map((text) => [phone[0], phone[1], text, phone] as const));
const found = async (phone: readonly number[], text: number) => {
  const all = [];
  for (const find of ['Client12', 'Client30', 'Client2', 'Client']) for (const down of [0, 0.5, 1]) { const one = await pickFound(phone, text, find, down); if (one) all.push(one); }
  console.log(`LO2-3 ${phone[0]} x${text}: ${all.map((one) => one.say).join(' | ')}`);
  expect(all.length).toBeGreaterThan(0);
  return all;
};

it.each(KEYED)('LO2-3 %i by %i, text times %d: iPhone, picked from what a search found with the keyboard up: the limits are in sight before the press', async (_w, _h, text, phone) => {
  expect((await found(phone, text)).filter((one) => !one.row && !one.note).map((one) => one.say)).toEqual([]);
});

it.each(KEYED)('LO2-10 %i by %i, text times %d: iPhone, picked from what a search found with the keyboard up: the row stays under the finger', async (_w, _h, text, phone) => {
  expect((await found(phone, text)).filter((one) => Math.abs(one.moved) > 1).map((one) => one.say)).toEqual([]);
});
