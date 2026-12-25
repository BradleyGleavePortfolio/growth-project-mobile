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

describe('what a coach can add', () => {
  it('a day plan: picked from the coach\'s own, its name fills the title, and it is sent', async () => {
    const page = await openAdd('Meal plan');
    await tap(page, 'Day 2, 2 meals');
    expect(page.getByTestId('content-attach-title').props.value).toBe('Day 2');
    await save(page);
    expect(sent()).toEqual([piece('meal_plan', 'plan-2', 'Day 2')]);
  });

  it('a message: its text is sent, and nobody asks for an ID', async () => {
    const page = await openAdd('Message');
    const box = page.getByTestId('content-attach-message');
    expect([box.props.multiline, box.props.maxLength, box.props.placeholder]).toEqual([true, 2000, 'What should your client read?']);
    expect(page.queryByText('Caption (optional)')).toBeNull();
    await fireEvent.changeText(box, '  Welcome, glad you are here. ');
    await save(page);
    expect(sent()).toEqual([piece('auto_message', 'message', null, { display_caption: 'Welcome, glad you are here.' })]);
  });

  it('a message without a text is refused, a title alone does not do', async () => {
    const page = await openAdd('Message');
    await fireEvent.changeText(page.getByTestId('content-attach-title'), 'Welcome');
    await fireEvent.changeText(page.getByTestId('content-attach-message'), '   ');
    await save(page);
    expect(page.getByText('Write the message first.')).toBeTruthy();
    expect(mockPost).not.toHaveBeenCalled();
  });

  it.each([
    ['Workout program', 'Program 0, 4 workouts', piece('workout_program', 'prog-0', 'Program 0')],
    ['Workout plan', 'Workout 0, 3 exercises', piece('workout_plan', 'w-0', 'Workout 0')],
    ['PDF', 'The pdf, PDF', piece('pdf', 'pdf-1', 'The pdf')],
    ['Video', 'The video, video', piece('video', 'video-1', 'The video')],
  ])('%s: the same words go out as before, right away and after purchase', async (kind, pick, body) => {
    const page = await openAdd(kind);
    await tap(page, pick);
    await save(page);
    await fireEvent.press(page.getByTestId('content-add-button'));
    await tap(page, kind);
    await tap(page, pick);
    await timing(page, 'After purchase');
    await fireEvent.changeText(page.getByTestId('content-attach-relative-days'), '7');
    await save(page);
    expect(sent()).toEqual([body, { ...body, cadence_kind: 'relative_to_purchase', cadence_payload: { offset_days: 7 } }]);
  });

  it('no kind asks for an ID, and saving with nothing chosen says what to do', async () => {
    const page = await openAdd();
    for (const kind of ['Workout program', 'Workout plan', 'Meal plan', 'PDF', 'Video', 'Message']) {
      await tap(page, kind);
      expect(page.queryByText(/asset|\bID\b/i)).toBeNull();
      expect(page.queryByPlaceholderText(/asset|\bID\b/i)).toBeNull();
      if (kind === 'Message') continue;
      await save(page);
      expect(page.getByText('Pick what to add first.')).toBeTruthy();
    }
    expect(mockPost).not.toHaveBeenCalled();
  });

  it('with programs switched off, programs and saved workouts are not offered', async () => {
    mockFlags.mwbPrograms = false;
    const page = await openAdd();
    expect(page.queryByLabelText('Workout program')).toBeNull();
    expect(page.queryByLabelText('Workout plan')).toBeNull();
    expect(chosen(page, 'Meal plan')).toBe(true);
    await tap(page, 'Day 1, 2 meals');
    await save(page);
    expect(sent()).toEqual([piece('meal_plan', 'plan-1', 'Day 1')]);
  });

  it('saved workouts and programs past the first page are there, and the reading ends after ten pages', async () => {
    const page = await openAdd('Workout plan');
    await tap(page, 'Workout 9, 3 exercises');
    expect(page.queryByLabelText('Workout 10, 3 exercises')).toBeNull();
    expect(mockGet.mock.calls.filter(([url]) => url === WORKOUTS)).toHaveLength(10);
    await save(page);
    expect(sent()).toEqual([piece('workout_plan', 'w-9', 'Workout 9')]);
    await fireEvent.press(page.getByTestId('content-add-button'));
    expect(await page.findByLabelText('Program 1, 4 workouts')).toBeTruthy();
  });

  it('a saved workout without an exercise is left out; one exercise is enough', async () => {
    const workouts = (...counts: number[]) => async () => ({ data: { items: counts.map((exercise_count) => ({ id: `w-${exercise_count}`, name: `With ${exercise_count}`, exercise_count })), next_cursor: null } });
    answers[WORKOUTS] = workouts(0, 1);
    const page = await openAdd('Workout plan');
    await tap(page, 'With 1, 1 exercise');
    expect(page.queryByLabelText(/^With 0/)).toBeNull();
    await save(page);
    expect(sent()).toEqual([piece('workout_plan', 'w-1', 'With 1')]);
    // Only empty ones: the sentence for none.
    answers[WORKOUTS] = workouts(0);
    await fireEvent.press(page.getByTestId('content-add-button'));
    await tap(page, 'Workout plan');
    expect(await page.findByText('No saved workouts yet. Build one in Programs, Saved workouts.')).toBeTruthy();
    expect(page.queryByLabelText(/^With /)).toBeNull();
  });

  it('two fast taps on Add content add it once', async () => {
    const page = await openAdd('Message');
    await fireEvent.changeText(page.getByTestId('content-attach-message'), 'Hello');
    await touch(page.getByTestId('content-attach-submit'), 2);
    expect(mockPost).toHaveBeenCalledTimes(1);
  });
});

