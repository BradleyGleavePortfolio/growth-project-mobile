/**
 * ROMAN-LOGS-M: the box in Roman's chat, tapped as a person taps it. The real chat room, its reader, the saves and the phone's
 * queue stand over a stand-in server that keeps one entry for a key, as POST /log/food does; its boxes were made by the real
 * server's code (boxes.json). No model is called.
 */
import React from 'react';
import { AccessibilityInfo, Alert, Keyboard } from 'react-native';
import { act, fireEvent, render, waitFor } from '@testing-library/react-native';
import made from './boxes.json';
import type { RomanLogBox } from '../../../../api/romanLogBox';

type Name = keyof typeof made;
const boxes = made as unknown as Record<Name, { message: string; say: string; box: RomanLogBox }>;
type Body = { client_uuid: string; food_item_id: string; quantity_multiplier: number; meal_type: string; date: string; original_quantity: number; original_unit: string };
const mockNet = { isOnline: true, isInternetReachable: true as boolean | null };
/** The stand-in server. */
const mockServer = {
  isNew: true, name: 'eggs' as Name, asked: false, dismissed: false, removed: [] as number[], more: {} as object,
  rows: new Map<string, Body & { id: string }>(), saves: [] as Body[], deletes: [] as string[], posts: [] as [string, unknown][], reads: 0,
  /** What the next saves meet: a cut line before or after the server stored it, or a refusal. */
  cut: [] as ('before' | 'after' | 'refused')[],
  moved: false,
  view() {
    const { box } = boxes[this.name];
    if (this.moved) return { ...box, lines: box.lines.map((l) => ({ ...l, key: `${l.key}:moved` })), state: 'expired' };
    const lines = box.lines.map((l, n) => ({ ...l, entry_id: this.rows.get(l.key)?.id ?? null, removed: this.removed.includes(n) }));
    const saved = lines.filter((l) => l.entry_id).length;
    const open = lines.some((l) => !l.entry_id && !l.removed && l.status !== 'not_found');
    return { ...box, lines, state: saved ? (open ? 'part' : 'done') : this.dismissed ? 'dismissed' : 'waiting' };
  },
  said() { return boxes[this.name].message; },
  message() { return { id: 'm-box', role: 'roman', content: boxes[this.name].say, interrupted: false, createdAt: '2027-01-02T16:10:00.000Z', ...this.more }; },
};
const mockLost = () => Object.assign(new Error('Network Error'), { isAxiosError: true });
jest.mock('../../../../services/api', () => ({
  __esModule: true,
  default: {
    get: jest.fn(async (path: string, config?: { headers?: Record<string, string> }) => {
      if (!/^\/roman\/sessions\/sess-1\/messages$/.test(path)) throw Object.assign(new Error('404'), { response: { status: 404 } });
      mockServer.reads += 1;
      if (!mockServer.asked) return { data: { messages: [], nextCursor: null } };
      const asks = mockServer.isNew && config?.headers?.['x-roman-copilot'] === '5';
      const mine = { id: 'm-user', role: 'user', content: mockServer.said(), interrupted: false, createdAt: '2027-01-02T16:09:00.000Z' };
      return { data: { messages: [{ ...mockServer.message(), ...(asks ? { copilot: { box: mockServer.view() } } : {}) }, mine], nextCursor: null } };
    }),
    post: jest.fn(async (path: string, body: unknown) => {
      if (path === '/roman/sessions') return { data: { id: 'sess-1', surface: 'client', messageCount: 0, startedAt: '2027-01-02T16:00:00.000Z', lastActivityAt: '2027-01-02T16:00:00.000Z' } };
      mockServer.posts.push([path, body]);
      if (path.endsWith('/dismiss')) {
        const lines = (body as { lines?: number[] }).lines;
        if (lines) mockServer.removed.push(...lines);
        else mockServer.dismissed = true;
      }
      return { data: {} };
    }),
  },
  logApi: {
    logFood: jest.fn(async (body: Body) => {
      mockServer.saves.push(body);
      const cut = mockServer.cut.shift();
      if (cut === 'before') throw mockLost();
      if (cut === 'refused') throw Object.assign(new Error('400'), { response: { status: 400 } });
      const row = mockServer.rows.get(body.client_uuid) ?? { ...body, id: `entry-${body.client_uuid}` };
      mockServer.rows.set(body.client_uuid, row);
      if (cut === 'after') throw mockLost();
      return { data: { id: row.id } };
    }),
    deleteEntry: jest.fn(async (id: string) => {
      if (!mockNet.isOnline) throw mockLost();
      mockServer.deletes.push(id);
      for (const [key, row] of mockServer.rows) if (row.id === id) mockServer.rows.delete(key);
      return { data: {} };
    }),
    getDaily: jest.fn(async () => ({ data: { entries: [] } })),
  },
  foodApi: {
    create: jest.fn(async () => ({ data: { id: 'typed-1' } })),
    search: jest.fn(async () => ({ data: { results: [
      { id: 'plum', name: 'Plum cake', calories: 300, protein_g: 4, carbs_g: 50, fat_g: 10, serving_description: '1 slice (80g)', serving_size_grams: 80, nutrient_basis: 'PER_100G', label_serving: true },
    ] } })),
  },
  waterApi: {}, weightApi: {}, builtMealApi: {},
}));
const mockDay = { carbsFatOptional: true, selectedDate: '2027-01-02', refreshShownDay: jest.fn(async () => undefined), loadDayData: jest.fn(async () => undefined), holdAnsweredFoods: jest.fn(), removeFoodLogLocally: jest.fn() };
jest.mock('../../../../store/clientStore', () => ({ useClientStore: Object.assign((pick: (s: typeof mockDay) => unknown) => pick(mockDay), { getState: () => mockDay }) }));
jest.mock('../../../../hooks/useNetworkStatus', () => ({ useNetworkStatus: () => ({ ...mockNet }), isEffectivelyOnline: (s: typeof mockNet) => s.isOnline }));
jest.mock('../../../../lib/userCache', () => ({ ...jest.requireActual('../../../../lib/userCache'), readUserCacheSync: () => ({ id: 'client-1' }) }));
jest.mock('../../../../services/secureStorage', () => ({ secureStorage: { getItem: jest.fn(async () => 'test-token') } }));
jest.mock('../../../../services/accountBinding', () => ({ ...jest.requireActual('../../../../services/accountBinding'), captureAccountBinding: async () => null }));
jest.mock('../../../../utils/logger', () => ({ logger: { warn: jest.fn(), info: jest.fn(), error: jest.fn(), debug: jest.fn() } }));
jest.mock('../../../../services/sentry', () => ({ captureError: jest.fn(), setSentryUser: jest.fn() }));
jest.mock('../../../../lib/analytics', () => ({ track: jest.fn() }));
jest.mock('../../../../hooks/useCurrentUser', () => ({ useCurrentUser: () => ({ id: 'client-1', firstName: 'Margaret' }) }));
jest.mock('../../../../hooks/useCoachlessClient', () => ({ useCoachlessClient: () => false }));
const mockNavigate = jest.fn();
const mockHeard: Record<string, () => void> = {};
const mockNavigation = { goBack: jest.fn(), navigate: mockNavigate, getParent: () => ({ navigate: mockNavigate }),
  addListener: (event: string, run: () => void) => { mockHeard[event] = run; return () => undefined; } };
