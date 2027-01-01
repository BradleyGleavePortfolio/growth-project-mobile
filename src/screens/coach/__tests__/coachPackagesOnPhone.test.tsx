/**
 * COACH-PACKAGES-C-M round 1: the coach's packages laid out by the phone's own engine (testSupport/phoneScreen.ts).
 * - The price keeps its forest line and its rule over the keyboard while it is typed, on seven phones.
 * - No row of the editor and no card of the list moves when Stripe answers that a package can be shared.
 * - Share and QR code stand beside each other, whole, wherever both fit; the page with the code keeps Share in sight.
 * - No word of a package's name, of the clients page's green or of the preview's bar is cut at large text.
 * - The note that the price is locked is in sight when a sold package opens, and no year stands alone under a client.
 */
import React from 'react';
import { AccessibilityInfo, DeviceEventEmitter, Dimensions, Platform, ScrollView, StyleSheet, TextInput } from 'react-native';
import { act, fireEvent, render, type RenderResult } from '@testing-library/react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import type { CoachPackage } from '../../../api/packagesApi';
import { onPhone, type Part, type Placed } from '../../../testSupport/phoneScreen';

jest.mock('@expo/vector-icons', () => ({ Ionicons: ({ size }: { size: number }) => jest.requireActual('react').createElement(jest.requireActual('react-native').View, { style: { width: size, height: size } }) }));
jest.mock('../../../components/StatusBarBand', () => ({ ForestStatusBar: () => null }));
jest.mock('../../../lib/analytics', () => ({ track: jest.fn() }));
jest.mock('../../../utils/haptics', () => ({ mediumTap: jest.fn(), successTap: jest.fn(), warningTap: jest.fn() }));
jest.mock('../../../hooks/useCurrentUser', () => ({ useCurrentUser: () => ({ id: 'c1', name: 'Casey Lee', email: 'casey@example.test' }) }));
jest.mock('../../../services/authActions', () => ({ signOut: jest.fn() }));
const mockList = jest.fn();
const mockClients = jest.fn();
jest.mock('../../../api/packagesApi', () => ({ ...jest.requireActual('../../../api/packagesApi'), coachPackagesApi: { list: () => mockList(), subscribers: () => mockClients() } }));
const mockConnect = jest.fn();
jest.mock('../../../api/coachSetupApi', () => ({ coachSetupApi: { connectStatus: () => mockConnect() } }));

import CoachPackagesListScreen from '../payments/CoachPackagesListScreen';
import CoachPackageEditScreen from '../payments/CoachPackageEditScreen';
import CoachPackageSubscribersScreen from '../payments/CoachPackageSubscribersScreen';
import PackageCodePage from '../payments/PackageCodePage';

jest.setTimeout(300000);
const [realOS, realWindow] = [Platform.OS, Dimensions.get('window')];
const nav = { goBack: jest.fn(), navigate: jest.fn(), dispatch: jest.fn(), addListener: jest.fn(() => jest.fn()) };
const pkg = (over: Partial<CoachPackage> = {}): CoachPackage => ({
  id: 'p1', coachUserId: 'c1', title: '12-week transformation', description: 'Three days a week.', priceCents: 18000, currency: 'usd',
  billingInterval: 'monthly', intervalCount: 1, trialDays: null, features: [], status: 'active', shareToken: 'tok_1', subscriberCount: 3,
  monthlyRevenueCents: 54000, statsAvailable: true, pricingLocked: false, createdAt: '2026-10-01T00:00:00Z', updatedAt: '2026-10-01T00:00:00Z',
  archivedAt: null, publishedAt: '2026-10-01T00:00:00Z', ...over,
});

