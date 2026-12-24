/**
 * LO round 2 on growth-project-mobile#1192: the failure line of Codes, the touch room of the filters and the word Create,
 * walked over many places of the page and many phones. The page is laid out by the phone's own engine
 * (testSupport/phoneScreen.ts), told of each new frame as React Native does, and scrolled by its own scrollTo.
 * `area` is where the page begins in the window: 0, or the foot of the offline band (the clock and the band's own ink).
 *
 * RED at 24ab542d: the five cases "under the offline band". While the band shows, the page's own top inset is 0 (ScreenArea),
 * so CoachCodesScreen's question "y >= insets.top" takes a line that lies behind the band for one in sight. Asked with the
 * area's own place (`y >= frame.y + insets.top`, frame from SafeAreaFrameContext) all 39 are green.
 */
import React from 'react';
import { Alert, Dimensions, ScrollView, Share, View } from 'react-native';
import { act, fireEvent, render, type RenderResult } from '@testing-library/react-native';
import { SafeAreaFrameContext, SafeAreaInsetsContext } from 'react-native-safe-area-context';
import { coachCodesApi, type CoachCode } from '../../../api/coachCodesApi';
import { onPhone, type Part, type Placed } from '../../../testSupport/phoneScreen';

jest.mock('@expo/vector-icons', () => {
  const R = jest.requireActual('react');
  const { View: V } = jest.requireActual('react-native');
  const Ionicons = ({ name, size }: { name: string; size: number }) => R.createElement(V, { testID: `icon-${name}`, style: { width: size, height: size } });
  Ionicons.glyphMap = {};
  return { Ionicons };
});
jest.mock('../../../components/StatusBarBand', () => ({ ForestStatusBar: () => null, useStatusBarBand: () => undefined }));
jest.mock('../../../api/coachCodesApi', () => ({
  ...jest.requireActual('../../../api/coachCodesApi'),
  coachCodesApi: { list: jest.fn(), signups: jest.fn(), create: jest.fn(), rotate: jest.fn(), revoke: jest.fn() },
}));
jest.mock('../../../api/invites', () => ({ invitesApi: { listInvites: jest.fn().mockResolvedValue([]) } }));
jest.mock('../../../services/api', () => ({ __esModule: true, default: {}, coachApi: {} }));
jest.mock('react-native-view-shot', () => ({ captureRef: jest.fn() }));
jest.mock('expo-sharing', () => ({ shareAsync: jest.fn(), isAvailableAsync: jest.fn() }));
jest.mock('expo-clipboard', () => ({ setStringAsync: jest.fn() }));
jest.mock('../../../utils/haptics', () => ({ mediumTap: jest.fn(), successTap: jest.fn(), warningTap: jest.fn() }));

import CoachCodesScreen from '../CoachCodesScreen';
import CoachInvitesScreen from '../CoachInvitesScreen';

jest.setTimeout(600000);
type Phone = { width: number; height: number; fontScale: number; clock: number };
const TAB_BAR = 100;
const bandInk = (p: Phone) => (p.fontScale >= 1.3 ? 65 : 36); // under the clock: 9, one line of 18 (two of 23.4 at 130 percent), 9
const api = jest.mocked(coachCodesApi);
const realWindow = Dimensions.get('window');
const code = (i: number): CoachCode => ({
  id: `row-${i}`, kind: 'invite_code', code: `TGP-CODE2${i}`, label: 'Front desk', status: 'active', issued_by_user_id: null,
  join_url: `https://app.example.test/join/${i}`, qr_payload: `https://app.example.test/join/${i}`, created_at: '2026-10-01T10:00:00Z',
  expires_at: null, revoked_at: null, max_uses: null, used_count: 0, signups_total: 9, signups_7d: 7, package: null, grant_mode: 'none', rotated_from: null, rotated_to: null,
});
const nav = { navigate: jest.fn(), goBack: jest.fn(), canGoBack: () => true } as never;
const LINE = 'coach-codes-banner';
const BOXES = [LINE, 'coach-code-create-form'];
const setWindow = (p: Phone) => Dimensions.set({ window: { width: p.width, height: p.height, scale: 3, fontScale: p.fontScale } });
const partsOf = (view: RenderResult) => { const t = view.toJSON() as unknown as Part | Part[]; return Array.isArray(t) ? t : [t]; };

