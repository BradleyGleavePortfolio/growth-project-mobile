/** LS lens round 2 on growth-project-mobile#1192: attack cases on the difference, laid out by the phone's own engine. */
import React from 'react';
import { Alert, Dimensions, ScrollView, Share, View } from 'react-native';
import { act, fireEvent, render, waitFor, type RenderResult } from '@testing-library/react-native';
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
const mockBulk = jest.fn();
const mockList = jest.fn();
jest.mock('../../../api/invites', () => ({ ...jest.requireActual('../../../api/invites'), invitesApi: { bulkInvite: (...a: unknown[]) => mockBulk(...a), listInvites: (...a: unknown[]) => mockList(...a) } }));
jest.mock('../../../services/api', () => ({ __esModule: true, default: {}, coachApi: {} }));
jest.mock('react-native-view-shot', () => ({ captureRef: jest.fn() }));
jest.mock('expo-sharing', () => ({ shareAsync: jest.fn(), isAvailableAsync: jest.fn() }));
jest.mock('expo-clipboard', () => ({ setStringAsync: jest.fn() }));
jest.mock('expo-document-picker', () => ({ getDocumentAsync: jest.fn() }));
jest.mock('../../../utils/haptics', () => ({ mediumTap: jest.fn(), successTap: jest.fn(), warningTap: jest.fn() }));
jest.mock('@react-navigation/native', () => ({ ...jest.requireActual('@react-navigation/native'), useNavigation: () => ({ canGoBack: () => true, goBack: jest.fn(), navigate: jest.fn() }) }));

import CoachCodesScreen from '../CoachCodesScreen';
import CoachInvitesScreen from '../CoachInvitesScreen';
import BulkInviteScreen from '../BulkInviteScreen';

jest.setTimeout(600000);
type Phone = { width: number; height: number; fontScale: number; top: number; tab: number };
const P = (width: number, height: number, top: number, tab: number, fontScale: number): [string, Phone] => [`${width}x${height} at ${Math.round(fontScale * 100)}`, { width, height, top, tab, fontScale }];
const say = (...a: unknown[]) => process.stderr.write(`LS2 ${a.map((x) => (typeof x === 'string' ? x : JSON.stringify(x))).join(' ')}\n`);
const api = jest.mocked(coachCodesApi);
const realWindow = Dimensions.get('window');
const code = (i: number): CoachCode => ({
  id: `row-${i}`, kind: 'invite_code', code: `TGP-CODE2${i}`, label: 'Front desk', status: 'active', issued_by_user_id: null,
  join_url: `https://app.example.test/join/${i}`, qr_payload: `https://app.example.test/join/${i}`, created_at: '2026-10-01T10:00:00Z',
  expires_at: null, revoked_at: null, max_uses: null, used_count: 0, signups_total: 9, signups_7d: 7, package: null, grant_mode: 'none', rotated_from: null, rotated_to: null,
});
const nav = { navigate: jest.fn(), goBack: jest.fn(), canGoBack: () => true, addListener: () => () => undefined } as never;
const refused = (status = 500) => Object.assign(new Error('x'), { isAxiosError: true, response: { status, data: {} } });
const lost = () => Object.assign(new Error('Network Error'), { isAxiosError: true, code: 'ERR_NETWORK' });
const all = (p: Part | string): Part[] => (typeof p === 'string' ? [] : [p, ...(p.children ?? []).flatMap(all)]);

