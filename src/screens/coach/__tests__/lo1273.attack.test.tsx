// LO round 1: attacks on 07e12e68, sent through the lane only, never committed to the pull request.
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

import { execFileSync } from 'child_process';
import * as fs from 'fs';
import * as path from 'path';
import CoachPackageContentsScreen from '../payments/CoachPackageContentsScreen';
import { MESSAGE_MAX, firstWords, putName, spoken, wordsToKeep, wordsToRead, wordsToShow } from '../payments/contents/messageWords';
import { handLine, hourOf, inOrderOfDays, isText, minutesOf, nineOn, quietLine, sentenceOf, timeOf } from '../payments/contents/planWords';
import { firstNameFor } from '../../../utils/userName';
import { CADENCE_PAYLOAD_SCHEMAS, CreateContentSchema, PatchContentSchema, PushRequestSchema } from '../../../testSupport/lo1273/dto';
import { clientCadencePayload, planByHand, planPiece } from '../../../testSupport/lo1273/fireAt';
import { QuietHoursPolicy } from '../../../testSupport/lo1273/quiet';
import { civilDayNumber, zonedParts, zonedWallTimeToUtc } from '../../../testSupport/lo1273/tz';
import * as server from '../../../testSupport/lo1273/words';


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


const ZONES = ['Pacific/Honolulu', 'America/Los_Angeles', 'America/Denver', 'America/Phoenix', 'America/Chicago', 'America/New_York'];
const pad = (n: number) => String(n).padStart(2, '0');
/** A small seeded dice, so that a red case can be run again. */
const dice = (seed: number) => () => { seed = (seed * 1664525 + 1013904223) % 4294967296; return seed / 4294967296; };
const one = <T,>(roll: () => number, of: readonly T[]): T => of[Math.floor(roll() * of.length)];
const dayDiff = (a: Date, b: Date, tz: string) => { const [p, q] = [zonedParts(a, tz), zonedParts(b, tz)]; return civilDayNumber(q.year, q.month, q.day) - civilDayNumber(p.year, p.month, p.day); };

/** The server's own rules for a body, from its files at 194c38cb: the strict shape, the hour of a text only, the words. */
const addOnServer = (body: Row): Row => {
  const parsed = CreateContentSchema.safeParse(body);
  if (!parsed.success) throw new Error(`REFUSED ${JSON.stringify(parsed.error.issues)}`);
  const got = parsed.data as unknown as Row & { asset_type: string; cadence_payload: Row; display_caption: string | null };
  if (got.asset_type !== 'auto_message' && got.cadence_payload.at !== undefined) throw new Error('REFUSED Only messages and check-ins have an hour.');
  if (got.asset_type === 'auto_message') { if (!(got.display_caption ?? '').trim()) throw new Error('REFUSED no words'); got.display_caption = server.wordsToKeep(got.display_caption) as string; }
  return got;
};
const editOnServer = (row: Row, body: Row): Row => {
  const parsed = PatchContentSchema.safeParse(body);
  if (!parsed.success) throw new Error(`REFUSED ${JSON.stringify(parsed.error.issues)}`);
  const plan = CADENCE_PAYLOAD_SCHEMAS[parsed.data.cadence_kind!].safeParse(parsed.data.cadence_payload);
  if (!plan.success) throw new Error(`REFUSED ${JSON.stringify(plan.error.issues)}`);
  if (row.asset_type !== 'auto_message' && (plan.data as Row).at !== undefined) throw new Error('REFUSED Only messages and check-ins have an hour.');
  const caption = row.asset_type === 'auto_message' ? server.wordsToKeep(parsed.data.display_caption) : parsed.data.display_caption;
  return { ...row, ...parsed.data, display_caption: caption, cadence_payload: plan.data };
};
/** A server that keeps what it is sent. */
const keeps = () => {
  let n = 0;
  mockSay.mockImplementation(async (method: string, url: string, body: Row) => {
    const id = /contents\/([a-z0-9]+)$/.exec(url)?.[1];
    if (method === 'post' && url === AT) { rows = [...rows, { ...piece(`n${++n}`), display_order: rows.length, ...addOnServer(body) }]; return { data: rows.at(-1) }; }
    if (method === 'patch' && id) { rows = rows.map((r) => (r.id === id ? { ...editOnServer(r, body), updated_at: `u${++n}` } : r)); return { data: {} }; }
    if (method === 'delete' && id) { rows = rows.filter((r) => r.id !== id); return { data: {} }; }
    if (/preview$/.test(url)) return { data: { count: 12, audience: 'active', already_delivered: 0 } };
    if (/push$/.test(url)) { const push = PushRequestSchema.safeParse(body); if (!push.success) throw new Error(`REFUSED ${JSON.stringify(push.error.issues)}`); return { data: { scheduled: 12 } }; }
    return { data: method === 'get' ? known[url]?.() ?? {} : {} };
  });
};
const texts = (tree: Part[]) => parts(tree).filter((p) => p.type === 'Text').map(said).filter((t) => t.trim());
const page = (view: RenderResult) => { const all = drawn(view); const modal = parts(all).find((p) => p.type === 'Modal'); return texts(modal ? (modal.children as Part[]) : all).join(' | '); };
const LOG = (name: string, words: string) => process.stdout.write(`\nLOSAYS ${name}: ${words}\n`);
/** What the server would do with this piece for a client who joins at `joined` in `tz`: the client's day and hour. */
const does = (row: Row, joined: Date, tz: string) => {
  const planned = planPiece(row as never, joined, joined, tz);
  if (!planned) return 'not planned';
  if (!planned.fire_at) return 'waits';
  if (planned.fire_at.getTime() === joined.getTime()) return 'at once';
  const p = zonedParts(planned.fire_at, tz);
  return `Day ${dayDiff(joined, planned.fire_at, tz) + 1} ${pad(p.hour)}:${pad(p.minute)}`;
};
const joinAt = (tz: string, y: number, m: number, d: number, h: number, min = 0) => zonedWallTimeToUtc(y, m, d, h, min, tz);

