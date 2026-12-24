/**
 * PACKAGE-SEND-SURE-M: "Send to existing clients" always opens its last sheet, and nothing on the way sends or closes by
 * accident. Driven through React Native's OWN Modal; only the phone behind it is a stand-in (`mockPhone`).
 * Taken over from the review seats of growth-project-mobile#1183: LO C1; LS C1 to C6, N2 and follow-up 1. The last four
 * parts come from the seats of #1198: LS C1 to C3 and N3, LO N1 and N4 (DECISION 8023948493); the removal: LO C3 of #1205.
 */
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

describe('a. an iPhone: the last sheet comes when the answer is there and the question is gone', () => {
  it.each([0, 100, 299, 300, 400, 3000])('the server answers after %i ms: the wait, then the last sheet', async (ms) => {
    answers[PREVIEW] = after(ms, { count: 12 });
    const view = await open();
    await ask(view);
    await later(Math.max(ms, 300) - 1);
    expect(isOpen(view, 'push-confirm-modal')).toBe(false);
    expect(view.getByTestId('push-preview-loading')).toBeTruthy();
    await later(2);
    expect(seen(view)).toBe('the last sheet');
    expect(view.queryByTestId('push-preview-loading')).toBeNull();
    expect(view.getByText(/House rules” to 12 active clients on Wednesday, December 30\./)).toBeTruthy();
    await later(1000);
    await tap(view, 'push-confirm-submit');
    expect([pushes().length, new Set(keys()).size]).toEqual([1, 1]);
  });

  it.each(['the answer first', 'the word first'])('the app away and back at each step, both in one moment on the way back, %s: the last sheet', async (order) => {
    mockPhone.slide = null;
    const answer = held(PREVIEW);
    const view = await open();
    await ask(view);
    await away();
    await say(() => { const both = [() => answer({ count: 12 }), () => mockPhone.word!()]; (order === 'the word first' ? both.reverse() : both).forEach((f) => f()); });
    await away();
    expect(seen(view)).toBe('the last sheet');
  });

  it('the word never comes: the wait stays, the first touch on it opens the last sheet, and nothing is sent by that', async () => {
    mockPhone.mute = true;
    const view = await open();
    await ask(view);
    await later(60_000);
    expect(seen(view)).toBe('the wait');
    await fireEvent(view.getByTestId('push-preview-loading'), 'touchEnd');
    expect(seen(view)).toBe('the last sheet');
    expect(pushes()).toHaveLength(0);
  });

  it('the second of two fast taps on "Send to existing clients" falls on the wait: it opens nothing too early', async () => {
    const view = await open();
    await ask(view);
    await later(150);
    await fireEvent(view.getByTestId('push-preview-loading'), 'touchEnd');
    expect(isOpen(view, 'push-confirm-modal')).toBe(false);
    await later(200);
    expect(seen(view)).toBe('the last sheet');
  });

  it.each([0, 100, 400])('refused after %i ms: the message comes at once, the page is free, and the next try opens the last sheet', async (ms) => {
    answers[PREVIEW] = () => after(ms, null)().then(refused);
    const view = await open();
    await ask(view);
    await later(ms);
    expect(alert.mock.calls.map(([title]) => title)).toEqual(['Could not check clients']);
    expect(view.queryByTestId('push-preview-loading')).toBeNull();
    await later(1000);
    expect(seen(view)).toBe('the page');
    await last(0, 'r1', view);
  });

  it('a late word and a late answer of the first piece open nothing for the second, and leave its key alone', async () => {
    mockPhone.slide = null;
    const answer = held(PREVIEW);
    answers[PUSH.replace('r1', 'r2')] = refused;
    const view = await open();
    await ask(view);
    const lateWord = mockPhone.word!;
    mockPhone.up = null; // gone, and its word is on the way
    await ask(view, 'r2'); // a screen reader reaches the row behind the wait
    await say(lateWord);
    await say(() => answer({ count: 12 }));
    expect(isOpen(view, 'push-confirm-modal')).toBe(false);
    await say(() => mockPhone.word!());
    expect(seen(view)).toBe('the last sheet');
    expect(view.getByText(/Second piece” to 3 active clients/)).toBeTruthy();
    await later(1000);
    await tap(view, 'push-confirm-submit');
    await say(lateWord);
    await tap(view, 'push-confirm-submit');
    expect(pushes().map(([, url]) => url)).toEqual([`${AT}/r2/push`, `${AT}/r2/push`]);
    expect(new Set(keys()).size).toBe(1);
  });

  it('Back during the wait: a late word and a late answer open nothing', async () => {
    mockPhone.slide = null;
    const answer = held(PREVIEW);
    const view = await open();
    await ask(view);
    await view.unmount();
    mockPhone.up = null;
    await say(() => { mockPhone.word!(); answer({ count: 12 }); });
    await later(2000);
    expect([mockPhone.up, pushes().length, alert.mock.calls.length]).toEqual([null, 0, 0]);
  });

  it('a question asked for while the one before it still slides away comes with the next tap', async () => {
    const view = await open();
    await tap(view, 'content-row-push-r1');
    await later(500);
    await tap(view, 'push-prompt-future');
    await later(100);
    await tap(view, 'content-row-push-r2');
    await later(1000);
    await tap(view, 'content-row-push-r2');
    expect(seen(view)).toBe('the question');
  });
});