/** A page on a phone: laid out by the engine, told every new frame of every box that listens, scrolled by its own calls. */
async function open(page: React.ReactElement, phone: Phone, boxes: string[]) {
  Dimensions.set({ window: { width: phone.width, height: phone.height, scale: 3, fontScale: phone.fontScale } });
  let area = { y: 0, top: phone.top };
  const wrap = () => (
    <SafeAreaFrameContext.Provider value={{ x: 0, y: area.y, width: phone.width, height: phone.height - area.y }}>
      <SafeAreaInsetsContext.Provider value={{ top: area.top, bottom: 0, left: 0, right: 0 }}>{page}</SafeAreaInsetsContext.Provider>
    </SafeAreaFrameContext.Provider>
  );
  const view: RenderResult = await render(wrap());
  await act(async () => undefined);
  const told: Record<string, string> = {}; const drawn: Record<string, unknown> = {};
  let places: Placed[] = []; const seat = { y: 0 }; const moves: number[] = [];
  const at = (id: string) => places.find((p) => p.part.props.testID === id);
  const parts = () => { const t = view.toJSON() as unknown as Part | Part[]; return Array.isArray(t) ? t : [t]; };
  const scroll = () => places.find((p) => p.part.type === 'RCTScrollView')!;
  const inner = () => { const kids = (scroll().part.children ?? []).filter((c) => typeof c !== 'string') as Part[]; const last = kids[kids.length - 1]; return places.find((p) => p.part === last)!; };
  const end = () => Math.max(0, inner().height - scroll().height);
  jest.spyOn(View.prototype, 'measureInWindow').mockImplementation(function measure(this: { props: { testID?: string } }, done: (x: number, y: number, w: number, h: number) => void) {
    const p = at(String(this.props.testID))!; done(p.x, area.y + p.y - seat.y, p.width, p.height);
  } as never);
  const go = (y: number) => { seat.y = Math.min(Math.max(0, y), end()); moves.push(Math.round(seat.y)); };
  jest.spyOn(ScrollView.prototype, 'scrollTo').mockImplementation(((to: { y: number }) => go(to.y)) as never);
  jest.spyOn(ScrollView.prototype, 'scrollToEnd').mockImplementation((() => go(1e9)) as never);
  const settle = async () => {
    places = onPhone(parts(), { width: phone.width, height: phone.height - area.y - phone.tab, fontScale: phone.fontScale });
    for (const id of boxes) {
      const p = at(id);
      if (!p) { delete told[id]; delete drawn[id]; continue; }
      const frame = { x: p.x, y: p.y, width: p.width, height: p.height }; const box = view.getByTestId(id);
      if (told[id] === JSON.stringify(frame) && drawn[id] === box) continue;
      told[id] = JSON.stringify(frame); drawn[id] = box;
      await fireEvent(box, 'layout', { nativeEvent: { layout: frame } });
    }
  };
  await settle();
  const seen = (id: string) => { const p = at(id)!; return { top: Math.round(area.y + p.y - seat.y), foot: Math.round(area.y + p.y + p.height - seat.y) }; };
  const band = async (on: boolean) => { area = on ? { y: phone.top + 36, top: 0 } : { y: 0, top: phone.top }; await view.rerender(wrap()); await act(async () => undefined); await settle(); };
  const glass = () => ({ top: area.y + (area.y ? 0 : phone.top), foot: Math.round(area.y + scroll().y + scroll().height) });
  return { view, seat, moves, settle, seen, band, glass };
}
beforeEach(() => {
  jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
  jest.spyOn(console, 'error').mockImplementation(() => undefined);
  api.signups.mockResolvedValue({ timezone: 'UTC', from: '', to: '', total: 0, today: 0, days: [], by_code: [] });
  api.rotate.mockRejectedValue(refused()); api.revoke.mockRejectedValue(refused()); api.create.mockRejectedValue(refused());
  mockList.mockResolvedValue([]);
});
afterEach(() => { jest.restoreAllMocks(); Dimensions.set({ window: realWindow }); });

const BOXES = ['coach-codes-banner', 'coach-code-create-form'];
const codes = () => <CoachCodesScreen navigation={nav} initial={{ codes: [1, 2, 3, 4, 5, 6].map(code), tracking_note: 'Counts note.' }} />;
type Open = Awaited<ReturnType<typeof open>>;
const press = (page: Open, id: string) => act(async () => { await fireEvent.press(page.view.getByTestId(id)); });
const fails: Record<string, (page: Open, i: number) => Promise<void>> = {
  Rotate: async (page, i) => { await press(page, `coach-code-rotate-TGP-CODE2${i}`); await press(page, 'coach-code-grace-0'); },
  'Turn off': async (page, i) => {
    jest.mocked(Alert.alert).mockClear();
    await press(page, `coach-code-revoke-TGP-CODE2${i}`);
    await act(async () => { await (jest.mocked(Alert.alert).mock.calls[0][2] as Array<{ text: string; onPress?: () => Promise<void> }>).find((b) => b.text === 'Turn off')!.onPress!(); });
  },
  Share: async (page, i) => { jest.spyOn(Share, 'share').mockRejectedValue(new Error('x')); await press(page, `coach-code-share-TGP-CODE2${i}`); },
  Pull: async (page) => {
    api.list.mockRejectedValue(refused());
    const pull = page.view.getByTestId('coach-codes-screen-scroll').props.refreshControl as { props: { onRefresh: () => Promise<void> } };
    await act(async () => { await pull.props.onRefresh(); });
  },
};
const PHONES: Array<[string, Phone]> = [P(360, 640, 24, 56, 1), P(375, 667, 20, 49, 1), P(390, 844, 47, 83, 1), P(360, 640, 24, 56, 1.3), P(390, 844, 47, 83, 1.3), P(320, 568, 20, 49, 2)];