describe('LO: coach Kim, twenty minutes', () => {
  it('a welcome, the text of the owner for Day 3 at 6:30 PM, a check-in for Day 7; one changed, one removed, one sent: each word on the way', async () => {
    clock(NOON);
    keeps();
    const view = await open();
    LOG('empty', page(view));
    await tap(view, 'content-add-button');
    LOG('form', page(view));
    await tapKind(view, 'Message');
    LOG('message', page(view));
    await press(view, 'Day 1 welcome');
    await act(async () => undefined);
    LOG('welcome', page(view));
    await save(view); await later(600);
    expect(view.queryByTestId('content-attach-message')).toBeNull();
    LOG('list 1', page(view));

    await tap(view, 'content-add-button');
    await tapKind(view, 'Message');
    expect(box(view).props.value).toBe('');
    const OWNER = `Hey {cleitnname}${String.fromCharCode(33)} Today you might feel pretty sore, if so, let me know and lets adjust your next workout.`;
    await write(view, OWNER);
    await save(view);
    expect(sent()).toHaveLength(1);
    LOG('a slip', page(view));
    await write(view, OWNER.replace('{cleitnname}', ''));
    await cursor(view, 4);
    await tap(view, 'content-attach-name');
    expect(box(view).props.value).toBe(OWNER.replace('{cleitnname}', '{first name}'));
    await tap(view, 'content-attach-time');
    await turn(18, 30);
    LOG('owner', page(view));
    await save(view); await later(600);

    await tap(view, 'content-add-button');
    await tapKind(view, 'Check-in');
    LOG('check-in', page(view));
    await press(view, 'Day 7 check-in');
    await act(async () => undefined);
    await save(view); await later(600);
    LOG('list 3', page(view));
    expect(rows.map((r) => [r.asset_id, r.cadence_kind, r.cadence_payload])).toEqual([
      ['message', 'relative_to_purchase', { offset_days: 0, at: '09:00' }], ['message', 'relative_to_purchase', { offset_days: 2, at: '18:30' }], ['check_in', 'relative_to_purchase', { offset_days: 6, at: '09:00' }]]);

    // Change one, remove one.
    await tap(view, `content-row-edit-${rows[1].id}`);
    await act(async () => undefined);
    LOG('edit', page(view));
    await tap(view, 'content-attach-time');
    await turn(19, 0);
    await save(view); await later(600);
    expect(rows[1].cadence_payload).toEqual({ offset_days: 2, at: '19:00' });
    await tap(view, `content-row-remove-${rows[0].id}`);
    const [title, words, buttons] = alert.mock.calls.at(-1)! as [string, string, { text: string; onPress?: () => Promise<void> }[]];
    LOG('remove', `${title} | ${words} | ${buttons.map((b) => b.text).join(', ')}`);
    await act(async () => { await buttons[1].onPress!(); });
    expect(rows).toHaveLength(2);

    // Send one to those who bought already.
    await tap(view, `content-row-push-${rows[0].id}`);
    await act(async () => undefined);
    LOG('question', page(view));
    await tap(view, 'push-prompt-existing');
    await act(async () => undefined); await later(1100);
    LOG('send', page(view));
    await tap(view, 'push-confirm-submit'); await later(600);
    LOG('sent', alert.mock.calls.at(-1)!.slice(0, 2).join(' | '));
    expect(sent('/push').at(-1)).toMatchObject({ notify: true, mode: 'push_existing', audience: 'active' });
    // What the client reads is what the preview said, to the letter.
    const typed = wordsToShow(rows[0].display_caption as string);
    for (const [name, email] of [['Maya Lopez', 'maya@example.com'], ['', 'maya@example.com']]) {
      const first = firstNameFor({ name, email });
      expect(wordsToRead(typed, first)!.join('')).toBe(await server.wordsToSend(rows[0].display_caption as string, async () => ({ name, email })));
    }
  });
});

