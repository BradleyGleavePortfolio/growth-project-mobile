/** LO lens, review only: never merge. */
import React from 'react';
import { AccessibilityInfo, Alert, Linking, StyleSheet } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { act, fireEvent, render, within } from '@testing-library/react-native';
import { SafeAreaInsetsContext } from 'react-native-safe-area-context';
import { featureFlags } from '../../../config/featureFlags';
import { noteHeadCoachHandlesMoney } from '../../../lib/money/headCoachRole';
import api from '../../../services/api';
import { signOut } from '../../../services/authActions';
import { colors, layout, lightTokens, radius, withAlpha } from '../../../theme/tokens';
import { HapticService } from '../../../ui/haptics/haptics.service';
import { updateSupabasePassword } from '../../../utils/supabaseAuth';
import NewPage from '../SettingsScreen';
import OldPage from '../../coachold/SettingsScreen';
import PartOne from '../../coachp1/SettingsScreen';

jest.mock('@expo/vector-icons', () => ({
  Ionicons: ({ name, color, testID }: { name: string; color: string; testID?: string }) => require('react').createElement(require('react-native').Text, { testID: testID ?? `icon-${name}`, style: { color } }),
}));
jest.mock('../../../ui/haptics/haptics.service', () => ({
  HapticService: Object.fromEntries(['selection', 'softImpact', 'mediumImpact', 'heavyImpact', 'success', 'warning', 'error'].map((k) => [k, jest.fn()])),
}));
let mockBack = true;
const mockFocus = new Set<() => void>();
const mockNav = {
  navigate: jest.fn(), goBack: jest.fn(), canGoBack: () => mockBack,
  addListener: (_: string, on: () => void) => { mockFocus.add(on); return () => mockFocus.delete(on); },
};
jest.mock('@react-navigation/native', () => ({ ...jest.requireActual('@react-navigation/native'), useNavigation: () => mockNav, useIsFocused: () => true }));
let mockUser: Record<string, unknown> | null = null;
jest.mock('../../../hooks/useCurrentUser', () => ({ useCurrentUser: () => mockUser }));
let mockBudget: { data?: unknown; isError: boolean; refetch: jest.Mock };
jest.mock('../../../hooks/useAIBudget', () => ({ useAIBudget: () => mockBudget }));
let mockNoBooking = false;
jest.mock('../../../hooks/useCalendar', () => ({ useBookingOptions: () => ({ isError: mockNoBooking }), bookingOptionsUnavailable: () => true }));
let mockFaceId = true;
jest.mock('../../../hooks/useBiometricGate', () => ({
  isBiometricSupportedOnDevice: async () => mockFaceId, getBiometricOptIn: async () => false, setBiometricOptIn: jest.fn(),
}));
jest.mock('../../../services/authActions', () => ({ signOut: jest.fn() }));
jest.mock('../../../utils/supabaseAuth', () => ({ updateSupabasePassword: jest.fn() }));
jest.mock('../../../config/env', () => ({ ...jest.requireActual('../../../config/env'), helpUrl: () => 'https://example.com/help' }));
jest.mock('../../../config/importAvailability', () => ({ IMPORT_FROM_OTHER_APPS_READY: true }));

const BIO = 'Strength coach since 2012. I answer every evening.';
const PLACE = 'Tell your clients about yourself...';
const NO_ANSWER = 'The bio was not saved. Check the connection and try again.';
const REFUSED = 'The bio was not saved. Try again in a few minutes.';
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
let Page: React.ComponentType = NewPage;
const page = () => <SafeAreaInsetsContext.Provider value={{ top: 47, bottom: 34, left: 0, right: 0 }}><Page /></SafeAreaInsetsContext.Provider>;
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
  if (words !== undefined) await act(async () => { await fireEvent.changeText(box(ui), words); });
}