type Size = { width: number; height: number; fontScale: number };
const styleOf = (p: Part) => (StyleSheet.flatten(p.props.style as object) ?? {}) as Record<string, number | string | undefined>;
const said = (p: Part | string): string => (typeof p === 'string' ? p : (p.children ?? []).map(said).join(''));
const ends = (p: Placed) => p.y + p.height;
/** What the engine leaves to a test: a text box is as tall as its words, a line of 1.211 em, and capitals are as wide as capitals. */
const drawn = (p: Part, text: number, capitals = false): Part => {
  const s = styleOf(p);
  const upper = capitals || s.textTransform === 'uppercase';
  const box = p.type === 'TextInput' ? { minHeight: Math.max(Number(s.minHeight), Number(s.fontSize) * 1.211 * text + 2 * Number(s.paddingVertical ?? s.padding)) } : null;
  return { ...p, props: { ...p.props, style: [s, box] }, children: p.children && p.children.map((c) => (typeof c !== 'string' ? drawn(c, text, upper) : upper ? c.toUpperCase() : c)) };
};
const layOut = (part: Part, size: Size) => onPhone([drawn(part, size.fontScale)], size);
const find = (p: Part, is: (p: Part) => boolean): Part | undefined => (is(p) ? p : (p.children ?? []).reduce<Part | undefined>((at, c) => at ?? (typeof c === 'string' ? undefined : find(c, is)), undefined));
/** The words of this text that are wider than the room it has, each laid out alone; not one that is wider than `line`. */
const cutWords = (text: Placed, size: Size, line = Infinity) => said(text.part).split(' ').filter((word) => {
  const alone = onPhone([{ type: 'View', props: { style: { flexDirection: 'row' } }, children: [{ ...text.part, props: { ...text.part.props, style: { ...styleOf(text.part), flex: undefined } }, children: [word] }] }], { ...size, width: 5000 });
  return alone[2].width > text.width + 0.5 && alone[2].width <= line;
});

async function show(page: React.ReactElement, { width, height, fontScale }: Size, clock = 47): Promise<RenderResult> {
  Dimensions.set({ window: { width, height, scale: 3, fontScale } });
  const view = await render(<SafeAreaProvider initialMetrics={{ frame: { x: 0, y: 0, width, height }, insets: { top: clock, bottom: 0, left: 0, right: 0 } }}>{page}</SafeAreaProvider>);
  await act(async () => undefined);
  return view;
}
const editor = (over: Partial<CoachPackage> | null) => <CoachPackageEditScreen navigation={nav as never}
  route={{ key: 'k', name: 'CoachPackageEdit', params: over ? { packageId: 'p1', initialPackage: pkg(over) } : { packageId: null } } as never} />;
const tree = (view: RenderResult) => view.toJSON() as unknown as Part;

const emit = (name: string, e: object = {}) => act(async () => { DeviceEventEmitter.emit(name, e); });
beforeEach(() => {
  mockConnect.mockReset().mockResolvedValue({ state: 'active' });
  jest.spyOn(AccessibilityInfo, 'isReduceMotionEnabled').mockResolvedValue(false);
});
afterEach(async () => {
  await emit('keyboardDidHide');
  jest.restoreAllMocks();
  Object.defineProperty(Platform, 'OS', { configurable: true, get: () => realOS });
  Dimensions.set({ window: realWindow });
});

// The phone, its clock and the number pad of it; Android's as tall as Gboard's.
type Phone = [name: string, os: 'ios' | 'android', width: number, height: number, clock: number, keys: number];
const PHONES: Phone[] = [
  ['iPhone SE', 'ios', 375, 667, 20, 216], ['iPhone 14', 'ios', 390, 844, 47, 291], ['iPhone 15 and 16', 'ios', 393, 852, 59, 291], ['iPhone 16 Pro Max', 'ios', 440, 956, 62, 300],
  ['Android', 'android', 360, 640, 24, 250], ['Android', 'android', 360, 800, 24, 280], ['Android', 'android', 412, 915, 32, 290],
];

