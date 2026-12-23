/**
 * Review LS round 2 on PACKAGE-CONTENT-M. Three cases are red on purpose (C1, C2, N1): rare races, none blocks. The others are
 * green: they hold what the page does today and no case of the pull request holds.
 * The real page and form; only the server, the phone's date picker and the file upload are stand-ins.
 */
import React from 'react';
import { Alert, Platform } from 'react-native';
import { act, cleanup, fireEvent, render, waitFor } from '@testing-library/react-native';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { SafeAreaProvider } from 'react-native-safe-area-context';

jest.mock('@expo/vector-icons', () => ({ Ionicons: () => null, MaterialIcons: () => null, Feather: () => null }));
jest.mock('../utils/haptics', () => ({ lightTap: jest.fn(), mediumTap: jest.fn(), warningTap: jest.fn(), successTap: jest.fn() }));
jest.mock('../services/sentry', () => ({ captureError: jest.fn() }));
jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'), useNavigation: () => ({ navigate: jest.fn() }),
}));
const mockFlags = { mwbPrograms: true };
jest.mock('../config/featureFlags', () => {
  const actual = jest.requireActual('../config/featureFlags');
  return { ...actual, featureFlags: Object.create(actual.featureFlags, { mwbPrograms: { get: () => mockFlags.mwbPrograms } }) };
});
const mockGet = jest.fn();
const mockPost = jest.fn();
const mockPatch = jest.fn();
jest.mock('../services/api', () => ({
  __esModule: true,
  coachApi: {},
  default: { get: (...a: unknown[]) => mockGet(...a), post: (...a: unknown[]) => mockPost(...a), patch: (...a: unknown[]) => mockPatch(...a) },
}));
let mockPicker: { value: Date; minimumDate?: Date; onChange: (e: { type: string }, d?: Date) => void } | null = null;
jest.mock('@react-native-community/datetimepicker', () => ({
  __esModule: true,
  default: (props: never) => {
    mockPicker = props;
    return require('react').createElement(require('react-native').View, { testID: 'phone-date-picker' });
  },
}));
let mockUploaded: (id: string) => void = () => undefined;
jest.mock('../api/coachMediaApi', () => ({
  ...jest.requireActual('../api/coachMediaApi'),
  coachMediaApi: {
    list: jest.fn(async (kind: string) => ({ data: { media: [{ id: `${kind}-1`, kind, title: `The ${kind}`, status: 'ready' }] } })),
    upload: jest.fn(() => new Promise<string>((done) => { mockUploaded = done; })),
  },
}));
jest.mock('expo-document-picker', () => ({ getDocumentAsync: jest.fn(async () => ({ canceled: false, assets: [{ uri: 'file:///a.pdf', name: 'Late.pdf' }] })) }));

import CoachPackageContentsScreen from '../screens/coach/payments/CoachPackageContentsScreen';

const CONTENTS = '/v1/coach/packages/pkg1/contents';
const PLANS = '/coach/daily-meal-plans';
const WORKOUTS = '/v1/coach/programs/saved-workouts';
type Row = Record<string, unknown>;
const row = (over: Row = {}): Row => ({
  id: 'r1', package_id: 'pkg1', asset_type: 'pdf', asset_id: 'pdf-1', asset_revision_id: null, display_order: 0, cadence_kind: 'immediate', cadence_payload: {},
  display_title: 'Start here', display_caption: null, created_at: 'a', updated_at: 'b', removed_at: null, ...over,
});
const plan = (n: number) => ({ id: `plan-${n}`, name: `Day ${n}`, notes: null, slots: [{ id: 's' }, { id: 't' }] });
const mealless = (n: number) => ({ ...plan(n), slots: [] });
const one = (n: number) => ({ ...plan(n), slots: [{ id: 's' }] });
let rows: Row[];
let plans: unknown[];
let answers: Record<string, () => Promise<unknown>>;
let focus: (() => void)[];
const refusal = (status: number, data: Row) => Object.assign(new Error('Request failed'), { response: { status, data } });
const until = () => { let open: (v?: unknown) => void = () => undefined; const gate = new Promise((r) => { open = r; }); return { gate, open }; };