describe('a. Android and a browser: the answer is enough', () => {
  it.each([['android', 0], ['android', 400], ['web', 0], ['web', 400]])('%s, the server answers after %i ms', async (os, ms) => {
    as(os);
    answers[PREVIEW] = after(ms, { count: 12 });
    const view = await open();
    await ask(view);
    expect(seen(view)).toBe('the wait');
    await later(ms);
    expect(seen(view)).toBe('the last sheet');
  });
});

describe('b. a press that began in the first second', () => {
  it.each([[300, 300], [300, 900], [900, 200], [150, 2350]])('down at %i ms and held for %i ms sends nothing; the next one sends once', async (down, ms) => {
    const view = await last(down);
    await hold(view, ms);
    expect(pushes()).toHaveLength(0);
    await later(1000);
    await hold(view, 100);
    expect(pushes()).toHaveLength(1);
  });
  it('one that began after it sends once, however long it is held', async () => {
    const view = await last(1100);
    await hold(view, 2500);
    expect(pushes()).toHaveLength(1);
  });
  it('a screen reader\'s press sends nothing in the first second and once after it', async () => {
    answers[PUSH] = never;
    const view = await last(300);
    await spoken(view, 'push-confirm-submit');
    await hold(view, 900); // a finger that came too early leaves nothing behind
    expect(pushes()).toHaveLength(0);
    await spoken(view, 'push-confirm-submit');
    expect(pushes()).toHaveLength(1);
  });
});

describe('c, d. the calendar window of Android', () => {
  beforeEach(() => as('android'));
  const form = async (view: RenderResult) => {
    await tap(view, 'content-add-button');
    await fireEvent.press(view.getByLabelText('Message'));
    await tap(view, 'content-attach-cadence-disclosure');
    await fireEvent.press(view.getByLabelText('On a date'));
    await tap(view, 'content-attach-day');
    mockWindow!.marked = JAN4.getTime();
  };
  it('the form: the day marked in it is still marked after another app, and is the one that OK takes', async () => {
    const view = await open();
    await form(view);
    await away();
    await say(() => mockWindow!.ok());
    expect(view.getByText('Monday, January 4, 2027')).toBeTruthy();
  });
  it('the form: the same when the list of the page arrives behind it', async () => {
    const answer = held(`get ${AT}`);
    const view = await open();
    await form(view);
    await say(() => answer({ contents: rows }));
    expect(new Date(mockWindow!.marked).toDateString()).toBe(JAN4.toDateString());
  });
  it('the form: at midnight it marks the new today', async () => {
    jest.setSystemTime(new Date(2026, 11, 30, 23, 59, 30));
    const view = await open();
    await form(view);
    await later(40_000);
    expect(new Date(mockWindow!.marked).toDateString()).toBe('Thu Dec 31 2026');
  });
  it('the last sheet: the second of two fast taps on OK meets the button that sends, and sends nothing; a second later it sends', async () => {
    const view = await last(4000);
    await tap(view, 'push-confirm-date');
    await later(4000);
    mockWindow!.marked = JAN4.getTime();
    await say(() => mockWindow!.ok());
    await later(200);
    await tap(view, 'push-confirm-submit');
    expect(pushes()).toHaveLength(0);
    await later(1000);
    await tap(view, 'push-confirm-submit');
    expect(bodies().map((b) => b.fire_at)).toEqual([JAN4.toISOString()]);
  });
});