beforeEach(async () => {
  jest.clearAllMocks();
  await AsyncStorage.clear();
  mockFocus.clear();
  [mockBack, mockNoBooking, mockFaceId, mockBudget] = [true, false, true, { isError: false, refetch: jest.fn() }];
  noteHeadCoachHandlesMoney(false);
  for (const flag of ['coachTabsV2', 'romanChat', 'extensionImport', 'consultationOnboarding'] as const) jest.replaceProperty(featureFlags, flag, true);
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


// LO lens: the old page, part 1 and part 2 side by side, for each person and each switch.
const WHEN = '2027-01-08T12:00:00.000Z';
type Person = { name: string; user: Record<string, unknown> | null; deletion?: unknown; money?: boolean };
const PEOPLE: Person[] = [
  { name: 'owner', user: { ...COACH, role: 'owner' } },
  { name: 'coach', user: COACH },
  { name: 'assistant (role coach, joined a team)', user: COACH, money: true },
  { name: 'assistant (role sub_coach)', user: { ...COACH, role: 'sub_coach' }, money: true },
  { name: 'coach, deletion scheduled', user: COACH, deletion: { state: 'confirmed', purge_after: WHEN } },
  { name: 'coach, deletion scheduled, no date', user: COACH, deletion: { state: 'confirmed' } },
  { name: 'coach, deletion asked for only', user: COACH, deletion: { state: 'requested' } },
  { name: 'coach, no name', user: { ...COACH, name: COACH.email } },
  { name: 'coach, no role known', user: { ...COACH, role: undefined } },
];
type Set = { tabs: boolean; roman: boolean; consult: boolean; imports: boolean; both: boolean; face: boolean; booking: boolean; ai: 'none' | 'failed' | 'low' | 'paused'; consent: boolean | null; clients: number | null };
const ON: Set = { tabs: true, roman: true, consult: true, imports: true, both: true, face: true, booking: true, ai: 'low', consent: true, clients: 2 };
const OFF: Set = { tabs: false, roman: false, consult: false, imports: false, both: false, face: false, booking: false, ai: 'failed', consent: null, clients: null };
const SETS: [string, Set][] = [
  ['all on', ON], ['all off', OFF], ['five tabs', { ...ON, tabs: false }], ['Roman chat off', { ...ON, roman: false }], ['Roman nowhere', { ...ON, roman: false, consult: false }],
  ['no import', { ...ON, imports: false }], ['one pillar', { ...ON, both: false }], ['no Face ID', { ...ON, face: false }], ['no booking options', { ...ON, booking: false }],
  ['AI failed', { ...ON, ai: 'failed' }], ['AI paused', { ...ON, ai: 'paused' }], ['AI loading', { ...ON, ai: 'none' }], ['consent unknown', { ...ON, consent: null }], ['consent off', { ...ON, consent: false }],
  ['50 clients', { ...ON, clients: 50 }],
];
const budget = (pct: number) => ({ pct_used: pct, used_cents: pct, cap_cents: 100, period_end: '2027-02-01T00:00:00.000Z', surface: undefined });
function setUp(p: Person, s: Set) {
  jest.replaceProperty(featureFlags, 'coachTabsV2', s.tabs);
  jest.replaceProperty(featureFlags, 'romanChat', s.roman);
  jest.replaceProperty(featureFlags, 'consultationOnboarding', s.consult);
  jest.replaceProperty(featureFlags, 'extensionImport', s.imports);
  noteHeadCoachHandlesMoney(!!p.money);
  mockFaceId = s.face; mockNoBooking = !s.booking;
  mockBudget = s.ai === 'failed' ? { isError: true, refetch: jest.fn() } : s.ai === 'none' ? { isError: false, refetch: jest.fn() } : { isError: false, refetch: jest.fn(), data: budget(s.ai === 'low' ? 85 : 100) };
  wire['GET /profile'] = says({ bio: BIO });
  wire['GET /coach/card'] = says({ bio: BIO });
  wire['GET /coach/practice'] = says({ practice_type: s.both ? 'both' : 'fitness_only' });
  wire['GET /coach/clients'] = s.clients === null ? silent : says(Array.from({ length: s.clients }, (_, i) => ({ id: String(i) })));
  wire['GET /me/ai-consent/coach'] = s.consent === null ? refuses(503) : says({ state: s.consent ? 'granted' : 'withdrawn', granted: s.consent });
  wire['GET /me/delete-account/status'] = says(p.deletion ?? { state: 'none' });
}
const PAGES = { old: OldPage, 'part 1': PartOne, 'part 2': NewPage };
/** What part 1 and part 2 leave out on purpose: the Bio row of the role sub_coach, the title over nothing. */
function without(texts: string[], p: Person, s: Set, part: 'part 1' | 'part 2') {
  const out = [...texts];
  if (p.user?.role === 'sub_coach') { const at = out.indexOf('Bio'); out.splice(at, 2); }
  if (part === 'part 2' && !s.face) out.splice(out.indexOf('Security'), 1);
  return out;
}
it.each(PEOPLE.map((p) => [p.name, p] as const))('LO walk: %s reads the same words in the same order on the old page, on part 1 and on part 2, whatever is switched on or off', async (_, p) => {
  for (const [name, s] of SETS) {
    setUp(p, s);
    const read: Record<string, string[]> = {};
    for (const [which, It] of Object.entries(PAGES)) {
      Page = It;
      const ui = await show(p.user as never);
      read[which] = textsOf(ui);
      await ui.unmount();
    }
    expect([name, 'part 1', ...read['part 1']]).toEqual([name, 'part 1', ...without(read.old, p, s, 'part 1')]);
    expect([name, 'part 2', ...read['part 2']]).toEqual([name, 'part 2', ...without(read.old, p, s, 'part 2')]);
  }
}, 240000);

const ROWS = ['Bio', 'Change password', 'Featured coach', 'Active clients', 'AI credits', 'Import my records', 'Invite codes', 'Bulk invite clients', 'Invites & email', 'Packages', 'Payouts (Stripe Connect)', 'Money',
  'Workout builder', 'Booking inbox', 'Availability', 'Booking options', 'Appointment types', 'Time off', 'Business profile', 'Notification preferences', 'Roman', 'Blocked users', 'Your conversations with Roman', 'Both pillars view',
  'Trust and privacy', 'My data', 'Delete my account', 'Deletion scheduled', 'Sign out', 'Support', 'Help center', 'Roman (AI by Anthropic)'];
const LAST = ['Support']; // a section has its name
/** Where each row leads: the page, the window, the question or the call. */
async function doors(ui: Ui) {
  const out: Record<string, string> = {};
  const spoken: Record<string, string> = {};
  for (const label of ROWS) {
    if (!ui.queryAllByText(label).length) { out[label] = '-'; continue; }
    mockNav.navigate.mockClear(); jest.mocked(Alert.alert).mockClear(); sent.length = 0; mockBudget.refetch.mockClear();
    const open = jest.spyOn(Linking, 'openURL').mockResolvedValue(true as never); open.mockClear();
    jest.spyOn(Linking, 'canOpenURL').mockResolvedValue(true);
    const at = row(ui, label);
    const b = [at as unknown as Node, ...up(at)].find((n) => n.props.accessibilityLabel);
    spoken[label] = b ? `${b.props.accessibilityRole ?? 'no button'}: ${b.props.accessibilityLabel}${b.props.accessibilityHint ? ` | ${b.props.accessibilityHint}` : ''}` : '(plain words)';
    await press(at);
    const sheet = ui.queryByPlaceholderText(PLACE) ? 'sheet: bio' : ui.queryByLabelText('New password') ? 'sheet: password' : '';
    out[label] = JSON.stringify([...mockNav.navigate.mock.calls, ...jest.mocked(Alert.alert).mock.calls.map((c) => ['question', c[0], c[1], ...(c[2] ?? []).map((x) => x.text)]), ...open.mock.calls.map((c) => ['browser', ...c]), ...sent, sheet, mockBudget.refetch.mock.calls.length ? 'reads again' : ''].filter((x) => x !== ''));
    if (sheet) await press(ui.getByLabelText('Cancel'));
  }
  return { out, spoken };
}
it.each(PEOPLE.flatMap((p) => ([['all on', { ...ON, ai: 'failed' }], ['all off', OFF], ['five tabs', { ...ON, tabs: false, ai: 'failed' }]] as [string, Set][]).map(([n, s]) => [p.name, n, p, s] as const)))('LO doors: %s, %s: every row leads where it led', async (name, set, p, s) => {
  setUp(p, s);
  const got: Record<string, Awaited<ReturnType<typeof doors>>> = {};
  for (const [which, It] of Object.entries(PAGES)) {
    Page = It;
    const ui = await show(p.user as never);
    got[which] = await doors(ui);
    await ui.unmount();
  }
  if (set !== 'all off') for (const label of ROWS) console.info(`LOROW|${name}|${set}|${label}|${got.old.out[label]}|${got['part 2'].out[label] === got.old.out[label] ? 'same' : got['part 2'].out[label]}|${got.old.spoken[label]}|${got['part 2'].spoken[label]}`);
  const want = { ...got.old.out };
  if (p.user?.role === 'sub_coach') want.Bio = '-';
  expect(got['part 1'].out).toEqual(want);
  expect(got['part 2'].out).toEqual(want);
  expect(got['part 1'].spoken).toEqual(p.user?.role === 'sub_coach' ? (({ Bio: _b, ...rest }) => rest)(got.old.spoken) : got.old.spoken);
}, 240000);

describe.each([['part 1', PartOne], ['part 2', NewPage]] as const)('LO bio, %s', (_, It) => {
  beforeEach(() => { Page = It; });
  it('LO bio: a first read that comes while the sheet is open fills an untouched box and leaves typed words alone; Cancel then shows the saved ones', async () => {
    const slow = held();
    wire['GET /coach/card'] = slow.answer;
    const ui = await show();
    await openBio(ui);
    expect(box(ui).props.value).toBe('');
    await act(async () => { await fireEvent.changeText(box(ui), 'Typed early'); });
    await slow.give({ bio: BIO });
    expect(box(ui).props.value).toBe('Typed early');
    await press(ui.getByLabelText('Cancel'));
    expect(ui.getByText(BIO)).toBeTruthy();
    await ui.unmount();
    const slow2 = held();
    wire['GET /coach/card'] = slow2.answer;
    const ui2 = await show({ ...COACH, id: 'c3' });
    await openBio(ui2);
    await slow2.give({ bio: BIO });
    expect(box(ui2).props.value).toBe(BIO);
  });
  it('LO bio: not saved twice, then saved: the typed words stay through it all and end in the row', async () => {
    const ui = await show();
    wire['PATCH /coach/card'] = silent;
    await openBio(ui, 'New words');
    await press(ui.getByLabelText('Save bio'));
    wire['PATCH /coach/card'] = refuses(500);
    await press(ui.getByLabelText('Save bio'));
    expect(ui.getByText(REFUSED)).toBeTruthy();
    expect(gone(ui.queryByText(NO_ANSWER))).toBe(true);
    expect(box(ui).props.value).toBe('New words');
    wire['PATCH /coach/card'] = says({ bio: 'New words' });
    await press(ui.getByLabelText('Save bio'));
    expect(gone(ui.queryByPlaceholderText(PLACE))).toBe(true);
    expect(ui.getByText('New words')).toBeTruthy();
    expect(sent).toHaveLength(3);
    await openBio(ui);
    expect(gone(ui.queryByText(REFUSED))).toBe(true);
    expect(box(ui).props.editable).toBe(true);
  });
  it('LO bio: a bio longer than 280 that is saved already is shown whole and never cut without a tap; what a Save of it says', async () => {
    const long = 'a'.repeat(1200);
    wire['GET /coach/card'] = says({ bio: long });
    wire['PATCH /coach/card'] = refuses(400);
    const ui = await show();
    await openBio(ui);
    expect(box(ui).props.value).toBe(long);
    expect(ui.getByText('1200/280')).toBeTruthy();
    await press(ui.getByLabelText('Save bio')); // nothing typed
    expect(sent).toEqual([]);
    await openBio(ui, long.slice(1));
    await press(ui.getByLabelText('Save bio'));
    console.info(`LOLONG|sent ${(sent[0][1] as { bio: string }).bio.length} letters|${textsOf(ui).filter((w) => /not saved|\/280/.test(w)).join(' ; ')}`);
    expect(box(ui).props.value).toBe(long.slice(1));
  });
  it('LO bio: a coach whose user record comes late, and one who turns out to be a sub_coach', async () => {
    const ui = await show(null as never);
    expect(jest.mocked(api.get).mock.calls.map(([u]) => u)).not.toContain('/coach/card');
    mockUser = COACH;
    await ui.rerender(page());
    await settle();
    expect(ui.getByText(BIO)).toBeTruthy();
    await openBio(ui, 'Half');
    mockUser = { ...COACH, role: 'sub_coach' };
    await ui.rerender(page());
    await settle();
    expect(gone(ui.queryByText('Bio'))).toBe(true);
    expect(gone(ui.queryByPlaceholderText(PLACE))).toBe(true);
  });
});
it('LO deletion: scheduled, the first read fails, the next one tells; a cancel that is refused keeps the row and says so', async () => {
  Page = NewPage;
  wire['GET /me/delete-account/status'] = silent;
  const ui = await show();
  expect(ui.getByText('Delete my account')).toBeTruthy();
  wire['GET /me/delete-account/status'] = says({ state: 'confirmed', purge_after: WHEN });
  await act(async () => { [...mockFocus].forEach((on) => on()); });
  await settle();
  wire['DELETE /me/delete-account'] = refuses(503); wire['POST /me/delete-account/cancel'] = refuses(503);
  await press(row(ui, 'Deletion scheduled'));
  const buttons = jest.mocked(Alert.alert).mock.calls.at(-1)![2];
  await act(async () => { await buttons?.find((b) => b.text === 'Keep account')?.onPress?.(); });
  expect(sent).toHaveLength(1);
  expect(jest.mocked(Alert.alert).mock.calls.at(-1)![0]).toBe('Could not cancel');
  expect(ui.getByText('Deletion scheduled')).toBeTruthy();
});
