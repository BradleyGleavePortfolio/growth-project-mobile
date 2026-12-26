/**
 * PACKAGE-DAYS-M: a coach plans the messages and the check-ins of a package by day and hour, with the client's name in them.
 * The real page, its form and its two sheets; only the server, the phone's pickers and the signs are stood in, and what a phone
 * does with the room is asked of its own layout engine (phoneScreen.ts). Each case carries the number of its point; the two
 * rules themselves are held whole in src/__tests__/packageDays.words.test.ts.
 */
import React from 'react';
import { Alert, DeviceEventEmitter, Dimensions, Platform, ScrollView, StyleSheet } from 'react-native';
import { act, fireEvent, render, waitFor, within, type RenderResult } from '@testing-library/react-native';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { onPhone, type Part, type Placed } from '../../../testSupport/phoneScreen';
import { colors, lightTokens, radius } from '../../../theme/tokens';

jest.mock('@expo/vector-icons', () => ({ Ionicons: ({ name, size, ...rest }: { name: string; size: number }) =>
  jest.requireActual('react').createElement(jest.requireActual('react-native').View, { ...rest, testID: `sign-${name}`, style: { width: size, height: size } }) }));
/** jest's own stand-in for Modal, with the one thing it leaves out: an iPhone says when a sheet is gone (packageSendSure.test.tsx drives the real one). */
jest.mock('react-native/Libraries/Modal/Modal', () => {
  const R = jest.requireActual('react');
  class Modal extends R.Component {
    componentDidUpdate(was: { visible?: boolean }) {
      if (jest.requireActual('react-native').Platform.OS === 'ios' && was.visible !== false && this.props.visible === false) this.props.onDismiss?.();
    }
    render() { return this.props.visible === false ? null : R.createElement('Modal', this.props, this.props.children); }
  }
  return { __esModule: true, default: Modal };
});
jest.mock('@react-navigation/native', () => ({ ...jest.requireActual('@react-navigation/native'), useNavigation: () => ({ navigate: jest.fn() }) }));
jest.mock('../../../components/StatusBarBand', () => ({ ForestStatusBar: () => null, useStatusBarBand: () => undefined }));
jest.mock('../../../services/sentry', () => ({ captureError: jest.fn() }));
jest.mock('../../../utils/haptics', () => ({ lightTap: jest.fn(), mediumTap: jest.fn(), successTap: jest.fn(), warningTap: jest.fn() }));
jest.mock('../../../ui/haptics/haptics.service', () => ({ HapticService: new Proxy({}, { get: () => jest.fn(async () => undefined) }) }));
jest.mock('../../../config/featureFlags', () => {
  const actual = jest.requireActual('../../../config/featureFlags');
  return { ...actual, featureFlags: Object.create(actual.featureFlags, { mwbPrograms: { get: () => true } }) };
});
const mockSay = jest.fn();
const mockClients = jest.fn();
jest.mock('../../../services/api', () => {
  const verb = (method: string) => (url: string, body: unknown) => mockSay(method, url, body);
  return { __esModule: true, coachApi: { getClients: () => mockClients() }, default: { get: verb('get'), post: verb('post'), patch: verb('patch'), delete: verb('delete') } };
});
type Picker = { mode: string; display?: string; minuteInterval?: number; value: Date; onChange?: (e: { type: string }, d?: Date) => void; onValueChange?: (e: object, d: Date) => void };
const mockPickers: Record<string, Picker> = {};
jest.mock('@react-native-community/datetimepicker', () => ({ __esModule: true, default: (props: Picker & { style?: object }) => {
  mockPickers[props.mode] = props;
  return jest.requireActual('react').createElement(jest.requireActual('react-native').View, { testID: `phone-${props.mode}`, style: [{ height: props.mode === 'time' ? 216 : 330 }, props.style] });
} }));
const mockSight = jest.fn();
jest.mock('../../../ui/pickers/PhonePicker', () => ({ ...jest.requireActual('../../../ui/pickers/PhonePicker'), bringInSight: (box: unknown) => mockSight(box) }));

import CoachPackageContentsScreen from '../payments/CoachPackageContentsScreen';

