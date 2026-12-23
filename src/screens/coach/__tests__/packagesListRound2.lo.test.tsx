/** Review seat LO, round 2 of growth-project-mobile#1169: every order of three reads, two coaches on one phone, and the phone's own layout. */
import React from 'react';
import { Dimensions, StyleSheet } from 'react-native';
import { act, render, type RenderResult } from '@testing-library/react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { onPhone, type Part, type Placed } from '../../../testSupport/phoneScreen';

jest.mock('@expo/vector-icons', () => ({ Ionicons: () => null }));
jest.mock('../../../components/StatusBarBand', () => ({ ForestStatusBar: () => null }));
jest.mock('../../../lib/analytics', () => ({ track: jest.fn() }));
jest.mock('../../../utils/haptics', () => ({ mediumTap: jest.fn() }));
const mockList = jest.fn();
jest.mock('../../../api/packagesApi', () => ({ coachPackagesApi: { list: () => mockList() } }));

import CoachPackagesListScreen from '../payments/CoachPackagesListScreen';

jest.setTimeout(120000);
const NO_SIGNAL = 'The service could not be reached. Check your connection and try again.';
const BUSY = 'The service is temporarily unavailable. Try again in a moment.';
const pack = (title: string) => ({ id: title, title, status: 'active', priceCents: 14900, currency: 'usd', billingInterval: 'monthly', intervalCount: 1, subscriberCount: 2, monthlyRevenueCents: 29800 });
type Outcome = 'good' | 'empty' | 'lost' | 'off';
const OUTCOMES: Outcome[] = ['good', 'empty', 'lost', 'off'];
type Read = { end: (o: Outcome) => Promise<void> };
let reads: Read[] = [];
let focus: () => void = () => undefined;
const hold = () => mockList.mockImplementation(() => {
  const n = reads.length + 1;
  return new Promise((ok, no) => {
    reads.push({ end: (o) => act(async () => {
      if (o === 'good') ok({ data: [pack(`from read ${n}`)] });
      else if (o === 'empty') ok({ data: [] });
      else if (o === 'lost') no(Object.assign(new Error('Network Error'), { code: 'ERR_NETWORK' }));
      else no(Object.assign(new Error('gone'), { response: { status: 404, data: { error: 'PACKAGES_DISABLED' } } }));
    }) });
  });
});
const navigation = () => ({ goBack: jest.fn(), navigate: jest.fn(), addListener: (_e: string, cb: () => void) => { focus = cb; return () => undefined; } });
const open = () => render(<CoachPackagesListScreen navigation={navigation() as never} />);
const back = () => act(async () => { focus(); });
const real = Dimensions.get('window');
beforeEach(() => { reads = []; mockList.mockReset(); jest.spyOn(console, 'warn').mockImplementation(() => undefined); });
afterEach(() => { jest.restoreAllMocks(); Dimensions.set({ window: real }); });

/** Every order in which `count` reads start (1, 2, ...) and end. */
function orders(count: number): string[][] {
  const out: string[][] = [];
  const go = (at: string[], started: number, open_: number[]) => {
    if (started === count && open_.length === 0) { out.push(at); return; }
    if (started < count) go([...at, `S${started + 1}`], started + 1, [...open_, started + 1]);
    for (const r of open_) go([...at, `E${r}`], started, open_.filter((o) => o !== r));
  };
  go(['S1'], 1, [1]);
  return out;
}
const see = (page: RenderResult) => ({
  empty: !!page.queryByText('No packages yet'), off: !!page.queryByText('Packages unavailable'), error: !!page.queryByText(NO_SIGNAL),
  again: !!page.queryByLabelText('Try again'), wait: !!page.queryByRole('progressbar'),
  rows: [1, 2, 3].filter((n) => page.queryByText(`from read ${n}`)),
});
/** What a coach may read, from what the reads have said so far. Written from the DECISION, not from the code. */
function truth(started: number, ended: Record<number, Outcome>) {
  const now: Outcome | undefined = ended[started];
  const answered = Object.entries(ended).filter(([n, o]) => o === 'good' || o === 'empty' || (o === 'off' && Number(n) === started)).map(([n]) => Number(n));
  const last = Math.max(0, ...answered);
  const rows = ended[last] === 'good' ? [last] : [];
  return { empty: now === 'empty', off: now === 'off', error: now === 'lost', again: now === 'lost' && !rows.length, wait: !now && !rows.length, rows };
}

