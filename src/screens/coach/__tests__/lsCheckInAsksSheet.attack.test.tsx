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
const piece = (over: Row = {}): Row => ({ id: 'r1', package_id: 'pkg1', asset_type: 'pdf', asset_id: 'm1', display_order: 0, cadence_kind: 'immediate', cadence_payload: {}, display_title: 'House rules', display_caption: 'Read me', updated_at: 'b', ...over });
/** A message: sent without the switch, and its form is open on a day (PACKAGE-DAYS-M). */
const note = (over: Row = {}): Row => piece({ asset_type: 'auto_message', asset_id: 'message', display_title: null, ...over });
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

// ---- LS round 1: the two pages through React Native's own Modal. An iPhone keeps a sheet's content until it is gone. ----
const label = (view: RenderResult, name: string) => fireEvent.press(view.getAllByLabelText(name).filter((one) => one.props.accessibilityRole).at(-1)!);
const HARD = { id: 'aaaaaaa1', kind: 'words', text: 'What was the hardest part?' };
const checkIn = (check_in?: Row) => piece({ asset_type: 'auto_message', asset_id: 'check_in', display_title: null, display_caption: 'How did it go?', cadence_kind: 'relative_to_purchase', cadence_payload: { offset_days: 6, at: '09:00', ...(check_in && { check_in }) } });
const ticked = (view: RenderResult) => ['Mood', 'Energy', 'Sleep', 'A line for you'].filter((name) => view.getByRole('checkbox', { name }).props.accessibilityState.checked);
const page = async (check_in?: Row) => { rows = [checkIn(check_in)]; const view = await open(); await tap(view, 'content-row-edit-r1'); await later(1000); await tap(view, 'content-attach-asks'); await later(1000); return view; };

describe('LS: on an iPhone, through the phone\'s own sheet', () => {
  it('Y0 left by the close sign and opened again once it is gone: the saved picks', async () => {
    mockPhone.slide = 500;
    const view = await page({ ask: ['energy'], own: [HARD] });
    await label(view, 'Mood');
    await label(view, 'Cancel');
    await later(1200);
    await tap(view, 'content-attach-asks');
    await later(1000);
    expect(ticked(view)).toEqual(['Energy']);
  });

  it('Y1 left by the close sign and opened again while it still slides away: the saved picks', async () => {
    mockPhone.slide = 500;
    const view = await page({ ask: ['energy'], own: [HARD] });
    await label(view, 'Mood');
    await label(view, 'Cancel');
    await later(450);
    await tap(view, 'content-attach-asks');
    await later(1000);
    expect(ticked(view)).toEqual(['Energy']);
  });

  it('Y2 two questions one after the other, each a second apart: the second page is empty, both are there', async () => {
    mockPhone.slide = 500;
    const view = await page({ ask: ['energy'], own: [HARD] });
    for (const words of ['One?', 'Two?']) {
      await tap(view, 'check-in-asks-write'); await later(1000);
      expect(view.getByTestId('check-in-question-text').props.value).toBe('');
      await fireEvent.changeText(view.getByTestId('check-in-question-text'), words);
      await tap(view, 'check-in-question-done'); await later(1000);
    }
    expect([0, 1, 2].map((i) => view.getByTestId(`check-in-asks-own-${i}`).props.accessibilityLabel)).toEqual([`${HARD.text}, In words`, 'One?, In words', 'Two?, In words']);
  });

  it('Y3 Add question tapped again while the page slides away adds one question', async () => {
    mockPhone.slide = 500;
    const view = await page({ ask: ['energy'], own: [HARD] });
    await tap(view, 'check-in-asks-write'); await later(1000);
    await fireEvent.changeText(view.getByTestId('check-in-question-text'), 'One?');
    await tap(view, 'check-in-question-done'); await later(200);
    if (view.queryByTestId('check-in-question-done')) await tap(view, 'check-in-question-done');
    await later(1000);
    expect([!!view.queryByTestId('check-in-asks-own-1'), !!view.queryByTestId('check-in-asks-own-2')]).toEqual([true, false]);
  });

  it('Y4 a question opened while the last one still slides away shows its own words', async () => {
    mockPhone.slide = 500;
    const view = await page({ ask: ['energy'], own: [HARD, { id: 'aaaaaaa2', kind: 'scale', text: 'How closely did you follow the plan?' }] });
    await tap(view, 'check-in-asks-own-0'); await later(1000);
    await label(view, 'Cancel'); await later(450);
    await tap(view, 'check-in-asks-own-1'); await later(1000);
    expect(view.getByTestId('check-in-question-text').props.value).toBe('How closely did you follow the plan?');
  });
});