jest.setTimeout(120000);
const AT = '/v1/coach/packages/pkg1/contents';
type Row = Record<string, unknown>;
const piece = (id: string, over: Row = {}): Row => ({
  id, package_id: 'pkg1', asset_type: 'pdf', asset_id: `asset-${id}`, asset_revision_id: null, display_order: 0, cadence_kind: 'immediate',
  cadence_payload: {}, display_title: `Piece ${id}`, display_caption: null, created_at: 'a', updated_at: 'b', removed_at: null, ...over,
});
const day = (n: number, more: Row = {}) => ({ cadence_kind: 'relative_to_purchase', cadence_payload: { offset_days: n - 1, ...more } });
const date = (at: Date, more: Row = {}) => ({ cadence_kind: 'fixed_calendar', cadence_payload: { release_at: at.toISOString(), ...more } });
const text = (id: string, display_caption: string, over: Row = {}): Row => piece(id, { asset_type: 'auto_message', asset_id: 'message', display_title: null, display_caption, ...over });
const checkIn = (id: string, words: string, over: Row = {}): Row => text(id, words, { asset_id: 'check_in', ...over });
const legs = (id: string, over: Row = {}) => piece(id, { asset_type: 'workout_plan', display_title: 'Leg day', ...over });
const SORE = 'Hey {first_name}, today you might feel pretty sore. If so, let me know and I will adjust your next workout.';
const WEEK = 'Hey {first_name}, how did this week go? Take a minute to check in.';
const JAN4 = new Date(2027, 0, 4, 9);
const NOON = new Date(2026, 11, 30, 12);
const UNKNOWN = '{plan name} cannot be filled in. Write {first name} for the client\'s name, or take the brackets out.';

let rows: Row[];
let answers: Record<string, () => Promise<unknown>>;
const known: Record<string, () => unknown> = {
  [AT]: () => ({ contents: rows }),
  '/coach/daily-meal-plans': () => [{ id: 'd1', name: 'Training day', notes: null, slots: [{ id: 's' }] }],
  '/v1/coach/programs': () => ({ items: [{ id: 'p1', name: 'Strength', filled_days: 24 }], next_cursor: null, goal_tags: [] }),
  '/v1/coach/programs/saved-workouts': () => ({ items: [{ id: 'w1', name: 'Leg day', exercise_count: 3 }], next_cursor: null }),
  '/v1/coach/media': () => ({ media: [{ id: 'm1', kind: 'pdf', title: 'House rules', status: 'ready' }] }),
};
const refused = (status: number, data: Row = {}) => Object.assign(new Error('refused'), { response: { status, data } });
const sent = (end = '/contents') => mockSay.mock.calls.filter(([method, url]) => method !== 'get' && (String(url).endsWith(end) || /contents\/[a-z0-9]+$/.test(String(url)))).map(([, , body]) => body as Row);

const [realOS, realWindow] = [Platform.OS, Dimensions.get('window')];
let size: { width: number; height: number; fontScale: number };
const phone = (width: number, height: number, fontScale = 1) => { size = { width, height, fontScale }; Dimensions.set({ window: { ...size, scale: 3 } }); };
const as = (os: string) => Object.defineProperty(Platform, 'OS', { configurable: true, get: () => os });
const clock = (now: Date) => jest.useFakeTimers({ now, doNotFake: ['setImmediate', 'nextTick', 'queueMicrotask'] });
const later = (ms: number) => act(async () => { jest.advanceTimersByTime(ms); });
/** Node reads the zone of the real process, not of the test's copy. */
const zone = (tz?: string) => require('vm').runInThisContext(tz ? `process.env.TZ = '${tz}'` : 'delete process.env.TZ');
const realZone = process.env.TZ;

let alert: jest.SpyInstance;
let client: QueryClient;
beforeEach(() => {
  rows = []; answers = {};
  for (const mode of Object.keys(mockPickers)) delete mockPickers[mode];
  client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity } } });
  mockClients.mockReset().mockImplementation(async () => ({ data: [{ id: 'c1', name: 'Maya Lopez', email: 'maya@example.com' }] }));
  mockSay.mockReset().mockImplementation(async (method: string, url: string) => {
    if (answers[`${method} ${url}`]) return answers[`${method} ${url}`]();
    if (/preview$/.test(url)) return { data: { count: 12, audience: 'active', already_delivered: 0 } };
    if (/push$/.test(url)) return { data: { scheduled: 12 } };
    return { data: method === 'get' ? known[url]?.() ?? {} : {} };
  });
  alert = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
  as('ios');
  phone(390, 844);
});
afterEach(async () => { jest.useRealTimers(); client.clear(); jest.restoreAllMocks(); as(realOS); zone(realZone); Dimensions.set({ window: realWindow }); });

