/**
 * COACH-SETTINGS-C-M: coach Settings in the green Style C of the client's Settings, and a bio that is saved where
 * clients read it (GET and PATCH /coach/card). The number before a name is the point of the order it holds.
 * Real: the page with all its parts, services/api down to the wire (its get, post, put, patch and delete stand in), the
 * kept copies on the phone. The places on a phone are held by coachSettingsStyleC.phone.test.tsx. A name that begins with
 * "2M" is of COACH-SETTINGS-2-M: a password sheet that can be left, a bio read on every return, two haptics switches.
 */
import React from 'react';
import { AccessibilityInfo, Alert, Linking, StyleSheet } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { act, fireEvent, render, within } from '@testing-library/react-native';
import { SafeAreaInsetsContext } from 'react-native-safe-area-context';
import { featureFlags } from '../../src/config/featureFlags';
import { noteHeadCoachHandlesMoney } from '../../src/lib/money/headCoachRole';
import api from '../../src/services/api';
import { signOut } from '../../src/services/authActions';
import { colors, layout, lightTokens, radius, withAlpha } from '../../src/theme/tokens';
import { HapticService, setCoachHapticsEnabled } from '../../src/ui/haptics/haptics.service';
import { updateSupabasePassword } from '../../src/utils/supabaseAuth';
import SettingsScreen from '../../src/screens/coach/SettingsScreen';

jest.mock('../../src/screens/coach/settings/ChangePasswordSheet', () => jest.requireActual('./ChangePasswordSheet'));
jest.mock('@expo/vector-icons', () => ({
  Ionicons: ({ name, color, testID }: { name: string; color: string; testID?: string }) => require('react').createElement(require('react-native').Text, { testID: testID ?? `icon-${name}`, style: { color } }),
}));
jest.mock('../../src/ui/haptics/haptics.service', () => ({
  HapticService: Object.fromEntries(['selection', 'softImpact', 'mediumImpact', 'heavyImpact', 'success', 'warning', 'error'].map((k) => [k, jest.fn()])),
  setCoachHapticsEnabled: jest.fn(),
}));
let mockBack = true;
const mockFocus = new Set<() => void>();
const mockNav = {
  navigate: jest.fn(), goBack: jest.fn(), canGoBack: () => mockBack,
  addListener: (_: string, on: () => void) => { mockFocus.add(on); return () => mockFocus.delete(on); },
};
jest.mock('@react-navigation/native', () => ({ ...jest.requireActual('@react-navigation/native'), useNavigation: () => mockNav, useIsFocused: () => true }));
let mockUser: Record<string, unknown> | null = null;
jest.mock('../../src/hooks/useCurrentUser', () => ({ useCurrentUser: () => mockUser }));
let mockBudget: { data?: unknown; isError: boolean; refetch: jest.Mock };
jest.mock('../../src/hooks/useAIBudget', () => ({ useAIBudget: () => mockBudget }));
let mockNoBooking = false;
jest.mock('../../src/hooks/useCalendar', () => ({ useBookingOptions: () => ({ isError: mockNoBooking }), bookingOptionsUnavailable: () => true }));
let mockFaceId = true;
jest.mock('../../src/hooks/useBiometricGate', () => ({
  isBiometricSupportedOnDevice: async () => mockFaceId, getBiometricOptIn: async () => false, setBiometricOptIn: jest.fn(),
}));
jest.mock('../../src/services/authActions', () => ({ signOut: jest.fn() }));
jest.mock('../../src/utils/supabaseAuth', () => ({ updateSupabasePassword: jest.fn() }));
jest.mock('../../src/config/env', () => ({ ...jest.requireActual('../../src/config/env'), helpUrl: () => 'https://example.com/help' }));
jest.mock('../../src/config/importAvailability', () => ({ IMPORT_FROM_OTHER_APPS_READY: true }));

const BIO = 'Strength coach since 2012. I answer every evening.';
const PLACE = 'Tell your clients about yourself...';
const NO_ANSWER = 'The bio was not saved. Check the connection and try again.';
const REFUSED = 'The bio was not saved. Try again in a few minutes.';
const NOT_LOADED = 'Your bio could not load. Check your connection, then try again.';
const COACH = { id: 'c1', role: 'coach', name: 'Marcus Bell', email: 'marcus@example.org' };
type Answer = () => Promise<{ data: unknown }>;
const says = (data: unknown): Answer => async () => ({ data });
const refuses = (status: number): Answer => async () => { throw Object.assign(new Error('refused'), { response: { status, data: {} } }); };
const silent: Answer = async () => { throw new Error('Network Error'); };
/** An answer that waits until the test gives it. */
const held = () => {
  let give: (data: unknown) => void = () => undefined;
  const answer = new Promise<{ data: unknown }>((done) => { give = (data) => done({ data }); });
  return { answer: () => answer, give: (data: unknown) => act(async () => { give(data); }) };
};
let wire: Record<string, Answer>;
const sent: [string, unknown][] = [];

type Json = { type: string; props: Record<string, any>; children: (Json | string)[] | null };
type Ui = Awaited<ReturnType<typeof render>>;
type Node = { props: Record<string, any>; parent: Node | null };
const settle = () => act(async () => { for (let i = 0; i < 5; i += 1) await new Promise((done) => { setImmediate(done); }); });
const page = () => <SafeAreaInsetsContext.Provider value={{ top: 47, bottom: 34, left: 0, right: 0 }}><SettingsScreen /></SafeAreaInsetsContext.Provider>;
async function show(user: Record<string, unknown> = COACH): Promise<Ui> {
  mockUser = user;
  const ui = await render(page());
  await settle();
  return ui;
}
const press = async (node: unknown) => { await act(async () => { await fireEvent.press(node as never); }); await settle(); };
const flat = (node: unknown) => (StyleSheet.flatten((node as Node).props.style as never) ?? {}) as Record<string, any>;
/** A part of the page points at its whole tree: a test that fails with one in its hands cannot be reported, so none is handed to expect. */
const gone = (node: unknown) => !node;
const plain = (node: unknown) => { const { children: _, ...props } = (node as Node).props; return props; };
const up = (node: unknown): Node[] => { const p = (node as Node).parent; return p ? [p, ...up(p)] : []; };
const around = (node: unknown, style: Record<string, unknown>) => up(node).find((n) => Object.entries(style).every(([k, v]) => flat(n)[k] === v));
const inCard = (node: unknown) => !!around(node, { backgroundColor: lightTokens.bgSurface, borderRadius: radius.card });
const parts = (n: Json | string | null | (Json | string)[]): Json[] => (!n || typeof n === 'string' ? [] : Array.isArray(n) ? n.flatMap(parts) : [n, ...(n.children ?? []).flatMap(parts)]);
const wordsIn = (n: Json | string): string[] => (typeof n === 'string' ? [n.replace(/\u200B/g, '')] : n.type === 'Text' ? [(n.children ?? []).flatMap(wordsIn).join('')].filter(Boolean) : (n.children ?? []).flatMap(wordsIn));
const drawn = (ui: Ui) => parts(ui.toJSON() as unknown as Json);
const textsOf = (ui: Ui) => wordsIn({ type: 'View', props: {}, children: [ui.toJSON() as unknown as Json] });
const ticks = () => Object.values(HapticService).reduce((sum, f) => sum + (f as unknown as jest.Mock).mock.calls.length, 0);
/** The row a word of the page stands in: its last one, since a section can have the name of its row. */
const row = (ui: Ui, label: string) => ui.getAllByText(label).at(-1)!;
const button = (node: unknown) => up(node).find((n) => n.props.accessibilityRole === 'button' || n.props.accessibilityRole === 'link')!;
const box = (ui: Ui) => ui.getByPlaceholderText(PLACE);
/** The Back of an Android phone, as the sheet's window hears it. */
const phoneBack = (ui: Ui, title: string) => act(async () => { await fireEvent(ui.getByRole('header', { name: title }), 'requestClose'); });
async function openBio(ui: Ui, words?: string) {
  await press(row(ui, 'Bio'));
  if (words !== undefined) await type(ui, words);
}
const type = (ui: Ui, words: string) => act(async () => { await fireEvent.changeText(box(ui), words); });
const save = (ui: Ui) => press(ui.getByLabelText('Save bio'));
/** The coach comes back to the page: Settings stays drawn behind its tab, so only the focus says it. */
const comeBack = async () => { await act(async () => { [...mockFocus].forEach((on) => on()); }); await settle(); };

