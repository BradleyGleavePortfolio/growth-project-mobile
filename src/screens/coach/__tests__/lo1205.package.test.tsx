/** LO lens, growth-project-mobile#1205: attacks on the package page, through React Native's own Modal. The stand-in is packageSendSure's. */
import { readFileSync } from 'fs';
import { join } from 'path';
import React from 'react';
import { Alert, AppState, Platform } from 'react-native';
import { act, fireEvent, render, type RenderResult } from '@testing-library/react-native';
import { QueryClient, QueryClientProvider, QueryObserver } from '@tanstack/react-query';
import { SafeAreaProvider } from 'react-native-safe-area-context';

type Host = { props: { visible: boolean; onDismiss: () => void } };
/**
 * The phone, as react-native 0.85.3 writes it (held against its source in the last case). An iPhone has one sheet at a
 * time: one that is asked for while another is there, or still slides away, is refused, and nobody asks again. The sheet
 * that goes says so when it is gone, after `slide` ms. Android has a window for each and never says anything.
 */
const mockPhone = { up: null as Host | null, word: null as (() => void) | null, slide: 300 as number | null, mute: false };
jest.mock('react-native/Libraries/Modal/Modal', () => jest.requireActual('react-native/Libraries/Modal/Modal'));
jest.mock('react-native/Libraries/Modal/RCTModalHostViewNativeComponent', () => {
  const R = jest.requireActual('react');
  const ios = () => jest.requireActual('react-native').Platform.OS === 'ios';
  class HostView extends R.Component {
    presented = false;
    componentDidMount() { this.look(this.props.visible); }
    componentDidUpdate() { this.look(this.props.visible); }
    componentWillUnmount() { this.look(false); }
    look(wanted: boolean) {
      if (wanted === this.presented) return;
      this.presented = wanted;
      if (wanted) {
        if (!ios() || !mockPhone.up) mockPhone.up = this as unknown as Host;
      } else if (mockPhone.up === (this as unknown as Host)) {
        const gone = () => { if (mockPhone.up === (this as unknown as Host)) mockPhone.up = null; };
        if (!ios()) { gone(); return; }
        mockPhone.word = () => { gone(); if (!mockPhone.mute) this.props.onDismiss(); };
        const word = mockPhone.word;
        if (mockPhone.slide !== null) setTimeout(word, mockPhone.slide);
      }
    }
    render() { return R.createElement('RCTModalHostView', this.props, this.props.children); }
  }
  return { __esModule: true, default: HostView };
});

jest.mock('@expo/vector-icons', () => ({ Ionicons: () => null }));
jest.mock('../../../components/StatusBarBand', () => ({ ForestStatusBar: () => null, useStatusBarBand: () => undefined }));
jest.mock('../../../utils/haptics', () => ({ lightTap: jest.fn(), mediumTap: jest.fn(), successTap: jest.fn(), warningTap: jest.fn() }));
const mockSay = jest.fn();
jest.mock('../../../services/api', () => {
  const verb = (method: string) => (url: string, body: unknown, config: unknown) => mockSay(method, url, body, config);
  return { __esModule: true, coachApi: {}, default: { get: verb('get'), post: verb('post'), patch: verb('patch'), delete: verb('delete') } };
});
/** Android's calendar window: a second `open` while it is up moves the marked day and nothing else (RNDatePickerDialogFragment). */
let mockWindow: { marked: number; ok: () => void } | null = null;
jest.mock('@react-native-community/datetimepicker/src/picker', () => ({ __esModule: true, default: { date: {
  open: ({ value }: { value: number }) => new Promise((done) => {
    if (mockWindow) { mockWindow.marked = value; return; }
    mockWindow = { marked: value, ok: () => { const timestamp = mockWindow!.marked; mockWindow = null; done({ action: 'dateSetAction', timestamp, utcOffset: 0 }); } };
  }),
  dismiss: async () => { mockWindow = null; return true; },
} } }));
jest.mock('@react-native-community/datetimepicker/src/DateTimePickerAndroid', () => jest.requireActual('@react-native-community/datetimepicker/src/DateTimePickerAndroid.android'));
let mockPick: ((day: Date) => void) | null = null;
jest.mock('@react-native-community/datetimepicker', () => ({ __esModule: true, default: (props: { onChange: (e: object, day: Date) => void }) => {
  mockPick = (day) => props.onChange({ type: 'set' }, day);
  return jest.requireActual('react-native').Platform.OS === 'android'
    ? jest.requireActual('react').createElement(jest.requireActual('@react-native-community/datetimepicker/src/datetimepicker.android').default, props) : null;
} }));

import CoachPackageContentsScreen from '../payments/CoachPackageContentsScreen';
import { programKeys, refreshSavedWorkouts } from '../../../hooks/usePrograms';