describe('e, h. while a send is on its way', () => {
  it.each(['ios', 'android'])('%s: Back, a pull and Cancel do nothing; after a failed send they close the sheet', async (os) => {
    as(os);
    answers[PUSH] = () => after(5000, null)().then(refused);
    const view = await last();
    await tap(view, 'push-confirm-submit');
    await leaves(view);
    await spoken(view, 'push-confirm-cancel');
    expect(seen(view)).toBe('the last sheet');
    expect(isOpen(view, 'push-confirm-modal')).toBe(true);
    await later(5000);
    expect(alert.mock.calls.at(-1)![0]).toBe('Could not send');
    await leaves(view);
    await later(300);
    expect(seen(view)).toBe('the page');
  });
  it('a failed send tried again keeps its key and its day', async () => {
    answers[PUSH] = refused;
    const view = await last();
    await say(() => mockPick!(JAN4));
    await tap(view, 'push-confirm-submit');
    await away();
    await tap(view, 'push-confirm-submit');
    expect(bodies().map((b) => b.fire_at)).toEqual([JAN4.toISOString(), JAN4.toISOString()]);
    expect(new Set(keys()).size).toBe(1);
  });
  it('a notice switch turned off is sent as off, and nothing else of the request changes', async () => {
    const view = await last();
    await fireEvent(view.getByTestId('push-confirm-notify'), 'valueChange', false);
    await tap(view, 'push-confirm-submit');
    expect(bodies()).toEqual([{ audience: 'active', fire_at: new Date(Date.now()).toISOString(), mode: 'push_existing', notify: false }]);
  });
});

describe('f. the answer of a form that was closed', () => {
  it.each([['an add', 'content-add-button', `post ${AT}`], ['a change', 'content-row-edit-r1', `patch ${AT}/r1`]])('%s: a form opened since stays, with what was typed', async (_what, button, key) => {
    const answer = held(key);
    const view = await open();
    const type = async (text: string) => { if (!view.queryByTestId('content-attach-message')) await fireEvent.press(view.getByLabelText('Message')); await fireEvent.changeText(view.getByTestId('content-attach-message'), text); };
    await tap(view, button);
    await type('First');
    await spoken(view, 'content-attach-submit');
    await fireEvent.press(view.getByLabelText('Cancel'));
    await later(300);
    await tap(view, 'content-add-button');
    await type('Second, half typed');
    rows = [...rows, piece({ id: 'r3', display_title: 'First' })];
    await say(() => answer({}));
    expect(seen(view)).toBe('the form');
    expect(view.getByTestId('content-attach-message').props.value).toBe('Second, half typed');
    expect(view.getByTestId('content-row-r3')).toBeTruthy();
  });
  it('its own form closes', async () => {
    const view = await open();
    await tap(view, 'content-row-edit-r1');
    await tap(view, 'content-attach-submit');
    await later(300);
    expect(seen(view)).toBe('the page');
  });
});

describe('g. the last sheet leaves as it was', () => {
  const sheet = (view: RenderResult) => words(windowOf(view, 'push-confirm-modal')!);
  const AS_IT_WAS = /This delivers “House rules” to 12 active clients on Monday, January 4\./;
  it.each(['push-confirm-cancel', 'push-confirm-submit'])('%s: name, count, day and switch stay until it is gone, and it takes no tap any more', async (button) => {
    const view = await last();
    await say(() => mockPick!(JAN4));
    await fireEvent(view.getByTestId('push-confirm-notify'), 'valueChange', false);
    const answer = held(PUSH);
    if (button === 'push-confirm-submit') await tap(view, button); // it is being sent: the sign stands in the button
    const [was, sent] = [sheet(view), pushes().length];
    if (sent) await say(() => answer({ scheduled: 12 })); else await tap(view, button);
    await later(150);
    expect(isOpen(view, 'push-confirm-modal')).toBe(false);
    expect(sheet(view)).toMatch(AS_IT_WAS);
    expect(sheet(view)).toBe(was);
    expect(view.getByTestId('push-confirm-notify').props.value).toBe(false);
    await spoken(view, 'push-confirm-submit');
    expect(pushes()).toHaveLength(sent);
    await later(200);
    expect(view.queryByTestId('push-confirm-modal')).toBeNull();
  });
  it('the next piece has its own name and count, today and the switch on, from its first moment, and is sent so', async () => {
    const view = await last();
    await say(() => mockPick!(JAN4));
    await fireEvent(view.getByTestId('push-confirm-notify'), 'valueChange', false);
    await tap(view, 'push-confirm-submit');
    await later(500);
    await last(0, 'r2', view);
    expect(sheet(view)).toMatch(/This delivers “Second piece” to 3 active clients on Wednesday, December 30\./);
    expect(view.getByTestId('push-confirm-notify').props.value).toBe(true);
    await later(1000);
    await tap(view, 'push-confirm-submit');
    expect(pushes().at(-1)![1]).toBe(`${AT}/r2/push`);
    expect(bodies().at(-1)).toMatchObject({ fire_at: new Date(Date.now()).toISOString(), notify: true });
  });
});

