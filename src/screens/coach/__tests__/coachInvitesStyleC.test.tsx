/**
 * COACH-INVITES-C-M: Codes, Who joined and Invites in Style C (K1). The green top and Back in every state, the green
 * over the page on a pull, today's words, labels and testIDs, an empty sentence that is read again before it is said,
 * the answers a refused Revoke or Resend gives, and the rows as the phone's own layout engine places them
 * (testSupport/phoneScreen.ts). What each action does is held by CoachCodesScreen.test.tsx and coachInvitesScreen.test.tsx.
 */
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

describe('the green top', () => {
  const states: Array<[string, () => void]> = [
    ['while it loads', () => { api.list.mockImplementation(never); }],
    ['when it fails', () => { api.list.mockRejectedValue(new Error('Network Error')); }],
    ['over the list', () => undefined],
  ];
  /** The first thing in the scroll area, as drawn: green, Back, title and sentence. */
  const topOf = (view: RenderResult) => all(partsOf(view)[0]).find((p) => flat(p).backgroundColor === sc.surface.masthead && flat(p).borderBottomLeftRadius === radius.sheet)!;

  it('Codes has the same top while it loads, when it fails and over the list, so nothing moves when the list arrives', async () => {
    const tops: string[] = [];
    for (const [, state] of states) {
      state();
      const nav = makeNav();
      const view = await show(codes(nav));
      const top = topOf(view);
      expect(said(top)).toBe('Invite codesShare a code, its link or its QR. Clients who join with it are connected to you.');
      tops.push(JSON.stringify(top));
      expect(flat(top).paddingTop).toBe(IPHONE.top + layout.statusBarGap);
      const title = view.getByText('Invite codes');
      expect(title.props.accessibilityRole).toBe('header');
      expect(flat(title)).toMatchObject({ fontFamily: 'CormorantGaramond_400Regular', fontSize: 40, color: sc.textOnAccent });
      expect(view.getAllByTestId('forest-status-bar')).toHaveLength(1);
      const back = view.getByTestId('coach-codes-back');
      expect(back.props.accessibilityLabel).toBe('Back');
      await fireEvent.press(back);
      expect(nav.goBack).toHaveBeenCalledTimes(1);
      await view.unmount();
      api.list.mockReset().mockResolvedValue({ codes: [code()], tracking_note: 'Counts note.' });
    }
    expect(new Set(tops).size).toBe(1);
  });

  it.each(states)('Codes has no Back without a page to go back to, %s', async (_name, state) => {
    state();
    const view = await show(codes(makeNav(false)));
    expect(view.getByText('Invite codes')).toBeTruthy();
    expect(view.queryByTestId('coach-codes-back')).toBeNull();
  });

  it.each([
    ['loading', () => mockJoined.mockImplementation(never)], ['failed', () => mockJoined.mockRejectedValue(new Error('x'))], ['not found', () => mockJoined.mockRejectedValue(refusal(404, 'x'))],
    ['nobody yet', () => mockJoined.mockResolvedValue({ data: { redeemers: [] } })], ['one person', () => undefined],
  ] as Array<[string, () => void]>)('Who joined, %s: the title, the code under it and Back', async (_name, state) => {
    state();
    const nav = makeNav();
    const view = await show(joined(nav));
    expect(said(topOf(view))).toBe('Who joinedTGP-FRNT234');
    expect(view.getByText('Who joined').props.accessibilityRole).toBe('header');
    expect(view.getAllByTestId('forest-status-bar')).toHaveLength(1);
    await fireEvent.press(view.getByLabelText('Back'));
    expect(nav.goBack).toHaveBeenCalledTimes(1);
  });

  it.each([
    ['loading', () => mockInvites.listInvites.mockImplementation(never)], ['failed', () => mockInvites.listInvites.mockRejectedValue(new Error('x'))],
    ['none', () => mockInvites.listInvites.mockResolvedValue([])], ['one', () => undefined],
  ] as Array<[string, () => void]>)('Invites, %s: Go back, Bulk invite and the four filters are in the green', async (_name, state) => {
    state();
    const nav = makeNav();
    const view = await show(invites(nav));
    const top = topOf(view);
    expect(said(top)).toBe('InvitesAllPendingAcceptedExpired');
    const inTop = all(top);
    for (const id of ['coach-invites-bulk-cta', 'coach-invites-filter-all', 'coach-invites-filter-expired']) expect(inTop.some((p) => p.props.testID === id)).toBe(true);
    expect(view.getByText('Invites').props.accessibilityRole).toBe('header');
    await fireEvent.press(view.getByLabelText('Go back'));
    await fireEvent.press(view.getByLabelText('Bulk invite'));
    expect(nav.goBack).toHaveBeenCalledTimes(1);
    expect(nav.navigate).toHaveBeenCalledWith('BulkInvite');
  });
});