describe('changing the kind', () => {
  it('a program chosen, then PDF: nothing is chosen, its name leaves the title, and going back starts empty', async () => {
    const page = await openAdd();
    await tap(page, 'Program 0, 4 workouts');
    await tap(page, 'PDF');
    expect(page.getByTestId('content-attach-title').props.value).toBe('');
    await save(page);
    expect(page.getByText('Pick what to add first.')).toBeTruthy();
    await tap(page, 'Workout program');
    await page.findByLabelText('Program 0, 4 workouts');
    expect(chosen(page, 'Program 0, 4 workouts')).toBe(false);
    await save(page);
    expect(mockPost).not.toHaveBeenCalled();
  });

  it('a title the coach wrote stays; a name that was filled in follows the thing chosen', async () => {
    const page = await openAdd('Meal plan');
    await tap(page, 'Day 1, 2 meals');
    await tap(page, 'Day 2, 2 meals');
    expect(page.getByTestId('content-attach-title').props.value).toBe('Day 2');
    await fireEvent.changeText(page.getByTestId('content-attach-title'), 'My rest day');
    await tap(page, 'PDF');
    expect(page.getByTestId('content-attach-title').props.value).toBe('My rest day');
  });

  it('a PDF that ends its upload after the coach moved on to meal plans is not sent as a meal plan', async () => {
    const page = await openAdd('PDF');
    await touch(await page.findByTestId('media-upload-pdf')); // the upload stays under way
    await tap(page, 'Meal plan');
    await act(async () => { mockUploaded('late-pdf'); });
    await save(page);
    expect(page.getByText('Pick what to add first.')).toBeTruthy();
    expect(page.getByTestId('content-attach-title').props.value).toBe('');
    expect(mockPost).not.toHaveBeenCalled();
  });

  it('PDF, then Video, then PDF again in one opening: the file picked now is sent, not the upload that ends late', async () => {
    const page = await openAdd('PDF');
    await touch(await page.findByTestId('media-upload-pdf')); // the upload stays under way
    await tap(page, 'Video');
    await tap(page, 'PDF');
    await tap(page, 'The pdf, PDF');
    await act(async () => { mockUploaded('late-pdf'); });
    await save(page);
    expect(sent()).toEqual([piece('pdf', 'pdf-1', 'The pdf')]);
  });

  it('closed half filled and opened again, the form is empty', async () => {
    const page = await openAdd('Message');
    await fireEvent.changeText(page.getByTestId('content-attach-message'), 'Half a');
    await fireEvent.press(page.getByLabelText('Cancel'));
    await fireEvent.press(page.getByTestId('content-add-button'));
    expect(chosen(page, 'Workout program')).toBe(true);
    await tap(page, 'Message');
    expect(page.getByTestId('content-attach-message').props.value).toBe('');
  });
});

