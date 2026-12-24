jest.mock('../CoachInvitesScreen', () => jest.requireActual('../CoachInvitesScreen_i2'));
/**
 * LO round 1 on growth-project-mobile#1192.
 * The B: on Invites the filter All is 40 points wide at normal text, on every phone; a thumb needs 44. Either cure turns this
 * green: a least width of 44, or a hitSlop at its right side (the row begins at its left side, and Android takes no touch
 * outside a parent). The four stay on one line from 360 wide, and no two touch areas lie over each other.
 * The C (second describe): on a phone 320 wide with text over 130 percent the word on the forest button Create is cut.
 * Sizes are those of the phone's own layout engine (testSupport/phoneScreen.ts).
 */
import React from 'react';
import { Alert, Dimensions } from 'react-native';
import { act, fireEvent, render, type RenderResult } from '@testing-library/react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { coachCodesApi, type CoachCode } from '../../../api/coachCodesApi';
import type { Invite } from '../../../types/invites';
import { onPhone, type Part, type Placed } from '../../../testSupport/phoneScreen';

// Icons as boxes of their own size: a test can name them and the engine gives them room.
jest.mock('@expo/vector-icons', () => {
  const R = jest.requireActual('react');
  const { View: V } = jest.requireActual('react-native');
  const Ionicons = ({ name, size, color }: { name: string; size: number; color: string }) => R.createElement(V, { testID: `icon-${name}`, iconColor: color, style: { width: size, height: size } });
  Ionicons.glyphMap = {};
  return { Ionicons };
});
jest.mock('../../../components/StatusBarBand', () => {
  const R = jest.requireActual('react');
  const { View: V } = jest.requireActual('react-native');
  return { ForestStatusBar: () => R.createElement(V, { testID: 'forest-status-bar' }), useStatusBarBand: () => undefined };
});
jest.mock('../../../api/coachCodesApi', () => ({
  ...jest.requireActual('../../../api/coachCodesApi'),
  coachCodesApi: { list: jest.fn(), signups: jest.fn(), create: jest.fn(), rotate: jest.fn(), revoke: jest.fn() },
}));
const mockInvites = { listInvites: jest.fn(), resendInvite: jest.fn(), revokeInvite: jest.fn() };
jest.mock('../../../api/invites', () => ({ invitesApi: {
  listInvites: (...a: unknown[]) => mockInvites.listInvites(...a), resendInvite: (...a: unknown[]) => mockInvites.resendInvite(...a), revokeInvite: (...a: unknown[]) => mockInvites.revokeInvite(...a),
} }));
jest.mock('../../../services/api', () => ({ __esModule: true, default: {}, coachApi: {} }));
jest.mock('../InviteCodesScreen', () => () => null);
jest.mock('react-native-view-shot', () => ({ captureRef: jest.fn().mockResolvedValue('file:///tmp/qr.png') }));
jest.mock('expo-sharing', () => ({ shareAsync: jest.fn(), isAvailableAsync: jest.fn().mockResolvedValue(true) }));
jest.mock('expo-clipboard', () => ({ setStringAsync: jest.fn() }));
jest.mock('../../../utils/haptics', () => ({ mediumTap: jest.fn(), successTap: jest.fn(), warningTap: jest.fn() }));

import CoachCodesEntry from '../CoachCodesEntry';
import CoachInvitesScreen from '../CoachInvitesScreen';

jest.setTimeout(300000); // the engine is built once, by the first layout case

type Phone = { width: number; height: number; fontScale: number; top: number };
const phoneName = (p: Phone): [string, Phone] => [`${p.width} by ${p.height}, text at ${p.fontScale * 100} percent`, p];
const realWindow = Dimensions.get('window');
const api = jest.mocked(coachCodesApi);

const code = (over: Partial<CoachCode> = {}): CoachCode => ({
  id: 'row-1', kind: 'invite_code', code: 'TGP-FRNT234', label: 'Front desk', status: 'active', issued_by_user_id: null,
  join_url: 'https://app.example.test/join/TGP-FRNT234', qr_payload: 'https://app.example.test/join/TGP-FRNT234', created_at: '2026-10-01T10:00:00Z',
  expires_at: null, revoked_at: null, max_uses: null, used_count: 0, signups_total: 9, signups_7d: 7, package: null, grant_mode: 'none', rotated_from: null, rotated_to: null, ...over,
});
const invite = (over: Partial<Invite> = {}): Invite => ({ id: 'i1', code: 'TGP-AAA2345', clientEmail: 'amy@example.org', status: 'PENDING', createdAt: new Date(Date.now() - 12 * 86_400_000).toISOString(), lastEmailStatus: 'DELIVERED', ...over });