describe('Codes: each way to fail, one after the other', () => {
  it.each(PHONES)('%s: every one is brought into view once, and what the coach does next stays', async (name, phone) => {
    const page = await open(codes(), phone, BOXES);
    for (const [what, i, from] of [['Turn off', 5, 1200], ['Rotate', 4, 900], ['Share', 6, 1500], ['Share', 6, 1500], ['Turn off', 5, 1200], ['Pull', 0, 0], ['Pull', 0, 0]] as Array<[string, number, number]>) {
      page.seat.y = from; page.moves.length = 0;
      await fails[what](page, i); await page.settle();
      const line = page.seen('coach-codes-banner'); const g = page.glass();
      expect([what, page.moves.length <= 1, line.top >= g.top, line.foot <= g.foot]).toEqual([what, true, true, true]);
      page.seat.y = 0; page.moves.length = 0;
      await press(page, 'coach-code-create-open'); await page.settle();
      await fireEvent.changeText(page.view.getByTestId('coach-code-create-days'), '400');
      await press(page, 'coach-code-create-submit'); await page.settle();
      await page.band(true); await page.band(false);
      await press(page, 'coach-code-create-cancel'); await page.settle();
      expect([what, page.moves]).toEqual([what, []]);
    }
    say(name, 'all seven failures in sight, page still afterwards');
  });

  it('a good read between two failures: the line goes, and the next failure comes into view again', async () => {
    const page = await open(codes(), P(360, 640, 24, 56, 1)[1], BOXES);
    page.seat.y = 900; await fails.Rotate(page, 4); await page.settle(); expect(page.moves).toHaveLength(1);
    api.list.mockResolvedValue({ codes: [1, 2, 3, 4, 5, 6].map(code), tracking_note: '' });
    const pull = page.view.getByTestId('coach-codes-screen-scroll').props.refreshControl as { props: { onRefresh: () => Promise<void> } };
    await act(async () => { await pull.props.onRefresh(); }); await page.settle();
    expect(page.view.queryByTestId('coach-codes-banner')).toBeNull();
    page.seat.y = 900; page.moves.length = 0; await fails.Rotate(page, 4); await page.settle(); expect(page.moves).toHaveLength(1);
  });

  it.each(PHONES)('%s: the band of no connection comes after the line: how much of the line is left', async (name, phone) => {
    api.rotate.mockRejectedValue(lost());
    for (const from of [0, 900]) {
      const page = await open(codes(), phone, BOXES);
      page.seat.y = from; await fails.Rotate(page, 4); await page.settle();
      const before = page.seen('coach-codes-banner'); await page.band(true);
      say('BAND codes', name, 'from', String(from), before, 'then', page.seen('coach-codes-banner'), 'glass', page.glass(), 'moves', page.moves);
      await page.view.unmount();
    }
  });
});

describe('Bulk invite: the answer', () => {
  it.each(PHONES)('%s: in sight whole after Send, the second one too, and what is left when the band comes after it', async (name, phone) => {
    for (const rows of [3, 30]) for (const [what, err] of [['no answer', lost()], ['refused', refused(429)]] as const) {
      mockBulk.mockReset().mockRejectedValue(err);
      const page = await open(<BulkInviteScreen />, phone, ['bulk-send-failed']);
      await fireEvent.changeText(page.view.getByTestId('bulk-paste-input'), Array.from({ length: rows }, (_, i) => `client${i}@example.com`).join('\n')); await page.settle();
      const out: unknown[] = [];
      for (const round of [1, 2]) {
        page.seat.y = 0; page.moves.length = 0;
        await press(page, 'bulk-submit'); await waitFor(() => expect(page.view.getByTestId('bulk-send-failed')).toBeTruthy()); await page.settle();
        const a = page.seen('bulk-send-failed'); const g = page.glass();
        expect([round, page.moves.length, a.foot <= g.foot, a.top >= g.top]).toEqual([round, 1, true, true]);
        out.push([a, g]);
      }
      page.moves.length = 0; await page.band(true);
      out.push(['band', page.seen('bulk-send-failed'), page.glass(), page.moves]);
      say('BULK', name, String(rows), what, out);
      await page.view.unmount();
    }
  });
});

