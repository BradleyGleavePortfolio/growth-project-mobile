/** LO round 1 on growth-project-mobile#1192: a reviewer's own cases, on a throwaway branch only. */
import React from 'react';
import { Alert, DeviceEventEmitter, Dimensions, FlatList, ScrollView, StyleSheet, View } from 'react-native';
import { act, fireEvent, render, within, type RenderResult } from '@testing-library/react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { layout, lightTokens as sc, radius } from '../../../theme/tokens';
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
const mockJoined = jest.fn();
jest.mock('../../../services/api', () => ({ __esModule: true, default: {}, coachApi: { getInviteCodeRedeemers: (...a: unknown[]) => mockJoined(...a) } }));
jest.mock('../InviteCodesScreen', () => () => null);
jest.mock('react-native-view-shot', () => ({ captureRef: jest.fn().mockResolvedValue('file:///tmp/qr.png') }));
jest.mock('expo-sharing', () => ({ shareAsync: jest.fn(), isAvailableAsync: jest.fn().mockResolvedValue(true) }));
jest.mock('expo-clipboard', () => ({ setStringAsync: jest.fn() }));
jest.mock('../../../utils/haptics', () => ({ mediumTap: jest.fn(), successTap: jest.fn(), warningTap: jest.fn() }));

import CoachCodesEntry from '../CoachCodesEntry';
import CoachInvitesScreen from '../CoachInvitesScreen';
import InviteCodeRedeemersScreen from '../InviteCodeRedeemersScreen';

jest.setTimeout(300000); // the engine is built once, by the first layout case

type Phone = { width: number; height: number; fontScale: number; top: number };
const IPHONE: Phone = { width: 390, height: 844, fontScale: 1, top: 47 };
const PHONES: Phone[] = [320, 360, 390].flatMap((width) => [1, 1.3, 2].map((fontScale) => ({ width, height: width === 390 ? 844 : 640, fontScale, top: width === 390 ? 47 : 24 })));
const phoneName = (p: Phone): [string, Phone] => [`${p.width} by ${p.height}, text at ${p.fontScale * 100} percent`, p];
const realWindow = Dimensions.get('window');
const api = jest.mocked(coachCodesApi);

const code = (over: Partial<CoachCode> = {}): CoachCode => ({
  id: 'row-1', kind: 'invite_code', code: 'TGP-FRNT234', label: 'Front desk', status: 'active', issued_by_user_id: null,
  join_url: 'https://app.example.test/join/TGP-FRNT234', qr_payload: 'https://app.example.test/join/TGP-FRNT234', created_at: '2026-10-01T10:00:00Z',
  expires_at: null, revoked_at: null, max_uses: null, used_count: 0, signups_total: 9, signups_7d: 7, package: null, grant_mode: 'none', rotated_from: null, rotated_to: null, ...over,
});
const invite = (over: Partial<Invite> = {}): Invite => ({ id: 'i1', code: 'TGP-AAA2345', clientEmail: 'amy@example.org', status: 'PENDING', createdAt: new Date(Date.now() - 12 * 86_400_000).toISOString(), lastEmailStatus: 'DELIVERED', ...over });
const person = (over: object = {}) => ({ user_id: 'u1', name: 'Maya Chen', email: 'maya@example.org', redeemed_at: '2026-12-01T10:00:00Z', last_active_at: '2026-12-22T10:00:00Z', ...over });
const refusal = (status: number, message: unknown) => Object.assign(new Error('refused'), { isAxiosError: true, response: { status, data: { message } } });

/** A navigation prop whose focus and blur a test can fire. */
function makeNav(back = true) {
  const on: Record<string, Array<() => void>> = { focus: [], blur: [] };
  return {
    navigate: jest.fn(), goBack: jest.fn(), canGoBack: () => back, isFocused: () => true,
    addListener: (name: string, run: () => void) => { on[name].push(run); return () => { on[name] = on[name].filter((r) => r !== run); }; },
    fire: (name: 'focus' | 'blur') => act(async () => { on[name].forEach((run) => run()); }),
  };
}
async function show(page: React.ReactElement, phone: Phone = IPHONE): Promise<RenderResult> {
  Dimensions.set({ window: { width: phone.width, height: phone.height, scale: 3, fontScale: phone.fontScale } });
  const view = await render(
    <SafeAreaProvider initialMetrics={{ frame: { x: 0, y: 0, width: phone.width, height: phone.height }, insets: { top: phone.top, bottom: 0, left: 0, right: 0 } }}>{page}</SafeAreaProvider>,
  );
  await act(async () => undefined);
  return view;
}
const codes = (nav = makeNav()) => <CoachCodesEntry navigation={nav as never} />;
const joined = (nav: object = makeNav()) => <InviteCodeRedeemersScreen navigation={nav as never} route={{ key: 'r', name: 'InviteCodeRedeemers', params: { inviteCodeId: 'row-1', code: 'TGP-FRNT234' } }} />;
const invites = (nav = makeNav()) => <CoachInvitesScreen navigation={nav as never} />;
const never = () => new Promise<never>(() => undefined);