describe('LO: requests against the shapes of the server at 194c38cb', () => {
  const KINDS = [['Workout program', 'Strength, 24 workouts'], ['Workout plan', 'Leg day, 3 exercises'], ['Meal plan', 'Training day, 1 meal'], ['PDF', 'House rules, PDF'], ['Message', ''], ['Check-in', '']];
  it.each(KINDS)('%s at every time: added, opened, saved, moved to each other time, all taken by the server', async (name, pick) => {
    clock(NOON);
    keeps();
    const said1: string[] = [];
    for (const when of ['Right away', 'On a day', 'On a date']) {
      const view = await add(name);
      if (pick) { const row = view.queryByLabelText(pick) ?? view.getAllByLabelText(new RegExp(`^${pick.split(',')[0]}`))[0]; await fireEvent.press(row); await tap(view, 'content-attach-cadence-disclosure'); } else await write(view, 'Hello [Client Name], good.');
      await press(view, when);
      if (when === 'On a day') await fireEvent.changeText(daysField(view), '1');
      if (when === 'On a date') await pickDate(view, JAN4);
      await save(view); await later(600);
      expect(view.queryByTestId('content-attach-submit')).toBeNull();
      const row = rows.at(-1)!;
      expect(row.display_order).toBe(rows.length - 1);
      said1.push(`${when} -> ${JSON.stringify([row.cadence_kind, row.cadence_payload, row.display_title, row.display_caption])} "${timeOf(row as never)}" "${sentenceOf(row as never)}"`);
      const was = JSON.stringify([row.cadence_kind, row.cadence_payload, row.display_title, row.display_caption]);
      await tap(view, `content-row-edit-${row.id}`); await act(async () => undefined);
      await save(view); await later(600);
      expect(JSON.stringify([rows.at(-1)!.cadence_kind, rows.at(-1)!.cadence_payload, rows.at(-1)!.display_title, rows.at(-1)!.display_caption])).toBe(was);
      for (const next of ['On a date', 'Right away', 'On a day']) {
        await tap(view, `content-row-edit-${row.id}`); await act(async () => undefined);
        if (!view.queryByLabelText(next)) await tap(view, 'content-attach-cadence-disclosure');
        await press(view, next);
        if (next === 'On a day') await fireEvent.changeText(daysField(view), '366');
        if (next === 'On a date' && view.queryByText('Pick a day')) await pickDate(view, JAN4);
        await save(view); await later(600);
        expect([next, view.queryByTestId('content-attach-submit')]).toEqual([next, null]);
        expect(rows.at(-1)!.cadence_payload).toEqual({ 'Right away': {}, 'On a day': { offset_days: 365, ...(pick ? {} : { at: '09:00' }) }, 'On a date': { release_at: JAN4.toISOString(), ...(pick ? {} : { at: '09:00' }) } }[next]);
      }
      await view.unmount();
    }
    LOG(`requests ${name}`, said1.join(' || '));
  });
});