const realOS = Platform.OS;
const phone = (os: 'ios' | 'android') => Object.defineProperty(Platform, 'OS', { configurable: true, get: () => os });
let alert: jest.SpyInstance;
let client: QueryClient;
beforeEach(() => {
  jest.clearAllMocks();
  phone('ios');
  mockFlags.mwbPrograms = true;
  mockPicker = null;
  rows = []; plans = [plan(1), plan(2)]; answers = {}; focus = [];
  alert = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
  client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity, staleTime: 30_000 } } });
  mockPost.mockResolvedValue({ data: {} });
  mockPatch.mockResolvedValue({ data: {} });
  mockGet.mockImplementation(async (url: string, config?: { params?: { cursor?: string } }) => {
    if (answers[url]) return answers[url]();
    if (url === CONTENTS) return { data: { contents: rows } };
    if (url === PLANS) return { data: plans };
    const at = Number(config?.params?.cursor ?? 0);
    if (url === WORKOUTS) return { data: { items: [{ id: `w-${at}`, name: `Workout ${at}`, exercise_count: 3 }], next_cursor: at < 40 ? String(at + 1) : null } };
    return { data: { items: [{ id: `prog-${at}`, name: `Program ${at}`, filled_days: 4 }], next_cursor: at < 1 ? String(at + 1) : null, goal_tags: [] } };
  });
});
afterEach(async () => { await cleanup(); client.clear(); alert.mockRestore(); phone(realOS as 'ios'); });

type Page = Awaited<ReturnType<typeof render>>;
async function openPage(): Promise<Page> {
  const navigation = { goBack: jest.fn(), navigate: jest.fn(), addListener: (_e: string, cb: () => void) => { focus.push(cb); return () => undefined; } };
  const page = await render(
    <SafeAreaProvider initialMetrics={{ frame: { x: 0, y: 0, width: 390, height: 844 }, insets: { top: 47, bottom: 34, left: 0, right: 0 } }}>
      <QueryClientProvider client={client}>
        <CoachPackageContentsScreen navigation={navigation as never} route={{ params: { packageId: 'pkg1', title: 'Elite' } } as never} />
      </QueryClientProvider>
    </SafeAreaProvider>,
  );
  await waitFor(() => expect(page.queryByTestId('content-loading')).toBeNull());
  return page;
}
async function openAdd(kind?: string): Promise<Page> {
  const page = await openPage();
  await fireEvent.press(page.getByTestId('content-add-button'));
  if (kind) await fireEvent.press(page.getByLabelText(kind));
  return page;
}
/** The coach leaves the tab and comes back. */
const comeBack = () => act(async () => { focus.forEach((again) => again()); });
const openEdit = async (id = 'r1') => { const page = await openPage(); await fireEvent.press(page.getByTestId(`content-row-edit-${id}`)); return page; };
const tap = async (page: Page, label: string) => fireEvent.press(await page.findByLabelText(label));
const timing = async (page: Page, label?: string) => { await fireEvent.press(page.getByTestId('content-attach-cadence-disclosure')); if (label) await tap(page, label); };
const save = (page: Page) => fireEvent.press(page.getByTestId('content-attach-submit'));
/** Taps in one go, without waiting for what they start. */
const touch = (at: { props: Row }, times = 1) => act(async () => { for (let i = 0; i < times; i += 1) (at.props.onClick as (e: unknown) => void)({ stopPropagation: () => undefined }); });
const sent = () => mockPost.mock.calls.map(([url, body]) => { expect(url).toBe(CONTENTS); return body; });
const chosen = (page: Page, label: string) => page.getByLabelText(label).props.accessibilityState?.selected;
const piece = (asset_type: string, asset_id: string, display_title: string | null, more: Row = {}) => ({
  asset_type, asset_id, cadence_kind: 'immediate', cadence_payload: {}, display_title, display_caption: null, ...more,
});