describe('a pull', () => {
  it.each([['Codes', codes, 'coach-codes-screen-scroll'], ['Invites', invites, null], ['Who joined', joined, null]] as const)('%s: green behind the top, the page colour behind the foot, and nothing in front of the spinner', async (_name, page, scroll) => {
    const view = await show((page as () => React.ReactElement)());
    const parts = all(partsOf(view)[0]);
    const ground = parts.find((p) => p.props.testID === 'pull-ground')!;
    expect(flat(ground)).toMatchObject({ position: 'absolute', top: 0, bottom: 0, left: 0, right: 0 });
    expect([ground.props.pointerEvents, ground.props.accessibilityElementsHidden, ground.props.importantForAccessibility]).toEqual(['none', true, 'no-hide-descendants']);
    expect((ground.children as Part[]).map((half) => [flat(half).flex, flat(half).backgroundColor])).toEqual([[1, sc.surface.masthead], [1, sc.bgPrimary]]);
    const area = parts.find((p) => /ScrollView/.test(p.type) && (!scroll || p.props.testID === scroll))!;
    expect(parts.indexOf(ground)).toBeLessThan(parts.indexOf(area)); // behind it
    expect(flat(area).backgroundColor).toBeUndefined();
    for (let i = parts.indexOf(ground) + 1 + 2; i < parts.indexOf(area); i += 1) expect(['transparent', undefined]).toContain(flat(parts[i]).backgroundColor);
    expect(StyleSheet.flatten(area.props.contentContainerStyle as object)).toMatchObject({ flexGrow: 1, backgroundColor: sc.bgPrimary });
    expect(parts.filter((p) => flat(p).position === 'absolute')).toEqual([ground]);
  });

  it.each([['Codes', codes], ['Invites', invites]] as const)('%s: the spinner is light and stands under the clock', async (_name, page) => {
    const view = await show((page as () => React.ReactElement)());
    const pull = all(partsOf(view)[0]).find((p) => /ScrollView/.test(p.type) && p.props.refreshControl)!.props.refreshControl as { props: Record<string, unknown> };
    expect(pull.props).toMatchObject({ tintColor: sc.textOnAccent, colors: [sc.accent], progressViewOffset: IPHONE.top });
  });
});