describe('LO: the sentence and the hour against what the server does', () => {
  it('every minute of a day: 12-hour writing, the night line', () => {
    for (let m = 0; m < 1440; m++) {
      const at = `${pad(Math.floor(m / 60))}:${pad(m % 60)}`;
      const long = new Date(Date.UTC(2026, 5, 1, 0, m)).toLocaleTimeString('en-US', { timeZone: 'UTC', hour: 'numeric', minute: '2-digit' }).replace(/\u202f/g, ' ').replace(':00 ', ' ');
      expect([at, hourOf(at)]).toEqual([at, long]);
      const tz = one(dice(m), ZONES);
      const quiet = !QuietHoursPolicy.evaluate(zonedWallTimeToUtc(2026, 6, 1, Math.floor(m / 60), m % 60, tz), tz).allowed;
      expect([at, quietLine(at)]).toEqual([at, quiet ? `In the chat at ${long}. The phone stays quiet until 8 AM.` : null]);
    }
  });
  it('4,000 plans on random days, hours, zones and joins, clock changes among them: the sentence is the day and the hour of the server', () => {
    const roll = dice(1273);
    const off: string[] = []; const seen: Record<string, number> = {};
    for (let i = 0; i < 4000; i++) {
      const tz = one(roll, ZONES);
      const joined = joinAt(tz, 2027, 1 + Math.floor(roll() * 12), 1 + Math.floor(roll() * 28), Math.floor(roll() * 24), Math.floor(roll() * 60));
      const day1 = 1 + Math.floor(roll() * (roll() < 0.3 ? 2 : 366));
      const at = `${pad(Math.floor(roll() * 24))}:${pad(5 * Math.floor(roll() * 12))}`;
      const isTextNow = roll() < 0.6;
      const row = { asset_type: isTextNow ? 'auto_message' : 'pdf', cadence_kind: 'relative_to_purchase', cadence_payload: { offset_days: day1 - 1, ...(isTextNow ? { at } : {}) } };
      const says = sentenceOf(row as never);
      const did = does(row, joined, tz);
      const want = isTextNow ? `On Day ${day1} at ${hourOf(at)}, each client's time.` : `On Day ${day1}, from the start of the day.`;
      expect(says).toBe(want);
      const hour = isTextNow ? at : '00:00';
      const kind1 = did === `Day ${day1} ${hour}` ? 'as said' : did === 'at once' && day1 === 1 ? 'Day 1, its hour was over: at once' : 'OTHER';
      seen[kind1] = (seen[kind1] ?? 0) + 1;
      if (kind1 === 'OTHER') off.push(`${tz} joined ${joined.toISOString()} ${says} -> ${did}`);
    }
    LOG('plans', `${JSON.stringify(seen)} ${off.slice(0, 8).join(' ; ')}`);
    // The only others are hours that the clocks skip on one night of March.
    expect(off.filter((o) => !/at 2(:\d\d)? AM.* 03:/.test(o))).toEqual([]);
  });
  it('a date: the same calendar day for a client in every state, from a coach in every state', () => {
    for (const mine of ZONES) for (const tz of ZONES) for (const [y, m, d] of [[2027, 0, 4], [2027, 2, 14], [2027, 10, 7]]) {
      zone(mine);
      const release_at = nineOn(new Date(y, m, d, 15)).toISOString();
      const row = { asset_type: 'auto_message', cadence_kind: 'fixed_calendar', cadence_payload: { release_at, at: '18:30' } };
      const fire = planPiece(row as never, new Date('2026-12-01T12:00:00Z'), new Date('2026-12-01T12:00:00Z'), tz)!.fire_at!;
      const p = zonedParts(fire, tz);
      expect([mine, tz, p.year, p.month - 1, p.day, p.hour, p.minute]).toEqual([mine, tz, y, m, d, 18, 30]);
      expect(sentenceOf(row as never)).toContain(`${d} at 6:30 PM, each client's time.`);
    }
  });
  it('by hand: "Goes out now." exactly when the server sends now, for a client in the zone of the coach; counted for the others', () => {
    let far = 0; let all = 0; const which: string[] = [];
    for (const mine of ['America/Los_Angeles', 'America/New_York', 'Pacific/Honolulu']) {
      zone(mine);
      for (let h = 0; h < 24; h++) for (const at of ['09:00', '18:30', '00:00', '23:55']) for (const plus of [0, 1]) for (const kind1 of ['relative_to_purchase', 'immediate', 'fixed_calendar']) {
        const now = new Date(2027, 4, 5, h, 10);
        const picked1 = new Date(2027, 4, 5 + plus);
        const row = { asset_type: 'auto_message', cadence_kind: kind1, cadence_payload: kind1 === 'immediate' ? {} : { at, ...(kind1 === 'fixed_calendar' ? { release_at: nineOn(new Date(2027, 4, 20)).toISOString() } : { offset_days: 2 }) } };
        const says = handLine(row as never, picked1, now);
        const fire_at = new Date(Math.max(nineOn(picked1).getTime(), now.getTime()));
        const real = (tz: string) => { const got = planByHand(row as never, fire_at, new Date(2027, 3, 1), now, tz).fire_at; const p = zonedParts(got, tz); return got.getTime() === now.getTime() ? 'Goes out now.' : `Goes out at ${hourOf(`${pad(p.hour)}:${pad(p.minute)}`)}, each client's time.`; };
        expect([mine, h, at, plus, kind1, says]).toEqual([mine, h, at, plus, kind1, real(mine)]);
        for (const tz of ZONES) { all++; if (real(tz) !== says) { far++; if (which.length < 6) which.push(`coach ${mine} ${h}:10, ${at}, ${plus ? 'tomorrow' : 'today'}, ${kind1}, client ${tz}: says "${says}", does "${real(tz)}"`); } }
      }
    }
    LOG('by hand', `${far} of ${all} pairs read otherwise; ${which.join(' ; ')}`);
  });
});