// ── From the seats of #1198 ─────────────────────────────────────────────────
const previews = () => mockSay.mock.calls.filter(([, url]) => /preview$/.test(url)).length;
const titles = () => alert.mock.calls.map(([title]) => title);

describe('two fast taps on the paper plane: the question that comes up stays', () => {
  it.each([['ios', 'r1'], ['android', 'r1'], ['web', 'r1'], ['ios', 'r2']])('%s, the second one on the plane of %s', async (os, id) => {
    as(os);
    const view = await open();
    await spoken(view, 'content-row-push-r1');
    await later(60);
    await spoken(view, `content-row-push-${id}`);
    await later(1000);
    expect(seen(view)).toBe('the question');
    expect(words(windowOf(view, 'push-prompt-panel')!)).toContain('House rules');
  });
});

describe('an iPhone draws the question until it is gone: a second tap that still meets it does nothing', () => {
  it.each([['push-prompt-future', 100], ['push-prompt-future', 250], ['push-prompt-dismiss', 150]])('%s, then "Send to existing clients" %i ms later: nobody is asked, no sheet opens', async (first, ms) => {
    const view = await open();
    await tap(view, 'content-row-push-r1');
    await later(500);
    await tap(view, first);
    await later(ms);
    await spoken(view, 'push-prompt-existing');
    await later(3000);
    expect([previews(), seen(view)]).toEqual([0, 'the page']);
  });
  it('offline: two fast taps on "Send to existing clients" ask once and say it once', async () => {
    answers[PREVIEW] = refused;
    const view = await open();
    await ask(view);
    await later(150);
    await spoken(view, 'push-prompt-existing');
    await later(2000);
    expect([previews(), titles()]).toEqual([1, ['Could not check clients']]);
  });
  it.each([0, 400])('the second of two fast taps meets the dark part above the question, answer after %i ms: the last sheet still comes', async (ms) => {
    answers[PREVIEW] = after(ms, { count: 12 });
    const view = await open();
    await ask(view);
    await later(200);
    await say(() => (view.getByTestId('push-prompt-scrim', { includeHiddenElements: true }).props.onClick as (e: unknown) => void)({ stopPropagation: () => undefined }));
    await later(2000);
    expect(seen(view)).toBe('the last sheet');
  });
});