describe('SMALL-TRUTHS-5-M: the name of a file that is uploaded', () => {
  const title = (page: Page) => page.getByTestId('content-attach-title').props.value as string;
  const write = (page: Page, words: string) => fireEvent.changeText(page.getByTestId('content-attach-title'), words);
  /** The names the files got in the coach's own list. */
  const files = () => jest.mocked(coachMediaApi.upload).mock.calls.map(([, , name]) => name);
  const start = async (page: Page, name: string) => {
    jest.mocked(getDocumentAsync).mockResolvedValueOnce({ canceled: false, assets: [{ uri: `file:///${name}`, name, lastModified: 0 }] });
    await touch(await page.findByTestId('media-upload-pdf'));
  };
  const upload = async (page: Page, name: string) => {
    await start(page, name);
    await act(async () => { mockUploaded(`id of ${name}`); });
    expect(await page.findByText('Uploaded and selected.')).toBeTruthy();
  };


  it.only('LO1232 F1: a title of the coach goes along to another kind and names the file there; the form opened again starts empty', async () => {
    const page = await openAdd('PDF');
    await write(page, 'My plan');
    await fireEvent.press(page.getByLabelText('Video'));
    expect(title(page)).toBe('My plan');
    await fireEvent.press(page.getByLabelText('PDF'));
    await upload(page, 'Week 1.pdf');
    await save(page);
    expect([files(), sent()]).toEqual([['My plan'], [piece('pdf', 'id of Week 1.pdf', 'My plan')]]);
    await waitFor(() => expect(page.queryByTestId('content-attach-title')).toBeNull());
    await fireEvent.press(page.getByTestId('content-add-button'));
    await fireEvent.press(page.getByLabelText('PDF'));
    expect(title(page)).toBe('');
    await upload(page, 'Week 2.pdf');
    expect([files()[1], title(page)]).toEqual(['Week 2', 'Week 2']);
  });
  it.only('LO1232 F2: a filled title of a PDF is not carried to the kind Video, and names no video', async () => {
    const page = await openAdd('PDF');
    await upload(page, 'Week 1.pdf');
    await fireEvent.press(page.getByLabelText('Video'));
    expect(title(page)).toBe('');
    jest.mocked(getDocumentAsync).mockResolvedValueOnce({ canceled: false, assets: [{ uri: 'file:///Squat.mp4', name: 'Squat.mp4', lastModified: 0 }] });
    await touch(await page.findByTestId('media-upload-video'));
    await act(async () => { mockUploaded('v'); });
    expect([files()[1], title(page)]).toEqual(['Squat', '']);
  });
  it.only('LO1232 F3: the title is written while the first file uploads, then a second file: both true to what stood there', async () => {
    const page = await openAdd('PDF');
    await start(page, 'Week 1.pdf');
    await write(page, 'Warm-up');
    await act(async () => { mockUploaded('one'); });
    await page.findByText('Uploaded and selected.');
    await upload(page, 'Week 2.pdf');
    expect([files(), title(page)]).toEqual([['Week 1', 'Warm-up'], 'Warm-up']);
  });
  it.only('LO1232 F4: spaces alone are no title; a file dialog closed without a file changes nothing', async () => {
    const page = await openAdd('PDF');
    await write(page, '   ');
    jest.mocked(getDocumentAsync).mockResolvedValueOnce({ canceled: true, assets: null });
    await touch(await page.findByTestId('media-upload-pdf'));
    expect([files(), title(page)]).toEqual([[], '   ']);
    await upload(page, 'Week 3.pdf');
    expect([files(), title(page)]).toEqual([['Week 3'], 'Week 3']);
  });
  it('a file picked first, then another one uploaded: the new file has its own name, and so has the piece', async () => {
    const page = await openAdd('PDF');
    await tap(page, 'The pdf, PDF');
    await upload(page, 'Week 2.pdf');
    expect([files(), title(page)]).toEqual([['Week 2'], 'Week 2']);
    await save(page);
    expect(sent()).toEqual([piece('pdf', 'id of Week 2.pdf', 'Week 2')]);
  });
  it('the wrong file uploaded, then the right one: each has its own name', async () => {
    const page = await openAdd('PDF');
    await upload(page, 'Week 1.pdf');
    await upload(page, 'Week 2.pdf');
    expect([files(), title(page)]).toEqual([['Week 1', 'Week 2'], 'Week 2']);
  });
  it('a title the coach wrote names every file and stays, also one that began as the name of a file', async () => {
    const page = await openAdd('PDF');
    await write(page, 'My plan');
    await upload(page, 'Week 1.pdf');
    await upload(page, 'Week 2.pdf');
    expect([files(), title(page)]).toEqual([['My plan', 'My plan'], 'My plan']);
    await write(page, '');
    await tap(page, 'The pdf, PDF');
    await write(page, 'The pdf, short');
    await upload(page, 'Week 3.pdf');
    expect([files()[2], title(page)]).toEqual(['The pdf, short', 'The pdf, short']);
  });
  it('a title emptied by hand follows the next file again; one written while a file uploads stands', async () => {
    const page = await openAdd('PDF');
    await tap(page, 'The pdf, PDF');
    await write(page, '');
    await upload(page, 'Week 2.pdf');
    expect([files(), title(page)]).toEqual([['Week 2'], 'Week 2']);
    await start(page, 'Week 3.pdf');
    await write(page, 'Mine');
    await act(async () => { mockUploaded('late'); });
    await page.findByText('Uploaded and selected.');
    expect([files()[1], title(page)]).toEqual(['Week 3', 'Mine']);
  });
});