describe('Codes', () => {
  const forest = (view: RenderResult) => all(partsOf(view)[0]).filter((p) => flat(p).backgroundColor === sc.accent && p.props.accessibilityRole === 'button').map((p) => p.props.testID);

  it('loads with quiet blocks and today’s label, and a failure is a white card with today’s sentence and Try again', async () => {
    api.list.mockImplementationOnce(never);
    const loading = await show(codes());
    expect(loading.getByLabelText('Loading your codes')).toBeTruthy();
    await loading.unmount();
    api.list.mockRejectedValueOnce(new Error('Network Error'));
    const view = await show(codes());
    expect(view.getByText('The server could not be reached. Check your connection and try again.').props.accessibilityRole).toBe('alert');
    expect(forest(view)).toEqual(['coach-codes-retry']);
    await fireEvent.press(view.getByText('Try again'));
    expect(await view.findByTestId('coach-codes-screen')).toBeTruthy();
  });

  it('one forest button: Create code, and with the form open Create', async () => {
    const view = await show(codes());
    expect(forest(view)).toEqual(['coach-code-create-open']);
    await fireEvent.press(view.getByTestId('coach-code-create-open'));
    expect(forest(view)).toEqual(['coach-code-create-submit']);
    await fireEvent.press(view.getByText('Cancel'));
    expect(forest(view)).toEqual(['coach-code-create-open']);
  });

  it('a wrong number is told between the fields and the buttons, in ink with a gold edge', async () => {
    const view = await show(codes());
    await fireEvent.press(view.getByTestId('coach-code-create-open'));
    await fireEvent.changeText(view.getByTestId('coach-code-create-days'), '400');
    await fireEvent.press(view.getByTestId('coach-code-create-submit'));
    const form = all(partsOf(view)[0]).find((p) => p.props.testID === 'coach-code-create-form')!;
    expect(said(form)).toBe('Name (optional)Signup limit (optional)Stops working after this many days (optional)Days must be a whole number from 1 to 365.CancelCreate');
    const error = view.getByTestId('coach-code-create-error');
    expect(error.props.accessibilityRole).toBe('alert');
    expect(flat(error)).toMatchObject({ borderLeftWidth: 3 });
    expect(flat(within(error).getByText(/whole number/)).color).toBe(sc.textPrimary);
    expect(api.create).not.toHaveBeenCalled();
  });

  // The clock and the top edge of each phone's number pad.
  it.each([['iPhone 14', 390, 844, 47, 553], ['iPhone SE', 375, 667, 20, 451], ['a small Android', 360, 640, 24, 340]] as const)(
    '%s, %i by %i: with the keyboard up the form comes over it, Create whole, and its top stays under the clock', async (_name, width, height, top, keys) => {
      const to = jest.spyOn(ScrollView.prototype, 'scrollTo').mockImplementation(() => undefined);
      for (const fontScale of [1, 1.3]) {
        to.mockClear();
        const phone = { width, height, fontScale, top };
        const view = await show(codes(), phone);
        await fireEvent.press(view.getByTestId('coach-code-create-open'));
        const places = lay(view, phone);
        const [form, days, create] = ['coach-code-create-form', 'coach-code-create-days', 'coach-code-create-submit'].map((id) => at(places, id));
        await fireEvent(view.getByTestId('coach-code-create-form'), 'layout', { nativeEvent: { layout: { x: 24, y: form.y, width: form.width, height: form.height } } });
        inWindow(form.y, form.height);
        await act(async () => { DeviceEventEmitter.emit('keyboardDidShow', { endCoordinates: { screenX: 0, screenY: keys, width, height: height - keys }, duration: 0, easing: 'keyboard' }); });
        const moved = (to.mock.calls[0]?.[0] as { y: number } | undefined)?.y ?? 0;
        expect(form.y - moved).toBeGreaterThanOrEqual(top + layout.statusBarGap - 0.5);
        if (form.height <= keys - top - 24) expect(foot(create) - moved).toBeLessThanOrEqual(keys);
        if (fontScale === 1) expect([foot(create) - moved <= keys, foot(days) - moved <= keys]).toEqual([true, true]);
        await view.unmount();
      }
    });

  it.each(['Turn off', 'Rotate'])('while %s runs on one code, Turn off and Rotate wait on every code; Share, QR and Who joined do not', async (what) => {
    const two = [code(), code({ id: 'row-2', code: 'TGP-DESK567', label: 'Desk' })];
    api.list.mockResolvedValue({ codes: two, tracking_note: '' });
    let done: (a: never) => void = () => undefined;
    (what === 'Rotate' ? api.rotate : api.revoke).mockImplementation(() => new Promise((ok) => { done = ok; }));
    const view = await show(codes());
    const waits = () => two.flatMap((c) => ['revoke', 'rotate', 'share', 'qr', 'joined'].map((a) => (view.getByTestId(`coach-code-${a}-${c.code}`).props.accessibilityState as { disabled?: boolean } | undefined)?.disabled === true));
    expect(waits()).toEqual(Array(10).fill(false));
    if (what === 'Rotate') {
      await fireEvent.press(view.getByTestId('coach-code-rotate-TGP-FRNT234'));
      await fireEvent(view.getByTestId('coach-code-grace-0'), 'click'); // a press would wait here for the server's answer
    } else {
      await fireEvent.press(view.getByTestId('coach-code-revoke-TGP-FRNT234'));
      await act(async () => { void (ask.mock.calls[0][2] as Array<{ text: string; onPress?: () => void }>).find((b) => b.text === 'Turn off')!.onPress!(); });
    }
    expect(waits()).toEqual([true, true, false, false, false, true, true, false, false, false]);
    ask.mockClear();
    await fireEvent.press(view.getByTestId('coach-code-revoke-TGP-DESK567'));
    await fireEvent.press(view.getByTestId('coach-code-rotate-TGP-DESK567'));
    expect(ask).not.toHaveBeenCalled();
    expect(view.queryByTestId('coach-code-rotate-sheet')).toBeNull();
    await act(async () => done({ code: two[0], previous: null, replayed: false } as never));
    expect(waits()).toEqual(Array(10).fill(false));
  });

  it('Create is closed while it sends: a second press makes no second code', async () => {
    api.create.mockImplementation(never);
    const view = await show(codes());
    await fireEvent.press(view.getByTestId('coach-code-create-open'));
    await fireEvent.press(view.getByTestId('coach-code-create-submit'));
    const create = view.getByTestId('coach-code-create-submit');
    expect(create.props.accessibilityState).toMatchObject({ disabled: true, busy: true });
    await fireEvent.press(create);
    expect(api.create).toHaveBeenCalledTimes(1);
  });

  it('every status has its word; Active and Retiring in forest, the others in grey', async () => {
    const five = (['active', 'retiring', 'revoked', 'expired', 'used_up'] as const).map((status, i) => code({ id: `c${i}`, code: `TGP-CODE23${i}`, status }));
    api.list.mockResolvedValue({ codes: five, tracking_note: '' });
    const view = await show(codes());
    const ink = ['Active', 'Retiring', 'Off', 'Expired', 'Used up'].map((word) => flat(view.getByText(word)).color === sc.accentText);
    expect(ink).toEqual([true, true, false, false, false]);
  });

  it('a failure far up the list is brought into view, once, and only when it is out of sight', async () => {
    api.rotate.mockRejectedValue(refusal(500, 'x'));
    const view = await show(codes());
    const to = jest.spyOn(ScrollView.prototype, 'scrollTo').mockImplementation(() => undefined);
    const fail = async (y: number) => {
      await fireEvent.press(view.getByTestId('coach-code-rotate-TGP-FRNT234'));
      await act(async () => { await fireEvent.press(view.getByTestId('coach-code-grace-0')); });
      const banner = await view.findByTestId('coach-codes-banner');
      expect(banner.props.accessibilityRole).toBe('alert');
      inWindow(y, 60);
      await fireEvent(banner, 'layout', { nativeEvent: { layout: { x: 24, y: 380, width: 342, height: 60 } } });
    };
    await fail(380);
    expect(to).not.toHaveBeenCalled();
    await fail(-900);
    expect(to.mock.calls).toEqual([[{ y: 380 - IPHONE.top - layout.statusBarGap, animated: true }]]);
  });

  it('the QR box is left as it was: white ground, black code, no line and no shadow, and it alone is the picture', async () => {
    const view = await show(codes());
    await fireEvent.press(view.getByTestId('coach-code-qr-TGP-FRNT234'));
    const sheet = view.getByTestId('coach-code-qr-sheet');
    const box = partsOf(view).flatMap(all).find((p) => (p.children ?? []).some((c) => typeof c !== 'string' && c.props.testID === 'coach-code-qr'))!;
    expect(box.props.collapsable).toBe(false);
    expect(flat(box)).toEqual({ alignItems: 'center', backgroundColor: '#FFFFFF', padding: 16, borderRadius: 12, gap: 8 });
    expect(said(box)).toBe('TGP-FRNT234');
    expect(flat(within(sheet).getByText('TGP-FRNT234'))).toEqual({ fontSize: 20, fontWeight: '600', letterSpacing: 1, color: '#000000' });
    await act(async () => { await fireEvent.press(view.getByTestId('coach-code-qr-share-image')); });
    expect(jest.requireMock('react-native-view-shot').captureRef).toHaveBeenCalledTimes(1);
  });
});