describe('the answer of an add, a change or a removal that comes under the next form', () => {
  const LEGS = piece({ id: 'w1', asset_type: 'workout_plan', asset_id: 'wp1', display_title: 'Leg day', display_order: 2 });
  const write = async (view: RenderResult, text: string) => { if (!view.queryByTestId('content-attach-message')) await fireEvent.press(view.getByLabelText('Message')); await fireEvent.changeText(view.getByTestId('content-attach-message'), text); };
  const sendAndLeave = async (view: RenderResult, button: string) => {
    await tap(view, button); await write(view, 'First');
    await spoken(view, 'content-attach-submit'); await fireEvent.press(view.getByLabelText('Cancel')); await later(400);
  };
  it.each([['an add', 'content-add-button', `post ${AT}`], ['a change', 'content-row-edit-r1', `patch ${AT}/r1`]])('%s: a time that was picked and is still right is not called wrong while the list is read', async (_what, button, key) => {
    rows = [piece(), LEGS];
    const answer = held(key);
    const view = await open();
    await sendAndLeave(view, button);
    await tap(view, 'content-add-button');
    await write(view, 'Second');
    await tap(view, 'content-attach-cadence-disclosure');
    await fireEvent.press(view.getByLabelText('On completion'));
    expect(view.getByText('Goes out when the client finishes Leg day.')).toBeTruthy();
    const list = held(`get ${AT}`);
    await say(() => answer({}));
    expect(view.queryByText('Nothing sends this yet. Pick another time.')).toBeNull();
    await say(() => list({ contents: [piece(), LEGS, { ...LEGS, id: 'w2', display_title: 'Arm day' }] }));
    expect(view.getByText('Goes out when the client finishes Arm day.')).toBeTruthy();
    expect(view.getByTestId('content-attach-message').props.value).toBe('Second');
  });
  it('a removal, under a form opened since: the same, and the form stays as it is', async () => {
    rows = [piece(), LEGS];
    const answer = held(`delete ${AT}/r1`);
    const view = await open();
    await tap(view, 'content-row-remove-r1');
    await say(() => { void (alert.mock.calls[0][2] as { text: string; onPress?: () => unknown }[]).find((b) => b.text === 'Remove')!.onPress!(); });
    await tap(view, 'content-add-button'); await later(400);
    await write(view, 'Second');
    await tap(view, 'content-attach-cadence-disclosure');
    await fireEvent.press(view.getByLabelText('On completion'));
    expect(view.getByText('Goes out when the client finishes Leg day.')).toBeTruthy();
    const list = held(`get ${AT}`);
    await say(() => answer({}));
    expect(view.queryByText('Nothing sends this yet. Pick another time.')).toBeNull();
    await say(() => list({ contents: [LEGS] }));
    expect([!!view.queryByText('Goes out when the client finishes Leg day.'), !!view.queryByTestId('content-row-r1')]).toEqual([true, false]);
    expect([seen(view), view.getByTestId('content-attach-message').props.value]).toEqual(['the form', 'Second']);
  });
  it('a removal with no form open: the list is read as before, and a list that cannot be read says so', async () => {
    const view = await open();
    await tap(view, 'content-row-remove-r1');
    answers[`get ${AT}`] = refused;
    await say(() => { void (alert.mock.calls[0][2] as { text: string; onPress?: () => unknown }[]).find((b) => b.text === 'Remove')!.onPress!(); });
    expect([!!view.queryByTestId('content-error'), !!view.queryByTestId('content-list')]).toEqual([true, false]);
  });
  it('the first piece of a package: "No content yet" is not said while the list is read with it', async () => {
    rows = [];
    const answer = held(`post ${AT}`);
    const view = await open();
    await sendAndLeave(view, 'content-add-button');
    await tap(view, 'content-add-button');
    const list = held(`get ${AT}`);
    await say(() => answer({}));
    expect(view.queryByTestId('content-empty')).toBeNull();
    await say(() => list({ contents: [piece()] }));
    expect(view.getByTestId('content-row-r1')).toBeTruthy();
  });
  it('a list that cannot be read then says so, and is not shown without the piece just added', async () => {
    const answer = held(`post ${AT}`);
    const view = await open();
    await sendAndLeave(view, 'content-add-button');
    await tap(view, 'content-add-button');
    answers[`get ${AT}`] = refused;
    await say(() => answer({}));
    expect([!!view.queryByTestId('content-error'), !!view.queryByTestId('content-list')]).toEqual([true, false]);
  });
  it('an add does not close "Edit content" opened since', async () => {
    const answer = held(`post ${AT}`);
    const view = await open();
    await sendAndLeave(view, 'content-add-button');
    await tap(view, 'content-row-edit-r2');
    await write(view, 'Second, half typed');
    await say(() => answer({}));
    expect([seen(view), view.getByTestId('content-attach-message').props.value]).toEqual(['the form', 'Second, half typed']);
  });
});

describe('right before, and held by no case until now', () => {
  it('a touch on the wait in its first second does not count, however long the page has stood', async () => {
    const view = await open();
    await later(60_000);
    await ask(view);
    await later(150);
    await fireEvent(view.getByTestId('push-preview-loading'), 'touchEnd');
    expect(isOpen(view, 'push-confirm-modal')).toBe(false);
    await later(200);
    expect(seen(view)).toBe('the last sheet');
  });
  it('the word of the second question, closed without an answer, opens nothing for the first piece', async () => {
    mockPhone.slide = null;
    const view = await open();
    await ask(view); // answered at once; its own word is lost
    mockPhone.up = null;
    await tap(view, 'content-row-push-r2');
    await later(500);
    await tap(view, 'push-prompt-dismiss');
    await say(() => mockPhone.word!());
    await later(500);
    expect([isOpen(view, 'push-confirm-modal'), seen(view)]).toEqual([false, 'the page']);
  });
  it('"Saved workouts": a workout saved while the list is read for the first time is in it', async () => {
    const client = new QueryClient();
    const queryKey = programKeys.saved('');
    let older: () => void = () => undefined;
    let reads = 0;
    const list = new QueryObserver<string[]>(client, { queryKey, queryFn: () => { reads += 1; return reads === 1 ? new Promise<string[]>((r) => { older = () => r([]); }) : Promise.resolve(['Pull day']); } });
    const stop = list.subscribe(() => undefined);
    await later(10);
    refreshSavedWorkouts(client);
    await later(10);
    older();
    await later(10);
    expect(client.getQueryData(queryKey)).toEqual(['Pull day']);
    stop();
  });
});