async function open(): Promise<RenderResult> {
  const navigation = { goBack: jest.fn(), navigate: jest.fn(), addListener: () => () => undefined };
  const view = await render(
    <SafeAreaProvider initialMetrics={{ frame: { x: 0, y: 0, width: size.width, height: size.height }, insets: { top: 47, bottom: 34, left: 0, right: 0 } }}>
      <QueryClientProvider client={client}>
        <CoachPackageContentsScreen navigation={navigation as never} route={{ params: { packageId: 'pkg1', title: 'Strength, 12 weeks' } } as never} />
      </QueryClientProvider>
    </SafeAreaProvider>,
  );
  await waitFor(() => expect(view.queryByTestId('content-loading')).toBeNull());
  return view;
}
const kind = (view: RenderResult, name: string) => view.getAllByRole('button', { name })[0];
const tapKind = async (view: RenderResult, name: string) => { await fireEvent.press(kind(view, name)); await act(async () => undefined); };
const add = async (name?: string) => { const view = await open(); await fireEvent.press(view.getByTestId('content-add-button')); if (name) await tapKind(view, name); return view; };
const edit = async (id: string) => { const view = await open(); await fireEvent.press(view.getByTestId(`content-row-edit-${id}`)); await act(async () => undefined); return view; };
const box = (view: RenderResult) => view.getByTestId('content-attach-message');
const write = (view: RenderResult, words: string) => fireEvent.changeText(box(view), words);
const tap = (view: RenderResult, id: string) => fireEvent.press(view.getByTestId(id));
const press = (view: RenderResult, name: string) => fireEvent.press(view.getByLabelText(name));
const save = (view: RenderResult) => tap(view, 'content-attach-submit');
const daysField = (view: RenderResult) => view.getByTestId('content-attach-relative-days');
const cursor = (view: RenderResult, start: number, end = start) => fireEvent(box(view), 'selectionChange', { nativeEvent: { selection: { start, end } } });
const turn = (h: number, m = 0) => act(async () => { mockPickers.time.onValueChange!({}, new Date(2001, 0, 1, h, m)); });
const pickDate = async (view: RenderResult, to: Date) => { await tap(view, 'content-attach-day'); await act(async () => { mockPickers.date.onChange!({ type: 'set' }, to); }); };
const picked = (view: RenderResult) => ['Workout program', 'Workout plan', 'Meal plan', 'PDF', 'Video', 'Message', 'Check-in'].filter((name) => view.queryAllByRole('button', { name })[0]?.props.accessibilityState?.selected);
const time = (view: RenderResult) => ['Right away', 'On a day', 'On a date', 'On completion'].filter((name) => view.queryByRole('button', { name })?.props.accessibilityState?.selected);
const reads = (view: RenderResult) => { const all = view.queryByTestId('content-attach-reads'); return all ? said(all as unknown as Part) : null; };
const message = (over: Row): Row => ({ asset_type: 'auto_message', asset_id: 'message', display_title: null, ...over });

const said = (p: Part | string): string => (typeof p === 'string' ? p : (p.children ?? []).map(said).join(''));
const parts = (tree: (Part | string)[]): Part[] => tree.flatMap((p) => (typeof p === 'string' ? [] : [p, ...parts(p.children ?? [])]));
const drawn = (view: RenderResult) => [view.toJSON()].flat() as unknown as Part[];
const sheet = (view: RenderResult) => parts(drawn(view)).find((p) => p.type === 'Modal')!.children as Part[];
const style = (n: unknown) => (StyleSheet.flatten((n as Part).props.style as never) ?? {}) as Record<string, number | string | undefined>;
const at = (all: Placed[], id: string) => all.find((a) => a.part.props.testID === id)!;
const end = (p: Placed) => p.y + p.height;
const right = (p: Placed) => p.x + p.width;
/** The words of a text that are wider than the room it has: a phone breaks them by letters. */
const cut = (t: Placed) => said(t.part).split(/\s/).filter((word) => word && onPhone([{ type: 'View', props: { style: { flexDirection: 'row' } }, children: [
  { ...t.part, props: { ...t.part.props, numberOfLines: undefined, style: { ...(StyleSheet.flatten(t.part.props.style as never) as object), flex: undefined } }, children: [word] }] }], { ...size, width: 5000 })[2].width > t.width + 0.5);