const AT = '/v1/coach/packages/pkg1/contents';
type Row = Record<string, unknown>;
const piece = (over: Row = {}): Row => ({ id: 'r1', package_id: 'pkg1', asset_type: 'auto_message', asset_id: 'message', display_order: 0, cadence_kind: 'immediate', cadence_payload: {}, display_title: 'House rules', display_caption: 'Read me', updated_at: 'b', ...over });
const NOON = new Date(2026, 11, 30, 12);
const JAN4 = new Date(2027, 0, 4);
const never = () => new Promise<never>(() => undefined);
const refused = async () => { throw Object.assign(new Error('refused'), { response: { status: 503, data: {} } }); };
let rows: Row[];
/** What the server says to `method url` in place of the usual answer. */
let answers: Record<string, () => Promise<unknown>>;
const PREVIEW = `get ${AT}/r1/push/preview`;
const PUSH = `post ${AT}/r1/push`;
const usual = (method: string, url: string) => {
  if (url === AT && method === 'get') return { contents: rows };
  if (/preview$/.test(url)) return { count: /r2/.test(url) ? 3 : 12 };
  if (/push$/.test(url)) return { scheduled: 12 };
  return /daily-meal-plans/.test(url) ? [] : { items: [], media: [], next_cursor: null };
};
const after = (ms: number, data: unknown) => () => new Promise((r) => { setTimeout(() => r({ data }), ms); });
/** An answer that comes when the test says so. */
const held = (key: string) => { let say: (data: unknown) => void = () => undefined; answers[key] = () => new Promise((r) => { say = (data) => r({ data }); }); return (data: unknown) => say(data); };
const pushes = () => mockSay.mock.calls.filter(([method, url]) => method === 'post' && /push$/.test(url));
const keys = () => pushes().map(([, , , config]) => (config as { headers: Row }).headers['Idempotency-Key']);
const bodies = () => pushes().map(([, , body]) => body as Row);
const as = (os: string) => Object.defineProperty(Platform, 'OS', { configurable: true, get: () => os });

let alert: jest.SpyInstance;
let back: ((state: string) => void)[];
const realOS = Platform.OS;
beforeEach(() => {
  jest.useFakeTimers({ now: NOON, doNotFake: ['setImmediate', 'nextTick', 'queueMicrotask'] });
  Object.assign(mockPhone, { up: null, word: null, slide: 300, mute: false });
  rows = [piece(), piece({ id: 'r2', display_title: 'Second piece' })]; answers = {}; mockWindow = null; back = [];
  mockSay.mockReset().mockImplementation(async (method: string, url: string) => answers[`${method} ${url}`]?.() ?? { data: usual(method, url) });
  alert = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
  jest.spyOn(AppState, 'addEventListener').mockImplementation(((_e: string, say: (s: string) => void) => { back.push(say); return { remove: () => { back = back.filter((b) => b !== say); } }; }) as never);
  as('ios');
});
afterEach(() => { jest.useRealTimers(); jest.restoreAllMocks(); as(realOS); });

const navigation = { goBack: jest.fn(), navigate: jest.fn(), addListener: () => () => undefined };
const open = async () => {
  const view = await render(
    <SafeAreaProvider initialMetrics={{ frame: { x: 0, y: 0, width: 390, height: 844 }, insets: { top: 47, bottom: 34, left: 0, right: 0 } }}>
      <QueryClientProvider client={new QueryClient()}>
        <CoachPackageContentsScreen navigation={navigation as never} route={{ params: { packageId: 'pkg1', title: 'Strength' } } as never} />
      </QueryClientProvider>
    </SafeAreaProvider>,
  );
  await act(async () => undefined);
  return view;
};
const later = (ms: number) => act(async () => { jest.advanceTimersByTime(ms); });
const tap = (view: RenderResult, id: string) => fireEvent.press(view.getByTestId(id));
const say = (what: () => void) => act(async () => { what(); });
const away = async () => { for (const s of ['background', 'active']) await say(() => back.forEach((b) => b(s))); };
/** A screen reader's press: no finger, no beginning. It does not wait for what it starts, as `tap` does. */
const spoken = (view: RenderResult, id: string) => say(() => (view.getByTestId(id).props.onClick as (e: unknown) => void)({ stopPropagation: () => undefined }));
/** The question for a piece, answered with "Send to existing clients". */
const ask = async (view: RenderResult, id = 'r1') => { await tap(view, `content-row-push-${id}`); await later(500); await spoken(view, 'push-prompt-existing'); };
/** On to the last sheet by way of a slow line, where it always came; it has been there for `ms`. */
const last = async (ms = 1100, id = 'r1', page?: RenderResult) => {
  answers[PREVIEW.replace('r1', id)] = after(400, usual('get', PREVIEW.replace('r1', id)));
  const view = page ?? await open();
  await ask(view, id); await later(400); await later(ms);
  expect(seen(view)).toBe('the last sheet');
  return view;
};