beforeEach(async () => {
  jest.clearAllMocks();
  await AsyncStorage.clear();
  mockFocus.clear();
  [mockBack, mockNoBooking, mockFaceId, mockBudget] = [true, false, true, { isError: false, refetch: jest.fn() }];
  noteHeadCoachHandlesMoney(false);
  for (const flag of ['coachTabsV2', 'romanChat', 'extensionImport'] as const) jest.replaceProperty(featureFlags, flag, true);
  wire = {
    'GET /coach/card': says({ bio: BIO }),
    'GET /profile': says({ bio: 'the old place' }),
    'PUT /profile': refuses(409),
    'GET /coach/clients': says([{ id: 'a' }, { id: 'b' }]),
    'GET /coach/practice': says({ practice_type: 'both' }),
    'GET /me/delete-account/status': says({ state: 'none' }),
    'GET /me/ai-consent/coach': says({ state: 'granted', granted: true }),
  };
  sent.length = 0;
  for (const verb of ['get', 'post', 'put', 'patch', 'delete'] as const) {
    jest.spyOn(api, verb).mockImplementation(((url: string, body?: unknown) => {
      const name = `${verb.toUpperCase()} ${url.split('?')[0]}`;
      if (verb !== 'get') sent.push([name, body]);
      return (wire[name] ?? says({}))();
    }) as never);
  }
  jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
  jest.spyOn(console, 'warn').mockImplementation(() => undefined);
});
afterEach(() => jest.restoreAllMocks());

// ── The page ──

it.each([['a page to go back to', true, true], ['nothing to go back to', true, false], ['the five tabs', false, true]])('1: the green top of the client page, %s: Back stands on it exactly when it did', async (_, tabs, canGoBack) => {
  jest.replaceProperty(featureFlags, 'coachTabsV2', tabs);
  mockBack = canGoBack;
  const ui = await show();
  const title = ui.getByRole('header', { name: 'Settings' });
  expect(flat(title)).toMatchObject({ color: lightTokens.textOnAccent, fontSize: 32 });
  expect(around(title, { backgroundColor: lightTokens.surface.masthead })).toBeTruthy();
  // The bar is there and green in both cases: the clock never stands on the page's own colour.
  expect(flat(ui.getByTestId('you-bar-inset', { includeHiddenElements: true }))).toMatchObject({ backgroundColor: lightTokens.surface.masthead, height: 47 });
  const scroll = drawn(ui).find((n) => /ScrollView/.test(n.type))!;
  expect(StyleSheet.flatten(scroll.props.contentContainerStyle)).toMatchObject({ paddingHorizontal: 0, paddingBottom: 0 });
  if (!tabs || !canGoBack) {
    expect(gone(ui.queryByTestId('settings-back'))).toBe(true);
    return;
  }
  expect(ui.getByTestId('settings-back').props.accessibilityLabel).toBe('Back');
  await press(ui.getByTestId('settings-back'));
  expect(mockNav.goBack).toHaveBeenCalledTimes(1);
});

it('2: on the green stand the round, "Coach", the name in serif and the address; with no name saved the address takes no place of it', async () => {
  const ui = await show();
  const on = within(ui.getByTestId('settings-header'));
  expect(on.getByText('Coach')).toBeTruthy();
  expect(on.getByText('Marcus Bell').props.numberOfLines).toBe(2);
  expect(flat(on.getByText('Marcus Bell')).fontFamily).toMatch(/^Cormorant/);
  expect(on.getByText(COACH.email)).toBeTruthy();
  const initials = on.getByText('MB', { includeHiddenElements: true });
  expect(flat(initials).fontFamily).toMatch(/^Cormorant/);
  expect(around(initials, { width: 56, height: 56 })).toBeTruthy();
  expect(around(initials, { backgroundColor: lightTokens.surface.masthead })).toBeTruthy();
  await ui.unmount();
  const none = await show({ ...COACH, name: COACH.email });
  const top = drawn(none).find((n) => n.props.testID === 'settings-header')!;
  expect(wordsIn(top)).toEqual(['Coach', COACH.email]);
  expect(parts(top).filter((n) => n.type === 'View' && (StyleSheet.flatten(n.props.style as never) as { width?: number } | undefined)?.width === 56)).toHaveLength(0); // no round without letters
});

const tab = (screen: string, more: object = {}) => ['ClientsStack', { screen, ...more }];
const calendar = (screen: string, more: object = {}) => ['CalendarStack', { screen, initial: false, pop: true, ...more }];
type Row = [label: string, icon: string, target: unknown[] | null, detail?: string];
/** Today's page (phone main 87d84402), section by section: name, icon, where a tap leads, second line. */
const TODAY: [string, Row[]][] = [
  ['Account', [['Name', 'person-outline', null], ['Email', 'mail-outline', null], ['Bio', 'create-outline', null], ['Change password', 'lock-closed-outline', null]]],
  ['Owner', [['Featured coach', 'star-outline', tab('FeaturedCoachEditor')]]],
  ['Client management', [['Active clients', 'people-outline', null], ['Import my records', 'cloud-download-outline', ['ImportData']], ['Invite codes', 'link-outline', tab('InviteCodes')],
    ['Bulk invite clients', 'mail-outline', tab('BulkInvite')], ['Invites & email', 'paper-plane-outline', tab('CoachInvites')]]],
  ['Payments', [['Packages', 'pricetags-outline', ['CoachPackagesList']], ['Payouts (Stripe Connect)', 'wallet-outline', ['CoachConnect']],
    ['Money', 'cash-outline', ['MoneyStack', { screen: 'CoachMoney', pop: true }]], ['AI credits', 'pie-chart-outline', null]]],
  ['Coach tools', [['Workout builder', 'barbell-outline', ['Templates', { screen: 'CoachWorkoutBuilder', initial: false }]], ['Booking inbox', 'calendar-outline', calendar('CoachBookingInbox')],
    ['Availability', 'time-outline', calendar('CoachAvailabilityEditor', { params: { coachId: 'c1' } })], ['Booking options', 'options-outline', calendar('CoachBookingOptions')],
    ['Appointment types', 'list-outline', calendar('CoachAppointmentTypes', { params: { coachId: 'c1' } })], ['Time off', 'airplane-outline', calendar('CoachTimeOff')]]],
  ['Business', [['Business profile', 'business-outline', ['CoachTeamProfile']]]],
  ['Notifications', [['Notification preferences', 'notifications-outline', tab('NotificationPreferences', { initial: false })]]],
  ['App preferences', [['Haptics', 'phone-portrait-outline', null]]],
  ['Security', [['Biometric unlock', '', null]]],
  ['Concierge', [['Roman', '', ['RomanChat'], 'Ask about programming, nutrition or running your practice.']]],
  ['Privacy', [['Roman (AI by Anthropic)', 'shield-checkmark-outline', null], ['Blocked users', 'ban-outline', ['BlockedUsers'], "Review and unblock people you've blocked from DMs"],
    ['Your conversations with Roman', 'time-outline', ['RomanConversations'], 'Kept until you delete them or your account']]],
  ['Cross-pillar practice', [['Both pillars view', 'git-merge-outline', ['BothPillars'], 'Unified roster \u00b7 universal search \u00b7 holistic insights']]],
  ['Privacy and data', [['Trust and privacy', 'shield-checkmark-outline', ['TrustCenter']], ['My data', 'download-outline', ['DataExport']], ['Delete my account', 'trash-outline', ['DeleteAccount']]]],
  ['Support', [['Support', 'chatbubble-ellipses-outline', ['SupportInbox'], 'Write to the support team.'], ['Help center', 'help-circle-outline', null, 'Guides for inviting clients, billing, and troubleshooting']]],
];
const NOT_FOR: Record<string, string[]> = {
  coach: ['Owner', 'Featured coach'],
  owner: [],
  // 12: today's page drew a sub-coach a Bio row that could never save; the money is the head coach's.
  sub_coach: ['Owner', 'Featured coach', 'Bio', 'Money', 'AI credits', 'Roman (AI by Anthropic)', 'Your conversations with Roman'],
};
const pageOf = (role: string) => TODAY.filter(([title]) => !NOT_FOR[role].includes(title)).map(([title, rows]) => [title, rows.filter(([label]) => !NOT_FOR[role].includes(label))] as [string, Row[]]);