/** The editor with this much typed in the price; `up` taps a field and brings the keyboard as this phone does. */
async function typing([, os, width, height, clock, keys]: Phone, fontScale: number, typed: string) {
  Object.defineProperty(Platform, 'OS', { configurable: true, get: () => os });
  const size = { width, height, fontScale };
  const view = await show(editor(null), size, clock);
  await fireEvent.changeText(view.getByPlaceholderText('199.00'), typed);
  const all = layOut(tree(view), size);
  const at = (is: (p: Part) => boolean) => all.find((a) => is(a.part))!;
  const box = (hint: string) => at((p) => p.type === 'TextInput' && p.props.placeholder === hint);
  const rule = at((p) => p.props.testID === 'package-price-helper');
  const place = { y: 0 };
  jest.spyOn(ScrollView.prototype, 'scrollTo').mockImplementation((to) => { place.y = (to as { y: number }).y; });
  const page = view.getByPlaceholderText('199.00');
  const room = height - keys;
  let first = true;
  const up = async (hint: string) => {
    const it = box(hint);
    jest.spyOn(TextInput.State, 'currentlyFocusedInput').mockReturnValue({ measureLayout: (_to: unknown, done: (x: number, y: number, w: number, h: number) => void) => done(it.x, it.y, it.width, it.height) } as never);
    const android = async () => { // Android itself brings the end of the box up, and nothing more
      if (os !== 'android' || ends(it) - place.y <= room) return;
      place.y = ends(it) - room;
      await fireEvent(page, 'scroll', { nativeEvent: { contentOffset: { x: 0, y: place.y } } });
    };
    if (!first) await android();
    await fireEvent(view.getByPlaceholderText(hint), 'focus', { nativeEvent: {} });
    if (!first) return; // no second word from the phone for a keyboard that is up
    first = false;
    const e = { endCoordinates: { screenX: 0, screenY: room, width, height: keys }, duration: 0, easing: 'keyboard' };
    if (os === 'android') await emit('keyboardDidShow', e);
    await android();
    await fireEvent(page, 'layout', { persist: () => undefined, nativeEvent: { layout: { x: 0, y: 0, width, height: room } } });
    if (os === 'ios') await emit('keyboardDidShow', e);
  };
  return { view, rule, price: box('199.00'), place, room, clock, up };
}
/** What of the price block is out of sight: its digits under the clock, or the end of its rule behind the keyboard. */
function hidden({ price, rule, place, room, clock }: Awaited<ReturnType<typeof typing>>, fontScale: number): string[] {
  // Two lines of the rule at least: its longest sentence has a third one at large text on a narrow phone.
  const end = fontScale === 1 ? ends(rule) : Math.min(ends(rule), rule.y + 2 * 22 * fontScale);
  return [
    ...(price.y - place.y < clock ? [`the digits begin ${Math.round(clock - price.y + place.y)} under the clock's end`] : []),
    ...(end - place.y > room + 0.5 ? [`the rule ends ${Math.round(end - place.y - room)} behind the keyboard`] : []),
  ];
}

describe('the price while it is typed: digits, forest line and rule stand over the keyboard', () => {
  it.each(PHONES)('%s (%s) %i by %i, clock %i, keyboard %i: text at 100, 130 and 200 percent', async (...phone) => {
    const wrong: string[] = [];
    // One digit is red with the short rule already, a zero with the longest one.
    for (const fontScale of [1, 1.3, 2]) for (const typed of ['1', '0']) {
      const page = await typing(phone, fontScale, typed);
      if (phone[2] === 390 && fontScale === 1) expect(Math.round(page.price.y)).toBe(510); // as in the page's own web render
      await page.up('199.00');
      wrong.push(...hidden(page, fontScale).map((w) => `${fontScale * 100} percent, "${typed}": ${w}`));
      await page.view.unmount();
      await emit('keyboardDidHide');
    }
    expect(wrong).toEqual([]);
  });

  it.each(PHONES)('%s (%s) %i by %i, clock %i, keyboard %i: from the name straight to the price, the keyboard already up', async (...phone) => {
    const page = await typing(phone, 1, '0');
    await page.up('e.g. 12-week transformation');
    await page.up('199.00');
    expect(hidden(page, 1)).toEqual([]);
  });
});