jest.mock('@react-navigation/native', () => ({ NavigationContext: jest.requireActual('react').createContext(mockNavigation) }));
jest.mock('@expo/vector-icons', () => ({ Ionicons: () => null }));
jest.mock('../../../../components/roman/RomanAvatar', () => () => null);
jest.mock('../../../../components/ai/useOpenSupport', () => ({ useOpenSupport: () => jest.fn() }));
jest.mock('../../../../components/roman/RomanConsentGate', () => ({ __esModule: true, default: ({ children }: { children?: React.ReactNode }) => children ?? null }));
jest.mock('../../../../utils/date', () => ({ ...jest.requireActual('../../../../utils/date'), getTodayString: () => '2027-01-02' }));

const AsyncStorage = require('@react-native-async-storage/async-storage').default;
const RomanChatScreen = require('../../RomanChatScreen').default;
const queue = require('../../../../services/foodLogQueue');
const sync = require('../../../../services/foodLogSync');

const realFetch = global.fetch;
const sent: string[] = [];
beforeEach(async () => {
  Object.assign(mockServer, { isNew: true, name: 'eggs', asked: false, dismissed: false, removed: [], more: {}, rows: new Map(), saves: [], deletes: [], posts: [], reads: 0, cut: [], moved: false });
  mockNet.isOnline = true;
  sent.length = 0;
  await AsyncStorage.clear();
  jest.clearAllMocks();
  jest.spyOn(AccessibilityInfo, 'isReduceMotionEnabled').mockResolvedValue(true);
  jest.spyOn(AccessibilityInfo, 'announceForAccessibility').mockImplementation(() => undefined);
  jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
  global.fetch = (async (_url: string, init: RequestInit) => {
    mockServer.asked = true;
    sent.push((init.headers as Record<string, string>)['x-roman-copilot']);
    const { id: messageId, content: text, interrupted, safety_actions } = mockServer.message() as Record<string, unknown>;
    const copilot = mockServer.isNew && sent[sent.length - 1] === '5' ? { copilot: { box: mockServer.view() } } : {};
    return { ok: true, status: 200, headers: { get: () => null }, text: async () => `data: ${JSON.stringify({ type: 'done', text, messageId, interrupted, ...(safety_actions ? { safety_actions } : {}), ...copilot })}\n\n` };
  }) as unknown as typeof fetch;
});
afterAll(() => { global.fetch = realFetch; });

