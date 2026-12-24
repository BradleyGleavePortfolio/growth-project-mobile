/**
 * LS lens, round 1 of growth-project-mobile#1198: the attack on "Send to existing clients". The first part, up to the finger
 * on Confirm, is the author's own stand-in from packageSendSure.test.tsx, taken over unchanged.
 * Red at b57558ae: 1 on an iPhone (C1), all of 2 (C2), the first of 5 (C3), the finger that slid off in 4 (N1). The rest is green.
 */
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

const previews = () => mockSay.mock.calls.filter(([, url]) => /preview$/.test(url)).length;
const titles = () => alert.mock.calls.map(([title]) => title);
const closes = (view: RenderResult) => say(() => (view.getByTestId('push-prompt-scrim', { includeHiddenElements: true }).props.onClick as (e: unknown) => void)({ stopPropagation: () => undefined }));

describe('1. two fast taps on the paper plane', () => {
  it.each(['ios', 'android', 'web'])('%s: the question stands', async (os) => {
    as(os);
    const view = await open();
    await spoken(view, 'content-row-push-r1');
    await later(60);
    await spoken(view, 'content-row-push-r1');
    await later(1000);
    expect(seen(view)).toBe('the question');
  });
  it('ios: on the planes of two pieces: a question stands, and it names the piece it is for', async () => {
    const view = await open();
    await spoken(view, 'content-row-push-r1');
    await later(60);
    await spoken(view, 'content-row-push-r2');
    await later(1000);
    expect(seen(view)).toBe('the question');
  });
});

describe('2. an iPhone draws the question until it is gone: a second tap that still meets it', () => {
  it.each([['push-prompt-future', 100], ['push-prompt-future', 250], ['push-prompt-dismiss', 150]])('%s, then "Send to existing clients" slides under the finger %i ms later: nobody is asked, no sheet opens', async (first, ms) => {
    const view = await open();
    await tap(view, 'content-row-push-r1');
    await later(500);
    await tap(view, first);
    await later(ms);
    await spoken(view, 'push-prompt-existing');
    await later(3000);
    expect([previews(), seen(view)]).toEqual([0, 'the page']);
  });
  it('the phone is offline and says so at once: two fast taps on "Send to existing clients" ask once and say it once', async () => {
    answers[PREVIEW] = refused;
    const view = await open();
    await ask(view);
    await later(150);
    if (view.queryByTestId('push-prompt-existing')) await spoken(view, 'push-prompt-existing');
    await later(2000);
    expect([previews(), titles()]).toEqual([1, ['Could not check clients']]);
  });
  it.each([0, 400])('the second of two fast taps meets the dark part above the question, answer after %i ms: the last sheet still comes', async (ms) => {
    answers[PREVIEW] = after(ms, { count: 12 });
    const view = await open();
    await ask(view);
    await later(200);
    await closes(view);
    await later(2000);
    expect(seen(view)).toBe('the last sheet');
  });
});