describe('Who joined', () => {
  it('says that it loads, and the whole failed card is Retry', async () => {
    mockJoined.mockImplementationOnce(never);
    const loading = await show(joined());
    expect(loading.getByLabelText('Loading who joined')).toBeTruthy();
    await loading.unmount();
    mockJoined.mockRejectedValueOnce(new Error('x'));
    const view = await show(joined());
    const card = view.getByRole('button', { name: 'Retry' });
    expect(within(card).getByText('Could not load who joined. Check your connection, then tap to retry.')).toBeTruthy();
    expect(flat(card)).toMatchObject({ backgroundColor: sc.bgSurface, borderRadius: radius.card });
    await fireEvent.press(card);
    expect(await view.findByText('Maya Chen')).toBeTruthy();
  });

  it('a person: letters no reader hears, name, email and dates; the whole row opens the client. Without a name: a person sign and no address as a name', async () => {
    mockJoined.mockResolvedValue({ data: { redeemers: [person(), person({ user_id: 'u2', name: null, email: 'sam@example.org', last_active_at: null })] } });
    const nav = makeNav();
    const view = await show(joined(nav));
    const row = view.getByLabelText('Open Maya Chen');
    const letters = within(row).getByText('MC', { includeHiddenElements: true });
    expect(within(row).queryByText('MC')).toBeNull();
    expect(flat(letters).color).toBe(sc.accentText);
    expect(within(row).getByText(`Redeemed ${new Date('2026-12-01T10:00:00Z').toLocaleDateString()} · Last active ${new Date('2026-12-22T10:00:00Z').toLocaleDateString()}`)).toBeTruthy();
    await fireEvent.press(row);
    expect(nav.navigate).toHaveBeenCalledWith('ClientDetail', { clientId: 'u1', clientName: 'Maya Chen' });
    const other = view.getByLabelText('Open sam@example.org');
    expect(within(other).getByTestId('icon-person-outline', { includeHiddenElements: true })).toBeTruthy();
    expect(within(other).getAllByText('sam@example.org')).toHaveLength(1);
    expect(within(other).getByText(/Not yet active/)).toBeTruthy();
  });

  it('a hundred people are one card in a list that draws only what is near', async () => {
    mockJoined.mockResolvedValue({ data: { redeemers: Array.from({ length: 100 }, (_, i) => person({ user_id: `u${i}`, name: `Client ${i}` })) } });
    const view = await show(joined());
    expect(view.getAllByLabelText(/^Open Client/).length).toBeLessThan(30);
    const corners = ['Open Client 0', 'Open Client 1'].map((l) => flat(view.getByLabelText(l)).borderTopLeftRadius);
    expect(corners).toEqual([radius.card, undefined]);
  });

  it.each([1, 2, 3])('%i on the list: the first person carries the upper corners of the card, the last its lower corners and its foot line', async (count) => {
    mockJoined.mockResolvedValue({ data: { redeemers: Array.from({ length: count }, (_, i) => person({ user_id: `u${i}`, name: `Client ${i}` })) } });
    const view = await show(joined());
    const rows = Array.from({ length: count }, (_, i) => flat(view.getByTestId(`joined-u${i}`)));
    const [up, low] = [[radius.card, radius.card], [radius.card, radius.card, StyleSheet.hairlineWidth]];
    expect(rows.map((r) => [r.borderTopLeftRadius, r.borderTopRightRadius])).toEqual(rows.map((_, i) => (i === 0 ? up : [undefined, undefined])));
    expect(rows.map((r) => [r.borderBottomLeftRadius, r.borderBottomRightRadius, r.borderBottomWidth])).toEqual(rows.map((_, i) => (i === count - 1 ? low : [undefined, undefined, undefined])));
  });
});