type Room = Awaited<ReturnType<typeof render>>;
const open = async (surface: 'client' | 'coach' = 'client'): Promise<Room> => {
  const r = await render(<RomanChatScreen surface={surface} />);
  await waitFor(() => expect(r.getByTestId('roman-composer-input')).toBeTruthy());
  return r;
};
const ask = async (r: Room) => {
  await fireEvent.changeText(r.getByTestId('roman-composer-input'), boxes[mockServer.name].message);
  await act(async () => { fireEvent.press(r.getByTestId('roman-composer-send')); });
  await waitFor(() => expect(r.queryByTestId('roman-typing')).toBeNull());
};
const askFor = async (name: Name, more: object = {}) => {
  Object.assign(mockServer, { name, more });
  const r = await open();
  await ask(r);
  return r;
};
const tap = async (r: Room, id: string) => { await act(async () => { fireEvent.press(r.getByTestId(`roman-log-box${id}`)); }); };
const line = (r: Room, n: number): string => r.getByTestId(`roman-log-box-line-${n}`).props.accessibilityLabel;

describe('a breakfast in one sentence', () => {
  it('stands in place of the sentence, with each food, its number, what it asks and where the numbers come from; nothing is saved', async () => {
    const r = await askFor('eggs');
    expect(sent).toEqual(['5']);
    expect(r.queryByText(boxes.eggs.say)).toBeNull();
    expect([0, 1, 2].map((n) => line(r, n))).toEqual([
      'Eggs, 2 large, 143 kcal, Egg, whole, raw',
      'Toast, Is 1 slice right?, 78 kcal, Bread, white, toasted',
      'Butter, Is 1 tablespoon right?, 100 kcal, Butter, salted',
    ]);
    for (const words of ['Roman suggests', 'Breakfast', '321 calories (kcal), 15\u00A0g\u00A0protein', 'From USDA, the US government’s food list.',
      'Confirm means yes to the amounts in gold.', 'Tap a food to change it. Nothing is logged until you confirm.', 'Confirm', 'Not now', 'Change meal']) expect(r.getByText(words)).toBeTruthy();
    expect(mockServer.saves).toEqual([]);
    expect(AccessibilityInfo.announceForAccessibility).toHaveBeenCalledWith(expect.stringContaining('Breakfast. Eggs, 2 large, 143 calories. Toast, 1 slice'));
  });

  it('Confirm logs the three foods, each under its own key, and the box says so; two quick taps log once', async () => {
    const r = await askFor('eggs');
    await act(async () => {
      fireEvent.press(r.getByTestId('roman-log-box-confirm'));
      fireEvent.press(r.getByTestId('roman-log-box-confirm'));
    });
    await waitFor(() => expect(r.getByText('Breakfast, 3 foods')).toBeTruthy());
    expect(mockServer.saves.map((s) => [s.client_uuid, s.meal_type, s.date, s.original_quantity, s.original_unit])).toEqual([
      ['m-box:0', 'breakfast', '2027-01-02', 2, 'serving'], ['m-box:1', 'breakfast', '2027-01-02', 27, 'g'], ['m-box:2', 'breakfast', '2027-01-02', 1, 'serving'],
    ]);
    for (const words of ['Done', 'Logged to Breakfast. 321 calories (kcal), 15\u00A0g\u00A0protein', 'Undo', 'See it in Food']) expect(r.getByText(words)).toBeTruthy();
    expect(AccessibilityInfo.announceForAccessibility).toHaveBeenLastCalledWith('Logged to Breakfast. 321 calories (kcal), 15\u00A0g\u00A0protein');
    expect(mockDay.refreshShownDay).toHaveBeenCalledWith('client-1', '2027-01-02', true);
    await tap(r, '-food');
    expect(mockDay.loadDayData).toHaveBeenCalledWith('client-1', '2027-01-02');
    expect(mockNavigate).toHaveBeenCalledWith('Log', { screen: 'FoodDay', pop: true });
  });

  it('a lost answer: the box says what is in and what is not, and Confirm again makes no second entry', async () => {
    const r = await askFor('eggs');
    mockServer.cut = [undefined as never, 'after', 'before'];
    await tap(r, '-confirm');
    await waitFor(() => expect(r.getByText('Not logged yet. Check the connection, then tap Confirm again. Nothing is logged twice.')).toBeTruthy());
    expect(line(r, 0)).toContain('Logged');
    expect(r.getByText('Confirm 2 foods')).toBeTruthy();
    await tap(r, '-confirm');
    await waitFor(() => expect(r.getByText('Breakfast, 3 foods')).toBeTruthy());
    expect(mockServer.saves.map((s) => s.client_uuid)).toEqual(['m-box:0', 'm-box:1', 'm-box:2', 'm-box:1', 'm-box:2']);
    expect(mockServer.rows.size).toBe(3);
  });

  it('Undo takes all of it out again, and the box waits as it was', async () => {
    const r = await askFor('eggs');
    await tap(r, '-confirm');
    await waitFor(() => expect(r.getByText('Undo')).toBeTruthy());
    await tap(r, '-undo');
    await waitFor(() => expect(r.getByText('Confirm')).toBeTruthy());
    expect(mockServer.deletes).toEqual(['entry-m-box:0', 'entry-m-box:1', 'entry-m-box:2']);
    expect(mockServer.rows.size).toBe(0);
    await tap(r, '-confirm');
    await waitFor(() => expect(r.getByText('Breakfast, 3 foods')).toBeTruthy());
    expect(mockServer.rows.size).toBe(3);
  });

  it('back from Food, where a food was taken out, the box says the truth', async () => {
    const r = await askFor('eggs');
    await tap(r, '-confirm');
    await waitFor(() => expect(r.getByText('Breakfast, 3 foods')).toBeTruthy());
    mockServer.rows.clear();
    await new Promise((done) => { setTimeout(done, 5); });
    await act(async () => { mockHeard.focus(); });
    await waitFor(() => expect(r.getByText('Confirm')).toBeTruthy());
  });
});