async function open(phone: Phone, offline = false) {
  setWindow(phone);
  let area = offline ? phone.clock + bandInk(phone) : 0;
  const page = <CoachCodesScreen navigation={nav} initial={{ codes: [1, 2, 3, 4, 5, 6].map(code), tracking_note: 'Counts note.' }} />;
  const wrap = () => (
    <SafeAreaFrameContext.Provider value={{ x: 0, y: area, width: phone.width, height: phone.height - area }}>
      <SafeAreaInsetsContext.Provider value={{ top: area ? 0 : phone.clock, bottom: 0, left: 0, right: 0 }}>{page}</SafeAreaInsetsContext.Provider>
    </SafeAreaFrameContext.Provider>
  );
  const view = await render(wrap());
  await act(async () => undefined);
  const told: Record<string, string> = {};
  const drawn: Record<string, unknown> = {};
  let places: Placed[] = [];
  const seat = { y: 0, moves: 0 };
  const at = (id: string) => places.find((p) => p.part.props.testID === id);
  jest.spyOn(View.prototype, 'measureInWindow').mockImplementation(function measure(this: { props: { testID?: string } }, done: (x: number, y: number, w: number, h: number) => void) {
    const p = at(String(this.props.testID))!;
    done(p.x, p.y - seat.y + area, p.width, p.height);
  } as never);
  const end = () => Math.max(0, Math.max(...places.map((p) => p.y + p.height)) + 48 - (phone.height - area));
  jest.spyOn(ScrollView.prototype, 'scrollTo').mockImplementation(((to: { y: number }) => { seat.moves += 1; seat.y = Math.min(Math.max(0, to.y), end()); }) as never);
  const settle = async () => {
    places = onPhone(partsOf(view), { width: phone.width, height: phone.height, fontScale: phone.fontScale });
    for (const id of BOXES) {
      const p = at(id);
      if (!p) { delete told[id]; continue; }
      const frame = { x: p.x, y: p.y, width: p.width, height: p.height };
      const box = view.getByTestId(id);
      if (told[id] === JSON.stringify(frame) && drawn[id] === box) continue;
      told[id] = JSON.stringify(frame);
      drawn[id] = box;
      await fireEvent(box, 'layout', { nativeEvent: { layout: frame } });
    }
  };
  await settle();
  const glass = (id: string) => { const p = at(id)!; return { top: p.y - seat.y + area, foot: p.y + p.height - seat.y + area }; };
  const from = () => (area || phone.clock); // under the band, or under the clock's strip
  const whole = (id: string) => { const g = glass(id); return g.top >= from() - 0.5 && g.foot <= phone.height - TAB_BAR + 0.5; };
  const setOffline = async (on: boolean) => { area = on ? phone.clock + bandInk(phone) : 0; await view.rerender(wrap()); await act(async () => undefined); await settle(); };
  return { view, seat, settle, glass, whole, end, from, setOffline };
}
type Page = Awaited<ReturnType<typeof open>>;
const cut = () => Object.assign(new Error('Network Error'), { isAxiosError: true });

beforeEach(() => {
  jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
  jest.spyOn(console, 'error').mockImplementation(() => undefined);
  api.list.mockReset().mockRejectedValue(cut());
  api.signups.mockReset().mockResolvedValue({ timezone: 'UTC', from: '', to: '', total: 0, today: 0, days: [], by_code: [] });
  api.rotate.mockReset().mockRejectedValue(cut());
  api.revoke.mockReset().mockRejectedValue(cut());
  api.create.mockReset().mockRejectedValue(cut());
});
afterEach(() => { jest.restoreAllMocks(); Dimensions.set({ window: realWindow }); });

/** Turn off, answered with "no connection", from where the coach stands. */
async function turnOff(page: Page, name: string) {
  jest.mocked(Alert.alert).mockClear();
  await fireEvent.press(page.view.getByTestId(`coach-code-revoke-${name}`));
  const yes = (jest.mocked(Alert.alert).mock.calls[0][2] as Array<{ text: string; onPress?: () => Promise<void> }>).find((b) => b.text === 'Turn off')!;
  await act(async () => { await yes.onPress!(); });
  await page.settle();
}

const PHONES: Phone[] = [
  { width: 390, height: 844, fontScale: 1, clock: 47 }, { width: 390, height: 844, fontScale: 1.3, clock: 47 },
  { width: 375, height: 667, fontScale: 1, clock: 20 }, { width: 360, height: 640, fontScale: 1, clock: 24 }, { width: 360, height: 640, fontScale: 1.3, clock: 24 },
];
const named = (p: Phone): [string, Phone] => [`${p.width} by ${p.height}, text at ${p.fontScale * 100} percent`, p];