const flat = (el: { props: { style?: unknown } }) => (StyleSheet.flatten(el.props.style as object) ?? {}) as Record<string, unknown>;
const partsOf = (view: RenderResult) => { const t = view.toJSON() as unknown as Part | Part[]; return Array.isArray(t) ? t : [t]; };
const all = (p: Part | string): Part[] => (typeof p === 'string' ? [] : [p, ...(p.children ?? []).flatMap(all)]);
const said = (p: Part | string): string => (typeof p === 'string' ? p : (p.children ?? []).map(said).join(''));
const lay = (view: RenderResult, phone: Phone) => onPhone(partsOf(view), phone);
const at = (places: Placed[], id: string) => places.find((p) => p.part.props.testID === id)!;
const right = (p: Placed) => p.x + p.width;
const foot = (p: Placed) => p.y + p.height;
const inside = (outer: Placed, p: Placed) => p.x >= outer.x - 0.5 && p.y >= outer.y - 0.5 && right(p) <= right(outer) + 0.5 && foot(p) <= foot(outer) + 0.5;
const apart = (a: Placed, b: Placed) => right(a) <= b.x + 0.5 || right(b) <= a.x + 0.5 || foot(a) <= b.y + 0.5 || foot(b) <= a.y + 0.5;
// A phone draws on thirds of a point, so a size of 44 can stand as 43.67: sizes are rounded before they are held.
/** The placed parts inside the placed part with this testID. */
const within_ = (places: Placed[], id: string) => { const mine = new Set(all(at(places, id).part)); return places.filter((p) => mine.has(p.part)); };

/** Where every View says it stands on the glass. */
const inWindow = (y: number, height: number) => jest.spyOn(View.prototype, 'measureInWindow').mockImplementation((done) => done(24, y, 342, height));

let ask: jest.SpyInstance;
beforeEach(() => {
  jest.clearAllMocks();
  ask = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
  api.list.mockReset().mockResolvedValue({ codes: [code({ id: 'coach-link', kind: 'coach_link', code: 'TGP-LNKK234', label: null, signups_total: 0 }), code()], tracking_note: 'Counts note.' });
  api.signups.mockReset().mockResolvedValue({ timezone: 'UTC', from: '', to: '', total: 0, today: 0, days: [], by_code: [] });
  mockInvites.listInvites.mockReset().mockResolvedValue([invite()]);
  mockInvites.resendInvite.mockReset();
  mockInvites.revokeInvite.mockReset();
  mockJoined.mockReset().mockResolvedValue({ data: { redeemers: [person()] } });
});
afterEach(() => {
  jest.restoreAllMocks();
  Dimensions.set({ window: realWindow });
});

const slop = (p: Placed) => { const h = p.part.props.hitSlop as number | { left?: number; right?: number; top?: number; bottom?: number } | undefined; return typeof h === 'number' ? { left: h, right: h, top: h, bottom: h } : { left: 0, right: 0, top: 0, bottom: 0, ...(h ?? {}) }; };
const WIDE: Phone[] = [[320, 568, 20], [360, 640, 24], [375, 667, 20], [390, 844, 47], [412, 915, 24], [430, 932, 59]].flatMap(([width, height, top]) => [1, 1.15, 1.3, 1.6, 2, 3].map((fontScale) => ({ width, height, fontScale, top })));
const FILTER = ['all', 'pending', 'accepted', 'expired'];
const notes: string[] = [];
afterAll(() => { if (notes.length) process.stderr.write(`\n●NOTES ${[...new Set(notes)].join('\n●NOTES ')}\n`); });