describe('changed before Confirm', () => {
  it('2 teaspoons of butter is what is saved; the gold question of a food that was looked at is gone; nothing is logged by it', async () => {
    const r = await askFor('eggs');
    await tap(r, '-line-2');
    expect(r.getByText('Tap the number to type.')).toBeTruthy();
    expect(r.getByText('That is about 14 grams. If you weighed it, use grams.')).toBeTruthy();
    expect(r.getByText('Numbers from USDA, the US government’s food list.')).toBeTruthy();
    await act(async () => { fireEvent.press(r.getByLabelText('Portion unit teaspoons')); });
    await act(async () => { fireEvent.changeText(r.getByLabelText('Food quantity'), '2'); });
    expect(r.getByTestId('portion-summary').props.children).toContain('67\u00A0calories (kcal), 0\u00A0g protein');
    await act(async () => { fireEvent.press(r.getByText('Back to breakfast')); });
    expect(line(r, 2)).toBe('Butter, 2 teaspoons, 67 kcal, Butter, salted');
    expect(r.getByText('288 calories (kcal), 15\u00A0g\u00A0protein')).toBeTruthy();
    expect(r.getByText('Confirm means yes to the amounts in gold.')).toBeTruthy(); // the toast still asks
    expect(mockServer.saves).toEqual([]);
    await tap(r, '-confirm');
    await waitFor(() => expect(mockServer.saves).toHaveLength(3));
    expect(mockServer.saves[2]).toMatchObject({ original_quantity: 2, original_unit: 'tsp', quantity_multiplier: expect.closeTo(0.094, 3) });
  });

  it('minus and plus go one step; closing the page keeps the amount too, and an amount only looked at keeps its words', async () => {
    const r = await askFor('eggs');
    await tap(r, '-line-0');
    await act(async () => { fireEvent.press(r.getByTestId('portion-add')); });
    await act(async () => { fireEvent.press(r.getByTestId('portion-add')); });
    await act(async () => { fireEvent.press(r.getByTestId('food-search-dim', { includeHiddenElements: true })); });
    expect(line(r, 0)).toContain('Eggs, 3 large, 215 kcal');
    await tap(r, '-line-1');
    await act(async () => { fireEvent.press(r.getByText('Back to breakfast')); });
    expect(line(r, 1)).toBe('Toast, 1 slice, 78 kcal, Bread, white, toasted');
    expect(mockServer.saves).toEqual([]);
  });

  it('Remove takes one food out and the server is told; the last one out puts the box away', async () => {
    const r = await askFor('eggs');
    await tap(r, '-line-2');
    await act(async () => { fireEvent.press(r.getByTestId('quantity-remove')); });
    expect(r.queryByTestId('roman-log-box-line-2')).toBeNull();
    await waitFor(() => expect(mockServer.posts).toEqual([['/client/copilot/boxes/m-box/dismiss', { lines: [2] }]]));
    await tap(r, '-confirm');
    await waitFor(() => expect(r.getByText('Breakfast, 2 foods')).toBeTruthy());
    expect(mockServer.saves.map((s) => s.client_uuid)).toEqual(['m-box:0', 'm-box:1']);
  });

  it('Change meal: the box and the saves go to the meal chosen', async () => {
    const r = await askFor('eggs');
    await tap(r, '-change-meal');
    await act(async () => { fireEvent.press(r.getByLabelText('Lunch')); });
    expect(r.getByText('Lunch')).toBeTruthy();
    await tap(r, '-confirm');
    await waitFor(() => expect(r.getByText('Lunch, 3 foods')).toBeTruthy());
    expect(new Set(mockServer.saves.map((s) => s.meal_type))).toEqual(new Set(['lunch']));
  });

  it('Not now logs nothing and says so; "Log it after all" brings the box back with its changes, and logs nothing by itself', async () => {
    const r = await askFor('eggs');
    await tap(r, '-change-meal');
    await act(async () => { fireEvent.press(r.getByLabelText('Lunch')); });
    await tap(r, '-not-now');
    for (const words of ['Not logged', 'Lunch, 3 foods', 'Eggs, toast and butter are still here.']) expect(r.getByText(words)).toBeTruthy();
    await waitFor(() => expect(mockServer.posts).toEqual([['/client/copilot/boxes/m-box/dismiss', {}]]));
    await tap(r, '-after-all');
    expect(r.getByText('Confirm')).toBeTruthy();
    expect(r.getByText('Lunch')).toBeTruthy();
    expect(mockServer.saves).toEqual([]);
  });
});