describe('a sold package', () => {
  // The coach's tab bar is 60 high and stands on the phone's own edge.
  it.each([[390, 844, 47, 60 + 34], [375, 667, 20, 60]])('%i by %i: the whole note that its price is locked stands above the tab bar when the page opens, however long its description', async (width, height, clock, tabs) => {
    for (const description of ['Three days a week.', 'Three gym days a week, with a check-in every Sunday. '.repeat(12)]) {
      const size = { width, height, fontScale: 1 };
      const view = await show(editor({ pricingLocked: true, description }), size, clock);
      const all = layOut(tree(view), size);
      const words = all.find((a) => a.part.type === 'Text' && /^Pricing is locked/.test(said(a.part)))!;
      const note = all.filter((a) => styleOf(a.part).borderLeftWidth === 3 && find(a.part, (p) => p === words.part)).pop()!;
      expect(said(words.part)).toBe('Pricing is locked after subscribers join. Create a new package for new pricing.');
      expect(ends(words)).toBeLessThanOrEqual(ends(note));
      expect(ends(note)).toBeLessThanOrEqual(height - tabs);
      await view.unmount();
    }
  });
});

describe('the clients of a package', () => {
  /** A text as the phone breaks it, a string for each line. */
  const linesOf = (text: Placed, size: Size) => said(text.part).split(' ').reduce<string[]>((lines, word) => {
    const longer = [...lines.slice(-1), word].join(' ');
    const alone = onPhone([{ type: 'View', props: { style: { flexDirection: 'row' } }, children: [{ ...text.part, children: [longer] }] }], { ...size, width: 5000 })[2];
    return lines.length && alone.width <= text.width ? [...lines.slice(0, -1), longer] : [...lines, word];
  }, []);

  it.each([390, 375, 360])('%i wide: a date stands whole on its line, no year alone', async (width) => {
    const person = (id: string, startedAt: string, nextRenewalAt: string, cancelAtPeriodEnd = false) => ({ id, userId: id, name: `Client ${id}`, email: '', hadAccess: true, status: 'active', rawStatus: 'active', amountCents: 18000, currency: 'usd', entitlementActive: true, startedAt: `${startedAt}T12:00:00Z`, nextRenewalAt: `${nextRenewalAt}T12:00:00Z`, cancelAtPeriodEnd });
    mockClients.mockResolvedValue({ data: { subscribers: [person('a', '2026-10-01', '2026-11-01'), person('b', '2026-10-12', '2026-11-01'), person('c', '2026-11-28', '2026-12-28'), person('d', '2026-10-01', '2026-11-01', true)], totalActive: 4, monthlyRecurringRevenueCents: 72000, currency: 'usd', nextOffset: null } });
    const wrong: string[] = [];
    for (const fontScale of [1, 1.3]) {
      const size = { width, height: 844, fontScale };
      const view = await show(<CoachPackageSubscribersScreen navigation={nav as never} route={{ key: 'k', name: 'CoachPackageSubscribers', params: { packageId: 'p1', title: 'Run' } } as never} />, size);
      const lines = view.getAllByText(/Started/).map((n) => JSON.parse(JSON.stringify(n.toJSON())) as Part);
      expect(lines).toHaveLength(4);
      for (const line of lines) {
        const text = onPhone([{ type: 'View', props: { style: { width: width - 48 } }, children: [line] }], size)[2];
        const broken = linesOf(text, size).map((l) => l.replace(/\u00a0/g, ' '));
        expect(Math.round(text.height)).toBe(Math.round(broken.length * 22 * fontScale)); // broken here as in the engine
        for (const date of said(line).replace(/\u00a0/g, ' ').match(/[A-Z][a-z]{2} \d+, \d{4}/g)!) if (!broken.some((l) => l.includes(date))) wrong.push(`${fontScale * 100} percent: ${broken.join(' / ')}`);
      }
      await view.unmount();
    }
    expect(wrong).toEqual([]);
  });
});

