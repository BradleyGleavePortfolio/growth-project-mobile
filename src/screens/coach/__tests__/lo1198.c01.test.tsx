/**
 * Review seat LO, round 1 of growth-project-mobile#1198. The set-up is that of packageSendSure.test.tsx; the cases are the
 * seat's own.
 */
import React from 'react';
import { Alert, AppState, Platform } from 'react-native';
import { act, fireEvent, render, type RenderResult } from '@testing-library/react-native';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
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
let mockWindow: { marked: number; ok: () => void; cancel: () => void } | null = null;
jest.mock('@react-native-community/datetimepicker/src/picker', () => ({ __esModule: true, default: { date: {
  open: ({ value }: { value: number }) => new Promise((done) => {
    if (mockWindow) { mockWindow.marked = value; return; }
    mockWindow = { marked: value, ok: () => { const timestamp = mockWindow!.marked; mockWindow = null; done({ action: 'dateSetAction', timestamp, utcOffset: 0 }); }, cancel: () => { mockWindow = null; done({ action: 'dismissedAction', timestamp: 0, utcOffset: 0 }); } };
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

jest.mock('../payments/CoachPackageContentsScreen', () => jest.requireActual('../payments/CoachPackageContentsScreen.c01'));
jest.mock('../payments/contents/PushConfirmModal', () => jest.requireActual('../payments/contents/PushConfirmModal.c01'));
import CoachPackageContentsScreen from '../payments/CoachPackageContentsScreen';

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

let focus: (() => void)[] = [];
const navigation = { goBack: jest.fn(), navigate: jest.fn(), addListener: (_e: string, cb: () => void) => { focus.push(cb); return () => { focus = focus.filter((f) => f !== cb); }; } };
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


const front = () => say(() => focus.forEach((f) => f()));
/** A finger on Confirm that goes down, leaves the button, and may come back before it is lifted. */
const button = (view: RenderResult, id = 'push-confirm-submit') => view.getByTestId(id).props as Record<string, (e: unknown) => void>;
const at = (x: number) => ({ ...event, nativeEvent: { ...event.nativeEvent, pageX: x, pageY: x, touches: [{ pageX: x, pageY: x }], changedTouches: [{ pageX: x, pageY: x }] },
  currentTarget: { measure: (cb: (...n: number[]) => void) => cb(0, 0, 342, 52, 0, 0) } });
const down = (view: RenderResult) => say(() => button(view).onResponderGrant(at(10)));
const move = (view: RenderResult, x: number) => say(() => button(view).onResponderMove(at(x)));
const up = (view: RenderResult, x: number) => say(() => button(view).onResponderRelease(at(x)));

describe('the question as it leaves', () => {
  it('refused at once, and a second press lands on the question while it slides: one more try, then the last sheet, one key', async () => {
    let n = 0;
    answers[PREVIEW] = async () => { n += 1; if (n === 1) return refused(); return { data: { count: 12 } }; };
    const view = await open();
    await ask(view);
    expect(alert.mock.calls.map(([t]) => t)).toEqual(['Could not check clients']);
    await later(100);
    if (view.queryByTestId('push-prompt-existing')) await spoken(view, 'push-prompt-existing');
    await later(1000);
    expect([seen(view), n]).toEqual(['the last sheet', 2]);
    await later(1100);
    await tap(view, 'push-confirm-submit');
    expect([pushes().length, new Set(keys()).size]).toEqual([1, 1]);
  });

  it.each(['push-prompt-future', 'push-prompt-dismiss', 'push-prompt-scrim'])('%s, then a press on Send as the question leaves: nothing is asked and nothing opens', async (way) => {
    const view = await open();
    await tap(view, 'content-row-push-r1');
    await later(500);
    await tap(view, way);
    await later(100);
    await spoken(view, 'push-prompt-existing');
    await later(2000);
    expect(pushes()).toHaveLength(0);
    expect(mockSay.mock.calls.filter(([, url]) => /preview$/.test(url as string))).toHaveLength(0);
    expect(seen(view)).toBe('the page');
  });
});

describe('one try and the next', () => {
  it('the answer is there, the word is not, and the question for another piece is opened and closed: its word opens nothing', async () => {
    mockPhone.slide = null;
    const answer = held(PREVIEW);
    const view = await open();
    await ask(view);
    await say(() => answer({ count: 12 }));
    mockPhone.up = null;
    await spoken(view, 'content-row-push-r2'); // a screen reader reaches the row behind the wait
    await later(500);
    await spoken(view, 'push-prompt-dismiss');
    await say(() => mockPhone.word!());
    await later(2000);
    expect(isOpen(view, 'push-confirm-modal')).toBe(false);
    expect(seen(view)).toBe('the page');
  });
  it('another sheet of the app stands when the last one is asked for: the iPhone refuses it, and the next tap on the plane brings the whole way', async () => {
    mockPhone.slide = null;
    const view = await open();
    await ask(view);
    const other = { props: { visible: true, onDismiss: () => undefined, identifier: -1 } } as unknown as Host;
    await say(() => { mockPhone.word!(); mockPhone.up = other; });
    mockPhone.up = null; mockPhone.slide = 300;
    expect(seen(view)).toBe('the page');
    await last(1100, 'r2', view);
    await tap(view, 'push-confirm-submit');
    expect(pushes().map(([, url]) => url)).toEqual([`${AT}/r2/push`]);
  });
  it('five pieces one after the other, sent, cancelled and pulled down in turn: each with its own name, count, day, switch and key', async () => {
    rows = [1, 2, 3, 4, 5].map((n) => piece({ id: `r${n}`, display_title: `Piece ${n}` }));
    const view = await open();
    for (const n of [1, 2, 3, 4, 5]) {
      answers[`get ${AT}/r${n}/push/preview`] = after(n * 90, { count: n + 1 });
      await ask(view, `r${n}`); await later(1000);
      expect(seen(view)).toBe('the last sheet');
      expect(words(windowOf(view, 'push-confirm-modal')!)).toContain(`This delivers “Piece ${n}” to ${n + 1} active clients on Wednesday, December 30.`);
      expect(view.getByTestId('push-confirm-notify').props.value).toBe(true);
      await later(1100);
      await say(() => mockPick!(JAN4));
      await fireEvent(view.getByTestId('push-confirm-notify'), 'valueChange', false);
      if (n % 3 === 1) await tap(view, 'push-confirm-submit'); else if (n % 3 === 2) await tap(view, 'push-confirm-cancel'); else await leaves(view);
      await later(1000);
      expect(seen(view)).toBe('the page');
    }
    expect(pushes().map(([, url]) => url)).toEqual([`${AT}/r1/push`, `${AT}/r4/push`]);
    expect(new Set(keys()).size).toBe(2);
  });
});

describe('the wait when the word of the phone stays out', () => {
  beforeEach(() => { mockPhone.mute = true; });
  it('a touch before the answer: the answer alone opens the last sheet then', async () => {
    const answer = held(PREVIEW);
    const view = await open();
    await ask(view);
    await later(1500);
    await fireEvent(view.getByTestId('push-preview-loading'), 'touchEnd');
    expect(seen(view)).toBe('the wait');
    await say(() => answer({ count: 12 }));
    expect(seen(view)).toBe('the last sheet');
  });
  it('a touch too early does not use up the one that counts, and the way is whole after it', async () => {
    const view = await open();
    await ask(view);
    for (const ms of [100, 400, 400]) { await later(ms); await fireEvent(view.getByTestId('push-preview-loading'), 'touchEnd'); }
    expect(isOpen(view, 'push-confirm-modal')).toBe(false);
    await later(200);
    await fireEvent(view.getByTestId('push-preview-loading'), 'touchEnd');
    expect(seen(view)).toBe('the last sheet');
    await later(1100);
    await tap(view, 'push-confirm-submit');
    await later(1000);
    expect([pushes().length, new Set(keys()).size]).toEqual([1, 1]);
    mockPhone.mute = false;
    await last(0, 'r2', view);
    expect(view.getByText(/Second piece” to 3 active clients/)).toBeTruthy();
  });
});

it('the server never answers: after 30 seconds the message, a free page, and the next try is whole', async () => {
  answers[PREVIEW] = () => new Promise((_r, no) => { setTimeout(() => no(Object.assign(new Error('timeout of 30000ms exceeded'), { code: 'ECONNABORTED' })), 30_000); });
  const view = await open();
  await ask(view);
  await later(29_900);
  expect(seen(view)).toBe('the wait');
  await later(200);
  expect(alert.mock.calls[0]).toEqual(['Could not check clients', 'The request timed out. Check your connection and try again.']);
  expect(seen(view)).toBe('the page');
  await last(1100, 'r1', view);
  await tap(view, 'push-confirm-submit');
  expect(pushes()).toHaveLength(1);
});

describe('the button that sends', () => {
  it('a finger that came early and slid off, then a screen reader after the second: it sends', async () => {
    const view = await last(300);
    await down(view); await later(100); await move(view, 2000); await up(view, 2000);
    await later(2000);
    expect(pushes()).toHaveLength(0);
    await spoken(view, 'push-confirm-submit');
    expect(pushes()).toHaveLength(1);
  });
  it('the same over two openings: a finger that slid off one sheet does not cost the next sheet a press', async () => {
    const view = await last(300);
    await down(view); await later(100); await move(view, 2000); await up(view, 2000);
    await tap(view, 'push-confirm-cancel');
    await later(1000);
    await last(1100, 'r2', view);
    await spoken(view, 'push-confirm-submit');
    expect(pushes()).toHaveLength(1);
  });
  it('a finger that came early, slid off and came back after the second sends nothing', async () => {
    const view = await last(300);
    await down(view); await later(200); await move(view, 2000); await later(1500); await move(view, 12); await later(50); await up(view, 12);
    expect(pushes()).toHaveLength(0);
  });
  it('one finger rests on Confirm, another taps Cancel, the first is lifted as the sheet leaves: nothing is sent', async () => {
    const view = await last(1500);
    await down(view); await later(100);
    await tap(view, 'push-confirm-cancel');
    await later(50);
    await up(view, 12);
    await later(1000);
    expect(pushes()).toHaveLength(0);
    expect(seen(view)).toBe('the page');
  });
  it('two fast taps on Confirm send once; the second lands on the button that is sending or on the sheet that leaves', async () => {
    const answer = held(PUSH);
    const view = await last(1500);
    await spoken(view, 'push-confirm-submit');
    await spoken(view, 'push-confirm-submit');
    await say(() => answer({ scheduled: 12 }));
    await later(50);
    if (view.queryByTestId('push-confirm-submit')) await spoken(view, 'push-confirm-submit');
    await later(1000);
    expect(pushes()).toHaveLength(1);
    expect(alert.mock.calls.map(([t]) => t)).toEqual(['Scheduled']);
  });
});

describe('the last sheet and the page behind it', () => {
  it('the page comes to the front and reads its list while the last sheet stands: the sheet stays as it is', async () => {
    const view = await last(1500);
    await say(() => mockPick!(JAN4));
    const was = words(windowOf(view, 'push-confirm-modal')!);
    rows = [piece({ display_title: 'New name' }), rows[1]];
    await front();
    await away();
    expect(words(windowOf(view, 'push-confirm-modal')!)).toBe(was);
    await tap(view, 'push-confirm-submit');
    expect(bodies()[0].fire_at).toBe(JAN4.toISOString());
  });
  it('the page has no piece, one arrives, another tab and back: the sentence for none is not said while it is read', async () => {
    rows = [];
    const view = await open();
    expect(view.getByText('No content yet. Add the first piece.')).toBeTruthy();
    rows = [piece()];
    const answer = held(`get ${AT}`);
    await front();
    expect(view.queryByText('No content yet. Add the first piece.')).toBeNull();
    await say(() => answer({ contents: rows }));
    expect(view.getByTestId('content-row-r1')).toBeTruthy();
  });
});

describe('the form opened since', () => {
  const type = async (view: RenderResult, text: string) => { if (!view.queryByTestId('content-attach-message')) await fireEvent.press(view.getByLabelText('Message')); await fireEvent.changeText(view.getByTestId('content-attach-message'), text); };
  it.each([
    ['an add, then the pencil', 'content-add-button', `post ${AT}`, 'content-row-edit-r2'],
    ['a change, then the pencil of another piece', 'content-row-edit-r1', `patch ${AT}/r1`, 'content-row-edit-r2'],
  ])('%s: it stays with what was typed, and saves its own piece', async (_w, first, key, second) => {
    const answer = held(key);
    const view = await open();
    await tap(view, first);
    await type(view, 'First');
    await spoken(view, 'content-attach-submit');
    await fireEvent.press(view.getByLabelText('Cancel'));
    await later(500);
    await tap(view, second);
    await type(view, 'Second, half typed');
    await say(() => answer({}));
    expect(seen(view)).toBe('the form');
    expect(view.getByTestId('content-attach-message').props.value).toBe('Second, half typed');
    await tap(view, 'content-attach-submit');
    const saved = mockSay.mock.calls.filter(([m]) => m === 'patch').at(-1)!;
    expect(saved[1]).toBe(`${AT}/r2`);
    expect(saved[2]).toMatchObject({ display_caption: 'Second, half typed' });
    await later(500);
    expect(seen(view)).toBe('the page');
  });
  it('the first add fails after the form was opened again: the message, and the text stays', async () => {
    answers[`post ${AT}`] = () => after(2000, null)().then(refused);
    const view = await open();
    await tap(view, 'content-add-button');
    await type(view, 'First');
    await spoken(view, 'content-attach-submit');
    await fireEvent.press(view.getByLabelText('Cancel'));
    await later(500);
    await tap(view, 'content-add-button');
    await type(view, 'Second');
    await later(2000);
    expect(alert.mock.calls.at(-1)![0]).toBe('Could not add content');
    expect(view.getByTestId('content-attach-message').props.value).toBe('Second');
    expect(view.getByTestId('content-attach-submit').props.accessibilityState?.disabled ?? false).toBe(false);
  });
  it('"On completion" picked in the form opened since stays picked while the list is read, and names the piece before it', async () => {
    rows = [piece({ asset_type: 'workout_plan', asset_id: 'w1', display_title: 'Leg day' })];
    const answer = held(`post ${AT}`);
    const view = await open();
    await tap(view, 'content-add-button');
    await type(view, 'First');
    await spoken(view, 'content-attach-submit');
    await fireEvent.press(view.getByLabelText('Cancel'));
    await later(500);
    await tap(view, 'content-add-button');
    await type(view, 'Second');
    await tap(view, 'content-attach-cadence-disclosure');
    await fireEvent.press(view.getByLabelText('On completion'));
    expect(view.getByText('Goes out when the client finishes Leg day.')).toBeTruthy();
    const list = held(`get ${AT}`);
    await say(() => answer({}));
    expect(view.getByLabelText('On completion')).toBeTruthy();
    await say(() => list({ contents: [...rows, piece({ id: 'r9', asset_type: 'workout_plan', asset_id: 'w2', display_title: 'Pull day', display_order: 1 })] }));
    expect(view.getByText('Goes out when the client finishes Pull day.')).toBeTruthy();
  });
});

describe('Android on a slow line', () => {
  beforeEach(() => as('android'));
  it.each([100, 5000, 29_000])('the answer after %i ms, the app away and back: the last sheet, one send, "Scheduled"', async (ms) => {
    answers[PREVIEW] = after(ms, { count: 12 });
    const view = await open();
    await ask(view);
    await away();
    await later(ms);
    expect(seen(view)).toBe('the last sheet');
    await later(1100);
    answers[PUSH] = after(20_000, { scheduled: 12 });
    await spoken(view, 'push-confirm-submit');
    await leaves(view); await away(); await later(19_000);
    expect(seen(view)).toBe('the last sheet');
    expect(words(windowOf(view, 'push-confirm-modal')!)).toMatch(/House rules” to 12 active clients on Wednesday, December 30\./);
    await later(2000);
    expect(alert.mock.calls.at(-1)).toEqual(['Scheduled', 'This delivers to 12 active clients.']);
    expect(seen(view)).toBe('the page');
    expect(pushes()).toHaveLength(1);
  });
  it('Cancel in the calendar window: the day stays, the first second counts again, then it sends', async () => {
    const view = await last(1500);
    await tap(view, 'push-confirm-date');
    mockWindow!.marked = JAN4.getTime();
    await later(1500);
    await say(() => mockWindow!.cancel());
    await later(200);
    await spoken(view, 'push-confirm-submit');
    expect(pushes()).toHaveLength(0);
    await later(1000);
    await spoken(view, 'push-confirm-submit');
    expect(bodies().map((b) => new Date(b.fire_at as string).toDateString())).toEqual([NOON.toDateString()]);
  });
});