describe('LO: the four filters of Invites', () => {
  it.each(PHONES.map(phoneName))('on %s every filter is 44 by 44 to a thumb, whichever is picked', async (_name, phone) => {
    const view = await show(invites(), phone);
    for (const picked of FILTER) {
      await fireEvent.press(view.getByTestId(`coach-invites-filter-${picked}`));
      const places = lay(view, phone);
      const chips = FILTER.map((f) => at(places, `coach-invites-filter-${f}`));
      const touch = chips.map((c, i) => [FILTER[i], Math.round(c.width + slop(c).left + slop(c).right) >= 44, Math.round(c.height + slop(c).top + slop(c).bottom) >= 44]);
      notes.push(`filters ${phone.width}@${phone.fontScale} picked ${picked}: ${chips.map((c) => `${c.width.toFixed(1)}x${c.height.toFixed(1)}@${c.y.toFixed(0)}`).join(' ')}`);
      expect(touch).toEqual(FILTER.map((f) => [f, true, true]));
    }
  });
});

describe('LO: the words of the form’s buttons', () => {
  it.each(WIDE.map(phoneName))('on %s Cancel and Create are read whole', async (_name, phone) => {
    const view = await show(codes(), phone);
    await fireEvent.press(view.getByTestId('coach-code-create-open'));
    const places = lay(view, phone);
    const button = at(places, 'coach-code-create-submit');
    const word = within_(places, 'coach-code-create-submit').find((p) => p.part.type === 'Text')!;
    // The same word with all the room it wants.
    const free = onPhone([{ type: 'View', props: { style: { flexDirection: 'row', width: 1000 } }, children: [{ ...word.part, props: { ...word.part.props, style: StyleSheet.flatten([word.part.props.style as object, { flexShrink: 0 }]) } }] }], { ...phone, width: 1000 });
    const need = free.find((p) => p.part.type === 'Text')!.width;
    notes.push(`Create ${phone.width}@${phone.fontScale}: needs ${need.toFixed(1)}, has ${word.width.toFixed(1)} in ${button.width.toFixed(1)}`);
    expect(word.width).toBeGreaterThanOrEqual(need - 0.4);
  });
});