describe('LO: the words, phone and server', () => {
  const NAMES: [string | null, string][] = [['Maya Lopez', 'm@example.com'], ['', 'm@example.com'], ['maya@example.com', 'maya@example.com'], ['maya', 'maya@example.com'], ['  Jo  ', 'x@example.com'], ['Ma\u00eda-Jos\u00e9 Vega', 'x@example.com'], ['$1 $&', 'x@example.com'], ['{first_name} X', 'x@example.com'], ['\u{1F525}Max Fox', 'x@example.com'], ['A'.repeat(80), 'x@example.com'], [null, 'x@example.com']];
  const same = async (typed: string) => {
    const mine = wordsToKeep(typed);
    let theirs: string | null = null; let why: string | null = null;
    try { theirs = server.wordsToKeep(typed.trim()); } catch (e) { why = (e as Error).message; }
    if (why !== null) { expect([typed, mine.wrong]).toEqual([typed, why]); return; }
    if (mine.kept.length > MESSAGE_MAX) { expect(mine.wrong).toContain('Too long by'); return; }
    expect([typed, mine.kept, mine.wrong]).toEqual([typed, theirs, null]);
    // Saved, shown again, saved again: the same.
    expect(wordsToKeep(wordsToShow(mine.kept)).kept).toBe(mine.kept);
    for (const [name, email] of NAMES) {
      const read = wordsToRead(typed, firstNameFor({ name, email } as never));
      const gone = await server.wordsToSend(mine.kept, async () => ({ name: name as string, email }));
      expect([typed, name, read === null ? mine.kept : read.join('')]).toEqual([typed, name, gone]);
    }
  };
  it.each(['Hey {cleitnname} Today you might feel pretty sore', 'Hey {{first name}}', 'Hey {First-Name}, go', '{NAME}: ready?', 'Hey {first\nname}', '[client name] did it', 'Meet at [place]', 'See (first name)', 'Hey { first name } .', '{first name}{first name}', "{first name}'s week, well done", 'Good morning {first name}, up', 'Hi,{first name}, up', 'Well done, {first name}. {first name}, rest now', 'x {} y', 'x {{}} y', '{first name', 'first name}', '\u201c{first name}\u201d', '3 sets, {first name}? 4 sets', '\u{1F525} {first name}, on', 'Hey {first name}\n\n{first name} again', '{first name}', '...{first name}...', '{name} [name] {{name}} [[name]]', 'Hello {plan} and {first name}'])('my case "%s": the same answer on saving and on sending', async (typed) => { await same(typed); });
  it('6,000 random texts of pieces that hurt: the same answer on saving and on sending', async () => {
    const roll = dice(39);
    const BITS = ['{first name}', '{first_name}', '[name]', '{{Client Name}}', '{plan}', '[x]', '{', '}', '[', ']', ' ', ' ', '\n', ',', ', ', '. ', '? ', '\u2019s', "'s", ': ', ' - ', '\u2014', 'Hey', 'hi ', 'Hello  ', 'good morning ', 'well done', 'you', '\u{1F44B}', '\u201c', '(', ')', '3', 'a', '\u00e9t\u00e9', '...', '\t', '{}', '[]', '\r\n'];
    for (let i = 0; i < 6000; i++) await same(Array.from({ length: 1 + Math.floor(roll() * 9) }, () => one(roll, BITS)).join(''));
  });
  it('the length: 2,000 kept is taken, each one over is counted, and taking out that many is enough', () => {
    for (const over of [1, 6, 12]) {
      const typed = `{name}${'x'.repeat(MESSAGE_MAX - 12 + over)}`; // 6 typed, 12 kept
      expect(wordsToKeep(typed).wrong).toBe(`Too long by ${over} ${over === 1 ? 'character' : 'characters'}. Shorten the message.`);
      expect(wordsToKeep(typed.slice(0, -over)).wrong).toBeNull();
    }
    expect(wordsToKeep(`{name}${'x'.repeat(MESSAGE_MAX - 12)}`)).toMatchObject({ wrong: null });
  });
  it('"Add first name" at 5,000 random places: never past 2,000, never breaks a word in brackets, and the cursor stands behind the name', () => {
    const roll = dice(8);
    const BITS = ['Hey', ' ', '{first name}', ', ', 'you', '[x]', '\n', '(', '. ', '{plan}', '\u{1F525}'];
    for (let i = 0; i < 5000; i++) {
      const typed = Array.from({ length: Math.floor(roll() * 8) }, () => one(roll, BITS)).join('');
      const [a, b] = [Math.floor(roll() * (typed.length + 1)), Math.floor(roll() * (typed.length + 1))].sort((x, y) => x - y);
      const got = putName(typed, a, roll() < 0.6 ? a : b)!;
      expect(got.text.slice(got.at - 12, got.at)).toBe('{first name}');
      const wrong = wordsToKeep(got.text).wrong;
      if (wordsToKeep(typed).wrong === null) expect([typed, a, b, wrong]).toEqual([typed, a, b, null]);
    }
    for (const n of [1986, 1987, 1988, 1989, 1990, 2000]) { const got = putName('x'.repeat(n), n, n); expect([n, got === null ? null : got.text.length <= MESSAGE_MAX]).toEqual([n, n + 13 > MESSAGE_MAX ? null : true]); }
  });
  it('a name for the row: 40 at most, no bracket spoken, for 3,000 texts', () => {
    const roll = dice(3);
    for (let i = 0; i < 3000; i++) {
      const kept = Array.from({ length: 1 + Math.floor(roll() * 14) }, () => one(roll, ['Hey', '{first_name}', 'W'.repeat(Math.floor(roll() * 50) + 1), ', ', ' ', 'you', '\u{1F468}\u200d\u{1F469}\u200d\u{1F467}', '\n', '. '])).join('');
      const row = firstWords(kept);
      expect(Array.from(row).length).toBeLessThanOrEqual(40);
      expect(spoken(row)).not.toMatch(/[{}[\]]/);
      if (kept.trim()) expect(row.trim()).not.toBe('');
    }
  });
});