describe('a package on sale while Stripe is asked', () => {
  const ROWS = ['Preview as client', 'Manage content', 'View subscribers', 'Unpublish package', 'Archive package'];
  it.each([[320, 1], [320, 2], [360, 1.3], [390, 1], [390, 1.3]])('%i wide, text at %f: no row moves when the answer arrives, and the still block says nothing', async (width, fontScale) => {
    let answer: (v: unknown) => void = () => undefined;
    mockConnect.mockImplementation(() => new Promise((ok) => { answer = ok; }));
    const size = { width, height: 844, fontScale };
    const view = await show(editor({}), size);
    const rows = () => { const all = layOut(tree(view), size); return ROWS.map((r) => Math.round(all.find((a) => a.part.props.accessibilityLabel === r)!.y)); };
    const before = rows();
    expect(view.queryByText('Share')).toBeNull();
    const still = () => view.queryAllByTestId('package-share-checking', { includeHiddenElements: true });
    const spoken = still().map((s) => s.props);
    expect(spoken).toHaveLength(2);
    await act(async () => { answer({ state: 'active' }); });
    expect(view.getByText('Share')).toBeTruthy();
    expect(rows()).toEqual(before);
    for (const s of spoken) expect(s).toMatchObject({ accessibilityElementsHidden: true, importantForAccessibility: 'no-hide-descendants' });
    expect(still()).toHaveLength(0);
  });

  // The sentence and its button are taller than the two buttons, so here the rows do move. They hear it themselves only
  // because they stand in the same box as what grows over them: a phone reports a new place inside the parent, no other.
  it.each([['not finished', { state: 'not_started' }, 'package-share-needs-get-paid'], ['not checked', null, 'package-share-check-failed']])('Get paid %s: the rows move, and inside the box that holds the sentence', async (_n, state, id) => {
    let done: () => void = () => undefined;
    mockConnect.mockImplementation(() => new Promise((ok, no) => { done = () => (state ? ok(state) : no(new Error('net'))); }));
    const size = { width: 390, height: 844, fontScale: 1 };
    const view = await show(editor({}), size);
    const place = () => layOut(tree(view), size).find((a) => a.part.props.accessibilityLabel === 'Unpublish package')!.y;
    const before = place();
    await act(async () => { done(); });
    expect(place()).toBeGreaterThan(before + 20);
    const box = find(tree(view), (p) => (p.children ?? []).some((c) => typeof c !== 'string' && c.props.testID === id))!;
    const rows = (box.children as Part[]).filter((c) => typeof c.props.onLayout === 'function' && find(c, (p) => p.props.accessibilityLabel === 'Unpublish package'));
    expect(rows).toHaveLength(1);
  });
});