it.each(['coach', 'owner', 'sub_coach'])('3: every row of today for a %s, by name, order, icon, second line and target, each in the white card under its title', async (role) => {
  noteHeadCoachHandlesMoney(role === 'sub_coach');
  const ui = await show({ ...COACH, role });
  const want = pageOf(role);
  const names = new Set(TODAY.flatMap(([title, rows]) => [title, ...rows.map(([label]) => label)]));
  const body = textsOf(ui).filter((w) => names.has(w));
  expect(body).toEqual(want.flatMap(([title, rows]) => [title, ...rows.map(([label]) => label)]));
  for (const [title, rows] of want) {
    expect([title, ui.getAllByText(title)[0].props.accessibilityRole]).toEqual([title, 'header']);
    for (const [label, icon, target, detail] of rows) {
      const at = row(ui, label);
      const whole = up(at).find((n) => flat(n).minHeight === layout.rowMinHeight)!;
      expect({ label, card: inCard(at), icon: !icon || !!within(whole as never).queryAllByTestId(/^(icon-|coach-settings-roman-ai-icon)/, { includeHiddenElements: true }).length }).toEqual({ label, card: true, icon: true });
      if (icon && label !== 'Roman (AI by Anthropic)') expect(within(whole as never).getByTestId(`icon-${icon}`, { includeHiddenElements: true })).toBeTruthy();
      if (detail) expect(within(whole as never).getByText(detail)).toBeTruthy();
      if (!target) continue;
      mockNav.navigate.mockClear();
      await press(at);
      expect([label, ...mockNav.navigate.mock.calls]).toEqual([label, target]);
    }
  }
}, 60000);

it('3: with the five tabs the booking rows and Money lead where they do today; without booking options or the import that row is gone', async () => {
  jest.replaceProperty(featureFlags, 'coachTabsV2', false);
  jest.replaceProperty(featureFlags, 'extensionImport', false);
  mockNoBooking = true;
  const ui = await show();
  await press(row(ui, 'Money'));
  await press(row(ui, 'Time off'));
  expect(mockNav.navigate.mock.calls).toEqual([['CoachMoney'], ['ClientsStack', { screen: 'CoachTimeOff' }]]);
  expect(gone(ui.queryByText('Booking options'))).toBe(true);
  expect(gone(ui.queryByText('Import my records'))).toBe(true);
});

it('4: a screen reader hears the words that stand there, what more was said is the hint, and every testID is still there', async () => {
  const ui = await show({ ...COACH, role: 'owner' });
  const pressed = drawn(ui).filter((n) => /^(button|link)$/.test(n.props.accessibilityRole) && n.props.testID !== 'settings-back');
  expect(pressed.length).toBeGreaterThan(24);
  for (const n of pressed) expect(n.props.accessibilityLabel).toBe(wordsIn(n).join(', '));
  const hints: Record<string, string> = {
    Money: 'Opens earnings, payouts and business numbers', 'Import my records': 'Import data from another platform',
    'Notification preferences': 'Channel and quiet-hour controls', Roman: 'Ask about programming, nutrition or running your practice.',
    'Blocked users': "View and manage the users you've blocked", 'Your conversations with Roman': 'See, open and delete your past conversations with Roman',
    'Both pillars view': 'Unified Body and Wealth roster, universal search, and cross-pillar insights', 'My data': 'Download a copy of your personal data',
    'Delete my account': 'Opens the account deletion screen with a 14-day grace period', Support: 'Opens the support page', 'Help center': 'Opens the help center in your browser',
  };
  for (const [label, hint] of Object.entries(hints)) expect([label, button(row(ui, label)).props.accessibilityHint]).toEqual([label, hint]);
  const ids = ['settings-header', 'settings-featured-coach', 'settings-active-clients', 'settings-active-clients-value', 'settings-import-data', 'settings-bulk-invite', 'settings-invites-and-email',
    'settings-money', 'settings-ai-credits', 'settings-ai-credits-value', 'settings-booking-options', 'settings-appointment-types', 'settings-time-off', 'coach-roman-entry-avatar',
    'coach-settings-roman-ai', 'coach-settings-roman-ai-icon', 'coach-settings-roman-ai-switch', 'coach-settings-roman-conversations'];
  expect(ids.filter((id) => !ui.queryByTestId(id, { includeHiddenElements: true }))).toEqual([]);
});

it('5: one tick for each tap on a row; Sign out warns once, a switch keeps its own', async () => {
  jest.spyOn(Linking, 'canOpenURL').mockResolvedValue(false);
  mockBudget = { isError: true, refetch: jest.fn() };
  const ui = await show({ ...COACH, role: 'owner' });
  const rows = [...TODAY.flatMap(([, list]) => list.filter(([, , target]) => target).map(([label]) => label)), 'AI credits', 'Help center', 'Bio', 'Change password', 'Sign out'];
  const count: [string, number][] = [];
  for (const label of rows) {
    jest.clearAllMocks();
    await press(row(ui, label));
    count.push([label, ticks()]);
  }
  expect(count.filter(([, n]) => n !== 1)).toEqual([]);
  expect(HapticService.warning).toHaveBeenCalledTimes(1);
  jest.clearAllMocks();
  await act(async () => { await fireEvent(ui.getByLabelText('Haptics'), 'valueChange', true); });
  expect(HapticService.mediumImpact).toHaveBeenCalledTimes(1);
}, 60000);

