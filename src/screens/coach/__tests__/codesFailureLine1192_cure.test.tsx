jest.mock('../CoachCodesScreen', () => jest.requireActual('../CoachCodesScreen_cure'));
/**
 * growth-project-mobile#1192, LS lens round 1, B1: a failure line that stands on Codes pulled the page to itself each time
 * its place changed, so the form a coach had just opened, or the answer in it, went out of sight. React Native sends
 * `layout` for a new place as well as for a new size (BaseViewEventEmitter.cpp compares the whole frame), so this file
 * sends it as the phone does: whenever the phone's own layout engine (testSupport/phoneScreen.ts) gives the box another frame.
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
jest.mock('../../../services/api', () => ({ __esModule: true, default: {}, coachApi: {} }));
jest.mock('react-native-view-shot', () => ({ captureRef: jest.fn() }));
jest.mock('expo-sharing', () => ({ shareAsync: jest.fn(), isAvailableAsync: jest.fn() }));

import CoachCodesScreen from '../CoachCodesScreen';

jest.setTimeout(300000);
type Phone = { width: number; height: number; fontScale: number; top: number };
const TAB_BAR = 100; // what the page itself counts for it
const api = jest.mocked(coachCodesApi);
const realWindow = Dimensions.get('window');
const code = (i: number): CoachCode => ({
  id: `row-${i}`, kind: 'invite_code', code: `TGP-CODE2${i}`, label: 'Front desk', status: 'active', issued_by_user_id: null,
  join_url: `https://app.example.test/join/${i}`, qr_payload: `https://app.example.test/join/${i}`, created_at: '2026-10-01T10:00:00Z',
  expires_at: null, revoked_at: null, max_uses: null, used_count: 0, signups_total: 9, signups_7d: 7, package: null, grant_mode: 'none', rotated_from: null, rotated_to: null,
});
const nav = { navigate: jest.fn(), goBack: jest.fn(), canGoBack: () => true } as never;

/** A page on a phone: laid out by the phone's engine, told of every new frame, and scrolled by its own scrollTo. */
async function open(page: React.ReactElement, phone: Phone, boxes: string[]) {
  Dimensions.set({ window: { width: phone.width, height: phone.height, scale: 3, fontScale: phone.fontScale } });
  const wrap = (top: number) => (
    <SafeAreaFrameContext.Provider value={{ x: 0, y: 0, width: phone.width, height: phone.height }}>
      <SafeAreaInsetsContext.Provider value={{ top, bottom: 0, left: 0, right: 0 }}>{page}</SafeAreaInsetsContext.Provider>
    </SafeAreaFrameContext.Provider>
  );
  const view: RenderResult = await render(wrap(phone.top));
  await act(async () => undefined);
  const told: Record<string, string> = {};
  const drawn: Record<string, unknown> = {}; // a box made anew is told its place, also when it stands where the old one stood
  let places: Placed[] = [];
  const seat = { y: 0 };
  const at = (id: string) => places.find((p) => p.part.props.testID === id);
  const parts = () => { const t = view.toJSON() as unknown as Part | Part[]; return Array.isArray(t) ? t : [t]; };
  jest.spyOn(View.prototype, 'measureInWindow').mockImplementation(function measure(this: { props: { testID?: string } }, done: (x: number, y: number, w: number, h: number) => void) {
    const p = at(String(this.props.testID))!;
    done(p.x, p.y - seat.y, p.width, p.height);
  } as never);
  const end = () => Math.max(0, Math.max(...places.map((p) => p.y + p.height)) + 48 - phone.height);
  jest.spyOn(ScrollView.prototype, 'scrollTo').mockImplementation(((to: { y: number }) => { seat.y = Math.min(Math.max(0, to.y), end()); }) as never);
  const settle = async () => {
    places = onPhone(parts(), { width: phone.width, height: phone.height, fontScale: phone.fontScale });
    for (const id of boxes) {
      const p = at(id);
      const frame = p ? { x: p.x, y: p.y, width: p.width, height: p.height } : null;
      if (!frame) { delete told[id]; continue; }
      const box = view.getByTestId(id);
      if (told[id] === JSON.stringify(frame) && drawn[id] === box) continue;
      told[id] = JSON.stringify(frame);
      drawn[id] = box;
      await fireEvent(box, 'layout', { nativeEvent: { layout: frame } });
    }
  };
  await settle();
  const seen = (id: string) => { const p = at(id)!; return { top: Math.round(p.y - seat.y), foot: Math.round(p.y + p.height - seat.y) }; };
  const setTop = async (top: number) => { await view.rerender(wrap(top)); await act(async () => undefined); await settle(); };
  return { view, seat, settle, seen, setTop };
}
const refused = () => Object.assign(new Error('x'), { isAxiosError: true, response: { status: 500, data: {} } });

beforeEach(() => {
  jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
  jest.spyOn(console, 'error').mockImplementation(() => undefined);
  api.signups.mockResolvedValue({ timezone: 'UTC', from: '', to: '', total: 0, today: 0, days: [], by_code: [] });
  api.rotate.mockRejectedValue(refused());
  api.create.mockRejectedValue(refused());
});
afterEach(() => { jest.restoreAllMocks(); Dimensions.set({ window: realWindow }); });