describe('Invites', () => {
  it('a filter is a button with today’s spoken name, says which is picked and shows only its rows; the top is not made anew', async () => {
    mockInvites.listInvites.mockResolvedValue([invite(), invite({ id: 'i2', status: 'ACCEPTED', clientEmail: 'bo@example.org' })]);
    const view = await show(invites());
    const chip = view.getByTestId('coach-invites-filter-accepted');
    expect([chip.props.accessibilityLabel, chip.props.accessibilityRole]).toEqual(['Filter accepted', 'button']);
    await fireEvent.press(chip);
    expect(view.getByTestId('coach-invites-filter-accepted')).toBe(chip);
    expect(chip.props.accessibilityState).toMatchObject({ selected: true });
    expect(flat(chip).backgroundColor).toBe(sc.bgSurface);
    expect(view.queryByTestId('invite-row-i1')).toBeNull();
    expect(view.getByTestId('invite-row-i2')).toBeTruthy();
  });

  it('a row keeps its signs, names and testIDs; an accepted one has only the link', async () => {
    mockInvites.listInvites.mockResolvedValue([invite(), invite({ id: 'i2', status: 'ACCEPTED' })]);
    const view = await show(invites());
    const signs = (id: string) => within(view.getByTestId(`invite-row-${id}`)).getAllByRole('button').map((b) => [b.props.testID, b.props.accessibilityLabel]);
    expect(signs('i1')).toEqual([['invite-resend-i1', 'Resend invite'], ['invite-copy-i1', 'Copy invite link'], ['invite-revoke-i1', 'Revoke invite']]);
    expect(signs('i2')).toEqual([['invite-copy-i2', 'Copy invite link']]);
  });

  it('REAL-MENDS: a code that was never mailed is no emailed invite', async () => {
    mockInvites.listInvites.mockResolvedValue([invite(), invite({ id: 'i3', clientEmail: '' })]);
    const view = await show(invites());
    expect(view.getAllByTestId(/^invite-row-/).map((r) => r.props.testID)).toEqual(['invite-row-i1']);
  });

  it('loading, failed and none stand under the top in a white card or as the drawn empty page', async () => {
    mockInvites.listInvites.mockImplementationOnce(never);
    const loading = await show(invites());
    expect(loading.getByTestId('coach-invites-loading').props.accessibilityLabel).toBe('Loading invites');
    expect(flat(loading.getByTestId('coach-invites-loading').parent as never)).toMatchObject({ backgroundColor: sc.bgSurface, borderRadius: radius.card });
    await loading.unmount();
    mockInvites.listInvites.mockResolvedValueOnce([]);
    const none = await show(invites());
    const empty = none.getByTestId('coach-invites-empty');
    expect(within(empty).getByText('No invites')).toBeTruthy();
    expect(within(empty).getByText('Send your first invite from the bulk-invite screen.')).toBeTruthy();
    expect(within(empty).getByTestId('icon-mail-outline', { includeHiddenElements: true })).toBeTruthy();
  });

  it('a Revoke the server refuses because it is accepted: today’s words, and the row says Accepted though the list cannot be read', async () => {
    const view = await show(invites());
    mockInvites.revokeInvite.mockRejectedValue(refusal(409, 'already accepted'));
    mockInvites.listInvites.mockRejectedValue(new Error('Network Error'));
    await fireEvent.press(view.getByTestId('invite-revoke-i1'));
    const buttons = ask.mock.calls[0][2] as Array<{ text: string; onPress?: () => Promise<void> }>;
    await act(async () => buttons.find((b) => b.text === 'Revoke')!.onPress!());
    expect(ask).toHaveBeenLastCalledWith('Already accepted', 'This invite was already accepted by someone else. Refreshing your list.');
    const row = view.getByTestId('invite-row-i1');
    expect(within(row).getByText('Accepted')).toBeTruthy();
    expect(within(row).queryByLabelText('Revoke invite')).toBeNull();
  });

  it.each([
    ['revoked', refusal(400, 'Invite code is revoked'), 'Resend did not go through', 'This invite was revoked, so no email was sent. Your list is refreshing.', 2],
    ['refused with a 400 of another kind', refusal(400, ['email must be an email']), 'Email not sent', 'The invite email to amy@example.org did not send. Use "Copy link" to send the invite yourself, or try again in a few minutes.', 1],
    ['refused for another reason', refusal(429, 'Too many'), 'Email not sent', 'The invite email to amy@example.org did not send. Use "Copy link" to send the invite yourself, or try again in a few minutes.', 1],
    ['not answered', Object.assign(new Error('Network Error'), { isAxiosError: true }), 'Resend did not go through', 'The invite email was not sent. Check your connection and try again.', 1],
  ])('a Resend that is %s says so', async (_name, answer, title, words, reads) => {
    jest.spyOn(console, 'error').mockImplementation(() => undefined);
    mockInvites.resendInvite.mockRejectedValue(answer);
    const view = await show(invites());
    await act(async () => { await fireEvent.press(view.getByTestId('invite-resend-i1')); });
    expect(ask.mock.calls).toEqual([[title, words]]);
    expect(mockInvites.listInvites).toHaveBeenCalledTimes(reads as number);
  });
});