it('6: Account says what is saved, the bio on one line; Active clients is no button; AI credits keeps its sentence, and its tap after a failed load alone', async () => {
  let ui = await show();
  const after = (label: string) => { const all = textsOf(ui); return all[all.lastIndexOf(label) + 1]; };
  expect([after('Name'), after('Email'), after('Bio')]).toEqual(['Marcus Bell', COACH.email, BIO]);
  expect(ui.getByText(BIO).props.numberOfLines).toBe(1);
  expect(ui.getAllByText(COACH.email).every((n) => !n.props.numberOfLines)).toBe(true);
  expect(plain(ui.getByTestId('settings-active-clients'))).toMatchObject({ accessibilityLabel: 'Active clients, 2', accessible: true });
  expect(ui.getByTestId('settings-active-clients').props.accessibilityRole).toBeUndefined();
  expect(ui.getByTestId('settings-ai-credits').props.accessibilityLabel).toBe('AI credits, loading');
  expect(ui.getByTestId('settings-ai-credits').props.accessibilityRole).toBeUndefined();
  await ui.unmount();
  wire['GET /coach/clients'] = silent;
  wire['GET /coach/card'] = says({ bio: null });
  mockBudget = { isError: true, refetch: jest.fn() };
  ui = await show({ ...COACH, name: undefined });
  expect([after('Name'), after('Bio')]).toEqual(['Not added yet', 'Add a bio']);
  expect(ui.getByTestId('settings-active-clients').props.accessibilityLabel).toBe('Active clients, not loaded');
  expect(plain(ui.getByTestId('settings-ai-credits'))).toMatchObject({ accessibilityRole: 'button', accessibilityLabel: 'AI credits. The balance did not load. Tap to try again.' });
  await press(ui.getByTestId('settings-ai-credits'));
  expect(mockBudget.refetch).toHaveBeenCalledTimes(1);
});

it('7: the title Security comes and goes with its one row', async () => {
  let ui = await show();
  expect(ui.getByLabelText('Biometric unlock').props.accessibilityRole).toBe('switch');
  expect(inCard(ui.getByText('Biometric unlock'))).toBe(true);
  await ui.unmount();
  mockFaceId = false;
  ui = await show();
  expect(gone(ui.queryByText('Biometric unlock'))).toBe(true);
  expect(gone(ui.queryByText('Security'))).toBe(true);
});

it('7: Haptics and Roman are switches in forest; the whole Roman row is pressed, one part of it speaks, and what was not saved is an alert in the card', async () => {
  wire['DELETE /me/ai-consent/coach'] = refuses(503);
  const ui = await show();
  for (const name of ['Haptics', 'Roman (AI by Anthropic)']) {
    expect(plain(ui.getByLabelText(name))).toMatchObject({ accessibilityRole: 'switch', value: true });
    expect(JSON.stringify(ui.getByLabelText(name).props)).toContain(lightTokens.accent);
  }
  expect(ui.getByTestId('coach-settings-roman-ai').props.accessible).toBe(false);
  await press(ui.getByTestId('coach-settings-roman-ai'));
  const failed = ui.getByTestId('coach-settings-roman-ai-failed');
  expect(failed.props.accessibilityRole).toBe('alert');
  expect(inCard(failed)).toBe(true);
  expect(around(failed, { borderLeftWidth: 3 })).toBeTruthy();
  expect(ui.getByTestId('coach-settings-roman-ai-switch').props.value).toBe(true);
  expect(flat(ui.getByTestId('coach-roman-entry-avatar', { includeHiddenElements: true }))).toMatchObject({ width: 28, height: 28 });
  await act(async () => { await fireEvent(ui.getByLabelText('Haptics'), 'valueChange', false); });
  expect(ui.getByLabelText('Haptics').props.value).toBe(false);
});

it('2M: the switch is the coach\'s own and counts at once: off without a tick, on with one', async () => {
  const order: string[] = [];
  jest.mocked(setCoachHapticsEnabled).mockImplementation((on) => { order.push(`switch ${on}`); });
  jest.mocked(HapticService.mediumImpact).mockImplementation(async () => { order.push('tick'); });
  const ui = await show();
  for (const on of [false, true]) await act(async () => { await fireEvent(ui.getByLabelText('Haptics'), 'valueChange', on); });
  expect(order).toEqual(['switch false', 'switch true', 'tick']);
  expect(await AsyncStorage.getItem('gp_client_settings')).toBeNull();
});

it('8: the three states of the deletion row, with today\'s words', async () => {
  const status = held();
  wire['GET /me/delete-account/status'] = status.answer;
  let ui = await show();
  expect(ui.getByLabelText('Account deletion, Checking\u2026').props.accessibilityRole).toBeUndefined();
  await status.give({ state: 'none' });
  expect(flat(ui.getByText('Delete my account')).color).toBe(colors.error);
  await ui.unmount();
  wire['GET /me/delete-account/status'] = says({ state: 'confirmed', purge_after: '2027-01-08T12:00:00.000Z' });
  ui = await show();
  await press(ui.getByLabelText('Deletion scheduled, Permanent on Jan 8, 2027 \u2014 tap to cancel'));
  expect(jest.mocked(Alert.alert).mock.calls.at(-1)?.slice(0, 2)).toEqual(['Keep account', 'Cancel the scheduled deletion and keep your account active?']);
});

it('8: a deletion that is canceled is gone from the row at once, and a read that fails later says nothing new', async () => {
  wire['GET /me/delete-account/status'] = says({ state: 'confirmed', purge_after: '2027-01-08T12:00:00.000Z' });
  const ui = await show();
  const again = () => act(async () => { [...mockFocus].forEach((on) => on()); });
  wire['GET /me/delete-account/status'] = silent;
  await again();
  expect(gone(ui.queryByText('Deletion scheduled'))).toBe(false);
  await press(row(ui, 'Deletion scheduled'));
  const buttons = jest.mocked(Alert.alert).mock.calls.at(-1)![2];
  await act(async () => { await buttons?.find((b) => b.text === 'Keep account')?.onPress?.(); });
  expect(gone(ui.queryByText('Deletion scheduled'))).toBe(true);
  expect(gone(ui.queryByText('Delete my account'))).toBe(false);
  expect(jest.mocked(Alert.alert).mock.calls.at(-1)).toEqual(['Deletion canceled', 'Your account is no longer scheduled for deletion.']);
});

it('8: Sign out is a quiet line of ink that asks first, Help center is a link with its own mark, and the version closes the page in a card', async () => {
  const ui = await show();
  const out = ui.getByText('Sign out');
  expect(flat(out).color).toBe(lightTokens.textPrimary);
  expect([inCard(out), flat(button(out)).borderWidth, gone(ui.queryByTestId('icon-log-out-outline'))]).toEqual([false, undefined, true]);
  await press(out);
  const [title, body, buttons] = jest.mocked(Alert.alert).mock.calls.at(-1)!;
  expect([title, body]).toEqual(['Sign out', 'Are you sure you want to sign out?']);
  expect(signOut).not.toHaveBeenCalled();
  buttons?.find((b) => b.text === 'Sign out')?.onPress?.();
  expect(signOut).toHaveBeenCalledTimes(1);
  const help = button(ui.getByText('Help center'));
  expect(help.props.accessibilityRole).toBe('link');
  expect(within(help as never).getByTestId('icon-open-outline', { includeHiddenElements: true })).toBeTruthy();
  const texts = textsOf(ui);
  expect(texts.slice(-2)).toEqual(['TGP Fitness v1.0.0', 'Coach edition']);
  expect(inCard(ui.getByText('Coach edition'))).toBe(true);
});