const mockDelete = jest.fn();
beforeEach(() => {
  mockDelete.mockReset();
  (jest.requireMock('../services/api') as { default: Record<string, unknown> }).default.delete = (...a: unknown[]) => mockDelete(...a);
});
const w = (id: string, name: string, cadence_kind: string, over: Row = {}) => row({ id, asset_type: 'workout_plan', asset_id: `a-${id}`, display_title: name, cadence_kind, ...over });
const offered = (page: Page) => Boolean(page.queryByLabelText('On completion'));
const NOT = 'Nothing sends this yet. Pick another time.';
const takeOut = async (page: Page, id: string) => {
  await fireEvent.press(page.getByTestId(`content-row-remove-${id}`));
  const buttons = alert.mock.calls.at(-1)![2] as { text: string; onPress?: () => Promise<void> }[];
  await act(async () => { void buttons.find((b) => b.text === 'Remove')?.onPress?.(); });
};

describe('red: rare races', () => {
  it('C1: PDF, then Video, then PDF again in one opening: the upload of the first PDF list does not replace the file picked now', async () => {
    const page = await openAdd('PDF');
    await touch(await page.findByTestId('media-upload-pdf'));
    await tap(page, 'Video');
    await tap(page, 'PDF');
    await tap(page, 'The pdf, PDF');
    await act(async () => { mockUploaded('late-pdf'); });
    await save(page);
    expect(sent()).toEqual([piece('pdf', 'pdf-1', 'The pdf')]);
  });

  it('C2: a day plan is picked, then loses its last meal and the list is read again: it is not sent', async () => {
    const page = await openAdd('Meal plan');
    await tap(page, 'Day 1, 2 meals');
    plans = [mealless(1), plan(2)];
    await act(async () => { await client.invalidateQueries({ queryKey: ['daily-meal-plans'] }); });
    await waitFor(() => expect(page.queryByLabelText('Day 1, 2 meals')).toBeNull());
    await save(page);
    expect(sent()).toEqual([]);
  });

  it('N1: a piece is taken out, the coach leaves and comes back while the list is read, and that read fails: the piece is not shown as if nothing had happened', async () => {
    rows = [row(), row({ id: 'r2' })];
    const page = await openPage();
    mockDelete.mockImplementation(async () => { rows = rows.slice(1); return { data: {} }; });
    const slow = until();
    answers[CONTENTS] = async () => { await slow.gate; return { data: { contents: rows } }; };
    await takeOut(page, 'r1');
    expect(page.getByTestId('content-loading')).toBeTruthy();
    answers[CONTENTS] = async () => { throw refusal(500, {}); };
    await comeBack();
    await act(async () => { slow.open(); });
    expect(page.queryByTestId('content-row-r1')).toBeNull();
  });
});

