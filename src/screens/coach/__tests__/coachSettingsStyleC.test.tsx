/**
 * COACH-SETTINGS-C-M, part 1: a bio of the coach that is saved where clients read it (GET and PATCH /coach/card), and the
 * two sheets of coach Settings. The number before a name is the point of the order it holds; part 2 adds the page's.
 * Real: the page with all its parts, services/api down to the wire (its get, post, put, patch and delete stand in), the
 * kept copies on the phone. The places on a phone are held by coachSettingsStyleC.phone.test.tsx.
 */
import React from 'react';
import { AccessibilityInfo, Alert, StyleSheet } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { act, fireEvent, render, within } from '@testing-library/react-native';
import { SafeAreaInsetsContext } from 'react-native-safe-area-context';
import { featureFlags } from '../../../config/featureFlags';
import api from '../../../services/api';
import { lightTokens, radius, withAlpha } from '../../../theme/tokens';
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
const wordsIn = (n: Json | string): string[] => (typeof n === 'string' ? [n.replace(/\u200B/g, '')] : n.type === 'Text' ? [(n.children ?? []).flatMap(wordsIn).join('')].filter(Boolean) : (n.children ?? []).flatMap(wordsIn));
const textsOf = (ui: Ui) => wordsIn({ type: 'View', props: {}, children: [ui.toJSON() as unknown as Json] });
/** The row a word of the page stands in: its last one, since a section can have the name of its row. */
const row = (ui: Ui, label: string) => ui.getAllByText(label).at(-1)!;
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

it('9: Save with nothing typed never empties a bio the phone could not read', async () => {
  wire['GET /coach/card'] = silent;
  const ui = await show();
  await openBio(ui);
  await press(ui.getByLabelText('Save bio'));
  await openBio(ui, '');
  await press(ui.getByLabelText('Save bio'));
  expect(sent).toEqual([]);
  expect(HapticService.success).not.toHaveBeenCalled();
});

it('9: a first read that answers after the save does not bring the old words back', async () => {
  const slow = held();
  wire['GET /coach/card'] = slow.answer;
  wire['PATCH /coach/card'] = says({ bio: 'New words' });
  const ui = await show();
  await openBio(ui, 'New words');
  await press(ui.getByLabelText('Save bio'));
  await slow.give({ bio: BIO });
  expect(ui.getByText('New words')).toBeTruthy();
  expect(await AsyncStorage.getItem('gp_coach_bio_c1')).toBe('New words');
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
  wire['GET /coach/card'] = silent;
  const [late, slow] = [held(), held()];
  wire['PATCH /coach/card'] = late.answer;
  const ui = await show();
  expect(ui.getByText('Kept words of c1')).toBeTruthy();
  await openBio(ui, 'New words of c1');
  await press(ui.getByLabelText('Save bio'));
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
  expect(update).toHaveBeenLastCalledWith('longenough1');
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

it('15: the Back of an Android phone closes the password sheet as Cancel does, and not while the password is sent', async () => {
  let done: (v: unknown) => void = () => undefined;
  jest.mocked(updateSupabasePassword).mockReturnValue(new Promise((r) => { done = r; }) as never);
  const ui = await show();
  await press(row(ui, 'Change password'));
  const back = () => phoneBack(ui, 'Change password');
  await act(async () => { await fireEvent.changeText(ui.getByLabelText('New password'), 'longenough1'); });
  await back();
  expect(gone(ui.queryByLabelText('New password'))).toBe(true);
  await press(row(ui, 'Change password'));
  expect(ui.getByLabelText('New password').props.value).toBe('');
  for (const f of ['New password', 'Confirm new password']) await act(async () => { await fireEvent.changeText(ui.getByLabelText(f), 'longenough1'); });
  await press(ui.getByLabelText('Update password'));
  await back();
  expect(ui.getByLabelText('New password')).toBeTruthy();
  await act(async () => { done({ ok: true }); });
});
