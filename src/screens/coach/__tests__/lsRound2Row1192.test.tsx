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


describe('Codes: two failures in a row, before the phone has told where the first line stands', () => {
  it.each(PHONES)('%s: one line, one move to it, and none after that', async (_name, phone) => {
    const page = await open(codes(), phone, BOXES);
    page.seat.y = 1200; page.moves.length = 0;
    await fails.Share(page, 6); await fails.Share(page, 6); await fails.Pull(page, 0); // no layout is told between them
    await page.settle();
    expect(page.view.getAllByTestId('coach-codes-banner')).toHaveLength(1);
    const line = page.seen('coach-codes-banner'); const g = page.glass();
    expect([page.moves.length, line.top >= g.top, line.foot <= g.foot]).toEqual([1, true, true]);
    page.seat.y = 0; page.moves.length = 0;
    for (const on of [true, false, true, false]) await page.band(on);
    await press(page, 'coach-code-create-open'); await page.settle();
    expect(page.moves).toEqual([]);
  });

  it('a reader finds one alert with the new words, also when the second failure has the same ones, and the new box is its own', async () => {
    const page = await open(codes(), PHONES[0][1], BOXES);
    await fails.Share(page, 6); await page.settle(); const first = page.view.getByTestId('coach-codes-banner');
    await fails.Share(page, 6); await page.settle(); const second = page.view.getByTestId('coach-codes-banner');
    expect(second).not.toBe(first);
    expect([second.props.accessible, second.props.accessibilityRole]).toEqual([true, 'alert']);
    await fails.Rotate(page, 4); await page.settle();
    expect(page.view.queryByText(/share sheet/)).toBeNull();
    expect(page.view.getByText(/The code was not replaced/)).toBeTruthy();
  });
});