const drawn = async (page: React.ReactElement, phone: Phone) => {
  Dimensions.set({ window: { width: phone.width, height: phone.height, scale: 3, fontScale: phone.fontScale } });
  const view = await render(<SafeAreaInsetsContext.Provider value={{ top: phone.top, bottom: 0, left: 0, right: 0 }}>{page}</SafeAreaInsetsContext.Provider>);
  await act(async () => undefined); return view;
};
const lay = (view: RenderResult, phone: Phone) => { const t = view.toJSON() as unknown as Part | Part[]; return onPhone(Array.isArray(t) ? t : [t], phone); };
const at = (places: Placed[], id: string) => places.find((p) => p.part.props.testID === id)!;
const textIn = (places: Placed[], id: string) => { const mine = new Set(all(at(places, id).part)); return places.filter((p) => mine.has(p.part)).find((p) => p.part.type === 'Text')!; };
const alone = (part: Part, phone: Phone) => onPhone([{ type: 'View', props: { style: { flexDirection: 'row' } }, children: [part] }], { ...phone, width: 2000 }).find((p) => p.part.type === 'Text')!;

it('the pair of the form over a fine grid of widths and text sizes', async () => {
  const bad: unknown[] = []; const turns: Record<string, string[]> = {};
  const scales = [0.823, 0.882, 0.941, 1, 1.118, 1.15, 1.235, ...Array.from({ length: 18 }, (_, i) => 1.28 + i * 0.02), 1.786, 1.8, 2, 2.143, 2.643, 3.143, 3.571];
  for (const width of [320, 324, 328, 332, 336, 340, 344, 348, 352, 356, 360, 375, 384, 390, 393, 402, 411, 412, 430, 440]) for (const fontScale of scales) {
    const phone: Phone = { width, height: 844, top: 47, tab: 0, fontScale };
    const view = await drawn(<CoachCodesScreen navigation={nav} initial={{ codes: [], tracking_note: '' }} />, phone);
    await fireEvent.press(view.getByTestId('coach-code-create-open'));
    const places = lay(view, phone); const [form, cancel, create] = ['form', 'cancel', 'submit'].map((id) => at(places, `coach-code-create-${id}`));
    const word = textIn(places, 'coach-code-create-submit'); const free = alone(word.part, phone);
    const no = textIn(places, 'coach-code-create-cancel'); const noFree = alone(no.part, phone);
    const beside = cancel.y === create.y; const fs = fontScale.toFixed(3);
    if (word.width < free.width - 0.34) bad.push(['Create cut', width, fs, word.width, free.width]);
    if (no.height > noFree.height + 1) bad.push(['Cancel broken', width, fs, no.width, noFree.width]);
    if (create.x + create.width > form.x + form.width || cancel.x < form.x) bad.push(['outside', width, fs]);
    if (Math.min(cancel.height, create.height) < 44) bad.push(['low', width, fs]);
    if (!beside) (turns[width] ??= []).push(fs);
    await view.unmount();
  }
  say('GRID bad', bad); say('GRID turns', Object.entries(turns).map(([w, f]) => `${w}: ${f[0]} to ${f[f.length - 1]} (${f.length})`));
  expect(bad.filter((b) => (b as unknown[])[0] !== 'Cancel broken')).toEqual([]);
});

it('the filters at the small text sizes of an iPhone, and at every size', async () => {
  for (const width of [320, 390]) for (const fontScale of [0.823, 0.882, 0.941, 1, 1.118, 1.235, 1.353, 2.143, 3.571]) {
    const phone: Phone = { width, height: 844, top: 47, tab: 0, fontScale };
    const view = await drawn(<CoachInvitesScreen navigation={nav} />, phone); const places = lay(view, phone);
    say('FILTERS', String(width), String(fontScale), ['all', 'pending', 'accepted', 'expired'].map((f) => { const c = at(places, `coach-invites-filter-${f}`); return [Math.round((c.width + ((c.part.props.hitSlop as { right: number } | undefined)?.right ?? 0)) * 10) / 10, Math.round(c.height * 10) / 10, Math.round(c.y)]; }));
    await view.unmount();
  }
});