// ── The bio ──

it('9: the bio comes from the coach card, and a new one is saved there: the row shows the words of the answer', async () => {
  wire['PATCH /coach/card'] = says({ bio: 'As the server keeps it.' });
  const ui = await show();
  await openBio(ui);
  expect(plain(box(ui))).toMatchObject({ value: BIO, maxLength: 280 });
  expect(ui.getByText(`${BIO.length}/280`)).toBeTruthy();
  await act(async () => { await fireEvent.changeText(box(ui), 'New words'); });
  expect(ui.getByText('9/280')).toBeTruthy();
  await press(ui.getByLabelText('Save bio'));
  expect(sent).toEqual([['PATCH /coach/card', { bio: 'New words' }]]);
  expect(gone(ui.queryByPlaceholderText(PLACE))).toBe(true);
  expect(ui.getByText('As the server keeps it.')).toBeTruthy();
  expect(await AsyncStorage.getItem('gp_coach_bio_c1')).toBe('As the server keeps it.');
  expect(HapticService.success).toHaveBeenCalledTimes(1);
});

it('9: an emptied box is saved as no bio, and the kept copy goes with it', async () => {
  wire['PATCH /coach/card'] = says({ bio: null });
  const ui = await show();
  await openBio(ui, '  ');
  await press(ui.getByLabelText('Save bio'));
  expect(sent).toEqual([['PATCH /coach/card', { bio: null }]]);
  expect(ui.getByText('Add a bio')).toBeTruthy();
  expect(await AsyncStorage.getItem('gp_coach_bio_c1')).toBeNull();
});

it('9: Save with nothing typed sends nothing, over a bio and over none', async () => {
  for (const bio of [BIO, null]) {
    wire['GET /coach/card'] = says({ bio });
    const ui = await show();
    await openBio(ui);
    await save(ui);
    expect(gone(ui.queryByPlaceholderText(PLACE))).toBe(true);
    await ui.unmount();
  }
  expect(sent).toEqual([]);
  expect(HapticService.success).not.toHaveBeenCalled();
});

it('9: a read that answers after the save does not bring the old words back', async () => {
  const slow = held();
  wire['PATCH /coach/card'] = says({ bio: 'New words' });
  const ui = await show();
  wire['GET /coach/card'] = slow.answer;
  await comeBack();
  await openBio(ui, 'New words');
  await save(ui);
  await slow.give({ bio: BIO });
  expect(ui.getByText('New words')).toBeTruthy();
  expect(await AsyncStorage.getItem('gp_coach_bio_c1')).toBe('New words');
});

it('2M: two taps on Save before an answer: one success, the sheet goes and the row is right', async () => {
  const [one, two] = [held(), held()];
  const queue = [one.answer, two.answer];
  wire['PATCH /coach/card'] = () => queue.shift()!();
  const ui = await show();
  await openBio(ui, 'New words');
  const go = ui.getByLabelText('Save bio');
  await act(async () => { void fireEvent.press(go); void fireEvent.press(go); });
  await one.give({ bio: 'New words' });
  await two.give({ bio: 'New words' });
  await settle();
  expect(gone(ui.queryByPlaceholderText(PLACE))).toBe(true);
  expect(ui.getByText('New words')).toBeTruthy();
  expect(HapticService.success).toHaveBeenCalledTimes(1);
});

it('2M: the bio is read again on every return, and what stood there stays until the answer', async () => {
  const ui = await show();
  const slow = held();
  wire['GET /coach/card'] = slow.answer;
  await comeBack();
  expect(ui.getByText(BIO)).toBeTruthy();
  await slow.give({ bio: 'From the other phone' });
  expect(ui.getByText('From the other phone')).toBeTruthy();
  expect(await AsyncStorage.getItem('gp_coach_bio_c1')).toBe('From the other phone');
  wire['GET /coach/card'] = silent;
  await comeBack();
  expect(ui.getByText('From the other phone')).toBeTruthy();
});

it('2M: of two reads the newer one counts, whichever answers last', async () => {
  const [first, second] = [held(), held()];
  const ui = await show();
  wire['GET /coach/card'] = first.answer;
  await comeBack();
  wire['GET /coach/card'] = second.answer;
  await comeBack();
  await second.give({ bio: 'Newer words' });
  await first.give({ bio: 'Older words' });
  expect(ui.getByText('Newer words')).toBeTruthy();
  expect(await AsyncStorage.getItem('gp_coach_bio_c1')).toBe('Newer words');
});

it('2M: the kept copy stands in the row before the server answers', async () => {
  await AsyncStorage.setItem('gp_coach_bio_c1', 'Kept words');
  const slow = held();
  wire['GET /coach/card'] = slow.answer;
  const ui = await show();
  expect(ui.getByText('Kept words')).toBeTruthy();
  await slow.give({ bio: BIO });
  expect(ui.getByText(BIO)).toBeTruthy();
});

it('2M: while nothing is known the row does not say "Add a bio": not before the first answer, not after a failed read; it does for a coach without a bio or a card', async () => {
  const slow = held();
  wire['GET /coach/card'] = slow.answer;
  let ui = await show();
  const says404 = async () => { await ui.unmount(); wire['GET /coach/card'] = refuses(404); ui = await show(); };
  const unknown = () => {
    expect(gone(ui.queryByText('Add a bio'))).toBe(true);
    expect(gone(ui.queryByLabelText('Bio, not loaded'))).toBe(false);
    expect(within(ui.getByLabelText('Bio, not loaded')).getByText('\u2014')).toBeTruthy();
  };
  unknown();
  await slow.give({ bio: null });
  expect(gone(ui.queryByText('Add a bio'))).toBe(false);
  await ui.unmount();
  wire['GET /coach/card'] = silent;
  ui = await show();
  unknown();
  await says404();
  expect(gone(ui.queryByText('Add a bio'))).toBe(false);
});

it.each([['nothing is known of', null], ['only the copy on the phone is known of', 'Kept words']])(
  '2M: a sheet opened over a bio that %s reads once more first, and no words can be typed or sent before it was seen', async (_, kept) => {
    if (kept) await AsyncStorage.setItem('gp_coach_bio_c1', kept);
    wire['GET /coach/card'] = silent;
    const ui = await show();
    const slow = held();
    wire['GET /coach/card'] = slow.answer;
    await openBio(ui);
    const field = ui.getByLabelText('Bio', { exact: true });
    expect(field.props.editable).toBe(false);
    expect(field.props.value).toBe(kept ?? '');
    expect(gone(ui.queryByPlaceholderText(PLACE))).toBe(true); // it does not ask for a bio that may be there
    await press(ui.getByLabelText('Save bio'));
    expect(sent).toEqual([]);
    await slow.give({ bio: BIO });
    expect(plain(box(ui))).toMatchObject({ value: BIO, editable: true });
    await type(ui, 'New words');
    wire['PATCH /coach/card'] = says({ bio: 'New words' });
    await save(ui);
    expect(sent).toEqual([['PATCH /coach/card', { bio: 'New words' }]]);
  });