describe('when something is not clear', () => {
  it('a food not in the list has no number and does not hold up the others; after Confirm it is added and logged from the search', async () => {
    const r = await askFor('cake');
    expect(line(r, 1)).toBe('Grandma’s plum cake, Not in the food list, so it has no number.');
    for (const words of ['143 calories (kcal), 13\u00A0g\u00A0protein, without Grandma’s plum cake', 'Add it: pick a food like it, or type its calories. Now, or after you confirm.']) expect(r.getByText(words)).toBeTruthy();
    await act(async () => { fireEvent.press(r.getByText('Confirm 1 food')); });
    await waitFor(() => expect(r.getByText('Breakfast, 1 food')).toBeTruthy());
    expect(line(r, 1)).toContain('Not logged yet.');
    jest.useFakeTimers();
    try {
      await tap(r, '-line-1');
      expect(r.getByLabelText('Search foods').props.value).toBe("Grandma's plum cake");
      await act(async () => { await jest.advanceTimersByTimeAsync(700); });
    } finally { jest.useRealTimers(); }
    await act(async () => { fireEvent.press(r.getByLabelText(/^Plum cake/)); });
    expect(mockServer.saves).toHaveLength(1);
    await act(async () => { fireEvent.press(r.getByText('Log food')); });
    await waitFor(() => expect(r.getByText('Breakfast, 2 foods')).toBeTruthy());
    expect(mockServer.saves[1]).toMatchObject({ client_uuid: 'm-box:1', food_item_id: 'plum', quantity_multiplier: 0.8 });
    expect(r.getByText('Logged to Breakfast. 383 calories (kcal), 16\u00A0g\u00A0protein')).toBeTruthy();
  });

  it('added before Confirm, typed with its calories, it joins the box and is logged with it', async () => {
    const r = await askFor('cake');
    await tap(r, '-line-1');
    await act(async () => { fireEvent.press(r.getAllByText('Enter manually')[0]); });
    expect(r.getByLabelText('Food name').props.value).toBe("Grandma's plum cake");
    await act(async () => { fireEvent.changeText(r.getByLabelText('Calories'), '310'); });
    await act(async () => { fireEvent.changeText(r.getByLabelText('Protein (g)'), '4'); });
    await act(async () => { fireEvent.press(r.getByText('Use this food')); });
    await waitFor(() => expect(line(r, 1)).toContain('1 serving, 310 kcal'));
    expect(mockServer.saves).toEqual([]);
    await act(async () => { fireEvent.press(r.getByText('Confirm')); });
    await waitFor(() => expect(r.getByText('Breakfast, 2 foods')).toBeTruthy());
    expect(mockServer.saves[1]).toMatchObject({ client_uuid: 'm-box:1', food_item_id: 'typed-1', quantity_multiplier: 1 });
  });

  it('a bowl has no weight: Roman asks first, a tap only picks, and then the box comes', async () => {
    const r = await askFor('mixed');
    for (const words of ['Roman asks', 'How much oatmeal?', 'A bowl can be small or large. Oats, cooked with water, with salt. From USDA, the US government’s food list.', 'Pick one, then confirm.']) expect(r.getByText(words)).toBeTruthy();
    expect(r.queryByTestId('roman-log-box-confirm')).toBeNull();
    await tap(r, '-measure-1');
    expect(mockServer.saves).toEqual([]);
    expect(line(r, 1)).toContain('Oatmeal, 1½ cups, 249 kcal');
    await tap(r, '-confirm');
    await waitFor(() => expect(mockServer.saves[1]).toMatchObject({ original_quantity: 1.5, original_unit: 'cup' }));
  });

  it('eggs logged, and the bowl still a question: "Not now" leaves only the bowl out', async () => {
    Object.assign(mockServer, { name: 'mixed', asked: true });
    mockServer.rows.set('m-box:0', { id: 'entry-1' } as Body & { id: string });
    const r = await open();
    await waitFor(() => expect(r.getByText('How much oatmeal?')).toBeTruthy());
    await tap(r, '-not-now');
    expect(r.getByText('Breakfast, 1 food')).toBeTruthy();
    await waitFor(() => expect(mockServer.posts).toEqual([['/client/copilot/boxes/m-box/dismiss', { lines: [1] }]]));
  });

  it('another amount: the page opens on it, closing it answers nothing, and a number does', async () => {
    const r = await askFor('mixed');
    await tap(r, '-other');
    await act(async () => { fireEvent.press(r.getByTestId('food-search-dim', { includeHiddenElements: true })); });
    expect(r.getByText('How much oatmeal?')).toBeTruthy();
    await tap(r, '-other');
    await act(async () => { fireEvent.changeText(r.getByLabelText('Food quantity'), '0.5'); });
    await act(async () => { fireEvent.press(r.getByText('Back to breakfast')); });
    expect(line(r, 1)).toContain('Oatmeal, ½ cup, 83 kcal');
  });

  it('several foods fit: a tap only picks one', async () => {
    const r = await askFor('whey');
    expect(r.getByText('Which one?')).toBeTruthy();
    await tap(r, '-option-1');
    expect(mockServer.saves).toEqual([]);
    expect(line(r, 0)).toContain('2 scoops, 206 kcal, Whey protein powder isolate');
  });

  it('foods from two lists each say their own', async () => {
    const r = await askFor('bigmac');
    expect(line(r, 0)).toContain('The restaurant’s numbers');
    expect(line(r, 1)).toContain('USDA');
    expect(r.queryByText('From USDA, the US government’s food list.')).toBeNull();
  });
});

