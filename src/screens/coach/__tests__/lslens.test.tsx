/**
 * COACH-SETTINGS-C-M: coach Settings in the green Style C of the client's Settings, and a bio that is saved where
 * clients read it (GET and PATCH /coach/card). The number before a name is the point of the order it holds.
 * Real: the page with all its parts, services/api down to the wire (its get, post, put, patch and delete stand in), the
 * kept copies on the phone. The places on a phone are held by coachSettingsStyleC.phone.test.tsx.
 */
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
import SettingsScreen from '../SettingsScreen';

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
  if (words !== undefined) await act(async () => { await fireEvent.changeText(box(ui), words); });
}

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

const save = (ui: Ui) => ui.getByLabelText('Save bio');
const type = (ui: Ui, words: string) => act(async () => { await fireEvent.changeText(box(ui), words); });
const comeBack = async () => { await act(async () => { [...mockFocus].forEach((on) => on()); }); await settle(); };

it('LENS 1: two taps on Save before an answer: the same words, one success, the sheet goes and the row is right', async () => {
  const [one, two] = [held(), held()];
  const queue = [one.answer, two.answer];
  wire['PATCH /coach/card'] = () => queue.shift()!();
  const ui = await show();
  await openBio(ui, 'New words');
  const button = save(ui);
  await act(async () => { void fireEvent.press(button); void fireEvent.press(button); });
  await settle();
  console.info(`LS-SAW two taps: ${sent.length} requests`);
  await one.give({ bio: 'New words' });
  await two.give({ bio: 'New words' });
  await settle();
  expect(sent.every(([, body]) => (body as { bio: string }).bio === 'New words')).toBe(true);
  expect(gone(ui.queryByPlaceholderText(PLACE))).toBe(true);
  expect(ui.getByText('New words')).toBeTruthy();
  expect(HapticService.success).toHaveBeenCalledTimes(1);
});

it('LENS 2: no answer, then a second try from the same sheet is sent and saved', async () => {
  wire['PATCH /coach/card'] = silent;
  const ui = await show();
  await openBio(ui, 'New words');
  await press(save(ui));
  expect(ui.getByText(NO_ANSWER)).toBeTruthy();
  expect(plain(box(ui))).toMatchObject({ value: 'New words', editable: true });
  wire['PATCH /coach/card'] = says({ bio: 'New words' });
  await press(save(ui));
  expect(sent).toHaveLength(2);
  expect(gone(ui.queryByPlaceholderText(PLACE))).toBe(true);
  expect(ui.getByText('New words')).toBeTruthy();
});

it('LENS 3: 280 letters of which ten are emoji are counted as the phone cuts them, and sent whole', async () => {
  const words = '\u{1F4AA}'.repeat(10) + 'a'.repeat(260);
  wire['PATCH /coach/card'] = says({ bio: words });
  const ui = await show();
  await openBio(ui, words);
  expect(ui.getByText('280/280')).toBeTruthy();
  await press(save(ui));
  expect(sent).toEqual([['PATCH /coach/card', { bio: words }]]);
});

it('LENS 4: words typed while the first read is on its way stay when it lands', async () => {
  const slow = held();
  wire['GET /coach/card'] = slow.answer;
  const ui = await show();
  await openBio(ui, 'Typed early');
  await slow.give({ bio: BIO });
  await settle();
  expect(box(ui).props.value).toBe('Typed early');
});

it('LENS 5: a bio of 300 letters that is saved already opens whole, its count says so, and Save with nothing typed sends nothing', async () => {
  const long = 'b'.repeat(300);
  wire['GET /coach/card'] = says({ bio: long });
  const ui = await show();
  await openBio(ui);
  expect(box(ui).props.value).toBe(long);
  expect(ui.getByText('300/280')).toBeTruthy();
  await press(save(ui));
  expect(sent).toEqual([]);
});

it('LENS 5b: a bio of 300 letters can be made shorter letter by letter on an iPhone (React Native refuses each one while the box holds more than maxLength)', async () => {
  const long = 'b'.repeat(300);
  wire['GET /coach/card'] = says({ bio: long });
  const ui = await show();
  await openBio(ui);
  // RCTTextInputComponentView textInputShouldChangeText: allowed = maxLength - length + range.length; allowed <= 0 refuses.
  expect(box(ui).props.maxLength - box(ui).props.value.length + 1).toBeGreaterThan(0);
});

it('LENS 6: a bio saved on a second phone stands in the row after a return to the page', async () => {
  const ui = await show();
  wire['GET /coach/card'] = says({ bio: 'From the other phone' });
  await comeBack();
  expect(ui.getByText('From the other phone')).toBeTruthy();
});

it('LENS 7: a bio that could not be read is not said to be missing', async () => {
  wire['GET /coach/card'] = silent;
  const ui = await show();
  expect(gone(ui.queryByText('Add a bio'))).toBe(true);
});

it('LENS 7b: it is read again when the coach comes back to the page with a connection', async () => {
  wire['GET /coach/card'] = silent;
  const ui = await show();
  wire['GET /coach/card'] = says({ bio: BIO });
  await comeBack();
  expect(ui.getByText(BIO)).toBeTruthy();
});

it('LENS 8: a password change that gets no answer can be left with Cancel', async () => {
  jest.mocked(updateSupabasePassword).mockReturnValue(new Promise(() => undefined) as never);
  const ui = await show();
  await press(row(ui, 'Change password'));
  for (const f of ['New password', 'Confirm new password']) await act(async () => { await fireEvent.changeText(ui.getByLabelText(f), 'longenough1'); });
  await press(ui.getByLabelText('Update password'));
  await press(ui.getByLabelText('Cancel'));
  expect(gone(ui.queryByLabelText('New password'))).toBe(true);
});

it('LENS 9: a refusal that comes after the change of account says nothing to the next coach', async () => {
  let fail: () => void = () => undefined;
  wire['PATCH /coach/card'] = () => new Promise((_, no) => { fail = () => no(Object.assign(new Error('refused'), { response: { status: 503, data: {} } })); });
  const ui = await show();
  await openBio(ui, 'New words of c1');
  await press(save(ui));
  wire['GET /coach/card'] = says({ bio: 'Card of c2' });
  mockUser = null;
  await ui.rerender(page());
  await settle();
  expect(gone(ui.queryByPlaceholderText(PLACE))).toBe(true);
  expect(gone(ui.queryByText(BIO))).toBe(true);
  mockUser = { ...COACH, id: 'c2', name: 'Dana Fox', email: 'dana@example.org' };
  await ui.rerender(page());
  await settle();
  await act(async () => { fail(); });
  await settle();
  await openBio(ui);
  expect(box(ui).props.value).toBe('Card of c2');
  expect(gone(ui.queryByText(REFUSED))).toBe(true);
  expect(box(ui).props.editable).toBe(true);
});

it('LENS 10: a save that was kept but whose answer was lost: after Cancel the row does not say the old words', async () => {
  wire['PATCH /coach/card'] = silent;
  const ui = await show();
  await openBio(ui, 'New words');
  await press(save(ui));
  wire['GET /coach/card'] = says({ bio: 'New words' });
  await press(ui.getByLabelText('Cancel'));
  await comeBack();
  expect(ui.getByText('New words')).toBeTruthy();
});

it('LENS 11: a sub-coach is shown no Bio row before the phone knows who is signed in', async () => {
  mockUser = null;
  const ui = await render(page());
  expect(gone(ui.queryByText('Bio'))).toBe(true);
});