type Part = { type: string; props: Row; children: (Part | string)[] | null };
const parts = (tree: (Part | string)[]): Part[] => tree.flatMap((p) => (typeof p === 'string' ? [] : [p, ...parts(p.children ?? [])]));
const words = (p: Part | string): string => (typeof p === 'string' ? p : (p.children ?? []).map(words).join(' '));
const NAMES: Record<string, string> = { 'push-prompt-panel': 'the question', 'push-confirm-modal': 'the last sheet', 'content-attach-form': 'the form' };
const windows = (view: RenderResult) => parts([view.toJSON()].flat() as unknown as Part[]).filter((p) => p.type === 'RCTModalHostView');
const windowOf = (view: RenderResult, id: string) => windows(view).find((w) => parts([w]).some((p) => p.props.testID === id));
/** What stands before the coach's eyes. */
function seen(view: RenderResult): string {
  const up = mockPhone.up as unknown as { props: { identifier: number } } | null;
  if (!up) return view.queryByTestId('push-preview-loading') ? 'the wait' : 'the page';
  const drawn = windows(view).find((w) => w.props.identifier === up.props.identifier);
  const id = drawn && parts([drawn]).map((p) => String(p.props.testID)).find((t) => NAMES[t]);
  return id ? NAMES[id] : 'nothing';
}
const isOpen = (view: RenderResult, id: string) => windowOf(view, id)?.props.visible === true;
const leaves = (view: RenderResult) => say(() => (windowOf(view, 'push-confirm-modal')!.props.onRequestClose as () => void)());

const event = { nativeEvent: { touches: [], changedTouches: [], pageX: 10, pageY: 10, locationX: 1, locationY: 1, timestamp: 0 }, persist: () => undefined, currentTarget: { measure: () => undefined }, dispatchConfig: {} };
/** A finger on Confirm: down now, up `ms` later. */
const hold = async (view: RenderResult, ms: number) => {
  const button = () => view.getByTestId('push-confirm-submit').props as Record<string, (e: unknown) => void>;
  await say(() => button().onResponderGrant(event)); await later(ms); await say(() => button().onResponderRelease(event)); await later(300);
};

type Button = { text: string; onPress?: () => unknown };
describe('LO lens, #1205: a tap that is meant is not lost', () => {
  it.each([['ios', 301], ['android', 0], ['web', 0]])('%s: open, close, the next piece %i ms after the close, five times', async (os, ms) => {
    as(os); const view = await open();
    for (const id of ['r1', 'r2', 'r1', 'r2', 'r1']) {
      await tap(view, `content-row-push-${id}`); await later(310); expect(seen(view)).toBe('the question');
      expect(words(windowOf(view, 'push-prompt-panel')!)).toContain(id === 'r1' ? 'House rules' : 'Second piece');
      await tap(view, 'push-prompt-dismiss'); await later(ms);
    }
  });
  it('ios: a question that was refused comes with the next tap after half a second; a tap before that is dropped', async () => {
    const view = await open();
    mockPhone.up = { props: { visible: true, onDismiss: () => undefined } };
    await tap(view, 'content-row-push-r1'); await later(100); mockPhone.up = null;
    await tap(view, 'content-row-push-r1'); await later(300); expect(mockPhone.up).toBeNull();
    await later(200); await tap(view, 'content-row-push-r1'); await later(400); expect(seen(view)).toBe('the question');
  });
});
describe('LO lens, #1205: C3 by the third way', () => {
  const LEGS = piece({ id: 'w1', asset_type: 'workout_plan', asset_id: 'wp1', display_title: 'Leg day', display_order: 2 });
  it('C3, red: a piece taken out on a slow line, its answer under the form opened since: the time picked there, still right, is not called wrong while the list is read', async () => {
    rows = [piece(), LEGS];
    const answer = held(`delete ${AT}/r1`);
    const view = await open();
    await tap(view, 'content-row-remove-r1');
    const buttons = alert.mock.calls[0][2] as Button[];
    await say(() => { void buttons.find((x) => x.text === 'Remove')!.onPress!(); });
    await tap(view, 'content-add-button'); await later(400);
    await fireEvent.press(view.getByLabelText('Message')); await fireEvent.changeText(view.getByTestId('content-attach-message'), 'Second');
    await tap(view, 'content-attach-cadence-disclosure'); await fireEvent.press(view.getByLabelText('On completion'));
    expect(view.getByText('Goes out when the client finishes Leg day.')).toBeTruthy();
    const list = held(`get ${AT}`);
    await say(() => answer({}));
    expect(view.queryByText('Nothing sends this yet. Pick another time.')).toBeNull();
    await say(() => list({ contents: [LEGS] }));
  });
});
