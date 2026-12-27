/**
 * LO on #1296, for the review only: the form and the two pages over it through React Native's OWN Modal. Only the phone
 * behind it is a stand-in, written after react-native 0.85.3 (RCTModalHostViewComponentView.mm): a page is presented by the
 * page it stands in, and says onDismiss when it is gone. UIKit's own rule, by its documentation: dismiss, asked of a page
 * with another one over it, takes the one over it away and leaves the page.
 */
import React from 'react';
import { Alert, Platform } from 'react-native';
import { act, fireEvent, render, type RenderResult } from '@testing-library/react-native';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { SafeAreaProvider } from 'react-native-safe-area-context';

type Sheet = { name: string; over: Sheet | null; under: Sheet | null; going: boolean };
const mockPhone = { root: { name: 'root', over: null, under: null, going: false } as Sheet, slide: 500, mute: false, refused: 0 };
jest.mock('react-native/Libraries/Modal/Modal', () => jest.requireActual('react-native/Libraries/Modal/Modal'));
jest.mock('react-native/Libraries/Modal/RCTModalHostViewNativeComponent', () => {
  const R = jest.requireActual('react');
  const Under = R.createContext(null);
  class HostView extends R.Component {
    static contextType = Under;
    presented = false;
    sheet = { name: '', over: null, under: null, going: false } as Sheet;
    gone = false;
    componentDidMount() { this.look(this.props.visible); }
    componentDidUpdate() { this.look(this.props.visible); }
    componentWillUnmount() { this.gone = true; this.look(false); }
    look(wanted: boolean) {
      if (wanted === this.presented) return;
      this.presented = wanted;
      const by: Sheet = this.context ?? mockPhone.root;
      if (wanted) {
        if (by.over || this.sheet.under) { mockPhone.refused += 1; return; }
        Object.assign(this.sheet, { under: by, over: null, going: false, name: String(this.props.identifier) });
        by.over = this.sheet;
        return;
      }
      const leaving = this.sheet.over ?? this.sheet; // UIKit: the page over it goes in its place
      if (!leaving.under) return;
      leaving.going = true;
      setTimeout(() => {
        leaving.under!.over = null;
        Object.assign(leaving, { under: null, going: false });
        if (!mockPhone.mute && !this.gone) this.props.onDismiss();
      }, mockPhone.slide);
    }
    render() { return R.createElement(Under.Provider, { value: this.sheet }, R.createElement('RCTModalHostView', this.props, this.props.children)); }
  }
  return { __esModule: true, default: HostView };
});
/** The pages that stand on the phone, from the lowest up. */
const standing = () => { const all: string[] = []; for (let s = mockPhone.root.over; s; s = s.over) all.push(s.name); return all; };

jest.mock('@expo/vector-icons', () => ({ Ionicons: () => null }));
jest.mock('../../../components/StatusBarBand', () => ({ ForestStatusBar: () => null, useStatusBarBand: () => undefined }));
jest.mock('../../../utils/haptics', () => ({ lightTap: jest.fn(), mediumTap: jest.fn(), successTap: jest.fn(), warningTap: jest.fn() }));
const mockSay = jest.fn();
jest.mock('../../../services/api', () => {
  const verb = (method: string) => (url: string, body: unknown) => mockSay(method, url, body);
  return { __esModule: true, coachApi: { getClients: async () => ({ data: [] }) }, default: { get: verb('get'), post: verb('post'), patch: verb('patch'), delete: verb('delete') } };
});
jest.mock('@react-native-community/datetimepicker', () => ({ __esModule: true, default: () => null }));

import CoachPackageContentsScreen from '../payments/CoachPackageContentsScreen';

const AT = '/v1/coach/packages/pkg1/contents';
type Row = Record<string, unknown>;
const saved = (check_in?: unknown): Row => ({ id: 'a', package_id: 'pkg1', asset_type: 'auto_message', asset_id: 'check_in', asset_revision_id: null, display_order: 0, cadence_kind: 'relative_to_purchase', display_title: null, display_caption: 'How did it go?', created_at: 'a', updated_at: 'b', removed_at: null, cadence_payload: { offset_days: 6, at: '09:00', ...(check_in ? { check_in } : {}) } });
const FOUR = ['Mood', 'Energy', 'Sleep', 'A line for you'];
let rows: Row[];
let answer: null | (() => void);
let held = false;
const realOS = Platform.OS;
beforeEach(() => {
  jest.useFakeTimers({ now: new Date(2026, 11, 30, 12), doNotFake: ['setImmediate', 'nextTick', 'queueMicrotask'] });
  Object.assign(mockPhone, { root: { name: 'root', over: null, under: null, going: false }, slide: 500, mute: false, refused: 0 });
  [rows, answer, held] = [[], null, false];
  jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
  mockSay.mockReset().mockImplementation(async (method: string, url: string) => {
    if (method !== 'get') { if (held) await new Promise<void>((go) => { answer = go; }); return { data: {} }; }
    return { data: url === AT ? { contents: rows } : /daily-meal-plans/.test(url) ? [] : { items: [], media: [], next_cursor: null } };
  });
  Object.defineProperty(Platform, 'OS', { configurable: true, get: () => 'ios' });
});
afterEach(() => { jest.useRealTimers(); jest.restoreAllMocks(); Object.defineProperty(Platform, 'OS', { configurable: true, get: () => realOS }); });