describe('no signal', () => {
  it('Confirm keeps the foods on this phone and says so; Undo takes them out of its queue, so they are never sent', async () => {
    const r = await askFor('eggs');
    mockNet.isOnline = false;
    await r.rerender(<RomanChatScreen surface="client" />);
    await tap(r, '-change-meal');
    await tap(r, '-change-meal');
    await tap(r, '-confirm');
    await waitFor(() => expect(r.getByText('Saved offline')).toBeTruthy());
    expect(r.getByText('It will sync when you reconnect.')).toBeTruthy();
    expect(mockServer.saves).toEqual([]);
    expect((await queue.readQueue()).map((q: { id: string }) => q.id)).toEqual(['m-box:0', 'm-box:1', 'm-box:2']);
    await tap(r, '-undo');
    await waitFor(() => expect(r.getByText('Confirm')).toBeTruthy());
    expect(await queue.readQueue()).toEqual([]);
  });

  it('the signal is back: the foods go out once, the box says Done, and Undo finds their entries', async () => {
    const r = await askFor('eggs');
    mockNet.isOnline = false;
    await tap(r, '-change-meal');
    await tap(r, '-confirm');
    await waitFor(() => expect(r.getByText('Saved offline')).toBeTruthy());
    expect([0, 1, 2].map((n) => line(r, n).split(', ')[1])).toEqual(['2 large', '1 slice', '1 tablespoon']); // the box keeps its words
    mockNet.isOnline = true;
    // The day is read again once the foods are out, and settles them before the box looks.
    mockDay.refreshShownDay.mockImplementationOnce(async () => { await queue.settleSent('2027-01-02', () => false); });
    await act(async () => { await sync.syncFoodLogQueue(); });
    await waitFor(() => expect(r.getByText('Done')).toBeTruthy());
    expect(mockServer.saves.map((s) => s.client_uuid)).toEqual(['m-box:0', 'm-box:1', 'm-box:2']);
    await tap(r, '-undo');
    await waitFor(() => expect(mockServer.deletes).toHaveLength(3));
    expect(mockServer.rows.size).toBe(0);
  });
});