describe('3. the wait never stands for good', () => {
  it.each(['ios', 'android', 'web'])('%s: the request ends after 30 s without an answer: the message, and the page is free', async (os) => {
    as(os);
    answers[PREVIEW] = () => after(30_000, null)().then(() => { throw Object.assign(new Error('timeout of 30000ms exceeded'), { code: 'ECONNABORTED' }); });
    const view = await open();
    await ask(view);
    await later(29_000);
    expect(seen(view)).toBe('the wait');
    await later(1100);
    expect([seen(view), titles()]).toEqual(['the page', ['Could not check clients']]);
  });
  it('ios, no word: a touch before the answer opens nothing by itself, the answer then does, once', async () => {
    mockPhone.mute = true;
    answers[PREVIEW] = after(5000, { count: 12 });
    const view = await open();
    await ask(view);
    await later(1500);
    for (let i = 0; i < 3; i += 1) await fireEvent(view.getByTestId('push-preview-loading'), 'touchEnd');
    expect(seen(view)).toBe('the wait');
    await later(4000);
    expect([seen(view), pushes().length, previews()]).toEqual(['the last sheet', 0, 1]);
  });
  it('ios, no word, and the first touch in the first second: the next one opens it', async () => {
    mockPhone.mute = true;
    const view = await open();
    await ask(view);
    await later(990);
    await fireEvent(view.getByTestId('push-preview-loading'), 'touchEnd');
    expect(seen(view)).toBe('the wait');
    await later(20);
    await fireEvent(view.getByTestId('push-preview-loading'), 'touchEnd');
    expect(seen(view)).toBe('the last sheet');
  });
  it('ios: ten rounds of question, sheet and Cancel: ten sheets, each once, and nothing sent', async () => {
    const view = await open();
    for (let i = 0; i < 10; i += 1) {
      const id = i % 2 ? 'r2' : 'r1';
      answers[PREVIEW.replace('r1', id)] = after((i * 97) % 700, { count: 1 + i });
      await ask(view, id);
      await later(1000);
      expect(seen(view)).toBe('the last sheet');
      expect(words(windowOf(view, 'push-confirm-modal')!)).toContain(`${id === 'r1' ? 'House rules' : 'Second piece'}\u201d to ${1 + i} active client`);
      await tap(view, 'push-confirm-cancel');
      await later(600);
      expect(seen(view)).toBe('the page');
    }
    expect([pushes().length, previews()]).toEqual([0, 10]);
  });
});

describe('4. Confirm', () => {
  it('two presses in one moment, and one more while it sends: one send', async () => {
    const answer = held(PUSH);
    const view = await last();
    await say(() => { const p = view.getByTestId('push-confirm-submit').props.onClick as (e: unknown) => void; p({ stopPropagation: () => undefined }); p({ stopPropagation: () => undefined }); });
    await spoken(view, 'push-confirm-submit');
    await say(() => answer({ scheduled: 12 }));
    await later(400);
    expect([pushes().length, seen(view), titles()]).toEqual([1, 'the page', ['Scheduled']]);
  });
  it('Cancel tapped twice: "Confirm & schedule" slides under the second tap and sends nothing', async () => {
    const view = await last();
    await say(() => mockPick!(JAN4));
    await tap(view, 'push-confirm-cancel');
    for (const ms of [80, 100, 100]) { await later(ms); if (view.queryByTestId('push-confirm-submit')) await spoken(view, 'push-confirm-submit'); }
    await later(2000);
    expect([pushes().length, seen(view)]).toEqual([0, 'the page']);
  });
  it('a finger that came down in the first second, slid off the button and came back after it sends nothing', async () => {
    const view = await last(300);
    const button = () => view.getByTestId('push-confirm-submit').props as Record<string, (e: unknown) => void>;
    const at = (y: number) => ({ ...event, nativeEvent: { ...event.nativeEvent, pageX: 100, pageY: y, touches: [{ pageX: 100, pageY: y }], changedTouches: [{ pageX: 100, pageY: y }] },
      currentTarget: { measure: (say2: (...n: number[]) => void) => say2(0, 0, 300, 54, 45, 700) } });
    await say(() => button().onResponderGrant(at(720)));
    await later(600);
    await say(() => button().onResponderMove(at(300)));
    await later(600);
    await say(() => button().onResponderMove(at(720)));
    await say(() => button().onResponderRelease(at(720)));
    await later(300);
    expect(pushes()).toHaveLength(0);
  });
  it('after a failed send: closed by Back, opened for the next piece: today, its own name, a new key', async () => {
    as('android');
    answers[PUSH] = refused;
    const view = await last();
    await tap(view, 'push-confirm-submit');
    await leaves(view);
    await later(300);
    await last(1100, 'r2', view);
    expect(words(windowOf(view, 'push-confirm-modal')!)).toContain('Second piece\u201d to 3 active clients on Wednesday, December 30');
    await tap(view, 'push-confirm-submit');
    expect(pushes().map(([, url]) => url)).toEqual([`${AT}/r1/push`, `${AT}/r2/push`]);
    expect(new Set(keys()).size).toBe(2);
  });
  it('a sheet cancelled before midnight and opened after it has the new today', async () => {
    jest.setSystemTime(new Date(2026, 11, 30, 23, 58));
    const view = await last();
    await tap(view, 'push-confirm-cancel');
    await later(180_000);
    await last(1100, 'r1', view);
    expect(words(windowOf(view, 'push-confirm-modal')!)).toContain('on Thursday, December 31');
    await tap(view, 'push-confirm-submit');
    expect(new Date(bodies()[0].fire_at as string).toDateString()).toBe('Thu Dec 31 2026');
  });
});