const BOXES = ['coach-codes-banner', 'coach-code-create-form'];
const codesPage = () => <CoachCodesScreen navigation={nav} initial={{ codes: [1, 2, 3, 4, 5, 6].map(code), tracking_note: 'Counts note.' }} />;
async function withFailureLine(phone: Phone) {
  const page = await open(codesPage(), phone, BOXES);
  await fireEvent.press(page.view.getByTestId('coach-code-rotate-TGP-CODE21'));
  await act(async () => { await fireEvent.press(page.view.getByTestId('coach-code-grace-0')); });
  await page.settle();
  const line = page.seen('coach-codes-banner');
  expect(line.top).toBeGreaterThanOrEqual(phone.top); // the answer itself is in sight, as the page means it
  expect(line.foot).toBeLessThanOrEqual(phone.height - TAB_BAR);
  page.seat.y = 0; // the coach is at the top of the page, where Create code stands
  return page;
}
const PHONES: Array<[string, Phone]> = [
  ['360 by 640, text at 100 percent', { width: 360, height: 640, fontScale: 1, top: 24 }],
  ['375 by 667, text at 100 percent', { width: 375, height: 667, fontScale: 1, top: 20 }],
  ['390 by 844, text at 100 percent', { width: 390, height: 844, fontScale: 1, top: 47 }],
  ['390 by 844, text at 130 percent', { width: 390, height: 844, fontScale: 1.3, top: 47 }],
];

describe('[cure] Codes: a failure line stands, and the coach goes on', () => {
  it.each(PHONES)('%s: Create code opens the form where the coach looks', async (_name, phone) => {
    const page = await withFailureLine(phone);
    await fireEvent.press(page.view.getByTestId('coach-code-create-open'));
    await page.settle();
    const form = page.seen('coach-code-create-form');
    expect(form.top).toBeGreaterThanOrEqual(phone.top);
  });

  it.each(PHONES)('%s: a wrong number is told where the coach looks', async (_name, phone) => {
    const page = await withFailureLine(phone);
    await fireEvent.press(page.view.getByTestId('coach-code-create-open'));
    await page.settle();
    page.seat.y = 0; // the coach has gone back up to the form
    await fireEvent.changeText(page.view.getByTestId('coach-code-create-days'), '400');
    await fireEvent.press(page.view.getByTestId('coach-code-create-submit'));
    await page.settle();
    const told = page.seen('coach-code-create-error');
    expect(told.top).toBeGreaterThanOrEqual(phone.top);
    expect(told.foot).toBeLessThanOrEqual(phone.height);
  });

  it.each([
    ['360 by 640', { width: 360, height: 640, fontScale: 1.3, top: 24 }],
    ['375 by 667', { width: 375, height: 667, fontScale: 1.3, top: 20 }],
  ])('%s, text at 130 percent: the line is in sight after the press, and the form after the next one', async (_name, phone) => {
    const page = await withFailureLine(phone);
    await fireEvent.press(page.view.getByTestId('coach-code-create-open'));
    await page.settle();
    expect(page.seat.y).toBe(0);
    expect(page.seen('coach-code-create-form').top).toBeGreaterThanOrEqual(phone.top);
  });

  it('the signal comes back, the offline band goes, and the page stays where the coach reads', async () => {
    const phone: Phone = { width: 390, height: 844, fontScale: 1, top: 0 }; // under the band the area has no top inset
    const page = await withFailureLine(phone);
    page.seat.y = 700; // down at the fourth code
    await page.setTop(47);
    expect(page.seat.y).toBe(700);
  });
});

describe('[cure] Codes: a second failure with the same words is a new one', () => {
  const PHONE = PHONES[0][1];
  const inSight = (page: Awaited<ReturnType<typeof open>>) => { const line = page.seen('coach-codes-banner'); return line.top >= PHONE.top && line.foot <= PHONE.height - TAB_BAR; };
  /** Fails twice from where the coach stands, with the same words, then the coach goes on with a new code. */
  async function twice(page: Awaited<ReturnType<typeof open>>, from: number, fail: () => Promise<void>) {
    for (const round of ['first', 'second']) {
      page.seat.y = from;
      await fail();
      await page.settle();
      expect([round, inSight(page)]).toEqual([round, true]);
    }
    page.seat.y = 0;
    await fireEvent.press(page.view.getByTestId('coach-code-create-open'));
    await page.settle();
    expect(page.seat.y).toBe(0); // the line has been seen: it does not take the page along
  }

  it('Share on a card far down', async () => {
    const page = await open(codesPage(), PHONE, BOXES);
    jest.spyOn(Share, 'share').mockRejectedValue(new Error('x'));
    await twice(page, 900, () => act(async () => { await fireEvent.press(page.view.getByTestId('coach-code-share-TGP-CODE25')); }));
    expect(page.view.getByText('The share sheet did not open. Copy the code instead: TGP-CODE25')).toBeTruthy();
  });

  it('a pull from the top with large text, where the line stands under the foot of the phone', async () => {
    const page = await open(codesPage(), { ...PHONE, fontScale: 2 }, BOXES);
    api.list.mockRejectedValue(refused());
    const pull = () => (page.view.getByTestId('coach-codes-screen-scroll').props.refreshControl as { props: { onRefresh: () => Promise<void> } }).props.onRefresh();
    await twice(page, 0, () => act(async () => { await pull(); }));
  });
});