describe('the chat around it', () => {
  it('with the server of today the chat is what it was: the words, no box', async () => {
    mockServer.isNew = false;
    const r = await askFor('eggs');
    expect(r.getByText(boxes.eggs.say)).toBeTruthy();
    expect(r.queryByTestId('roman-log-box')).toBeNull();
    const { reads } = mockServer;
    await act(async () => { mockHeard.focus?.(); });
    expect(mockServer.reads).toBe(reads); // no more asked of the server than before
  });

  it("the coach's room asks for no box", async () => {
    const r = await open('coach');
    await ask(r);
    expect(sent).toEqual([undefined]);
    expect(r.queryByTestId('roman-log-box')).toBeNull();
  });

  it('a chat opened again shows what the server has now: one food in, two still to confirm', async () => {
    mockServer.asked = true;
    mockServer.rows.set('m-box:0', { id: 'entry-1' } as Body & { id: string });
    const r = await open();
    await waitFor(() => expect(r.getByText('Confirm 2 foods')).toBeTruthy());
    expect(line(r, 0)).toContain('Logged');
    expect(r.queryByText('Change meal')).toBeNull();
    await tap(r, '-confirm');
    await waitFor(() => expect(r.getByText('Breakfast, 3 foods')).toBeTruthy());
    expect(mockServer.saves.map((s) => s.client_uuid)).toEqual(['m-box:1', 'm-box:2']);
  });

  it('Roman answers a worry about safety with the fixed help text: no box beside it, whatever else comes', async () => {
    const r = await askFor('eggs', { safety_actions: ['call_911'] });
    expect(r.getByText(boxes.eggs.say)).toBeTruthy();
    expect(r.queryByTestId('roman-log-box')).toBeNull();
  });

  it('a box that a correction replaced points to the new one and cannot be confirmed', async () => {
    mockServer.asked = true;
    mockServer.moved = true;
    const r = await open();
    await waitFor(() => expect(r.getByText('See the new box below.')).toBeTruthy());
    expect(r.getByText('Breakfast, 3 foods')).toBeTruthy();
    expect(r.queryByText('Confirm')).toBeNull();
  });

  it('a sentence of Roman stands above the box where the server says so', async () => {
    const r = await askFor('eggs', { content: 'Good start.' });
    expect(r.queryByText('Good start.')).toBeNull();
    const words = boxes.eggs.box;
    words.replaces_text = false;
    try {
      const again = await open();
      await waitFor(() => expect(again.getByText('Good start.')).toBeTruthy());
      expect(again.getByTestId('roman-log-box')).toBeTruthy();
    } finally { words.replaces_text = true; }
  });

  it('the keyboard goes when the box comes, so that its buttons are in sight', async () => {
    jest.spyOn(Keyboard, 'isVisible').mockReturnValue(true);
    const dismiss = jest.spyOn(Keyboard, 'dismiss').mockImplementation(() => undefined);
    await askFor('eggs');
    expect(dismiss).toHaveBeenCalledTimes(1);
  });

  it('"More below" stands while the buttons are out of sight, and goes to them', async () => {
    const r = await askFor('eggs');
    const list = r.getByTestId('roman-message-list');
    const at = async (y: number) => act(async () => {
      fireEvent.scroll(list, { nativeEvent: { contentOffset: { x: 0, y }, contentSize: { width: 360, height: 900 }, layoutMeasurement: { width: 360, height: 400 } } });
    });
    await at(100);
    expect(r.getByTestId('roman-more-below')).toBeTruthy();
    await at(500);
    expect(r.queryByTestId('roman-more-below')).toBeNull();
  });
});