/** Turn off on codes 1 to 4, from every place of the page (each 16 points) where that button can be pressed. */
async function fromEverywhere(phone: Phone, offline: boolean) {
  const page = await open(phone, offline);
  const out: Array<{ name: string; at: number; line: number; foot: number }> = [];
  let tries = 0; let twice = 0;
  for (const name of ['TGP-CODE21', 'TGP-CODE22', 'TGP-CODE23', 'TGP-CODE24']) {
    for (let y = 0; y <= page.end(); y += 16) {
      page.seat.y = y;
      const button = page.glass(`coach-code-revoke-${name}`);
      if (button.top < page.from() || button.foot > phone.height - 83) continue;
      tries += 1;
      page.seat.moves = 0;
      await turnOff(page, name);
      if (page.seat.moves > 1) twice += 1;
      if (!page.whole(LINE)) { const g = page.glass(LINE); out.push({ name, at: y, line: Math.round(g.top), foot: Math.round(g.foot) }); }
    }
  }
  return { tries, twice, out };
}

describe('a failure is told where the coach looks, from every place of the page', () => {
  it.each(PHONES.map(named))('%s, with a signal', async (_name, phone) => {
    const { tries, twice, out } = await fromEverywhere(phone, false);
    console.log(`SWEEP online ${phone.width}x${phone.height}@${phone.fontScale}: ${tries} presses, ${out.length} answers not whole in sight`);
    expect(tries).toBeGreaterThan(30);
    expect([twice, out]).toEqual([0, []]);
  });

  it.each(PHONES.map(named))('%s, under the offline band', async (_name, phone) => {
    const { tries, twice, out } = await fromEverywhere(phone, true);
    console.log(`SWEEP band ${phone.width}x${phone.height}@${phone.fontScale}: area from ${phone.clock + bandInk(phone)}; ${tries} presses, ${out.length} answers not whole in sight: ${JSON.stringify(out.map((o) => [o.line, o.foot]))}`);
    expect(tries).toBeGreaterThan(30);
    expect([twice, out]).toEqual([0, []]);
  });
});

describe('once for each failure, and never for anything else', () => {
  it.each(PHONES.map(named))('%s: the form, a wrong number, the band, a pull, a second failure', async (_name, phone) => {
    const page = await open(phone);
    const { view, seat } = page;
    const quiet = async (what: string, run: () => Promise<unknown>) => { seat.moves = 0; await run(); await page.settle(); expect([what, seat.moves]).toEqual([what, 0]); };
    seat.y = 900;
    await turnOff(page, 'TGP-CODE24');
    expect([seat.moves, page.whole(LINE)]).toEqual([1, true]);
    await quiet('Create code opens the form', () => fireEvent.press(view.getByTestId('coach-code-create-open')));
    await quiet('a wrong number', async () => { await fireEvent.changeText(view.getByTestId('coach-code-create-days'), '400'); await fireEvent.press(view.getByTestId('coach-code-create-submit')); });
    await quiet('a refused Create', async () => { await fireEvent.changeText(view.getByTestId('coach-code-create-days'), '4'); await act(async () => { await fireEvent.press(view.getByTestId('coach-code-create-submit')); }); });
    seat.y = 700;
    await quiet('the band comes', () => page.setOffline(true));
    await quiet('the band goes', () => page.setOffline(false));
    await quiet('Cancel', () => fireEvent.press(view.getByTestId('coach-code-create-cancel')));
    expect(seat.y).toBe(700);
    // Two failures before the phone has told a place: the newest line stands, and the page goes once.
    jest.spyOn(Share, 'share').mockRejectedValue(new Error('x'));
    seat.y = 900; seat.moves = 0;
    await act(async () => {
      await fireEvent.press(view.getByTestId('coach-code-share-TGP-CODE23'));
      await fireEvent.press(view.getByTestId('coach-code-share-TGP-CODE24'));
    });
    await page.settle();
    expect([seat.moves, page.whole(LINE)]).toEqual([1, true]);
    expect(view.getByTestId(LINE)).toHaveTextContent('The share sheet did not open. Copy the code instead: TGP-CODE24');
    // The next failure of another kind, then a good read: the line goes and nothing moves.
    seat.y = 900; seat.moves = 0;
    await turnOff(page, 'TGP-CODE24');
    expect([seat.moves, page.whole(LINE)]).toEqual([1, true]);
    api.list.mockResolvedValue({ codes: [1, 2, 3, 4, 5, 6].map(code), tracking_note: '' });
    seat.y = 0;
    await quiet('a good read', () => act(async () => { await (view.getByTestId('coach-codes-screen-scroll').props.refreshControl as { props: { onRefresh: () => Promise<void> } }).props.onRefresh(); }));
    expect(view.queryByTestId(LINE)).toBeNull();
    // and the first failure after it is told again
    seat.y = 900; seat.moves = 0;
    await turnOff(page, 'TGP-CODE24');
    expect([seat.moves, page.whole(LINE)]).toEqual([1, true]);
  });
});