describe('an empty sentence is read again when the page comes back, and is not said meanwhile', () => {
  it('Invites: open it empty, an invite goes out, go away and come back', async () => {
    mockInvites.listInvites.mockResolvedValueOnce([]);
    const nav = makeNav();
    const view = await show(invites(nav));
    expect(view.getByText('No invites')).toBeTruthy();
    let answer: (rows: Invite[]) => void = () => undefined;
    mockInvites.listInvites.mockImplementationOnce(() => new Promise((done) => { answer = done; }));
    await nav.fire('blur');
    expect(mockInvites.listInvites).toHaveBeenCalledTimes(1);
    await nav.fire('focus');
    expect(mockInvites.listInvites).toHaveBeenCalledTimes(2);
    expect(view.queryByText('No invites')).toBeNull();
    expect(view.getByTestId('coach-invites-loading')).toBeTruthy();
    await act(async () => answer([invite()]));
    expect(view.getByTestId('invite-row-i1')).toBeTruthy();
  });

  it('Invites: with rows on the page the new ones come in without a word, and a failed read keeps them', async () => {
    const nav = makeNav();
    const view = await show(invites(nav));
    await nav.fire('focus'); // the first focus is the opening of the page: it was read then
    expect(mockInvites.listInvites).toHaveBeenCalledTimes(1);
    mockInvites.listInvites.mockResolvedValueOnce([invite(), invite({ id: 'i2' })]).mockRejectedValueOnce(new Error('x'));
    await nav.fire('blur');
    await nav.fire('focus');
    expect(view.getByTestId('invite-row-i2')).toBeTruthy();
    await nav.fire('blur');
    await nav.fire('focus');
    expect(mockInvites.listInvites).toHaveBeenCalledTimes(3);
    expect(view.getByTestId('invite-row-i2')).toBeTruthy();
    expect(view.queryByTestId('coach-invites-error-state')).toBeNull();
  });

  it('Who joined: open it empty, a client joins, go away and come back', async () => {
    mockJoined.mockResolvedValueOnce({ data: { redeemers: [] } });
    const nav = makeNav();
    const view = await show(joined(nav));
    expect(view.getByText('No clients joined yet')).toBeTruthy();
    let answer: (a: object) => void = () => undefined;
    mockJoined.mockImplementationOnce(() => new Promise((done) => { answer = done; }));
    await nav.fire('blur');
    await nav.fire('focus');
    expect(view.queryByText('No clients joined yet')).toBeNull();
    await act(async () => answer({ data: { redeemers: [person()] } }));
    expect(view.getByText('Maya Chen')).toBeTruthy();
    await nav.fire('blur');
    await nav.fire('focus');
    expect(mockJoined).toHaveBeenCalledTimes(2); // a list that says nothing untrue is left alone
  });
});