it('the stand-in phone is react-native as it is installed: look again when this turns red', () => {
  const source = (file: string) => readFileSync(join(process.cwd(), 'node_modules/react-native', file), 'utf8').replace(/\s+/g, ' ');
  const iphone = source('React/Fabric/Mounting/ComponentViews/Modal/RCTModalHostViewComponentView.mm');
  expect(iphone).toContain('_isPresented = YES; [self presentViewController:self.viewController'); // asked once, never again
  expect(iphone).toMatch(/dismissViewController:self\.viewController animated:_shouldAnimatePresentation completion:\^\{.{0,200}eventEmitter->onDismiss/);
  expect(iphone).toMatch(/_modalInPresentation = YES; \} return self;/); // a pull closes nothing by itself:
  expect(iphone).toMatch(/presentationControllerDidAttemptToDismiss:.{0,160}eventEmitter->onRequestClose/); // it asks
  expect(source('React/CoreModules/RCTAlertController.mm')).toContain('[self.alertWindow.rootViewController presentViewController:self'); // a message has a window of its own
  expect(source('ReactAndroid/src/main/java/com/facebook/react/views/modal/ReactModalHostManager.kt')).toContain('"onDismiss")) // iOS only');
});

describe.only('LS 7. "Nothing sends this yet" after a removal', () => {
  const LEGS = piece({ id: 'w1', asset_type: 'workout_plan', asset_id: 'wp1', display_title: 'Leg day', display_order: 2 });
  const removeIt = () => (alert.mock.calls[0][2] as { text: string; onPress?: () => unknown }[]).find((b) => b.text === 'Remove')!.onPress!();
  const pickCompletion = async (view: RenderResult) => {
    if (!view.queryByTestId('content-attach-message')) await fireEvent.press(view.getByLabelText('Message'));
    await fireEvent.changeText(view.getByTestId('content-attach-message'), 'Second');
    await tap(view, 'content-attach-cadence-disclosure'); await fireEvent.press(view.getByLabelText('On completion'));
  };
  it('a form opened while the list is read after a removal: no time is called wrong, and the right one is offered once the list is there', async () => {
    rows = [piece(), LEGS];
    const view = await open();
    await tap(view, 'content-row-remove-r1');
    const list = held(`get ${AT}`);
    await say(() => { void removeIt(); });
    await tap(view, 'content-add-button'); await later(400);
    await fireEvent.press(view.getByLabelText('Message')); await fireEvent.changeText(view.getByTestId('content-attach-message'), 'Second');
    await tap(view, 'content-attach-cadence-disclosure');
    expect([view.queryByLabelText('On completion'), view.queryByText('Nothing sends this yet. Pick another time.')]).toEqual([null, null]);
    await say(() => list({ contents: [LEGS] }));
    await fireEvent.press(view.getByLabelText('On completion'));
    expect(view.getByText('Goes out when the client finishes Leg day.')).toBeTruthy();
    expect(view.getByTestId('content-attach-message').props.value).toBe('Second');
  });
  it('the removed piece was the workout before it: the time that is wrong now is called wrong once the list is there', async () => {
    rows = [piece(), LEGS];
    const answer = held(`delete ${AT}/w1`);
    const view = await open();
    await tap(view, 'content-row-remove-w1'); await say(() => { void removeIt(); });
    await tap(view, 'content-add-button'); await later(400); await pickCompletion(view);
    const list = held(`get ${AT}`); await say(() => answer({})); await say(() => list({ contents: [piece()] }));
    expect(view.getByText('Nothing sends this yet. Pick another time.')).toBeTruthy();
  });
});