describe('LO: the list', () => {
  it('1,500 random packages: the same pieces, days that go up, and what waits stands right under the piece it waits for on the server', () => {
    const roll = dice(77);
    for (let i = 0; i < 1500; i++) {
      const list = Array.from({ length: Math.floor(roll() * 9) }, (_, n) => {
        const asset_type = one(roll, ['auto_message', 'pdf', 'workout_plan', 'meal_plan']);
        const own = asset_type === 'auto_message' ? { at: one(roll, ['05:00', '09:00', '18:30']) } : {};
        const cadence = one(roll, [{ cadence_kind: 'immediate', cadence_payload: {} }, day(1 + Math.floor(roll() * 5), own), day(1 + Math.floor(roll() * 5), own), date(new Date(2027, 0, 1 + Math.floor(roll() * 4), 9), own), { cadence_kind: 'on_completion', cadence_payload: {} }, { cadence_kind: 'on_milestone', cadence_payload: { milestone_key: 'x' } }]);
        return { id: `r${n}`, display_order: n, asset_type, ...cadence } as Row;
      });
      const shown = inOrderOfDays(list as never) as unknown as Row[];
      expect(shown.map((r) => r.id).sort()).toEqual(list.map((r) => r.id).sort());
      const lead = shown.filter((r) => r.cadence_kind !== 'on_completion' || r === list[0]);
      const days = lead.filter((r) => r.cadence_kind === 'relative_to_purchase').map((r) => (r.cadence_payload as Row).offset_days as number);
      expect(days).toEqual([...days].sort((a, b) => a - b));
      const rank = lead.map((r) => ({ immediate: 0, relative_to_purchase: 1, fixed_calendar: 2 } as Record<string, number>)[String(r.cadence_kind)] ?? 3);
      expect(rank).toEqual([...rank].sort((a, b) => a - b));
      for (const r of list.slice(1)) if (r.cadence_kind === 'on_completion') {
        const waits = clientCadencePayload(r as never, list as never) as Row;
        const over = shown[shown.indexOf(r) - 1];
        expect(over.id).toBe(list[(r.display_order as number) - 1].id);
        if (waits.depends_on_content_id) expect(over.id).toBe(waits.depends_on_content_id);
      }
    }
  });
  it('a package with one very long word, 40 wide signs and a long date: 320 to 390 wide, 100 to 200 percent, nothing off the page', async () => {
    const wide: string[] = [];
    for (const width of [320, 360, 375, 390]) for (const fontScale of [1, 1.3, 2]) {
      phone(width, 844, fontScale);
      rows = [text('a', 'Congratulations'.repeat(4), day(366, { at: '12:55' })), text('b', 'WWWW '.repeat(20), date(new Date(2027, 8, 29, 9), { at: '12:55' })), checkIn('c', '{first_name}, {first_name}, {first_name}, well done', day(100, { at: '23:55' }))];
      const view = await open();
      const all = onPhone([parts(drawn(view)).find((p) => p.props.testID === 'coach-package-contents')!], { ...size, height: 4000 });
      for (const t of all.filter((a) => a.part.type === 'Text' && right(a) > width + 0.5)) wide.push(`${width}/${fontScale} "${said(t.part)}"`);
      for (const t of all.filter((a) => a.part.type === 'Text' && /Day|at 12|Message|Check-in/.test(said(a.part)))) for (const word of cut(t)) wide.push(`${width}/${fontScale} broken "${word}"`);
      await view.unmount();
    }
    LOG('wide list', wide.join(' ; ') || 'nothing');
    expect(wide).toEqual([]);
  });
});