describe('every order of the reads says the truth', () => {
  it.each([[2], [3]])('%i reads', async (count) => {
    const wrong: string[] = [];
    let steps = 0;
    for (const order of orders(count)) for (let mix = 0; mix < 4 ** count; mix++) {
      const of = (n: number) => OUTCOMES[Math.floor(mix / 4 ** (n - 1)) % 4];
      reads = [];
      hold();
      const page = await open();
      const ended: Record<number, Outcome> = {};
      // A 404 that was the newest answer when it came stays an answer.
      const offWasNewest = new Set<number>();
      let started = 1;
      for (const step of order.slice(1)) {
        const n = Number(step[1]);
        if (step[0] === 'S') { await back(); started = n; } else { await reads[n - 1].end(of(n)); ended[n] = of(n); if (of(n) === 'off' && n === started) offWasNewest.add(n); }
        steps += 1;
        const want = truth(started, ended);
        // the one exception to `truth`: an older good answer after a newer 404
        const newestOff = Math.max(0, ...offWasNewest);
        if (want.rows.length && want.rows[0] < newestOff) { want.rows = []; want.again = want.error; want.wait = !ended[started]; }
        const got = see(page);
        if (JSON.stringify(got) !== JSON.stringify(want)) wrong.push(`${order.join(' ')} [${[1, 2, 3].slice(0, count).map(of).join(', ')}] at ${step}: got ${JSON.stringify(got)}, want ${JSON.stringify(want)}`);
      }
      await page.unmount();
    }
    console.log(`LO-TABLE orders of ${count} reads: ${orders(count).length} orders, ${4 ** count} mixes, ${steps} steps, ${wrong.length} wrong`);
    expect(wrong.slice(0, 12)).toEqual([]);
  });
});

describe('one phone, two coaches', () => {
  it('the late answer of the first coach is nowhere on the page of the second', async () => {
    hold();
    const first = await open();
    await back();
    await first.unmount();
    const [a, b] = reads;
    reads = [];
    const second = await open();
    await a.end('good');
    await b.end('good');
    expect(see(second)).toMatchObject({ rows: [], wait: true, error: false, empty: false });
    await reads[0].end('lost');
    expect(see(second)).toMatchObject({ rows: [], again: true, error: true, empty: false });
  });
});

describe('Try again', () => {
  it('two taps in one go: two reads at most, the page says what the last one says, and nothing else is pressed', async () => {
    hold();
    const nav = navigation();
    const page = await render(<CoachPackagesListScreen navigation={nav as never} />);
    await reads[0].end('lost');
    const node = page.getByLabelText('Try again') as unknown as { props: { onClick: () => void } };
    await act(async () => { node.props.onClick(); node.props.onClick(); });
    expect(reads.length).toBeLessThanOrEqual(3);
    expect(see(page)).toMatchObject({ wait: true, error: false, again: false });
    await reads[1].end('lost');
    expect(see(page)).toMatchObject({ wait: true, error: false });
    await reads[2].end('good');
    expect(see(page)).toMatchObject({ rows: [3], wait: false, error: false });
    expect(nav.navigate).not.toHaveBeenCalled();
  });

  it('a pull on the page that did not load: the sign ends, the same truth', async () => {
    hold();
    const page = await open();
    await reads[0].end('lost');
    const sign = () => (page.getByTestId('coach-packages-list').props.refreshControl as React.ReactElement<{ refreshing: boolean; onRefresh: () => void }>).props;
    await act(async () => { sign().onRefresh(); });
    expect(sign().refreshing).toBe(true);
    expect(see(page)).toMatchObject({ wait: true, error: false, empty: false });
    await reads[1].end('lost');
    expect(sign().refreshing).toBe(false);
    expect(see(page)).toMatchObject({ again: true, error: true });
    // Not awaited as a press: the press gives back the read itself, which is held here.
    const node = page.getByLabelText('Try again') as unknown as { props: { onClick: () => void } };
    await act(async () => { node.props.onClick(); });
    expect(reads).toHaveLength(3);
    await reads[2].end('empty');
    expect(see(page)).toMatchObject({ empty: true, error: false, again: false });
  });
});