it('2M: with no answer again the sheet says what a page says that did not load, and offers another try or Cancel, no box', async () => {
  await AsyncStorage.setItem('gp_coach_bio_c1', 'Kept words');
  wire['GET /coach/card'] = silent;
  const ui = await show();
  await openBio(ui);
  expect(ui.getByText(NOT_LOADED)).toBeTruthy();
  expect(gone(ui.queryByLabelText('Bio', { exact: true }))).toBe(true);
  expect(gone(ui.queryByLabelText('Save bio'))).toBe(true);
  await press(ui.getByLabelText('Cancel'));
  expect(gone(ui.queryByText(NOT_LOADED))).toBe(true);
  await openBio(ui);
  wire['GET /coach/card'] = says({ bio: BIO });
  await press(ui.getByLabelText('Try again'));
  expect(gone(ui.queryByText(NOT_LOADED))).toBe(true);
  expect(plain(box(ui))).toMatchObject({ value: BIO, editable: true });
  expect(sent).toEqual([]);
});

it('2M: a sheet opened during the first read waits for it, and Cancel is free', async () => {
  const slow = held();
  wire['GET /coach/card'] = slow.answer;
  const ui = await show();
  await openBio(ui);
  const reads = () => jest.mocked(api.get).mock.calls.filter(([url]) => url === '/coach/card').length;
  expect(reads()).toBe(1);
  await press(ui.getByLabelText('Cancel'));
  expect(gone(ui.queryByLabelText('Save bio'))).toBe(true);
  await openBio(ui);
  await slow.give({ bio: BIO });
  expect(plain(box(ui))).toMatchObject({ value: BIO, editable: true });
  expect(reads()).toBe(1);
});

it.each([['answers', BIO], ['fails', null]])('2M: words the coach is typing stay when a read that comes late %s, and can be saved', async (_, late) => {
  let end: () => void = () => undefined;
  const ui = await show();
  wire['GET /coach/card'] = () => new Promise((done, fail) => { end = () => (late ? done({ data: { bio: 'From the other phone' } }) : fail(new Error('Network Error'))); });
  await comeBack();
  await openBio(ui, 'Half a thought');
  await act(async () => { end(); });
  await settle();
  expect(plain(box(ui))).toMatchObject({ value: 'Half a thought', editable: true });
  expect(gone(ui.queryByText(NOT_LOADED))).toBe(true);
  wire['PATCH /coach/card'] = says({ bio: 'Half a thought' });
  await save(ui);
  expect(sent).toEqual([['PATCH /coach/card', { bio: 'Half a thought' }]]);
  expect(ui.getByText('Half a thought')).toBeTruthy();
  // What was saved is known: the box opens again at once.
  await openBio(ui);
  expect(plain(box(ui))).toMatchObject({ value: 'Half a thought', editable: true });
});

it('2M: a page that comes into view behind an open sheet reads nothing', async () => {
  const ui = await show();
  await openBio(ui);
  wire['GET /coach/card'] = says({ bio: 'From the other phone' });
  await comeBack();
  expect(box(ui).props.value).toBe(BIO);
});

it('2M: a save whose answer was lost: after Cancel and a return the row says what was kept', async () => {
  wire['PATCH /coach/card'] = silent;
  const ui = await show();
  await openBio(ui, 'New words');
  await save(ui);
  wire['GET /coach/card'] = says({ bio: 'New words' });
  await press(ui.getByLabelText('Cancel'));
  await comeBack();
  expect(ui.getByText('New words')).toBeTruthy();
});

it.each([['no answer', silent, NO_ANSWER], ['a refusal (404)', refuses(404), REFUSED], ['a refusal (403)', refuses(403), REFUSED], ['a server that is down (503)', refuses(503), REFUSED]] as const)(
  '10: %s is said for what it is, and the sheet stays open with the typed words', async (_, answer, why) => {
    wire['PATCH /coach/card'] = answer;
    const ui = await show();
    await openBio(ui, 'New words');
    await press(ui.getByLabelText('Save bio'));
    expect(ui.getByText(why)).toBeTruthy();
    expect(box(ui).props.value).toBe('New words');
    expect(await AsyncStorage.getItem('gp_coach_bio_c1')).toBe(BIO);
    // The next try takes the line away.
    await act(async () => { await fireEvent.changeText(box(ui), 'New words.'); });
    expect(gone(ui.queryByText(why))).toBe(true);
  });

it('11: two coaches on one phone: the kept copy is of the one signed in, and an answer after the change of account is dropped', async () => {
  await AsyncStorage.setItem('gp_coach_bio_c1', 'Kept words of c1');
  await AsyncStorage.setItem('gp_coach_bio_c2', 'Kept words of c2');
  wire['GET /coach/card'] = says({ bio: 'Kept words of c1' });
  const [late, slow] = [held(), held()];
  wire['PATCH /coach/card'] = late.answer;
  const ui = await show();
  expect(ui.getByText('Kept words of c1')).toBeTruthy();
  await openBio(ui, 'New words of c1');
  await press(ui.getByLabelText('Save bio'));
  wire['GET /coach/card'] = silent;
  const other = { ...COACH, id: 'c2', name: 'Dana Fox', email: 'dana@example.org' };
  mockUser = other;
  await ui.rerender(page());
  await settle();
  expect(gone(ui.queryByPlaceholderText(PLACE))).toBe(true);
  await late.give({ bio: 'New words of c1' });
  expect(ui.getByText('Kept words of c2')).toBeTruthy();
  expect(gone(ui.queryByText(/of c1/))).toBe(true);
  expect(await AsyncStorage.getItem('gp_coach_bio_c2')).toBe('Kept words of c2');
  // The same for a read.
  wire['GET /coach/card'] = slow.answer;
  mockUser = COACH;
  await ui.rerender(page());
  wire['GET /coach/card'] = says({ bio: 'Card of c2' });
  mockUser = other;
  await ui.rerender(page());
  await settle();
  await slow.give({ bio: 'Card of c1' });
  expect(ui.getByText('Card of c2')).toBeTruthy();
  expect(await AsyncStorage.getItem('gp_coach_bio_c1')).toBe('Kept words of c1');
});

const DANA = { ...COACH, id: 'c2', name: 'Dana Fox', email: 'dana@example.org' };
const next = async (ui: Ui, user: Record<string, unknown> | null) => { mockUser = user; await ui.rerender(page()); await settle(); };

it('2M: the next coach on the phone never sees the words of the one before, also when nothing is known of the next one', async () => {
  const ui = await show();
  expect(ui.getByText(BIO)).toBeTruthy();
  wire['GET /coach/card'] = silent;
  await next(ui, DANA);
  expect(gone(ui.queryByText(BIO))).toBe(true);
  expect(gone(ui.queryByLabelText('Bio, not loaded'))).toBe(false);
  await openBio(ui);
  expect(ui.getByText(NOT_LOADED)).toBeTruthy();
});

it('2M: a kept copy that the phone hands over late, after the change of account, is not shown to the next coach', async () => {
  const real = AsyncStorage.getItem;
  let give: () => void = () => undefined;
  const slow = new Promise<string>((done) => { give = () => done('Kept words of c1'); });
  AsyncStorage.getItem = ((key: string) => (key === 'gp_coach_bio_c1' ? slow : real(key))) as typeof real;
  try {
    wire['GET /coach/card'] = silent;
    const ui = await show();
    await next(ui, DANA);
    await act(async () => { give(); });
    await settle();
    expect(gone(ui.queryByText('Kept words of c1'))).toBe(true);
    expect(ui.getByLabelText('Bio, not loaded')).toBeTruthy();
  } finally {
    AsyncStorage.getItem = real;
  }
});