describe('LO: the form', () => {
  it.each([320, 360, 375, 390])('%i wide: edit of a text with the night line, a date with its calendar, and the last sheet of sending: nothing cut or off the page', async (width) => {
    const bad: string[] = [];
    const wrongOf = (all: Placed[], what: string) => {
      for (const t of all.filter((a) => a.part.type === 'Text')) { if (right(t) > width + 0.5) bad.push(`${what}: "${said(t.part)}" off the page`); for (const word of cut(t)) bad.push(`${what}: "${word}" broken`); }
      for (const b of all.filter((a) => a.part.props.accessibilityRole === 'button' && (a.height < 43.5 || a.width < 43.5))) bad.push(`${what}: ${String(b.part.props.accessibilityLabel)} small`);
    };
    for (const fontScale of [1, 1.3, 2]) {
      phone(width, 844, fontScale);
      rows = [text('a', SORE, day(366, { at: '23:55' })), checkIn('b', WEEK, date(new Date(2099, 8, 30, 9), { at: '00:55' }))];
      let view = await edit('a');
      wrongOf(onPhone(sheet(view), { ...size, height: 4000 }), `edit ${fontScale}`);
      await view.unmount();
      view = await edit('b');
      await tap(view, 'content-attach-time');
      wrongOf(onPhone(sheet(view), { ...size, height: 4000 }), `date ${fontScale}`);
      await view.unmount();
      view = await open();
      await tap(view, 'content-row-push-a');
      await tap(view, 'push-prompt-existing');
      await waitFor(() => expect(view.queryByTestId('push-confirm-hour')).toBeTruthy());
      wrongOf(onPhone(sheet(view), { ...size, height: 4000, insets: { top: 0, bottom: 34, left: 0, right: 0 } } as never), `send ${fontScale}`);
      await view.unmount();
    }
    LOG(`form ${width}`, bad.join(' ; ') || 'nothing');
    expect(bad).toEqual([]);
  });

  it('what a screen reader meets, from top to foot, in a message on a day', async () => {
    const view = await add('Message');
    await write(view, 'Hey {first name}, hello');
    await act(async () => undefined);
    const line = parts(sheet(view)).filter((p) => p.props.accessible !== false && (p.props.accessibilityRole || p.props.accessibilityLabel || p.type === 'Text' || p.type === 'TextInput')).map((p) => `${p.props.accessibilityRole ?? p.type}:${p.props.accessibilityLabel ?? said(p)}${p.props.accessibilityState ? JSON.stringify(p.props.accessibilityState) : ''}`);
    LOG('reader', line.join(' | '));
    expect(line.some((l) => l.startsWith('button:Time, 9 AM') && l.includes('"expanded":false'))).toBe(true);
  });

  it('the red sentence, the place of the name after a look at another kind, and a day with a space', async () => {
    const view = await add('Message');
    await write(view, 'Hello there');
    await cursor(view, 5);
    await tapKind(view, 'PDF');
    await tapKind(view, 'Message');
    await tap(view, 'content-attach-name');
    LOG('after another kind', String(box(view).props.value));
    await fireEvent.changeText(daysField(view), '0');
    await save(view);
    const had = Boolean(view.queryByTestId('content-attach-error'));
    await fireEvent.changeText(daysField(view), '4');
    LOG('error after the day is right', `${had} then ${Boolean(view.queryByTestId('content-attach-error'))}`);
    await save(view);
    expect(sent().at(-1)).toMatchObject({ cadence_payload: { offset_days: 3, at: '09:00' } });
  });

  it('midnight with the last sheet open: the day and the hour turn with it', async () => {
    clock(new Date(2026, 11, 30, 23, 58));
    rows = [text('a', 'Hello', day(3, { at: '18:30' }))];
    const view = await open();
    await tap(view, 'content-row-push-a');
    await tap(view, 'push-prompt-existing');
    await act(async () => undefined);
    const before = `${said(view.getByTestId('push-confirm-preview') as never)} ${said(view.getByTestId('push-confirm-hour') as never)}`;
    await later(3 * 60_000);
    const after = `${said(view.getByTestId('push-confirm-preview') as never)} ${said(view.getByTestId('push-confirm-hour') as never)}`;
    LOG('midnight', `${before} -> ${after}`);
    await tap(view, 'push-confirm-submit');
    const body = sent('/push').at(-1)!;
    expect(after).toContain('December 31');
    expect(new Date(body.fire_at as string)).toEqual(new Date(2026, 11, 31, 9));
    expect(after).toContain('Goes out at 6:30 PM');
  });

  it('a phone set to 24 hours: the wheel of 18:30 is saved as 18:30 and read as 6:30 PM; 0:05 and 23:55 too', async () => {
    as('android');
    const view = await add('Message');
    await write(view, 'Hello');
    for (const [h, m, at1, words] of [[18, 30, '18:30', '6:30 PM'], [0, 5, '00:05', '12:05 AM'], [0, 0, '00:00', '12 AM'], [12, 0, '12:00', '12 PM'], [23, 55, '23:55', '11:55 PM']] as [number, number, string, string][]) {
      await tap(view, 'content-attach-time');
      await turn(h, m);
      expect(view.getByLabelText(`Time, ${words}`)).toBeTruthy();
      expect(minutesOf(at1)).toBe(h * 60 + m);
      expect(view.getByText(`On Day 3 at ${words}, each client's time.`)).toBeTruthy();
    }
    await save(view);
    expect(sent().at(-1)).toMatchObject({ cadence_payload: { offset_days: 2, at: '23:55' } });
  });
});