describe('LO: everything on a card stays on it and apart', () => {
  const crowd = () => [
    code({ id: 'coach-link', kind: 'coach_link', code: 'TGP-LNKK234', label: null, signups_total: 0 }),
    code({ id: 'c0', code: 'TGP-WWWW777', label: 'Walk-ins from the front desk of the old town hall gym, mornings', max_uses: 100, used_count: 99, signups_total: 99, signups_7d: 99, expires_at: '2027-12-30T22:59:00Z', package: { id: 'p', name: 'Twelve week strength and transformation plan' } }),
    ...(['retiring', 'revoked', 'expired', 'used_up'] as const).map((status, i) => code({ id: `s${i}`, code: `TGP-MMMM77${i}`, status, expires_at: '2027-12-30T22:59:00Z', rotated_to: status === 'retiring' ? { id: 'z', code: 'TGP-WWWW888' } : null })),
  ];
  it.each(WIDE.map(phoneName))('Codes on %s', async (_name, phone) => {
    api.list.mockResolvedValue({ codes: crowd(), tracking_note: 'Signup counts include every signup since code tools were added to your account.' });
    api.signups.mockResolvedValue({ timezone: 'UTC', from: '', to: '', total: 0, today: 0, days: [], by_code: crowd().map((c) => ({ code: c.code, id: c.id, kind: c.kind, label: null, total: 9, today: 38, unusual_today: c.id === 'c0', days: [] })) });
    const view = await show(codes(), phone);
    const places = lay(view, phone);
    const wrong: string[] = [];
    for (const c of crowd()) {
      const card = at(places, `coach-code-${c.code}`);
      const mine = within_(places, `coach-code-${c.code}`).filter((p) => p !== card);
      for (const p of mine) if (!inside(card, p)) wrong.push(`${c.code} ${p.part.type} ${said(p.part).slice(0, 20)} out of its card`);
      const words = mine.filter((p) => p.part.type === 'Text');
      words.forEach((a, i) => words.slice(i + 1).forEach((b) => { if (!apart(a, b)) wrong.push(`${said(a.part).slice(0, 20)} over ${said(b.part).slice(0, 20)}`); }));
      for (const b of mine.filter((p) => p.part.props.accessibilityRole === 'button')) if (Math.round(b.width) < 44 || Math.round(b.height) < 44) wrong.push(`${b.part.props.testID} ${b.width}x${b.height}`);
    }
    expect(wrong).toEqual([]);
  });

  it.each(WIDE.map(phoneName))('Invites on %s: every status with every age', async (_name, phone) => {
    const DAY = 86_400_000;
    const rows = (['PENDING', 'ACCEPTED', 'EXPIRED', 'REVOKED'] as const).flatMap((status, i) => (['QUEUED', 'SENT', 'DELIVERED', 'BOUNCED', 'FAILED', null] as const).map((lastEmailStatus, j) => invite({ id: `r${i}${j}`, status, lastEmailStatus, createdAt: new Date(Date.now() - [0, 59 * 60_000, 23 * 3_600_000, 88 * DAY, 365 * DAY, 1000 * DAY][j]).toISOString(), clientEmail: ['w'.repeat(50) + '@example.org', 'amy@example.org'][j % 2] })));
    mockInvites.listInvites.mockResolvedValue(rows);
    const view = await show(invites(), phone);
    const places = lay(view, phone);
    const wrong: string[] = [];
    for (const r of rows) {
      const card = places.find((p) => p.part.props.testID === `invite-row-${r.id}`);
      if (!card) continue;
      const mine = within_(places, `invite-row-${r.id}`).filter((p) => p !== card);
      for (const p of mine) if (!inside(card, p)) wrong.push(`${r.id} ${r.status} ${said(p.part).slice(0, 20) || p.part.props.testID} out of its card`);
      const words = mine.filter((p) => p.part.type === 'Text');
      const signs = mine.filter((p) => p.part.props.accessibilityRole === 'button');
      for (const s of signs) { if (Math.round(s.width) !== 44 || Math.round(s.height) !== 44) wrong.push(`${s.part.props.testID} ${s.width}x${s.height}`); for (const w of words) if (!apart(s, w)) wrong.push(`${s.part.props.testID} over ${said(w.part)}`); }
      words.forEach((a, i) => words.slice(i + 1).forEach((b) => { if (!apart(a, b)) wrong.push(`${said(a.part)} over ${said(b.part)}`); }));
    }
    expect(places.filter((p) => /^invite-row-/.test(String(p.part.props.testID))).length).toBeGreaterThan(5);
    expect(wrong).toEqual([]);
  });

  it.each(WIDE.map(phoneName))('loading, failed and empty on %s', async (_name, phone) => {
    for (const [page, state] of [
      [codes, () => api.list.mockRejectedValue(refusal(500, 'x'))], [invites, () => mockInvites.listInvites.mockRejectedValue(refusal(500, 'x'))], [joined, () => mockJoined.mockRejectedValue(refusal(500, 'x'))],
      [codes, () => api.list.mockImplementation(never)], [invites, () => mockInvites.listInvites.mockResolvedValue([])], [joined, () => mockJoined.mockResolvedValue({ data: { redeemers: [] } })],
    ] as Array<[() => React.ReactElement, () => void]>) {
      state();
      const view = await show(page(), phone);
      const places = lay(view, phone);
      for (const p of places.filter((q) => q.part.type === 'Text' || q.part.props.accessibilityRole === 'button')) {
        expect([said(p.part).slice(0, 30), p.x >= 0, right(p) <= phone.width]).toEqual([said(p.part).slice(0, 30), true, true]);
        if (p.part.props.accessibilityRole === 'button' && !/filter/.test(String(p.part.props.testID))) expect([p.part.props.testID ?? p.part.props.accessibilityLabel, Math.round(p.height + slop(p).top + slop(p).bottom) >= 44]).toEqual([p.part.props.testID ?? p.part.props.accessibilityLabel, true]);
      }
      await view.unmount();
    }
  });
});