const makeNav = () => ({ navigate: jest.fn(), goBack: jest.fn(), canGoBack: () => true, addListener: () => () => undefined });
async function show(page: React.ReactElement, phone: Phone): Promise<RenderResult> {
  Dimensions.set({ window: { width: phone.width, height: phone.height, scale: 3, fontScale: phone.fontScale } });
  const view = await render(
    <SafeAreaProvider initialMetrics={{ frame: { x: 0, y: 0, width: phone.width, height: phone.height }, insets: { top: phone.top, bottom: 0, left: 0, right: 0 } }}>{page}</SafeAreaProvider>,
  );
  await act(async () => undefined);
  return view;
}
const codes = (nav = makeNav()) => <CoachCodesEntry navigation={nav as never} />;
const invites = (nav = makeNav()) => <CoachInvitesScreen navigation={nav as never} />;

const partsOf = (view: RenderResult) => { const t = view.toJSON() as unknown as Part | Part[]; return Array.isArray(t) ? t : [t]; };
const all = (p: Part | string): Part[] => (typeof p === 'string' ? [] : [p, ...(p.children ?? []).flatMap(all)]);
const lay = (view: RenderResult, phone: Phone) => onPhone(partsOf(view), phone);
const at = (places: Placed[], id: string) => places.find((p) => p.part.props.testID === id)!;
const right = (p: Placed) => p.x + p.width;
/** The placed parts inside the placed part with this testID. */
const within_ = (places: Placed[], id: string) => { const mine = new Set(all(at(places, id).part)); return places.filter((p) => mine.has(p.part)); };

beforeEach(() => {
  jest.clearAllMocks();
  jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
  api.list.mockReset().mockResolvedValue({ codes: [code({ id: 'coach-link', kind: 'coach_link', code: 'TGP-LNKK234', label: null, signups_total: 0 }), code()], tracking_note: 'Counts note.' });
  api.signups.mockReset().mockResolvedValue({ timezone: 'UTC', from: '', to: '', total: 0, today: 0, days: [], by_code: [] });
  mockInvites.listInvites.mockReset().mockResolvedValue([invite()]);
  mockInvites.resendInvite.mockReset();
  mockInvites.revokeInvite.mockReset();
});
afterEach(() => {
  jest.restoreAllMocks();
  Dimensions.set({ window: realWindow });
});

type Slop = { left: number; right: number };
const slop = (p: Placed): Slop => { const h = p.part.props.hitSlop as number | Partial<Slop> | undefined; return typeof h === 'number' ? { left: h, right: h } : { left: 0, right: 0, ...(h ?? {}) }; };
const FILTERS = ['all', 'pending', 'accepted', 'expired'];
const SIZES: Phone[] = [320, 360, 375, 390, 430].flatMap((width) => [1, 1.15, 1.3, 2].map((fontScale) => ({ width, height: 844, fontScale, top: 47 })));

describe('[i2] B: every filter of Invites is 44 by 44 to a thumb', () => {
  it.each(SIZES.map(phoneName))('on %s, whichever is picked', async (_name, phone) => {
    const view = await show(invites(), phone);
    for (const picked of FILTERS) {
      await fireEvent.press(view.getByTestId(`coach-invites-filter-${picked}`));
      const chips = FILTERS.map((f) => at(lay(view, phone), `coach-invites-filter-${f}`));
      expect(chips.map((c, i) => [FILTERS[i], Math.round(c.width + slop(c).left + slop(c).right) >= 44, Math.round(c.height) >= 44])).toEqual(FILTERS.map((f) => [f, true, true]));
      chips.forEach((a, i) => chips.slice(i + 1).filter((b) => Math.abs(b.y - a.y) < 1).forEach((b) => expect(right(a) + slop(a).right).toBeLessThanOrEqual(b.x - slop(b).left + 0.5)));
      if (phone.width >= 360 && phone.fontScale === 1) expect(new Set(chips.map((c) => Math.round(c.y))).size).toBe(1);
    }
  });
});

describe('[i2] C: the word on the forest button of the form is read whole', () => {
  it.each(SIZES.map(phoneName))('Create on %s', async (_name, phone) => {
    const view = await show(codes(), phone);
    await fireEvent.press(view.getByTestId('coach-code-create-open'));
    const word = within_(lay(view, phone), 'coach-code-create-submit').find((p) => p.part.type === 'Text')!;
    // The same word with all the room it wants.
    const free = onPhone([{ type: 'View', props: { style: { flexDirection: 'row' } }, children: [word.part] }], { ...phone, width: 1000 }).find((p) => p.part.type === 'Text')!;
    expect(word.width).toBeGreaterThanOrEqual(free.width - 0.5);
  });
});