describe('LO: parts undone', () => {
  const at0 = (f: string) => path.resolve(__dirname, '../../../..', f);
  const SPECS = ['src/__tests__/packageDays.words.test.ts', 'src/screens/coach/__tests__/packageDays.test.tsx'];
  const DIR = 'src/screens/coach/payments/';
  const [FORM, WORDS, PLAN, LIST] = [`${DIR}contents/ContentAttachForm.tsx`, `${DIR}contents/messageWords.ts`, `${DIR}contents/planWords.ts`, `${DIR}CoachPackageContentsScreen.tsx`];
  const BREAKS: [string, string, string, string][] = [
    ['Day N saved as N', FORM, 'offset_days: day - 1, ...hour', 'offset_days: day, ...hour'],
    ['no hour goes out', FORM, 'const hour = isMessage ? { at: when.at } : null;', 'const hour = null;'],
    ['the night line at 8 AM', PLAN, 'minutes < 8 * 60', 'minutes <= 8 * 60'],
    ['no night line at 9 PM', PLAN, 'minutes >= 21 * 60', 'minutes > 21 * 60'],
    ['the piece before in the shown order', LIST, 'goesOut(contents, at - 1) ? contents[at - 1] : null', 'goesOut(shown, at - 1) ? shown[at - 1] : null'],
    ['an unknown word is saved', FORM, '        ? words.wrong\n', '        ? null\n'],
    ['the switch for a text', LIST, 'textLine={pushTarget && isText(pushTarget) ? (day) => handLine(pushTarget, day) : undefined}', 'textLine={undefined}'],
    ['the sentence of a fixed hour', FORM, 'cadence_payload: payload });', "cadence_payload: { ...payload, at: '09:00' } });"],
    ['the start of the day sent for a text', LIST, '(isText(target) ? nineOn(fireAt) : fireAt)', 'fireAt'],
    ['a nameless client reads "there" everywhere', WORDS, '[withoutName(kept)]', "[kept.split(KEPT).join('there')]"],
  ];
  it('each once', () => {
    const run = () => {
      const out = at0(`.lo1273-${process.pid}.json`);
      try { execFileSync('npx', ['jest', '--ci', '--json', `--outputFile=${out}`, ...SPECS], { cwd: at0('.'), stdio: 'ignore', env: { ...process.env, JEST_WORKER_ID: undefined as never } }); } catch { /* red is asked for */ }
      const got = JSON.parse(fs.readFileSync(out, 'utf8')) as { numPassedTests: number; testResults: { message: string; assertionResults: { status: string; title: string }[] }[] };
      fs.unlinkSync(out);
      return { green: got.numPassedTests, red: got.testResults.flatMap((r) => r.assertionResults.filter((a) => a.status === 'failed').map((a) => a.title)) };
    };
    const base = run();
    LOG('undone BASE', `${base.red.length} red, ${base.green} green`);
    const none: string[] = [];
    for (const [name, file, from, to] of BREAKS) {
      const was = fs.readFileSync(at0(file), 'utf8');
      if (was.split(from).length !== 2) { none.push(`${name}: NOT APPLIED`); LOG(`undone ${name}`, `NOT APPLIED, ${was.split(from).length - 1} places`); continue; }
      fs.writeFileSync(at0(file), was.replace(from, () => to));
      try { const { red, green } = run(); LOG(`undone ${name}`, `${red.length} red, ${green} green: ${red.slice(0, 3).map((t) => `"${t.replace(/\s+/g, ' ')}"`).join(' ')}`); if (!red.length) none.push(name); } finally { fs.writeFileSync(at0(file), was); }
    }
    expect(base.red).toEqual([]);
    expect(none).toEqual([]);
  }, 1_200_000);
});