describe('green: held today, without a case', () => {
  it('closed during an upload and opened again: the file does not choose itself, but it stands in the list and can be picked', async () => {
    const media = (jest.requireMock('../api/coachMediaApi') as { coachMediaApi: { list: jest.Mock } }).coachMediaApi;
    const page = await openAdd('PDF');
    await touch(await page.findByTestId('media-upload-pdf'));
    await fireEvent.press(page.getByLabelText('Cancel'));
    await fireEvent.press(page.getByTestId('content-add-button'));
    await tap(page, 'PDF');
    await page.findByLabelText('The pdf, PDF');
    const was = media.list.getMockImplementation();
    media.list.mockImplementation(async () => ({ data: { media: [{ id: 'late-pdf', kind: 'pdf', title: 'Late', status: 'ready' }, { id: 'pdf-1', kind: 'pdf', title: 'The pdf', status: 'ready' }] } }));
    await act(async () => { mockUploaded('late-pdf'); });
    expect(await page.findByLabelText('Late, PDF')).toBeTruthy();
    expect([chosen(page, 'Late, PDF'), page.getByTestId('content-attach-title').props.value]).toEqual([false, '']);
    await tap(page, 'Late, PDF');
    await save(page);
    expect(sent()).toEqual([piece('pdf', 'late-pdf', 'Late')]);
    media.list.mockImplementation(was as () => unknown);
  });

  it('a plan with one meal is offered and sent', async () => {
    plans = [mealless(1), one(2), plan(3)];
    const page = await openAdd('Meal plan');
    await tap(page, 'Day 2, 1 meal');
    expect(page.queryByText('Day 1')).toBeNull();
    await save(page);
    expect(sent()).toEqual([piece('meal_plan', 'plan-2', 'Day 2')]);
  });

  it('Edit of a piece that goes out right away, behind a workout that never goes out: On completion is not offered', async () => {
    rows = [w('w0', 'Push day', 'on_completion'), row()];
    const page = await openEdit();
    await timing(page);
    expect(offered(page)).toBe(false);
  });

  it('On completion is picked, then the workout before it is gone when the page is read again: refused in words, nothing sent, the text stays', async () => {
    rows = [w('w1', 'Leg day', 'immediate')];
    const page = await openAdd('Message');
    await fireEvent.changeText(page.getByTestId('content-attach-message'), 'Well done');
    await timing(page, 'On completion');
    rows = [];
    await comeBack();
    expect(page.getByText(NOT)).toBeTruthy();
    await save(page);
    expect(mockPost).not.toHaveBeenCalled();
    expect(page.getByTestId('content-attach-message').props.value).toBe('Well done');
  });

  it('an older read that fails late says nothing over the newer rows', async () => {
    rows = [row()];
    const page = await openAdd('Message');
    await fireEvent.changeText(page.getByTestId('content-attach-message'), 'Hello');
    const slow = until();
    answers[CONTENTS] = async () => { await slow.gate; throw refusal(500, {}); };
    await touch(page.getByTestId('content-attach-submit'));
    delete answers[CONTENTS];
    await comeBack();
    expect(await page.findByTestId('content-row-r1')).toBeTruthy();
    await act(async () => { slow.open(); });
    expect(page.queryByTestId('content-error')).toBeNull();
    expect(page.getByTestId('content-row-r1')).toBeTruthy();
  });

  it('two reads with the spinner, the older one answers first: the spinner stays until the newer one has answered', async () => {
    rows = [row(), row({ id: 'r2' })];
    const page = await openPage();
    const older = until(); const newer = until();
    answers[CONTENTS] = async () => { await older.gate; return { data: { contents: [row({ id: 'r2' })] } }; };
    mockDelete.mockResolvedValue({ data: {} });
    await takeOut(page, 'r1');
    await fireEvent.press(page.getByTestId('content-add-button'));
    await tap(page, 'Message');
    await fireEvent.changeText(page.getByTestId('content-attach-message'), 'B');
    answers[CONTENTS] = async () => { await newer.gate; return { data: { contents: [row({ id: 'r2' }), row({ id: 'r3' })] } }; };
    await touch(page.getByTestId('content-attach-submit'));
    await act(async () => { older.open(); });
    expect([mockPost.mock.calls.length, Boolean(page.queryByTestId('content-loading'))]).toEqual([1, true]);
    await act(async () => { newer.open(); });
    expect(page.getByTestId('content-row-r3')).toBeTruthy();
  });

  it('a workout that waits behind a program never goes out: On completion is not offered after it', async () => {
    rows = [w('1', 'A', 'immediate'), row({ id: 'p', asset_type: 'workout_program' }), w('3', 'C', 'on_completion')];
    const page = await openAdd();
    await timing(page);
    expect(offered(page)).toBe(false);
  });
});