/** LS lens: the second line of a row stands in a box that cuts what lies outside it (rowMetaEdge). No letter of the time may lie there. */
const known1: Record<string, number> = {};
const width1 = (words: string, like: Placed) => (known1[`${size.fontScale}|${words}`] ??= onPhone([{ type: 'View', props: { style: { flexDirection: 'row' } }, children: [{ ...like.part, children: [words] }] }], { ...size, width: 5000 })[2].width);
/** The lines a phone makes of these words in this room. */
const linesOf = (t: Placed) => {
  const lines: string[] = [];
  for (const word of said(t.part).split(' ')) {
    const longer = `${lines.at(-1) ?? ''} ${word}`.trim();
    if (lines.length && width1(longer, t) <= t.width + 0.4) lines[lines.length - 1] = longer; else lines.push(word);
  }
  return lines;
};
const inRow = (all: Placed[], id: string) => { const own = new Set(parts([at(all, `content-row-${id}`).part])); return all.filter((a) => own.has(a.part)); };
const edgeOf = (all: Placed[], id: string) => inRow(all, id).find((a) => style(a.part).overflow === 'hidden')!;
const timeText = (all: Placed[], id: string) => inRow(all, id).find((a) => a.part.type === 'Text' && / \d{1,2}, 20\d\d/.test(said(a.part)))!;
const lost = (all: Placed[], id: string): string[] => {
  const [edge, t] = [edgeOf(all, id), timeText(all, id)];
  return linesOf(t).map((line) => [line, t.x + width1(line, t) - right(edge)] as const).filter(([, over]) => over > 1).map(([line, over]) => `"${line}" loses its last ${over.toFixed(1)} pt`);
};
/** The same page with the time allowed to shrink beside its dot: the smallest fix. */
const mended = (p: Part): Part => ({ ...p, props: p.type === 'Text' && / \d{1,2}, 20\d\d/.test(said(p)) ? { ...p.props, style: [p.props.style, { flexShrink: 1 }] } : p.props, children: p.children && p.children.map((c) => (typeof c === 'string' ? c : mended(c))) });
const DAYS: [Date, string][] = [[new Date(2026, 11, 28, 9), '18:30'], [new Date(2027, 0, 4, 9), '09:00'], [new Date(2027, 0, 1, 9), '09:00'], [new Date(2027, 0, 7, 9), '23:55'], [new Date(2027, 1, 16, 9), '18:30'], [new Date(2027, 4, 5, 9), '08:00'], [new Date(2027, 8, 29, 9), '12:55'], [new Date(2026, 11, 31, 9), '09:00']];
describe('LS: the second line of a row', () => {
  it.each([320, 360, 375, 390, 393, 402, 430])('%i wide: no letter of the day and the hour is cut off', async (width) => {
    const wrong: string[] = [];
    const [before, after, places]: string[][] = [[], [], []];
    for (const fontScale of [1, 1.12, 1.3, 2]) for (const isMessage of [true, false]) {
      phone(width, 844, fontScale);
      rows = DAYS.map(([d, hour], i) => (isMessage ? text('abcdefgh'[i], 'Hello', date(d, { at: hour })) : piece('abcdefgh'[i], { asset_type: 'meal_plan', ...date(d) })));
      const view = await open();
      const page = parts(drawn(view)).find((p) => p.props.testID === 'coach-package-contents')!;
      const all = onPhone([page], { ...size, height: 9000 });
      const good = onPhone([mended(page)], { ...size, height: 9000 });
      for (const row of rows) {
        const id = String(row.id);
        for (const what of lost(all, id)) (isMessage ? wrong : before).push(`${fontScale * 100} percent: ${what}`);
        for (const what of lost(good, id)) after.push(`${fontScale * 100} percent: ${what}`);
        if (id === 'b') { const [e, t] = [edgeOf(all, id), timeText(all, id)]; places.push(`${fontScale}: box ${e.x} to ${right(e)}, time ${t.x} to ${right(t)} high ${t.height}`); }
      }
      await view.unmount();
      client.clear();
    }
    process.stdout.write(`\n##[error]${width} PLACES ${places.join(' ; ')}\n##[error]${width} WITH THE HOUR ${wrong.length}: ${wrong.join(' ; ')}\n##[error]${width} WITHOUT AN HOUR, AS BEFORE ${before.length}: ${before.join(' ; ')}\n##[error]${width} MENDED ${after.length}: ${after.join(' ; ')}\n`);
    expect(wrong).toEqual([]);
  });
});