describe('5. the answer of an add that comes under the next form', () => {
  const WORKOUT = piece({ id: 'w1', asset_type: 'workout_plan', asset_id: 'wp1', display_title: 'Leg day', display_order: 2 });
  it('a time that was picked and is still right is not called wrong while the list is read', async () => {
    rows = [piece(), WORKOUT];
    const answer = held(`post ${AT}`);
    const view = await open();
    await tap(view, 'content-add-button');
    await fireEvent.press(view.getByLabelText('Message'));
    await fireEvent.changeText(view.getByTestId('content-attach-message'), 'First');
    await spoken(view, 'content-attach-submit');
    await fireEvent.press(view.getByLabelText('Cancel'));
    await later(400);
    await tap(view, 'content-add-button');
    await fireEvent.press(view.getByLabelText('Message'));
    await fireEvent.changeText(view.getByTestId('content-attach-message'), 'Second');
    await tap(view, 'content-attach-cadence-disclosure');
    await fireEvent.press(view.getByLabelText('On completion'));
    expect(view.getByText('Goes out when the client finishes Leg day.')).toBeTruthy();
    const list = held(`get ${AT}`);
    await say(() => answer({}));
    expect(view.queryByText('Nothing sends this yet. Pick another time.')).toBeNull();
    await say(() => list({ contents: [piece(), WORKOUT, { ...WORKOUT, id: 'w2', display_title: 'Arm day' }] }));
    expect(view.getByText('Goes out when the client finishes Arm day.')).toBeTruthy();
    expect(view.getByTestId('content-attach-message').props.value).toBe('Second');
  });
  it('an add that fails late leaves the next form and its text alone', async () => {
    let fail: () => void = () => undefined;
    answers[`post ${AT}`] = () => new Promise((_r, no) => { fail = () => no(new Error('refused')); });
    const view = await open();
    await tap(view, 'content-add-button');
    await fireEvent.press(view.getByLabelText('Message'));
    await fireEvent.changeText(view.getByTestId('content-attach-message'), 'First');
    await spoken(view, 'content-attach-submit');
    await fireEvent.press(view.getByLabelText('Cancel'));
    await later(400);
    await tap(view, 'content-row-edit-r2');
    await fireEvent.changeText(view.getByTestId('content-attach-message'), 'Second, half typed');
    await say(() => fail());
    expect(titles()).toEqual(['Could not add content']);
    expect([seen(view), view.getByTestId('content-attach-message').props.value]).toEqual(['the form', 'Second, half typed']);
  });
});

describe('6. right today, and no case of the pull request holds it (each is red when its line is taken out)', () => {
  it('an add that answers late does not close "Edit content" opened since', async () => {
    const answer = held(`post ${AT}`);
    const view = await open();
    await tap(view, 'content-add-button');
    await fireEvent.press(view.getByLabelText('Message'));
    await fireEvent.changeText(view.getByTestId('content-attach-message'), 'First');
    await spoken(view, 'content-attach-submit');
    await fireEvent.press(view.getByLabelText('Cancel'));
    await later(400);
    await tap(view, 'content-row-edit-r2');
    await fireEvent.changeText(view.getByTestId('content-attach-message'), 'Second, half typed');
    await say(() => answer({}));
    expect([seen(view), view.getByTestId('content-attach-message').props.value]).toEqual(['the form', 'Second, half typed']);
  });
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