describe('as the phone lays it out', () => {
  it.each(PHONES.map(phoneName))('Invites on %s: every sign is 44 and whole, beside the words or under them, and no word is squeezed', async (_name, phone) => {
    mockInvites.listInvites.mockResolvedValue([invite(), invite({ id: 'i2', clientEmail: `${'a.very.long.address.of.one.person'.repeat(2)}@example.org`, lastEmailStatus: 'BOUNCED' })]);
    const view = await show(invites(), phone);
    const places = lay(view, phone);
    for (const id of ['i1', 'i2']) {
      const row = at(places, `invite-row-${id}`);
      const signs = ['resend', 'copy', 'revoke'].map((s) => at(places, `invite-${s}-${id}`));
      expect(row.width).toBeCloseTo(phone.width - 2 * layout.gutter, 0);
      const words = within_(places, `invite-row-${id}`).filter((p) => p.part.type === 'Text');
      for (const sign of signs) {
        expect([sign.width, sign.height].map(Math.round)).toEqual([44, 44]);
        expect(inside(row, sign)).toBe(true);
        for (const word of words) expect(apart(word, sign)).toBe(true);
      }
      expect(words.every((w) => inside(row, w))).toBe(true);
      expect(new Set(signs.map((s) => s.y)).size).toBe(1); // the three stay together
      for (const w of words.slice(1)) expect(w.height).toBeLessThanOrEqual(18 * phone.fontScale + 1); // each word on one line
    }
  });

  it('Invites on 390 by 844: the four filters on one line and six invites without a scroll, as many as the drawn list has names', async () => {
    mockInvites.listInvites.mockResolvedValue(Array.from({ length: 9 }, (_, i) => invite({ id: `i${i}`, clientEmail: `client.${i}@example.org` })));
    const places = lay(await show(invites()), IPHONE);
    const chips = ['all', 'pending', 'accepted', 'expired'].map((f) => at(places, `coach-invites-filter-${f}`));
    expect(new Set(chips.map((c) => c.y)).size).toBe(1);
    expect(chips.every((c) => Math.round(c.height) >= 44)).toBe(true);
    const tabBar = IPHONE.height - 60 - 34;
    expect(Array.from({ length: 9 }, (_, i) => at(places, `invite-row-i${i}`)).filter((r) => foot(r) <= tabBar)).toHaveLength(6);
  });

  it('Invites on 375 by 667: whatever the email status, the signs of a waiting invite stand beside its words, so all rows are as high', async () => {
    const small: Phone = { width: 375, height: 667, fontScale: 1, top: 20 };
    mockInvites.listInvites.mockResolvedValue((['QUEUED', 'SENT', 'DELIVERED', 'BOUNCED', 'FAILED'] as const).map((lastEmailStatus, i) => invite({ id: `i${i}`, lastEmailStatus, createdAt: new Date(Date.now() - 59 * 60_000).toISOString() }))); // "59m ago" is the widest
    const places = lay(await show(invites(), small), small);
    expect(new Set([0, 1, 2, 3, 4].map((i) => Math.round(at(places, `invite-row-i${i}`).height))).size).toBe(1);
    expect(at(places, 'invite-row-i2').height).toBeLessThan(80);
  });

  it.each(PHONES.map(phoneName))('Who joined on %s: rows of 56 or more, letters, words and arrow apart and whole', async (_name, phone) => {
    mockJoined.mockResolvedValue({ data: { redeemers: [person(), person({ user_id: 'u2', name: 'Alexandria Papadopoulos-Montgomery', email: `${'very.long'.repeat(6)}@example.org` })] } });
    const view = await show(joined(), phone);
    const places = lay(view, phone);
    for (const id of ['u1', 'u2']) {
      const row = at(places, `joined-${id}`);
      expect(Math.round(row.height)).toBeGreaterThanOrEqual(56);
      const inner = within_(places, `joined-${id}`);
      const [round, arrow] = [inner.find((p) => flat(p.part).backgroundColor === sc.surface.sage)!, inner.find((p) => p.part.props.testID === 'icon-chevron-forward')!];
      expect([round.width, round.height].map(Math.round)).toEqual([40, 40]);
      for (const word of inner.filter((p) => p.part.type === 'Text' && !inside(round, p))) {
        expect(inside(row, word)).toBe(true);
        expect(apart(word, round) && apart(word, arrow)).toBe(true);
      }
    }
  });

  it('Who joined on 390 by 844: six people without a scroll', async () => {
    mockJoined.mockResolvedValue({ data: { redeemers: Array.from({ length: 9 }, (_, i) => person({ user_id: `u${i}`, redeemed_at: '2026-12-11T10:00:00Z' })) } });
    const places = lay(await show(joined()), IPHONE);
    expect(Array.from({ length: 9 }, (_, i) => at(places, `joined-u${i}`)).filter((r) => foot(r) <= IPHONE.height - 60 - 34)).toHaveLength(6);
  });

  it.each(PHONES.map(phoneName))('Codes on %s: the doors, the actions of a card and the form are whole, 44 high or more and apart', async (_name, phone) => {
    const view = await show(codes(), phone);
    let places = lay(view, phone);
    const check = (ids: string[], card: Placed | null) => {
      const boxes = ids.map((id) => at(places, id));
      for (const box of boxes) {
        expect([Math.round(box.width) >= 44, Math.round(box.height) >= 44, right(box) <= phone.width - layout.gutter + 0.5]).toEqual([true, true, true]);
        if (card) expect(inside(card, box)).toBe(true);
        for (const word of all(box.part).filter((p) => p.type === 'Text').map((p) => places.find((q) => q.part === p)!)) expect(inside(box, word)).toBe(true);
      }
      boxes.forEach((a, i) => boxes.slice(i + 1).forEach((b) => expect(apart(a, b)).toBe(true)));
    };
    check(['coach-code-create-open', 'coach-codes-bulk-invite', 'coach-codes-emailed-invites'], null);
    check(['share', 'qr', 'joined', 'revoke', 'rotate'].map((a) => `coach-code-${a}-TGP-FRNT234`), at(places, 'coach-code-TGP-FRNT234'));
    if (phone.width === 390 && phone.fontScale === 1) expect(new Set(['share', 'qr', 'joined', 'revoke'].map((a) => at(places, `coach-code-${a}-TGP-FRNT234`).y)).size).toBe(1);
    await fireEvent.press(view.getByTestId('coach-code-create-open'));
    places = lay(view, phone);
    check(['coach-code-create-label', 'coach-code-create-max', 'coach-code-create-days', 'coach-code-create-cancel', 'coach-code-create-submit'], at(places, 'coach-code-create-form'));
  });

  // 1.353, 1.786 and 3.143 are steps of an iPhone over the 130 percent of an Android.
  it.each([320, 360, 375, 390])('the two buttons of the form at %i wide, at every text size: side by side as long as Create is whole there, else one under the other', async (width) => {
    for (const fontScale of [0.85, 1, 1.15, 1.3, 1.353, 1.6, 1.786, 2, 3.143]) {
      const phone: Phone = { width, height: 844, fontScale, top: 47 };
      const view = await show(codes(), phone);
      await fireEvent.press(view.getByTestId('coach-code-create-open'));
      const places = lay(view, phone);
      const [form, cancel, create] = ['form', 'cancel', 'submit'].map((id) => at(places, `coach-code-create-${id}`));
      const word = within_(places, 'coach-code-create-submit').find((p) => p.part.type === 'Text')!;
      const free = onPhone([{ type: 'View', props: { style: { flexDirection: 'row' } }, children: [word.part] }], { ...phone, width: 1000 }).find((p) => p.part.type === 'Text')!;
      const beside = width > 320 || fontScale <= 1.3; // where the word has its room, the form is as it was
      expect([fontScale, word.width >= free.width - 0.5, cancel.y === create.y]).toEqual([fontScale, true, beside]);
      expect(Math.abs(cancel.width - create.width)).toBeLessThan(0.5);
      expect([inside(form, cancel), inside(form, create), apart(cancel, create)]).toEqual([true, true, true]);
      await view.unmount();
    }
  });

  it.each(PHONES.map(phoneName))('the two windows of Codes on %s: each stands on the glass, and what is longer scrolls inside it', async (_name, phone) => {
    const view = await show(codes(), phone);
    for (const [open, sheet, choices] of [['rotate', 'coach-code-rotate-sheet', 3], ['qr', 'coach-code-qr-sheet', 2]] as const) {
      await fireEvent.press(view.getByTestId(`coach-code-${open}-TGP-FRNT234`));
      const places = lay(view, phone);
      const window = at(places, sheet);
      expect([window.y >= phone.top, foot(window) <= phone.height, /ScrollView/.test(window.part.type)]).toEqual([true, true, true]);
      const buttons = within_(places, sheet).filter((p) => p.part.props.accessibilityRole === 'button');
      expect(buttons).toHaveLength(choices + 1);
      for (const b of buttons) expect([Math.round(b.height) >= (b === buttons[choices] ? 44 : 48), b.x >= window.x, right(b) <= right(window)]).toEqual([true, true, true]);
      if (open === 'qr') {
        const qr = at(places, 'coach-code-qr');
        expect([Math.round(qr.width), Math.round(qr.height), qr.x >= window.x, right(qr) <= right(window)]).toEqual([232, 232, true, true]); // the code with its own white edge, whole
      }
      await fireEvent.press(within(view.getByTestId(sheet)).getByText(open === 'qr' ? 'Close' : 'Cancel'));
    }
  });
});

it('the lists are FlatLists whose top is one element, so a pressed filter is not taken away', async () => {
  const headers: unknown[] = [];
  const spy = jest.spyOn(FlatList.prototype, 'render').mockImplementation(function draw(this: { props: { ListHeaderComponent: unknown } }) { headers.push(this.props.ListHeaderComponent); return null as never; });
  await show(invites());
  await show(joined());
  spy.mockRestore();
  expect(headers.length).toBeGreaterThanOrEqual(2);
  expect(headers.every((h) => React.isValidElement(h))).toBe(true);
});