const later = (ms: number) => act(async () => { jest.advanceTimersByTime(ms); });
const open = async () => {
  const navigation = { goBack: jest.fn(), navigate: jest.fn(), addListener: () => () => undefined };
  const view = await render(
    <SafeAreaProvider initialMetrics={{ frame: { x: 0, y: 0, width: 390, height: 844 }, insets: { top: 47, bottom: 34, left: 0, right: 0 } }}>
      <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
        <CoachPackageContentsScreen navigation={navigation as never} route={{ params: { packageId: 'pkg1', title: 'Strength' } } as never} />
      </QueryClientProvider>
    </SafeAreaProvider>,
  );
  await later(100);
  return view;
};
/** A tap a second after the last one: the page that leaves has gone by then, as a finger finds it. */
const tap = async (view: RenderResult, id: string) => { await later(1000); await fireEvent.press(view.getByTestId(id)); };
const press = async (view: RenderResult, name: string) => { await later(1000); await fireEvent.press(view.getAllByLabelText(name).filter((one) => one.props.accessibilityRole).at(-1)!); };
const edit = async (check_in?: unknown) => { rows = [saved(check_in)]; const view = await open(); await tap(view, 'content-row-edit-a'); return view; };
const ticks = (view: RenderResult) => FOUR.filter((name) => view.getByRole('checkbox', { name }).props.accessibilityState.checked);
const box = (view: RenderResult) => view.getByTestId('check-in-question-text').props.value as string;
const type = (view: RenderResult, words: string) => fireEvent.changeText(view.getByTestId('check-in-question-text'), words);
const row = (view: RenderResult) => view.getByTestId('content-attach-asks').props.accessibilityLabel as string;

/** What the first look at the two points is about. `mute`: the phone never says that a page has gone. */
async function twice(view: RenderResult) {
  await tap(view, 'content-attach-asks');
  await press(view, 'Mood');
  await press(view, 'Sleep');
  const picked = ticks(view);
  await press(view, 'Cancel');
  await later(1000);
  const value = row(view);
  await tap(view, 'content-attach-asks');
  const again = ticks(view);
  await tap(view, 'check-in-asks-write');
  await type(view, 'What was the hardest part?');
  await tap(view, 'check-in-question-done');
  await tap(view, 'check-in-asks-write');
  return { picked, value, again, second: box(view) };
}

describe('the two points, through the own Modal of React Native', () => {
  it('P1 the phone says that a page has gone, as an iPhone does: the picks that were cancelled are gone, and the second question starts empty', async () => {
    const view = await edit();
    expect(await twice(view)).toEqual({ picked: ['Energy', 'A line for you'], value: 'What it asks, Mood, energy, sleep, a line', again: FOUR, second: '' });
    expect(mockPhone.refused).toBe(0);
  });

  it('P2 a stand-in that never says it: both points are there', async () => {
    mockPhone.mute = true;
    const view = await edit();
    expect(await twice(view)).toEqual({ picked: ['Energy', 'A line for you'], value: 'What it asks, Mood, energy, sleep, a line', again: ['Energy', 'A line for you'], second: 'What was the hardest part?' });
  });

  it('P3 each of three own questions opens with its own words, in any order, and a new one after them empty', async () => {
    const own = ['One?', 'Two?', 'Three?'].map((text, i) => ({ id: `aaaaaaa${i}`, kind: ['words', 'scale', 'number'][i], text }));
    const view = await edit({ ask: ['energy'], own });
    await tap(view, 'content-attach-asks');
    const seen: string[] = [];
    for (const i of [2, 0, 1]) {
      await tap(view, `check-in-asks-own-${i}`);
      const kind = ['In words', '1 to 5', 'Yes or no', 'A number'].filter((name) => view.getByRole('button', { name }).props.accessibilityState.selected);
      seen.push(`${box(view)} ${kind.join()}`);
      await type(view, 'thrown away');
      await press(view, 'Cancel');
    }
    await tap(view, 'check-in-asks-write');
    expect([seen, box(view)]).toEqual([['Three? A number', 'One? In words', 'Two? 1 to 5'], '']);
  });

  it('P4 on Android the page goes at once: the same two points hold', async () => {
    Object.defineProperty(Platform, 'OS', { configurable: true, get: () => 'android' });
    const view = await edit();
    const { again, second } = await twice(view);
    expect([again, second]).toEqual([FOUR, '']);
  });

  it('P5 a page that was cancelled does not leak into the save: nothing about the questions goes out', async () => {
    const view = await edit();
    await tap(view, 'content-attach-asks');
    await press(view, 'Mood');
    await press(view, 'Cancel');
    await tap(view, 'content-attach-submit');
    const body = mockSay.mock.calls.find(([method]) => method === 'patch')![2] as Row;
    expect(body.cadence_payload).toEqual({ offset_days: 6, at: '09:00' });
  });
});

describe('C1 a save on its way', () => {
  it('C1a the row is tapped while the save is on its way: after the answer no page is left on the phone', async () => {
    const view = await edit({ ask: ['energy'], own: [] });
    held = true;
    await tap(view, 'content-attach-submit');
    await tap(view, 'content-attach-asks');
    expect(standing()).toHaveLength(2);
    await act(async () => { answer!(); });
    await later(3000);
    expect([standing().length, view.queryByTestId('content-attach-submit') === null]).toEqual([0, true]);
  });

  it('C1b without that tap: the form goes and nothing is left', async () => {
    const view = await edit({ ask: ['energy'], own: [] });
    held = true;
    await tap(view, 'content-attach-submit');
    await later(300);
    await act(async () => { answer!(); });
    await later(3000);
    expect([standing().length, view.queryByTestId('content-attach-submit') === null]).toEqual([0, true]);
  });
});