describe('Share and QR code', () => {
  const NAME = '12-week transformation';
  const spokenAs = (all: Placed[], label: string) => all.find((a) => a.part.props.accessibilityLabel === label)!;
  const texts = (all: Placed[], word: string) => all.filter((a) => a.part.type === 'Text' && said(a.part) === word);

  // As drawn: at 360 and 130 percent both still fit beside each other. At 320 the card has 230 inside, and at 130 percent the two take 258.
  it.each([[440, 1, true], [412, 1, true], [393, 1.3, true], [360, 1, true], [360, 1.3, true], [320, 1.3, false], [360, 2, false], [320, 2, false]])(
    '%i wide, text at %f, on a card: beside each other %s, whole, 44 high at least, and nothing moves when Stripe answers', async (width, fontScale, beside) => {
      let answer: (v: unknown) => void = () => undefined;
      mockConnect.mockImplementation(() => new Promise((ok) => { answer = ok; }));
      mockList.mockResolvedValue({ data: [pkg({ id: 'a' }), pkg({ id: 'b', title: 'Run' })] });
      const size = { width, height: 844, fontScale };
      const view = await show(<CoachPackagesListScreen navigation={nav as never} />, size);
      const next = () => Math.round(spokenAs(layOut(tree(view), size), 'Edit Run').y);
      const before = next();
      await act(async () => { answer({ state: 'active' }); });
      const all = layOut(tree(view), size);
      expect(next()).toBe(before);
      const [upper, share, code] = [`Edit ${NAME}`, `Share ${NAME}`, `QR code for ${NAME}`].map((l) => spokenAs(all, l));
      const inside = 24 + StyleSheet.hairlineWidth + 20; // the page's side, the card's edge and its room
      const near = (at: number, to: number) => expect(Math.abs(at - to)).toBeLessThan(0.7); // the engine sets edges on thirds
      near(share.x, inside);
      near(share.y, ends(upper)); // the 14 over them are in the upper part, so no strip is dead
      expect(Math.min(share.height, code.height)).toBeGreaterThanOrEqual(44);
      if (beside) {
        expect(code.y).toBe(share.y);
        near(code.x, share.x + share.width + 8);
        near(code.x + code.width, width - inside);
      } else {
        near(code.y, ends(share) + 8);
        for (const one of [share, code]) near(one.width, width - 2 * inside);
      }
      if (fontScale === 1) expect(Math.abs(share.width - code.width)).toBeLessThan(1);
      for (const word of ['Share', 'QR code']) for (const t of texts(all, word)) expect([word, cutWords(t, size), Math.round(t.height)]).toEqual([word, [], Math.round(20 * fontScale)]);
    });

  it.each([[412, 915, 1, 24, 320], [440, 956, 1, 34, 320], [393, 852, 1, 34, 304], [360, 780, 1, 48, 288], [360, 780, 1.3, 48, 288], [320, 568, 1, 0, 264], [320, 568, 2, 0, 264]])(
    '%i by %i, text at %f, bar %i: the page with the code: Share is 54 high in sight over the bar, the code is %i and whole', async (width, height, fontScale, bar, code) => {
      const size = { width, height, fontScale };
      Dimensions.set({ window: { width, height, scale: 3, fontScale } });
      const view = await render(<SafeAreaProvider initialMetrics={{ frame: { x: 0, y: 0, width, height }, insets: { top: 24, bottom: bar, left: 0, right: 0 } }}>
        <PackageCodePage name={NAME} price="$180.00 / mo" url="https://example.com/p/tok_1" still onShare={() => undefined} onClose={() => undefined} /></SafeAreaProvider>);
      const all = layOut(tree(view), size);
      const share = spokenAs(all, `Share ${NAME}`);
      expect(share.height).toBeGreaterThanOrEqual(54);
      expect(ends(share)).toBeLessThanOrEqual(height - Math.max(bar, 16));
      expect(spokenAs(all, 'Close')).toMatchObject({ x: 8, y: 26, width: 44, height: 44 });
      const box = all.find((a) => a.part.props.testID === 'coach-code-qr')!;
      expect([box.width, box.height]).toEqual([code, code]);
      expect(Math.abs(box.x - (width - code) / 2)).toBeLessThan(0.5);
      // On the phones it is drawn on nothing scrolls: the whole code stands over Share when the page opens.
      if (height > 700) expect(ends(box) + 8).toBeLessThanOrEqual(share.y);
    });
});