it('2M: a read of the coach before that fails late says nothing to the next one, whose own bio is still waited for', async () => {
  const ui = await show();
  let fail: () => void = () => undefined;
  wire['GET /coach/card'] = () => new Promise((_, no) => { fail = () => no(new Error('Network Error')); });
  await comeBack();
  const slow = held();
  wire['GET /coach/card'] = slow.answer;
  await next(ui, DANA);
  await openBio(ui);
  expect(ui.getByLabelText('Bio').props.editable).toBe(false);
  await act(async () => { fail(); });
  await settle();
  expect(gone(ui.queryByText(NOT_LOADED))).toBe(true);
  await slow.give({ bio: 'Card of c2' });
  expect(plain(box(ui))).toMatchObject({ value: 'Card of c2', editable: true });
});

it.each([['a refusal', 503, REFUSED], ['no answer', undefined, NO_ANSWER]])('2M: %s that comes after the change of account says nothing to the next coach', async (_, status, why) => {
  let fail: () => void = () => undefined;
  wire['PATCH /coach/card'] = () => new Promise((__, no) => { fail = () => no(Object.assign(new Error('refused'), status ? { response: { status, data: {} } } : {})); });
  const ui = await show();
  await openBio(ui, 'New words of c1');
  await save(ui);
  wire['GET /coach/card'] = says({ bio: 'Card of c2' });
  await next(ui, null);
  expect(gone(ui.queryByPlaceholderText(PLACE))).toBe(true);
  await next(ui, DANA);
  await openBio(ui, 'Words of c2');
  await act(async () => { fail(); });
  await settle();
  expect(gone(ui.queryByText(why))).toBe(true);
  expect(plain(box(ui))).toMatchObject({ value: 'Words of c2', editable: true });
});

it('12: a sub-coach has no Bio row and the server is not asked for one', async () => {
  const ui = await show({ ...COACH, role: 'sub_coach' });
  expect(gone(ui.queryByText('Bio'))).toBe(true);
  expect(ui.getByText('Change password')).toBeTruthy();
  expect(jest.mocked(api.get).mock.calls.map(([url]) => url)).not.toContain('/coach/card');
});

// ── The two sheets ──

const SHEETS = [['Edit bio', 'Bio', PLACE, 'Save', 'Save bio'], ['Change password', 'Change password', 'New password (min 8 chars)', 'Update', 'Update password']] as const;
it.each(SHEETS)('13: %s is a sheet from the bottom with one filled button, and an error is read out at once', async (title, rowName, place, action, spoken) => {
  wire['PATCH /coach/card'] = silent;
  const aloud = jest.spyOn(AccessibilityInfo, 'announceForAccessibility').mockImplementation(() => undefined);
  const ui = await show();
  await press(row(ui, rowName));
  const heading = ui.getByRole('header', { name: title });
  expect(flat(heading).fontFamily).toMatch(/^Cormorant/);
  const sheet = around(heading, { borderTopLeftRadius: radius.sheet, borderTopRightRadius: radius.sheet, backgroundColor: lightTokens.bgPrimary })!;
  expect(flat(sheet.parent)).toMatchObject({ backgroundColor: withAlpha(lightTokens.textPrimary, 0.42), justifyContent: 'flex-end' });
  expect(flat(within(sheet as never).getByTestId('settings-sheet-grab', { includeHiddenElements: true }))).toMatchObject({ width: 40, height: 5 });
  const field = ui.getByPlaceholderText(place);
  expect(flat(field)).toMatchObject({ backgroundColor: lightTokens.bgSurface, borderRadius: radius.input });
  await act(async () => { await fireEvent(field, 'focus', {}); });
  expect(flat(ui.getByPlaceholderText(place))).toMatchObject({ borderLeftWidth: 3, borderLeftColor: lightTokens.accent });
  const go = ui.getByLabelText(spoken);
  expect(within(go).getByText(action)).toBeTruthy();
  expect(flat(go)).toMatchObject({ backgroundColor: lightTokens.accent, borderRadius: radius.button });
  expect(flat(ui.getByLabelText('Cancel')).backgroundColor).toBeUndefined();
  const order = textsOf(ui);
  expect(order.lastIndexOf('Cancel')).toBeGreaterThan(order.lastIndexOf(action));
  await act(async () => { await fireEvent.changeText(ui.getByPlaceholderText(place), 'short'); });
  await press(go);
  const why = ui.getByText(title === 'Edit bio' ? NO_ANSWER : 'New password must be at least 8 characters.');
  expect(why.props.accessibilityLiveRegion).toBe('assertive');
  expect(around(why, { borderLeftWidth: 3 })).toBeTruthy();
  expect(aloud.mock.calls).toEqual([[why.props.children]]);
});

it('13: the password sheet keeps its fields, its autofill, its rules and what Cancel clears', async () => {
  const update = jest.mocked(updateSupabasePassword).mockResolvedValue({ ok: false, message: 'Choose another one.' } as never);
  const ui = await show();
  await press(row(ui, 'Change password'));
  const fields = () => ['New password', 'Confirm new password'].map((name) => ui.getByLabelText(name));
  for (const f of fields()) expect(plain(f)).toMatchObject({ secureTextEntry: true, textContentType: 'newPassword' });
  const type = async (a: string, b: string) => { for (const [f, w] of [[0, a], [1, b]] as const) await act(async () => { await fireEvent.changeText(fields()[f], w); }); };
  const go = () => press(ui.getByLabelText('Update password'));
  await type('longenough1', 'other');
  await go();
  expect(ui.getByText('Passwords do not match.')).toBeTruthy();
  expect(update).not.toHaveBeenCalled();
  await type('longenough1', 'longenough1');
  await go();
  expect(ui.getByText('Choose another one.')).toBeTruthy();
  await press(ui.getByLabelText('Cancel'));
  await press(row(ui, 'Change password'));
  expect(fields().map((f) => f.props.value)).toEqual(['', '']);
  expect(gone(ui.queryByText('Choose another one.'))).toBe(true);
  update.mockResolvedValue({ ok: true } as never);
  await type('longenough1', 'longenough1');
  await go();
  expect(update).toHaveBeenLastCalledWith('longenough1', expect.anything());
  expect(gone(ui.queryByLabelText('New password'))).toBe(true);
  expect(jest.mocked(Alert.alert).mock.calls.at(-1)).toEqual(['Password updated', 'Your password has been changed.']);
});

it.each([['Cancel', async (ui: Ui) => press(ui.getByLabelText('Cancel'))], ['the Back of an Android phone', async (ui: Ui) => phoneBack(ui, 'Edit bio')]] as const)(
  '15: %s puts back the words of the moment Edit bio was opened, and does nothing while they are sent', async (_, leave) => {
    const answer = held();
    wire['PATCH /coach/card'] = answer.answer;
    const ui = await show();
    await openBio(ui, 'Half a thou');
    await leave(ui);
    expect(gone(ui.queryByPlaceholderText(PLACE))).toBe(true);
    expect(ui.getByText(BIO)).toBeTruthy();
    await openBio(ui);
    expect(box(ui).props.value).toBe(BIO);
    await act(async () => { await fireEvent.changeText(box(ui), 'New words'); });
    await press(ui.getByLabelText('Save bio'));
    await leave(ui);
    expect(plain(box(ui))).toMatchObject({ value: 'New words', editable: false });
    await answer.give({ bio: 'New words' });
    await settle();
    expect(gone(ui.queryByPlaceholderText(PLACE))).toBe(true);
  });