describe('the list of day plans', () => {
  const none = 'No day plans with meals yet. Build one in Programs, Meal plans.';
  it.each([
    ['none yet', []],
    ['only plans without a meal', [mealless(8)]],
  ])('%s is said once the read has ended, and a plan made since is there without the sentence in between', async (_what, first) => {
    plans = first;
    const page = await openAdd('Meal plan');
    expect(await page.findByText(none)).toBeTruthy();
    await fireEvent.press(page.getByLabelText('Cancel'));
    plans = [plan(3)];
    const read = until();
    answers[PLANS] = async () => { await read.gate; return { data: plans }; };
    await fireEvent.press(page.getByTestId('content-add-button'));
    await tap(page, 'Meal plan');
    expect(page.queryByText(none)).toBeNull();
    expect(page.getByLabelText('Loading your library')).toBeTruthy();
    await act(async () => { read.open(); });
    expect(await page.findByLabelText('Day 3, 2 meals')).toBeTruthy();
  });

  it('a plan without a meal is left out, and stays in the list the meal pages keep', async () => {
    plans = [mealless(1), plan(2)];
    const page = await openAdd('Meal plan');
    expect(await page.findByLabelText('Day 2, 2 meals')).toBeTruthy();
    expect(page.queryByText('Day 1')).toBeNull();
    expect(client.getQueryData(['daily-meal-plans'])).toEqual(plans);
  });

  it('with only a plan without a meal known, a read that fails says so, not that there are none', async () => {
    client.setQueryData(['daily-meal-plans'], [mealless(1)]);
    answers[PLANS] = async () => { throw refusal(500, {}); };
    const page = await openAdd('Meal plan');
    expect(await page.findByText(/^Could not load your day plans/)).toBeTruthy();
    expect(page.queryByText(none)).toBeNull();
  });

  it('a read that fails says so, and Try again reads it', async () => {
    answers[PLANS] = async () => { throw refusal(500, {}); };
    const page = await openAdd('Meal plan');
    expect(await page.findByText(/^Could not load your day plans/)).toBeTruthy();
    delete answers[PLANS];
    await tap(page, 'Try again');
    expect(await page.findByLabelText('Day 1, 2 meals')).toBeTruthy();
  });

  it('shares the list the meal pages keep', async () => {
    client.setQueryData(['daily-meal-plans'], [plan(7)]);
    const read = until(); // the page reads the list again: that answer waits until the kept list was seen
    answers[PLANS] = async () => { await read.gate; return { data: plans }; };
    const page = await openAdd('Meal plan');
    expect(page.getByLabelText('Day 7, 2 meals')).toBeTruthy();
    await act(async () => { read.open(); });
    expect(await page.findByLabelText('Day 1, 2 meals')).toBeTruthy();
    expect(client.getQueryData(['daily-meal-plans'])).toEqual(plans);
  });
});