describe('large text', () => {
  const TEXT = [1, 1.118, 1.3, 1.5, 2] as const;
  it.each([320, 360, 375, 390, 430])('%i wide: no word of a package\'s name is cut beside or under its state', async (width) => {
    const wrong: string[] = [];
    for (const fontScale of TEXT) {
      const size = { width, height: 800, fontScale };
      mockList.mockResolvedValue({ data: [pkg({ id: 'a' }), pkg({ id: 'b', status: 'draft' }), pkg({ id: 'c', status: 'archived' }), pkg({ id: 'd', title: 'Run', status: 'archived' })] });
      const view = await show(<CoachPackagesListScreen navigation={nav as never} />, size);
      for (const [i, title] of ['12-week transformation', '12-week transformation', '12-week transformation', 'Run'].entries()) {
        const card = JSON.parse(JSON.stringify(view.getAllByLabelText(/^Edit /)[i].toJSON())) as Part;
        const all = onPhone([{ type: 'View', props: { style: { width: width - 48 } }, children: [drawn(card, fontScale)] }], size);
        const [name, state] = [title, ['ACTIVE', 'DRAFT', 'ARCHIVED', 'ARCHIVED'][i]].map((t) => all.find((a) => a.part.type === 'Text' && said(a.part) === t)!);
        const at = `${fontScale * 100} percent, card ${i + 1}`;
        // At 320 and 200 percent "transformation" alone (244) is wider than the whole card (231): no place keeps it whole.
        for (const t of [name, state]) { const cut = cutWords(t, size, width - 48 - 41); if (cut.length) wrong.push(`${at}: ${cut} is cut`); }
        if (state.x + state.width > width - 48 - 20) wrong.push(`${at}: the state runs out of the card`);
        // At normal size nothing moved: the state stands at the right of the name.
        if (fontScale === 1 && state.y >= ends(name)) wrong.push(`${at}: the state stands under the name`);
      }
      await view.unmount();
    }
    expect(wrong).toEqual([]);
  });

  it.each([320, 360, 390])('%i wide: no word is cut in the green of the clients page, its longest title and "Not available" included', async (width) => {
    mockClients.mockResolvedValue({ data: { subscribers: [], totalActive: null, monthlyRecurringRevenueCents: null, currency: 'usd', nextOffset: null } });
    const wrong: string[] = [];
    for (const fontScale of [...TEXT, 3.1]) for (const title of ['Photoshoot Transformation', 'Run']) {
      const size = { width, height: 800, fontScale };
      const view = await show(<CoachPackageSubscribersScreen navigation={nav as never} route={{ key: 'k', name: 'CoachPackageSubscribers', params: { packageId: 'p1', title } } as never} />, size);
      const top = find(tree(view), (p) => styleOf(p).borderBottomLeftRadius === 24)!;
      const all = onPhone([{ type: 'View', props: { style: { paddingHorizontal: 24 } }, children: [drawn(top, fontScale)] }], size);
      const texts = all.filter((a) => a.part.type === 'Text' && [title, 'Not available'].includes(said(a.part)));
      expect(texts).toHaveLength(3);
      for (const t of texts) if (cutWords(t, size).length) wrong.push(`${fontScale * 100} percent: ${cutWords(t, size)} is cut`);
      await view.unmount();
    }
    expect(wrong).toEqual([]);
  });

  it.each([375, 390])('%i wide: "Client preview" is whole in its bar at the iPhone text size of 2.643', async (width) => {
    for (const fontScale of [1, 2.643]) {
      const size = { width, height: 800, fontScale };
      const view = await show(editor({}), size);
      await fireEvent.press(view.getByLabelText('Preview as client'));
      const all = layOut(find(tree(view), (p) => p.props.testID === 'coach-package-preview-bar')!, size);
      const [title, close] = [all.find((a) => said(a.part) === 'Client preview' && a.part.type === 'Text')!, all.find((a) => a.part.props.accessibilityLabel === 'Close preview')!];
      expect(cutWords(title, size)).toEqual([]);
      expect(title.x).toBeGreaterThanOrEqual(close.x + close.width);
      expect(title.x + title.width).toBeLessThanOrEqual(width - 16 - 44 + 0.5);
      if (fontScale === 1) expect(title.height).toBe(28); // one line, as before
      await view.unmount();
    }
  });
});

it('REFINE-3-4: name, description and price say their names, with the words that stand above them', async () => {
  const view = await show(editor({}), { width: 393, height: 852, fontScale: 1 });
  expect(['Name', 'Description', 'Price (USD)'].map((name) => view.getByLabelText(name).props.value)).toEqual(['12-week transformation', 'Three days a week.', '180.00']);
});
