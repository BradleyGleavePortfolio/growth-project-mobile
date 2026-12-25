/**
 * PACKAGE-CONTENT-M: "Add content" of a package. A coach can pick everything that is offered, and nothing is offered
 * that never arrives. The real page and the real form; only the server, the phone's date picker and the file upload
 * are stand-ins, so what is checked is what the coach reads and what is sent.
 */
import React from 'react';
import { Alert, DeviceEventEmitter, Dimensions, Platform, ScrollView, StyleSheet } from 'react-native';
import { act, cleanup, fireEvent, render, waitFor, within } from '@testing-library/react-native';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { SafeAreaProvider } from 'react-native-safe-area-context';

jest.mock('@expo/vector-icons', () => ({ Ionicons: () => null, MaterialIcons: () => null, Feather: () => null }));
// COACH-PACKAGE-PARTS-C-M: the green Masthead paints the status bar on focus; no navigator here.
jest.mock('../components/StatusBarBand', () => ({ ForestStatusBar: () => null, useStatusBarBand: () => undefined }));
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

import { getDocumentAsync } from 'expo-document-picker';
import { coachMediaApi } from '../api/coachMediaApi';
import CoachPackageContentsScreen from '../screens/coach/payments/CoachPackageContentsScreen';
import { refreshSavedWorkouts } from '../hooks/usePrograms';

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
/** The form alone: the list under it names the day of a piece too (COACH-PACKAGE-PARTS-C-M). */
const inForm = (page: Page) => within(page.getByTestId('content-attach-form'));
const saved = () => mockPatch.mock.calls.map(([url, body]) => { expect(url).toBe(`${CONTENTS}/r1`); return body; });
const chosen = (page: Page, label: string) => page.getByLabelText(label).props.accessibilityState?.selected;
const piece = (asset_type: string, asset_id: string, display_title: string | null, more: Row = {}) => ({
  asset_type, asset_id, cadence_kind: 'immediate', cadence_payload: {}, display_title, display_caption: null, ...more,
});


/** LS lens, SMALL-TRUTHS-5-M: the name of a file. */
describe('LS lens: the name of a file', () => {
  const title = (page: Page) => page.getByTestId('content-attach-title').props.value as string;
  const write = (page: Page, words: string) => fireEvent.changeText(page.getByTestId('content-attach-title'), words);
  const files = () => jest.mocked(coachMediaApi.upload).mock.calls.map(([, , name]) => name);
  const start = async (page: Page, name: string, kind = 'pdf') => {
    jest.mocked(getDocumentAsync).mockResolvedValueOnce({ canceled: false, assets: [{ uri: `file:///${name}`, name, lastModified: 0 }] });
    await touch(await page.findByTestId(`media-upload-${kind}`));
  };
  const upload = async (page: Page, name: string, kind = 'pdf') => {
    await start(page, name, kind);
    await act(async () => { mockUploaded(`id of ${name}`); });
    expect(await page.findByText(/^Uploaded/)).toBeTruthy();
  };
  it('F1: a video picked first, then two videos uploaded one after the other: each has its own name', async () => {
    const page = await openAdd('Video');
    await tap(page, 'The video, video');
    expect(title(page)).toBe('The video');
    await upload(page, 'Squat.mp4', 'video');
    await upload(page, 'Deadlift.mp4', 'video');
    expect(files()).toEqual(['Squat', 'Deadlift']);
  });
  it('F2: a filled title touched and put back to the same words: the next file has its own name', async () => {
    const page = await openAdd('PDF');
    await upload(page, 'Week 1.pdf');
    await write(page, 'Week 1x');
    await write(page, 'Week 1');
    await upload(page, 'Week 2.pdf');
    expect(files()).toEqual(['Week 1', 'Week 2']);
  });
  it('F3: a workout fills the title, the kind changes to PDF: the file has its own name; a title the coach wrote goes along', async () => {
    const page = await openAdd('Workout plan');
    await tap(page, 'Workout 0, 3 exercises');
    expect(title(page)).toBe('Workout 0');
    await tap(page, 'PDF');
    expect(title(page)).toBe('');
    await upload(page, 'Week 1.pdf');
    await write(page, 'Mine');
    await tap(page, 'Workout plan');
    await tap(page, 'PDF');
    expect(title(page)).toBe('Mine');
    await upload(page, 'Week 2.pdf');
    expect([files(), title(page)]).toEqual([['Week 1', 'Mine'], 'Mine']);
  });
  it('F4: spaces alone are no title; a form closed and opened again, and one opened after an edit, begin anew', async () => {
    rows = [row()];
    const page = await openEdit();
    expect(title(page)).toBe('Start here');
    await fireEvent.press(page.getByLabelText('Cancel'));
    await fireEvent.press(page.getByTestId('content-add-button'));
    await tap(page, 'PDF');
    expect(title(page)).toBe('');
    await write(page, '   ');
    await upload(page, 'Week 1.pdf');
    expect([files(), title(page)]).toEqual([['Week 1'], 'Week 1']);
    await fireEvent.press(page.getByLabelText('Cancel'));
    await fireEvent.press(page.getByTestId('content-add-button'));
    await tap(page, 'PDF');
    await upload(page, 'Week 2.pdf');
    expect([files(), title(page)]).toEqual([['Week 1', 'Week 2'], 'Week 2']);
  });
  it('F5: the title is taken away while a file uploads that was named after it: what the client sees is the name the file has', async () => {
    const page = await openAdd('PDF');
    await write(page, 'Mine');
    await start(page, 'Week 1.pdf');
    await write(page, '');
    await act(async () => { mockUploaded('one'); });
    await page.findByText(/^Uploaded/);
    expect([files(), title(page)]).toEqual([['Mine'], 'Mine']);
    await upload(page, 'Week 2.pdf');
    expect([files(), title(page)]).toEqual([['Mine', 'Week 2'], 'Week 2']);
  });
  it('F6: an edit of a piece without a title that is saved untouched sends none', async () => {
    rows = [row({ display_title: null })];
    const page = await openEdit();
    await save(page);
    expect(saved()[0].display_title).toBeNull();
  });
});