describe('laid out by the phone\'s own engine', () => {
  const said = (p: Part | string): string => (typeof p === 'string' ? p : (p.children ?? []).map(said).join(''));
  const end = (p: Placed) => p.y + p.height;
  const told = (p: Part): Part => {
    const s = (StyleSheet.flatten(p.props.style as object) ?? {}) as { borderLeftWidth?: number; borderWidth: number; padding: number };
    const red = s.borderLeftWidth;
    const style = red ? { ...s, borderLeftWidth: undefined, paddingLeft: s.padding + red - s.borderWidth } : p.props.style;
    return { ...p, props: { ...p.props, style, red }, children: p.children && p.children.map((c) => (typeof c === 'string' ? c : told(c))) };
  };
  const SIZES = [[320, 568, 20, 0], [360, 640, 24, 0], [360, 640, 24, 48], [375, 667, 20, 0], [390, 844, 47, 34]] as const;
  async function lay(given: () => void, [width, height, top, bottom]: readonly [number, number, number, number], fontScale: number) {
    Dimensions.set({ window: { width, height, scale: 3, fontScale } });
    mockList.mockReset();
    given();
    const insets = { top, bottom, left: 0, right: 0 };
    const page = await render(
      <SafeAreaProvider initialMetrics={{ frame: { x: 0, y: 0, width, height }, insets }}><CoachPackagesListScreen navigation={navigation() as never} /></SafeAreaProvider>,
    );
    await act(async () => undefined);
    const all = onPhone([told(page.toJSON() as unknown as Part)], { width, height, fontScale, insets });
    await page.unmount();
    return all;
  }
  const lose = (words: 'no' | 'busy') => () => { mockList.mockImplementation(() => Promise.reject(words === 'no' ? Object.assign(new Error('Network Error'), { code: 'ERR_NETWORK' }) : Object.assign(new Error('x'), { response: { status: 503 } }))); };
  const text = (all: Placed[], words: string) => all.find((a) => a.part.type === 'Text' && said(a.part) === words)!;
  const button = (all: Placed[], label: string) => all.find((a) => a.part.props.accessibilityLabel === label)!;

  it.each(SIZES)('%i by %i (clock %i, foot %i): the failed page, and what comes up under the finger', async (...size) => {
    const [width, height, , bottom] = size;
    const bar = height - 60 - bottom; // CoachNavigator: the tab bar is 60 high and the phone's foot
    for (const fontScale of [1, 1.3, 2]) for (const words of ['no', 'busy'] as const) {
      const all = await lay(lose(words), size, fontScale);
      const line = text(all, words === 'no' ? NO_SIGNAL : BUSY);
      const again = button(all, 'Try again');
      const card = all.find((a) => a.part.props.red === 3)!;
      expect(again.y).toBeGreaterThanOrEqual(end(line));
      expect(end(again)).toBeLessThanOrEqual(end(card));
      expect(again.height).toBeGreaterThanOrEqual(44);
      expect([card.x, card.width]).toEqual([24, width - 48]);
      const middle = { x: again.x + again.width / 2, y: again.y + again.height / 2 };
      const under = (next: Placed[]) => next.filter((a) => a.part.props.accessibilityRole === 'button' && a.x <= middle.x && a.x + a.width >= middle.x && a.y <= middle.y && end(a) >= middle.y).map((a) => String(a.part.props.accessibilityLabel));
      const none = under(await lay(() => { mockList.mockResolvedValue({ data: [] }); }, size, fontScale));
      const some = under(await lay(() => { mockList.mockResolvedValue({ data: [pack('Twelve weeks'), pack('Meal plan')] }); }, size, fontScale));
      console.log(`LO-TABLE ${width}x${height} foot ${bottom} text ${fontScale * 100} ${words}: line ${Math.round(line.y)}-${Math.round(end(line))}, Try again ${Math.round(again.y)}-${Math.round(end(again))}, card to ${Math.round(end(card))}, tab bar from ${bar}, ${end(again) <= bar ? 'in sight' : `behind the bar by ${Math.round(end(again) - bar)}`}; under the finger next: none yet [${none.join()}], packages [${some.join()}]`);
      if (fontScale < 2) expect(end(again)).toBeLessThanOrEqual(bar);
      if (fontScale < 2 || width > 320) expect(end(line)).toBeLessThanOrEqual(bar);
    }
  });

  it.each(SIZES)('%i by %i (clock %i, foot %i): known packages stand whole under the error line', async (...size) => {
    const [width] = size;
    for (const fontScale of [1, 1.3, 2]) {
      const all = await lay(() => {
        mockList.mockResolvedValueOnce({ data: [pack('Twelve weeks of strength and transformation'), pack('Meal plan')] });
      }, size, fontScale);
      const calm = button(all, 'Edit Meal plan');
      expect(calm.width).toBe(width - 48);
      Dimensions.set({ window: { width, height: size[1], scale: 3, fontScale } });
      mockList.mockReset();
      mockList.mockResolvedValueOnce({ data: [pack('Twelve weeks of strength and transformation'), pack('Meal plan')] });
      const insets = { top: size[2], bottom: size[3], left: 0, right: 0 };
      const page = await render(<SafeAreaProvider initialMetrics={{ frame: { x: 0, y: 0, width, height: size[1] }, insets }}><CoachPackagesListScreen navigation={navigation() as never} /></SafeAreaProvider>);
      await act(async () => undefined);
      lose('no')();
      await back();
      const both = onPhone([told(page.toJSON() as unknown as Part)], { width, height: size[1], fontScale, insets });
      const card = both.find((a) => a.part.props.red === 3)!;
      const [one, two] = [button(both, 'Edit Twelve weeks of strength and transformation'), button(both, 'Edit Meal plan')];
      expect(button(both, 'Try again')).toBeUndefined();
      expect(end(text(both, NO_SIGNAL))).toBeLessThanOrEqual(end(card) - 20);
      expect(Math.round(one.y - end(card))).toBe(16);
      expect(Math.round(two.y - end(one))).toBe(16);
      console.log(`LO-TABLE known ${width}x${size[1]} text ${fontScale * 100}: error card ${Math.round(card.y)}-${Math.round(end(card))}, first package from ${Math.round(one.y)}`);
      await page.unmount();
    }
  });
});