it('15: the Back of an Android phone closes the password sheet as Cancel does', async () => {
  const ui = await show();
  await press(row(ui, 'Change password'));
  await act(async () => { await fireEvent.changeText(ui.getByLabelText('New password'), 'longenough1'); });
  await phoneBack(ui, 'Change password');
  expect(gone(ui.queryByLabelText('New password'))).toBe(true);
  await press(row(ui, 'Change password'));
  expect(ui.getByLabelText('New password').props.value).toBe('');
});

/** Opens Change password, types it twice and presses Update; the answers of the server come from `answer`. */
const answers = () => {
  const give: ((v: unknown) => Promise<void>)[] = [];
  jest.mocked(updateSupabasePassword).mockImplementation(() => new Promise((done) => { give.push((v) => act(async () => { done(v as never); })); }));
  return give;
};
const fill = async (ui: Ui, password: string) => { for (const f of ['New password', 'Confirm new password']) await act(async () => { await fireEvent.changeText(ui.getByLabelText(f), password); }); };
const update = (ui: Ui) => press(ui.getByLabelText('Update password'));
const WAYS = [['Cancel', async (ui: Ui) => press(ui.getByLabelText('Cancel'))], ['the Back of an Android phone, by button or swipe,', async (ui: Ui) => phoneBack(ui, 'Change password')]] as const;

it.each(WAYS)('2M: %s leaves the password sheet while Update waits; it opens again empty and ready, and a refusal that comes late is not said there', async (_, leave) => {
  const give = answers();
  const ui = await show();
  await press(row(ui, 'Change password'));
  await fill(ui, 'longenough1');
  await update(ui);
  expect(ui.getByLabelText('Update password').props.accessibilityState).toMatchObject({ busy: true });
  await leave(ui);
  expect(gone(ui.queryByLabelText('New password'))).toBe(true);
  await press(row(ui, 'Change password'));
  expect(ui.getByLabelText('New password').props.value).toBe('');
  expect(ui.getByLabelText('Update password').props.accessibilityState).toMatchObject({ busy: false });
  await fill(ui, 'another one 2');
  await update(ui);
  await give[0]({ ok: false, message: 'Choose another one.' });
  expect(gone(ui.queryByText('Choose another one.'))).toBe(true);
  expect(ui.getByLabelText('Update password').props.accessibilityState).toMatchObject({ busy: true }); // the second one still waits
  await give[1]({ ok: false, message: 'Of the second one.' });
  expect(ui.getByText('Of the second one.')).toBeTruthy();
  expect(ui.getByLabelText('New password').props.value).toBe('another one 2');
});

it('2M: a change that was left and then went through is told, and a sheet opened since stays as it is', async () => {
  const give = answers();
  const ui = await show();
  await press(row(ui, 'Change password'));
  await fill(ui, 'longenough1');
  await update(ui);
  await press(ui.getByLabelText('Cancel'));
  await press(row(ui, 'Change password'));
  await fill(ui, 'half typ');
  await give[0]({ ok: true });
  expect(jest.mocked(Alert.alert).mock.calls.at(-1)).toEqual(['Password updated', 'Your password has been changed.']);
  expect(ui.getByLabelText('New password').props.value).toBe('half typ');
});

const SAME = { ok: false, message: 'Choose a password different from your current one.', same: true };
const UNSURE = { ok: false, message: 'No answer yet. Check your connection, then tap again.', unsure: true };
it('2M: Update again after no answer: the server has this password already, so the first one went through', async () => {
  const give = answers();
  const ui = await show();
  await press(row(ui, 'Change password'));
  await fill(ui, 'longenough1');
  await update(ui);
  await give[0](UNSURE);
  expect(ui.getByText(UNSURE.message)).toBeTruthy();
  await update(ui);
  // A try that never left the phone does not take away what the first one may have done.
  await give[1]({ ok: false, message: 'Not reached.' });
  await update(ui);
  await give[2](SAME);
  expect(gone(ui.queryByLabelText('New password'))).toBe(true);
  expect(jest.mocked(Alert.alert).mock.calls.at(-1)).toEqual(['Password updated', 'Your password has been changed.']);
  // Without a try of its own that got no answer the words are the server's.
  await press(row(ui, 'Change password'));
  await fill(ui, 'longenough1');
  await update(ui);
  await give[3](SAME);
  expect(ui.getByText(SAME.message)).toBeTruthy();
});

it('2M: another password than the one that got no answer is not taken for it', async () => {
  const give = answers();
  const ui = await show();
  await press(row(ui, 'Change password'));
  await fill(ui, 'longenough1');
  await update(ui);
  await give[0](UNSURE);
  await fill(ui, 'the old one 0');
  await update(ui);
  await give[1](SAME);
  expect(ui.getByText(SAME.message)).toBeTruthy();
});

const handed = (i: number) => jest.mocked(updateSupabasePassword).mock.calls[i][1]!;
const TOLD = ['Password updated', 'Your password has been changed.'];
it.each(WAYS)('2M: %s tells the change that its page was left, and a new one that it was not', async (_, leave) => {
  answers();
  const ui = await show();
  await press(row(ui, 'Change password'));
  await fill(ui, 'longenough1');
  await update(ui);
  expect(handed(0).left!()).toBe(false);
  await leave(ui);
  expect(handed(0).left!()).toBe(true);
  await press(row(ui, 'Change password'));
  await fill(ui, 'longenough1');
  await update(ui);
  expect([handed(0).left!(), handed(1).left!()]).toEqual([true, false]);
});

it('2M: a yes after the limit is told as updated; the sheet that still stands on that password goes, another one stays', async () => {
  const give = answers();
  const ui = await show();
  const late = async (i: number) => { await act(async () => { handed(i).onLate!(); }); };
  const told = () => jest.mocked(Alert.alert).mock.calls;
  await press(row(ui, 'Change password'));
  await fill(ui, 'longenough1');
  await update(ui);
  await give[0](UNSURE);
  await late(0);
  expect(gone(ui.queryByLabelText('New password'))).toBe(true);
  expect(told()).toEqual([TOLD]);
  // Another password is typed by then.
  await press(row(ui, 'Change password'));
  await fill(ui, 'longenough2');
  await update(ui);
  await give[1](UNSURE);
  await fill(ui, 'half typ');
  await late(1);
  expect(ui.getByLabelText('New password').props.value).toBe('half typ');
  expect(told()).toEqual([TOLD, TOLD]);
  // The sheet was left.
  await press(ui.getByLabelText('Cancel'));
  await late(1);
  expect(told()).toEqual([TOLD, TOLD, TOLD]);
  expect(gone(ui.queryByLabelText('New password'))).toBe(true);
});

it('16: back from a page behind a row nothing on the page goes and comes again, so it keeps its place in the scroll', async () => {
  wire['GET /me/delete-account/status'] = says({ state: 'confirmed', purge_after: '2027-01-08T12:00:00.000Z' });
  const ui = await show();
  const before = JSON.stringify(ui.toJSON());
  expect(before).toContain('Both pillars view');
  const [practice, deletion] = [held(), held()];
  wire['GET /coach/practice'] = practice.answer;
  wire['GET /me/delete-account/status'] = deletion.answer;
  await act(async () => { [...mockFocus].forEach((on) => on()); });
  expect(JSON.stringify(ui.toJSON())).toBe(before);
  // The new answers still count.
  await practice.give({ practice_type: 'fitness_only' });
  await deletion.give({ state: 'none' });
  expect(gone(ui.queryByText('Both pillars view'))).toBe(true);
  expect(ui.getByText('Delete my account')).toBeTruthy();
});