describe('when it goes out', () => {
  /** Node reads the zone of the real process, not of the test's copy. */
  const zone = (tz?: string) => require('vm').runInThisContext(tz ? `process.env.TZ = '${tz}'` : 'delete process.env.TZ');
  const before = process.env.TZ;
  afterEach(() => { zone(before); jest.useRealTimers(); });

  it.each([
    ['America/New_York', [2099, 2, 8], '2099-03-08T13:00:00.000Z'], // the clock goes forward that night: 9 is 13:00 there, not 14:00
    ['Asia/Kolkata', [2099, 2, 8], '2099-03-08T03:30:00.000Z'],
  ])('in %s a picked day goes out at 9 in the morning there', async (tz, [y, m, d], iso) => {
    zone(tz);
    const page = await openAdd('Meal plan');
    await tap(page, 'Day 1, 2 meals');
    await timing(page, 'On a date');
    expect(page.getByText('Pick a day')).toBeTruthy();
    await save(page);
    expect(page.getByText('Pick the day it goes out.')).toBeTruthy();
    await tap(page, 'Pick a day');
    expect(mockPicker?.minimumDate?.getTime()).toBe(new Date().setHours(0, 0, 0, 0));
    await act(async () => { mockPicker?.onChange({ type: 'set' }, new Date(y, m, d, 23, 40)); });
    expect(page.getByText('Sunday, March 8, 2099')).toBeTruthy();
    await save(page);
    expect(sent()).toEqual([piece('meal_plan', 'plan-1', 'Day 1', { cadence_kind: 'fixed_calendar', cadence_payload: { release_at: iso } })]);
  });

  it('iPhone: the tap that opens the calendar takes the day it marks, today; a day before today cannot be taken', async () => {
    const page = await openAdd('Message');
    await fireEvent.changeText(page.getByTestId('content-attach-message'), 'Hello');
    await timing(page, 'On a date');
    await tap(page, 'Pick a day'); // the calendar comes with the tap (COACH-PACKAGE-PARTS-C-M)
    await act(async () => { mockPicker?.onChange({ type: 'set' }, new Date(2020, 0, 1)); });
    await save(page);
    const now = new Date();
    expect(sent()[0].cadence_payload).toEqual({ release_at: new Date(now.getFullYear(), now.getMonth(), now.getDate(), 9).toISOString() });
  });

  it('Android: the row opens the phone\'s own dialog, which closes when it answers', async () => {
    phone('android');
    const page = await openAdd('Message');
    await fireEvent.changeText(page.getByTestId('content-attach-message'), 'Hello');
    await timing(page, 'On a date');
    expect(page.queryByTestId('phone-date-picker')).toBeNull();
    await tap(page, 'Pick a day');
    await act(async () => { mockPicker?.onChange({ type: 'dismissed' }, new Date()); });
    expect(page.queryByTestId('phone-date-picker')).toBeNull();
    await tap(page, 'Pick a day');
    await act(async () => { mockPicker?.onChange({ type: 'set' }, new Date(2099, 4, 1)); });
    expect(page.queryByTestId('phone-date-picker')).toBeNull();
    await save(page);
    expect(sent()[0].cadence_payload).toEqual({ release_at: new Date(2099, 4, 1, 9).toISOString() });
  });

  it.each(['2026-01-05T17:15:00Z', '2099-05-01T09:00:00Z'])('a row that goes out at %s shows its day and keeps it when the title is saved', async (at) => {
    rows = [row({ cadence_kind: 'fixed_calendar', cadence_payload: { release_at: at } })];
    const page = await openEdit();
    const day = new Date(at);
    expect(inForm(page).getByText(day.toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' }))).toBeTruthy();
    if (day > new Date()) expect(mockPicker?.value.getTime()).toBe(day.getTime());
    await fireEvent.changeText(page.getByTestId('content-attach-title'), 'New name');
    await save(page);
    expect(saved()).toEqual([{ display_title: 'New name', display_caption: null, cadence_kind: 'fixed_calendar', cadence_payload: { release_at: at } }]);
  });

  it('iPhone: a day that has passed shows no calendar marked on another day until the row is tapped; then a day is picked as usual', async () => {
    rows = [row({ cadence_kind: 'fixed_calendar', cadence_payload: { release_at: '2026-01-05T17:15:00Z' } })];
    const page = await openEdit();
    const passed = new Date('2026-01-05T17:15:00Z').toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' });
    expect(page.queryByTestId('phone-date-picker')).toBeNull();
    await tap(page, passed);
    expect(page.getByTestId('phone-date-picker')).toBeTruthy();
    // The calendar marks today, so the row names today (DECISION 7992993046, point 1).
    expect(inForm(page).queryByText(passed)).toBeNull();
    expect(inForm(page).getByText(new Date().toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' }))).toBeTruthy();
    await act(async () => { mockPicker?.onChange({ type: 'set' }, new Date(2099, 4, 1)); });
    await save(page);
    expect(saved()[0].cadence_payload).toEqual({ release_at: new Date(2099, 4, 1, 9).toISOString() });
  });

  const workout = row({ id: 'w', asset_type: 'workout_plan', display_title: 'Leg day' });
  it('On completion is offered after a saved workout, names it, and is sent as before', async () => {
    rows = [row(), workout];
    const page = await openAdd('Message');
    await fireEvent.changeText(page.getByTestId('content-attach-message'), 'Well done');
    await timing(page, 'On completion');
    expect(page.getByText('Goes out when the client finishes Leg day.')).toBeTruthy();
    expect(page.queryByLabelText('On milestone')).toBeNull();
    await save(page);
    expect(sent()).toEqual([piece('auto_message', 'message', null, { display_caption: 'Well done', cadence_kind: 'on_completion' })]);
  });

  it.each(['relative_to_purchase', 'fixed_calendar'])('a saved workout that goes out later (%s) still goes out: On completion is offered after it', async (cadence_kind) => {
    rows = [{ ...workout, cadence_kind }];
    const page = await openAdd();
    await timing(page);
    expect(page.getByLabelText('On completion')).toBeTruthy();
  });

  it.each(['content-loading', 'content-error'])('the piece before is not known while the page stands at %s, so On completion is not offered', async (state) => {
    rows = [workout];
    const page = await openAdd('Message');
    await fireEvent.changeText(page.getByTestId('content-attach-message'), 'Hello');
    const read = until();
    answers[CONTENTS] = async () => { if (state === 'content-error') throw refusal(500, {}); await read.gate; return { data: { contents: rows } }; };
    await save(page); // the piece is added, and the list is read again
    await waitFor(() => expect(page.getByTestId(state)).toBeTruthy());
    await fireEvent.press(page.getByTestId('content-add-button'));
    await timing(page);
    expect(page.queryByLabelText('On completion')).toBeNull();
    if (state === 'content-error') return;
    await act(async () => { read.open(); });
    expect(await page.findByLabelText('On completion')).toBeTruthy();
  });

  const waits = row({ id: 'w2', asset_type: 'workout_plan', display_title: 'Push day', cadence_kind: 'on_completion' });
  it.each([
    ['nothing', []],
    ['a saved workout on a milestone', [{ ...workout, cadence_kind: 'on_milestone' }]],
    ['a saved workout that waits and stands first', [waits]],
    ['a saved workout that waits behind a PDF', [workout, row(), waits]],
    ['a PDF', [workout, row()]],
    ['a program', [row({ asset_type: 'workout_program' })]],
    ['a meal plan', [row({ asset_type: 'meal_plan' })]],
    ['a message', [row({ asset_type: 'auto_message' })]],
  ])('after %s neither On completion nor On milestone is offered', async (_what, list) => {
    rows = list;
    const page = await openAdd();
    await timing(page);
    for (const label of ['Right away', 'After purchase', 'On a date']) expect(page.getByLabelText(label)).toBeTruthy();
    for (const label of ['On completion', 'On milestone']) expect(page.queryByLabelText(label)).toBeNull();
  });

  it('in edit it is the piece before this one that counts, not the last', async () => {
    rows = [workout, row(), row({ id: 'r2', display_title: 'Third' })];
    const page = await openEdit('r1');
    await timing(page);
    expect(page.getByLabelText('On completion')).toBeTruthy();
    await fireEvent.press(page.getByLabelText('Cancel'));
    await fireEvent.press(page.getByTestId('content-row-edit-r2'));
    await timing(page);
    expect(page.queryByLabelText('On completion')).toBeNull();
  });

  it.each([
    ['On milestone', 'on_milestone', { milestone_key: 'first_workout_complete' }],
    ['On completion', 'on_completion', {}],
  ])('an old row with a time nothing sends (%s) says so and keeps it when the title is saved', async (label, cadence_kind, cadence_payload) => {
    rows = [row({ cadence_kind, cadence_payload })];
    const page = await openEdit();
    expect(page.getAllByText(label).length).toBeGreaterThan(0);
    expect(chosen(page, label)).toBe(true);
    expect(page.getByText('Nothing sends this yet. Pick another time.')).toBeTruthy();
    expect(page.queryByDisplayValue('first_workout_complete')).toBeNull();
    await fireEvent.changeText(page.getByTestId('content-attach-title'), 'New name');
    await save(page);
    expect(saved()).toEqual([{ display_title: 'New name', display_caption: null, cadence_kind, cadence_payload }]);
  });
});

describe('editing and refusals', () => {
  it('a message opened for edit holds its text in the same field, and one row does not leak into the next', async () => {
    rows = [row({ asset_type: 'auto_message', asset_id: 'x', display_title: null, display_caption: 'Hi there' }), row({ id: 'r2', display_caption: 'About it' })];
    const page = await openEdit('r2');
    expect(page.getByTestId('content-attach-caption').props.value).toBe('About it');
    await fireEvent.press(page.getByLabelText('Cancel'));
    await fireEvent.press(page.getByTestId('content-row-edit-r1'));
    expect(page.getByTestId('content-attach-message').props.value).toBe('Hi there');
    await fireEvent.changeText(page.getByTestId('content-attach-message'), 'Hello there');
    await save(page);
    expect(saved()).toEqual([{ display_title: null, display_caption: 'Hello there', cadence_kind: 'immediate', cadence_payload: {} }]);
  });

  it.each([
    ['ASSET_NOT_FOUND', 404, 'No meal_plan asset plan-1 owned by this coach', 'This is no longer in your library. Pick another one.'],
    ['PROGRAM_ARCHIVED', 422, 'This program is archived. Restore it in Programs before adding it to a package.', 'This program is archived. Restore it in Programs before adding it to a package.'],
  ])('a refusal with %s is said in plain words, and the form stays as it was', async (error, status, message, words) => {
    mockPost.mockRejectedValue(refusal(status, { error, message }));
    const page = await openAdd('Meal plan');
    await tap(page, 'Day 1, 2 meals');
    await save(page);
    await waitFor(() => expect(alert).toHaveBeenCalledWith('Could not add content', words));
    expect(page.getByTestId('content-attach-title').props.value).toBe('Day 1');
  });
});

describe('the page under its tab', () => {
  it('opened empty, it is read again when it comes back, and does not say "No content yet" meanwhile', async () => {
    const page = await openPage();
    expect(page.getByTestId('content-empty')).toBeTruthy();
    const read = until();
    answers[CONTENTS] = async () => { await read.gate; return { data: { contents: [row()] } }; };
    await act(async () => { focus.forEach((again) => again()); });
    expect(page.queryByTestId('content-empty')).toBeNull();
    await act(async () => { read.open(); });
    expect(await page.findByTestId('content-row-r1')).toBeTruthy();
  });

  it('with rows known, they stay on the page while it is read again, and when that read fails', async () => {
    rows = [row()];
    const page = await openPage();
    answers[CONTENTS] = async () => { throw refusal(500, {}); };
    await act(async () => { focus.forEach((again) => again()); });
    expect(page.getByTestId('content-row-r1')).toBeTruthy();
  });

  it('two reads under way: the older one answers last and does not take the newer list away', async () => {
    rows = [row()];
    const page = await openPage();
    const older = until();
    answers[CONTENTS] = async () => { await older.gate; return { data: { contents: [row()] } }; };
    await comeBack();
    answers[CONTENTS] = async () => ({ data: { contents: [row(), row({ id: 'r2' })] } });
    await comeBack();
    expect(await page.findByTestId('content-row-r2')).toBeTruthy();
    await act(async () => { older.open(); });
    expect(page.getByTestId('content-row-r2')).toBeTruthy();
  });

  it('a page whose first read failed is read again when it comes back', async () => {
    answers[CONTENTS] = async () => { throw refusal(500, {}); };
    const page = await openPage();
    expect(page.getByTestId('content-error')).toBeTruthy();
    delete answers[CONTENTS];
    rows = [row()];
    await comeBack();
    expect(await page.findByTestId('content-row-r1')).toBeTruthy();
  });

  it('an error over known rows goes when a read on the way back is good', async () => {
    rows = [row()];
    const page = await openAdd('Message');
    await fireEvent.changeText(page.getByTestId('content-attach-message'), 'Hello');
    answers[CONTENTS] = async () => { throw refusal(500, {}); };
    await save(page);
    expect(await page.findByTestId('content-error')).toBeTruthy();
    delete answers[CONTENTS];
    await comeBack();
    expect(await page.findByTestId('content-row-r1')).toBeTruthy();
  });
});

describe('the message box and the iPhone keyboard', () => {
  // The phone's own keyboard view counts its place from its parent. A page sheet starts below the top of the phone: 57
  // down with a notch, 30 with a home button. The bar of the form is 72 high and the box's label 37 (their styles).
  it.each([[390, 844, 57, 508], [375, 667, 30, 407], [320, 568, 30, 315]])('at %i by %i the box and the button stand above the keyboard', async (width, height, sheetTop, keyboardTop) => {
    const size = jest.spyOn(Dimensions, 'get').mockReturnValue({ width, height, scale: 2, fontScale: 1 });
    const page = await openAdd('Message');
    const place = (id: string, y: number, h: number) => fireEvent(page.getByTestId(id), 'layout', { nativeEvent: { layout: { x: 0, y, width, height: h } }, persist: () => undefined });
    await place('content-attach-sheet', 0, height - sheetTop);
    await place('content-attach-keyboard', 0, height - sheetTop);
    await place('content-attach-text', 230, 200);
    const scrollTo = (ScrollView as unknown as { prototype: { scrollTo: jest.Mock } }).prototype.scrollTo;
    await fireEvent(page.getByTestId('content-attach-message'), 'focus');
    const endCoordinates = { screenX: 0, screenY: keyboardTop, width, height: height - keyboardTop };
    await act(async () => { DeviceEventEmitter.emit('keyboardWillShow', { duration: 0, easing: 'keyboard', endCoordinates }); });
    scrollTo.mockClear();
    await act(async () => { DeviceEventEmitter.emit('keyboardDidShow', { duration: 0, easing: 'keyboard', endCoordinates }); });
    const style = (id: string) => StyleSheet.flatten(page.getByTestId(id).props.style) as { paddingBottom?: number; maxHeight: number };
    // The scroll area ends where the keyboard starts, so its last part, the button, can be reached above it.
    expect(style('content-attach-keyboard').paddingBottom).toBe(height - keyboardTop);
    // The box comes to the top of that area, and scrolls inside itself when the text is long.
    expect(scrollTo).toHaveBeenCalledWith({ y: 230, animated: true });
    expect(sheetTop + 72 + 37 + style('content-attach-message').maxHeight).toBeLessThanOrEqual(keyboardTop);
    size.mockRestore();
  });
});

describe('large text', () => {
  // COACH-PACKAGE-PARTS-C-M: the kinds and times are round pills as wide as their words; that no word is broken is asked of
  // the phone's own layout engine in coachPackagePartsStyleC.test.tsx.
  it.each([[1, 142], [1.3, 132], [2, 120]])('at %f times the size the message box leaves the bar room (%i)', async (fontScale, box) => {
    const size = jest.spyOn(Dimensions, 'get').mockReturnValue({ width: 320, height: 568, scale: 2, fontScale });
    const page = await openAdd('Message');
    const style = StyleSheet.flatten(page.getByTestId('content-attach-message').props.style as object) as { maxHeight: number };
    expect(Math.floor(style.maxHeight)).toBe(box);
    size.mockRestore();
  });
});

// PACKAGE-SEND-SURE-M, by DECISION 8020201956 on growth-project-mobile#1183 (LO 8020091615 C1; LS 8020189454 C1 and C2).
describe('a list that is read again', () => {
  const PROGRAMS = '/v1/coach/programs';
  const workouts = (...items: Row[]) => ({ data: { items, next_cursor: null } });
  const PULL_DAY = { id: 'new', name: 'Pull day', exercise_count: 1 };
  const NONE = 'No saved workouts yet. Build one in Programs, Saved workouts.';

  it.each([['the form open', false], ['the form closed and opened again', true]])('%s: a workout saved while the list is on its way for the first time is there, and the older answer that comes last changes nothing', async (_how, closed) => {
    const older = until();
    answers[WORKOUTS] = async () => { await older.gate; return workouts(); };
    const page = await openAdd('Workout plan');
    expect(page.getByLabelText('Loading your library')).toBeTruthy();
    if (closed) await fireEvent.press(page.getByLabelText('Cancel'));
    answers[WORKOUTS] = async () => workouts(PULL_DAY);
    await act(async () => { refreshSavedWorkouts(client); }); // what every save of a workout does
    if (closed) { await fireEvent.press(page.getByTestId('content-add-button')); await tap(page, 'Workout plan'); }
    expect(page.queryByText(NONE)).toBeNull();
    await act(async () => { older.open(); });
    expect(await page.findByLabelText('Pull day, 1 exercise')).toBeTruthy();
    expect(page.queryByText(NONE)).toBeNull();
  });

  it.each([
    ['Workout program', PROGRAMS, 'Program 0, 4 workouts', /^Could not load your programs/],
    ['Workout plan', WORKOUTS, 'Workout 0, 3 exercises', /^Could not load your programs/],
    ['Meal plan', PLANS, 'Day 1, 2 meals', /^Could not load your day plans/],
  ])('%s: a list that could not be read again keeps its rows and says so under them; Try again reads it once more', async (kind, url, known, sentence) => {
    const page = await openAdd(kind);
    expect(await page.findByLabelText(known)).toBeTruthy();
    expect(page.queryByText(sentence)).toBeNull();
    await fireEvent.press(page.getByLabelText('Cancel'));
    answers[url] = async () => { throw refusal(500, {}); };
    await fireEvent.press(page.getByTestId('content-add-button'));
    await tap(page, kind);
    expect(await page.findByText(sentence)).toBeTruthy();
    const drawn = JSON.stringify(page.toJSON());
    expect(drawn.indexOf(known)).toBeGreaterThan(-1);
    expect(drawn.indexOf('Try again')).toBeGreaterThan(drawn.indexOf(known));
    await tap(page, known); // a row can still be picked
    expect(chosen(page, known)).toBe(true);
    const read = until();
    answers[url] = async () => { await read.gate; delete answers[url]; return mockGet(url); };
    await tap(page, 'Try again');
    await waitFor(() => expect(page.queryByText(sentence)).toBeNull()); // not said while it is read
    expect(page.getByLabelText(known)).toBeTruthy();
    await act(async () => { read.open(); });
    expect(await page.findByLabelText(known)).toBeTruthy();
    expect(page.queryByText(sentence)).toBeNull();
    expect(page.queryByLabelText('Try again')).toBeNull();
  });
});