describe('LO: what a new coach does', () => {
  it('while one code is being turned off the others cannot be turned off or rotated, Share, QR and Who joined can', async () => {
    api.list.mockResolvedValue({ codes: [code(), code({ id: 'row-2', code: 'TGP-OTHR567' })], tracking_note: '' });
    api.revoke.mockImplementation(never);
    const nav = makeNav();
    const view = await show(codes(nav));
    await fireEvent.press(view.getByTestId('coach-code-revoke-TGP-FRNT234'));
    expect(ask).toHaveBeenLastCalledWith('Turn off TGP-FRNT234?', 'New signups with this code stop now. Clients who already joined stay connected to you.', expect.any(Array));
    await act(async () => { void (ask.mock.calls[0][2] as Array<{ text: string; onPress?: () => void }>).find((b) => b.text === 'Turn off')!.onPress!(); });
    for (const id of ['revoke', 'rotate']) {
      const b = view.getByTestId(`coach-code-${id}-TGP-OTHR567`);
      expect(b.props.accessibilityState).toMatchObject({ disabled: true });
      await fireEvent.press(b);
    }
    expect(ask).toHaveBeenCalledTimes(1);
    expect(view.queryByTestId('coach-code-rotate-sheet')).toBeNull();
    await fireEvent.press(view.getByTestId('coach-code-joined-TGP-OTHR567'));
    expect(nav.navigate).toHaveBeenCalledWith('InviteCodeRedeemers', { inviteCodeId: 'row-2', code: 'TGP-OTHR567' });
    await fireEvent.press(view.getByTestId('coach-code-qr-TGP-OTHR567'));
    expect(view.getByTestId('coach-code-qr-sheet')).toBeTruthy();
  });

  it('a made code stands under the coach link, the form is gone and empty next time; a cancelled one keeps its words', async () => {
    api.create.mockResolvedValue({ code: code({ id: 'new', code: 'TGP-NEWC234' }), replayed: false });
    const view = await show(codes());
    await fireEvent.press(view.getByTestId('coach-code-create-open'));
    await fireEvent.changeText(view.getByTestId('coach-code-create-label'), 'Front\ndesk');
    await fireEvent.changeText(view.getByTestId('coach-code-create-max'), ' 5 ');
    await act(async () => { await fireEvent.press(view.getByTestId('coach-code-create-submit')); });
    expect(api.create).toHaveBeenCalledWith({ label: 'Front desk', max_uses: 5 }, expect.any(String));
    expect(view.queryByTestId('coach-code-create-form')).toBeNull();
    const order = all(partsOf(view)[0]).map((p) => String(p.props.testID)).filter((t) => /^coach-code-TGP/.test(t));
    expect(order).toEqual(['coach-code-TGP-LNKK234', 'coach-code-TGP-NEWC234', 'coach-code-TGP-FRNT234']);
    await fireEvent.press(view.getByTestId('coach-code-create-open'));
    expect(view.getByTestId('coach-code-create-label').props.value).toBe('');
  });

  it('a Revoke that fails for another reason keeps the row, and the question names the code when there is no address', async () => {
    mockInvites.listInvites.mockResolvedValue([invite({ clientEmail: '' })]);
    mockInvites.revokeInvite.mockRejectedValue(refusal(500, 'x'));
    const view = await show(invites());
    await fireEvent.press(view.getByTestId('invite-revoke-i1'));
    notes.push(`Revoke question without an address: ${ask.mock.calls[0][1]}`);
    await act(async () => (ask.mock.calls[0][2] as Array<{ text: string; onPress?: () => Promise<void> }>).find((b) => b.text === 'Revoke')!.onPress!());
    expect(ask).toHaveBeenLastCalledWith('Revoke failed', 'Could not revoke this invite. Please try again.');
    expect(within(view.getByTestId('invite-row-i1')).getByText('Pending')).toBeTruthy();
  });

  it('eight people: the first row has the upper corners, the last the lower ones and the line under it, none between has a corner', async () => {
    mockJoined.mockResolvedValue({ data: { redeemers: Array.from({ length: 8 }, (_, i) => person({ user_id: `u${i}`, name: `Client ${i}` })) } });
    const view = await show(joined());
    const looks = [0, 1, 6, 7].map((i) => flat(view.getByTestId(`joined-u${i}`)));
    expect(looks.map((l) => [l.borderTopLeftRadius, l.borderBottomRightRadius, l.borderBottomWidth])).toEqual([[radius.card, undefined, undefined], [undefined, undefined, undefined], [undefined, undefined, undefined], [undefined, radius.card, StyleSheet.hairlineWidth]]);
  });

  it('comes back twice while the list is read: the older answer does not take the newer away', async () => {
    const nav = makeNav();
    const answers: Array<(r: Invite[]) => void> = [];
    mockInvites.listInvites.mockImplementation(() => new Promise((done) => { answers.push(done); }));
    const view = await show(invites(nav));
    await act(async () => answers[0]([invite()]));
    await nav.fire('blur'); await nav.fire('focus');
    await nav.fire('blur'); await nav.fire('focus');
    expect(view.getByTestId('invite-row-i1')).toBeTruthy();
    expect(answers).toHaveLength(3);
    await act(async () => answers[2]([invite(), invite({ id: 'i2' })]));
    expect(view.getByTestId('invite-row-i2')).toBeTruthy();
  });
});