const WIDTHS = [320, 330, 340, 350, 360, 375, 384, 390, 393, 402, 411, 430];
const TEXTS = [0.8, 0.85, 0.9, 1, 1.1, 1.118, 1.15, 1.235, 1.3, 1.353, 1.4, 1.45, 1.5, 1.55, 1.6, 1.786, 1.8, 2, 2.143, 2.643, 3.143];

it.each(WIDTHS)('Create is read whole at %i wide, at every text size, and Cancel stands inside the form', async (width) => {
  const turned: number[] = [];
  for (const fontScale of TEXTS) {
    const phone = { width, height: 844, fontScale, clock: 47 };
    setWindow(phone);
    const view = await render(<SafeAreaInsetsContext.Provider value={{ top: 47, bottom: 0, left: 0, right: 0 }}><CoachCodesScreen navigation={nav} initial={{ codes: [code(1)], tracking_note: '' }} /></SafeAreaInsetsContext.Provider>);
    await act(async () => undefined);
    await fireEvent.press(view.getByTestId('coach-code-create-open'));
    const places = onPhone(partsOf(view), { width, height: 844, fontScale });
    const by = (id: string) => places.find((p) => p.part.props.testID === `coach-code-create-${id}`)!;
    const kids = (p: Part): Part[] => [p, ...(p.children ?? []).flatMap((c) => (typeof c === 'string' ? [] : kids(c)))];
    const word = places.find((p) => p.part.type === 'Text' && kids(by('submit').part).includes(p.part))!;
    const free = onPhone([{ type: 'View', props: { style: { flexDirection: 'row' } }, children: [word.part] }], { width: 1000, height: 844, fontScale }).find((p) => p.part.type === 'Text')!;
    const [form, cancel, create] = [by('form'), by('cancel'), by('submit')];
    expect([fontScale, word.width >= free.width - 0.5]).toEqual([fontScale, true]);
    for (const b of [cancel, create]) expect([fontScale, b.x >= form.x - 0.5, b.x + b.width <= form.x + form.width + 0.5, b.height >= 48]).toEqual([fontScale, true, true, true]);
    if (cancel.y !== create.y) turned.push(fontScale);
    await view.unmount();
  }
  console.log(`CREATE ${width}: one under the other at ${JSON.stringify(turned)}`);
});

it.each(WIDTHS)('the filters at %i wide: 44 for a thumb each, and no touch that belongs to two', async (width) => {
  const small: number[][] = [];
  for (const fontScale of TEXTS) {
    const phone = { width, height: 844, fontScale, clock: 47 };
    setWindow(phone);
    const view = await render(<SafeAreaInsetsContext.Provider value={{ top: 47, bottom: 0, left: 0, right: 0 }}><CoachInvitesScreen navigation={nav} /></SafeAreaInsetsContext.Provider>);
    await act(async () => undefined);
    for (const picked of ['all', 'accepted']) {
      await fireEvent.press(view.getByTestId(`coach-invites-filter-${picked}`));
      const places = onPhone(partsOf(view), { width, height: 844, fontScale });
      const areas = ['all', 'pending', 'accepted', 'expired'].map((f) => {
        const p = places.find((q) => q.part.props.testID === `coach-invites-filter-${f}`)!;
        const h = (p.part.props.hitSlop ?? {}) as Partial<Record<'left' | 'right' | 'top' | 'bottom', number>>;
        return { l: p.x - (h.left ?? 0), r: Math.min(width, p.x + p.width + (h.right ?? 0)), t: p.y - (h.top ?? 0), b: p.y + p.height + (h.bottom ?? 0) };
      });
      const wide = areas.map((a) => Math.round((a.r - a.l) * 10) / 10);
      if (Math.min(...wide) < 44.5) small.push([fontScale, Math.min(...wide)]);
      if (fontScale >= 1) for (const a of areas) expect([fontScale, a.r - a.l >= 43.6, a.b - a.t >= 43.6]).toEqual([fontScale, true, true]);
      areas.forEach((a, i) => areas.slice(i + 1).forEach((b) => expect([fontScale, picked, a.r <= b.l || b.r <= a.l || a.b <= b.t || b.b <= a.t]).toEqual([fontScale, picked, true])));
    }
    await view.unmount();
  }
  console.log(`FILTERS ${width}: under 44.5 wide at ${JSON.stringify(small)}`);
});
