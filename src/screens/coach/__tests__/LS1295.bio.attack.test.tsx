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
import { featureFlags } from '../../../config/featureFlags';
import { noteHeadCoachHandlesMoney } from '../../../lib/money/headCoachRole';
import api from '../../../services/api';
import { signOut } from '../../../services/authActions';
import { colors, layout, lightTokens, radius, withAlpha } from '../../../theme/tokens';
import { HapticService, setCoachHapticsEnabled } from '../../../ui/haptics/haptics.service';
import { updateSupabasePassword } from '../../../utils/supabaseAuth';
import SettingsScreen from '../SettingsScreen';

jest.mock('@expo/vector-icons', () => ({
  Ionicons: ({ name, color, testID }: { name: string; color: string; testID?: string }) => require('react').createElement(require('react-native').Text, { testID: testID ?? `icon-${name}`, style: { color } }),
}));
jest.mock('../../../ui/haptics/haptics.service', () => ({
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


it('LS 10: the first typed letter, then the read answers with other words: the letter stays; after Cancel the row has the words of the server', async () => {
  const ui = await show();
  const slow = held();
  wire['GET /coach/card'] = slow.answer;
  await comeBack();
  await openBio(ui, `${BIO}x`);
  await slow.give({ bio: 'From the other phone' });
  expect(box(ui).props.value).toBe(`${BIO}x`);
  await press(ui.getByLabelText('Cancel'));
  expect(ui.getByText('From the other phone')).toBeTruthy();
});

it('LS 11: a bio changed on another phone, read here after the first letter: Save does not replace it unseen', async () => {
  const ui = await show();
  const slow = held();
  wire['GET /coach/card'] = slow.answer;
  wire['PATCH /coach/card'] = says({ bio: 'x' });
  await comeBack();
  await openBio(ui, `${BIO}x`);
  await slow.give({ bio: 'From the other phone' });
  await save(ui);
  expect(sent).toEqual([]);
});

it('LS 12: a bio of 500 letters is shown whole and a look at it sends nothing', async () => {
  const long = 'a'.repeat(500);
  wire['GET /coach/card'] = says({ bio: long });
  const ui = await show();
  await openBio(ui);
  expect(box(ui).props.value).toBe(long);
  await save(ui);
  expect(sent).toEqual([]);
  expect(ui.getByText(long)).toBeTruthy();
});

it('LS 13: an empty bio, then no line on the next return: the row does not lose what is known; the box opens after a read', async () => {
  wire['GET /coach/card'] = says({ bio: null });
  const ui = await show();
  expect(ui.getByText('Add a bio')).toBeTruthy();
  wire['GET /coach/card'] = silent;
  await comeBack();
  expect(ui.getByText('Add a bio')).toBeTruthy();
  await press(row(ui, 'Bio'));
  expect(ui.getByText(NOT_LOADED)).toBeTruthy();
  wire['GET /coach/card'] = says({ bio: 'Now there' });
  await press(ui.getByLabelText('Try again'));
  expect(box(ui).props.value).toBe('Now there');
});

it('LS 14: the bio is in no line the phone writes down', async () => {
  const heard: string[] = [];
  jest.spyOn(console, 'warn').mockImplementation((...a: unknown[]) => { heard.push(a.map(String).join(' ')); });
  wire['PATCH /coach/card'] = refuses(400);
  const ui = await show();
  await openBio(ui, 'My secret bio');
  await save(ui);
  expect(heard.length).toBeGreaterThan(0);
  expect(heard.join(' ')).not.toMatch(/My secret bio|Strength coach/);
  expect(box(ui).props.value).toBe('My secret bio');
});
