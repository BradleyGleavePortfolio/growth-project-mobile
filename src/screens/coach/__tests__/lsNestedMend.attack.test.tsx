/** LS round 1: the two pages through React Native's own Modal and the repository's stand-in for the phone's windows, which knows a window over a window. */
import React from 'react';
import { Alert, Keyboard } from 'react-native';
import { act, fireEvent, render, type RenderResult } from '@testing-library/react-native';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { as, freshPhone, later, phone } from '../../../testSupport/phoneWindows';

jest.mock('react-native/Libraries/Modal/Modal', () => jest.requireActual('react-native/Libraries/Modal/Modal'));
jest.mock('react-native/Libraries/Modal/RCTModalHostViewNativeComponent', () => jest.requireActual('../../../testSupport/phoneWindows').HOST);
jest.mock('@expo/vector-icons', () => ({ Ionicons: () => null }));
jest.mock('@react-navigation/native', () => ({ ...jest.requireActual('@react-navigation/native'), useNavigation: () => ({ navigate: jest.fn() }) }));
jest.mock('../../../components/StatusBarBand', () => ({ ForestStatusBar: () => null, useStatusBarBand: () => undefined }));
jest.mock('../../../services/sentry', () => ({ captureError: jest.fn() }));
jest.mock('../../../utils/haptics', () => ({ lightTap: jest.fn(), mediumTap: jest.fn(), successTap: jest.fn(), warningTap: jest.fn() }));
const mockSay = jest.fn();
jest.mock('../../../services/api', () => {
  const verb = (method: string) => (url: string, body: unknown) => mockSay(method, url, body);
  return { __esModule: true, coachApi: { getClients: async () => ({ data: [] }) }, default: { get: verb('get'), post: verb('post'), patch: verb('patch'), delete: verb('delete') } };
});
jest.mock('../payments/contents/ContentAttachForm', () => jest.requireActual('./lsmend/ContentAttachForm'));
import CoachPackageContentsScreen from '../payments/CoachPackageContentsScreen';

jest.setTimeout(120000);
const AT = '/v1/coach/packages/pkg1/contents';
type Row = Record<string, unknown>;
const HARD = { id: 'aaaaaaa1', kind: 'words', text: 'What was the hardest part?' };
const PLAN = { id: 'aaaaaaa2', kind: 'scale', text: 'How closely did you follow the plan?' };
const checkIn = (check_in?: Row, id = 'a'): Row => ({
  id, package_id: 'pkg1', asset_type: 'auto_message', asset_id: 'check_in', display_order: 0, cadence_kind: 'relative_to_purchase', display_title: null,
  display_caption: 'How did it go?', created_at: 'a', updated_at: 'b', cadence_payload: { offset_days: 6, at: '09:00', ...(check_in && { check_in }) },
});
let rows: Row[];
/** An answer to a save that comes when the case says so. */
let answer: (() => void) | null;
let slow: boolean;
beforeEach(() => {
  freshPhone(); phone.slide = 500; [rows, answer, slow] = [[], null, false];
  jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
  jest.spyOn(Keyboard, 'dismiss').mockImplementation(() => undefined);
  mockSay.mockReset().mockImplementation(async (method: string, url: string) => {
    if (method !== 'get') return slow ? new Promise((r) => { answer = () => r({ data: {} }); }) : { data: {} };
    return { data: url === AT ? { contents: rows } : /daily-meal-plans/.test(url) ? [] : { items: [], next_cursor: null } };
  });
});
afterEach(() => { jest.useRealTimers(); jest.restoreAllMocks(); as('ios'); });

const open = async () => {
  const navigation = { goBack: jest.fn(), navigate: jest.fn(), addListener: () => () => undefined };
  const view = await render(
    <SafeAreaProvider initialMetrics={{ frame: { x: 0, y: 0, width: 390, height: 844 }, insets: { top: 47, bottom: 34, left: 0, right: 0 } }}>
      <QueryClientProvider client={new QueryClient()}>
        <CoachPackageContentsScreen navigation={navigation as never} route={{ params: { packageId: 'pkg1', title: 'Strength' } } as never} />
      </QueryClientProvider>
    </SafeAreaProvider>,
  );
  await later(1000);
  return view;
};
const tap = (view: RenderResult, id: string) => fireEvent.press(view.getByTestId(id));
const label = (view: RenderResult, name: string) => fireEvent.press(view.getAllByLabelText(name).filter((one) => one.props.accessibilityRole).at(-1)!);
const ticked = (view: RenderResult) => ['Mood', 'Energy', 'Sleep', 'A line for you'].filter((name) => view.getByRole('checkbox', { name }).props.accessibilityState.checked);
const page = async (check_in?: Row) => { rows = [checkIn(check_in)]; const view = await open(); await tap(view, 'content-row-edit-a'); await later(1000); await tap(view, 'content-attach-asks'); await later(1000); return view; };
const there = (view: RenderResult, id: string) => view.queryByTestId(id) !== null;
/** What a coach has in front: the ids that lie in the upper window, or that no window stands. */
const front = (view: RenderResult) => (!phone.up ? 'the list' : phone.up.props.visible === false ? 'a window that was told to go, stays, and nobody can close' : there(view, 'check-in-question-done') ? 'Your question' : there(view, 'check-in-asks-done') ? 'What it asks' : there(view, 'content-attach-form') ? 'the form' : 'an empty window that nobody can close');
const write = async (view: RenderResult, words: string) => { await tap(view, 'check-in-asks-write'); await later(1000); await fireEvent.changeText(view.getByTestId('check-in-question-text'), words); await tap(view, 'check-in-question-done'); await later(1000); };

describe('LS: with the mend tried, a page over a page on an iPhone', () => {
  it('N0 left by the close sign and opened again once it is gone: the saved picks', async () => {
    const view = await page({ ask: ['energy'], own: [HARD] });
    expect(front(view)).toBe('What it asks');
    await label(view, 'Mood'); await label(view, 'Cancel'); await later(1200);
    expect(front(view)).toBe('the form');
    await tap(view, 'content-attach-asks'); await later(1000);
    expect([ticked(view), front(view)]).toEqual([['Energy'], 'What it asks']);
  });
  it('N1 two questions one after the other: the second page is empty, both are there, and all three pages go', async () => {
    const view = await page({ ask: ['energy'], own: [HARD] });
    for (const words of ['One?', 'Two?']) {
      await tap(view, 'check-in-asks-write'); await later(1000);
      expect([view.getByTestId('check-in-question-text').props.value, front(view)]).toEqual(['', 'Your question']);
      await fireEvent.changeText(view.getByTestId('check-in-question-text'), words);
      await tap(view, 'check-in-question-done'); await later(1000);
    }
    expect([0, 1, 2].map((i) => view.getByTestId(`check-in-asks-own-${i}`).props.accessibilityLabel)).toEqual([`${HARD.text}, In words`, 'One?, In words', 'Two?, In words']);
    await tap(view, 'check-in-asks-done'); await later(1000);
    await tap(view, 'content-attach-submit'); await later(2000);
    expect(front(view)).toBe('the list');
    expect(mockSay.mock.calls.filter(([m]) => m === 'patch').map(([, , body]) => (body as { cadence_payload: Row }).cadence_payload.check_in)).toEqual([{ ask: ['energy'], own: [HARD, { kind: 'words', text: 'One?' }, { kind: 'words', text: 'Two?' }] }]);
  });
  it('N2 a question tapped while the last one still slides away: its own words, or at least the next tap brings it', async () => {
    const view = await page({ ask: ['energy'], own: [HARD, PLAN] });
    await tap(view, 'check-in-asks-own-0'); await later(1000);
    await label(view, 'Cancel'); await later(450);
    await tap(view, 'check-in-asks-own-1'); await later(1000);
    const first = there(view, 'check-in-question-text') ? view.getByTestId('check-in-question-text').props.value : null;
    const refused = (phone.up as unknown as { props: { children: unknown } }) !== null && phone.up!.props.visible && !(phone.up as unknown as { under: { under: unknown } | null }).under?.under;
    await later(1000);
    await tap(view, 'check-in-asks-own-0'); await later(1000);
    const three = Boolean((phone.up as unknown as { under: { under: unknown } | null }).under?.under);
    expect({ refused, shown: first, aLaterTapBringsAPage: three }).toEqual({ refused: false, shown: PLAN.text, aLaterTapBringsAPage: true });
  });
  it('N3 a pull down on "What it asks" after three questions were written: they are not gone without a word', async () => {
    const view = await page({ ask: ['energy'], own: [HARD] });
    for (const words of ['One?', 'Two?', 'Three?']) await write(view, words);
    // What an iPhone sends when a page that may not be pulled away is pulled down (RCTModalHostViewComponentView, presentationControllerDidAttemptToDismiss).
    await act(async () => { (phone.up!.props as unknown as { onRequestClose: () => void }).onRequestClose(); });
    await later(1000);
    expect({ front: front(view), row: view.getByTestId('content-attach-asks').props.accessibilityLabel }).toEqual({ front: 'What it asks', row: 'What it asks, Energy and 1 own question' });
  });
  it.each([['What it asks', false], ['Your question', true]])('N4 Save on a slow line, then "%s" opened before the answer: no window stays that nobody can close', async (_page, deeper) => {
    rows = [checkIn({ ask: ['energy'], own: [HARD] })];
    const view = await open();
    await tap(view, 'content-row-edit-a'); await later(1000);
    slow = true;
    await act(async () => { void fireEvent.press(view.getByTestId('content-attach-submit')); }); await later(600);
    expect(front(view)).toBe('the form');
    if (view.getByTestId('content-attach-asks').props.accessibilityState?.disabled !== true) {
      await tap(view, 'content-attach-asks'); await later(1000);
      if (deeper && there(view, 'check-in-asks-write')) { await tap(view, 'check-in-asks-write'); await later(1000); await fireEvent.changeText(view.getByTestId('check-in-question-text'), 'Typed?'); }
    }
    await act(async () => { answer!(); });
    await later(3000);
    expect(front(view)).toBe('the list');
  });
  it('N5 the same on a phone with a window for each: the next check-in keeps its own questions when it is opened, Done and saved', async () => {
    as('android');
    rows = [checkIn({ ask: ['energy'], own: [HARD] }), checkIn({ ask: ['sleep'], own: [PLAN] }, 'b')];
    const view = await open();
    await tap(view, 'content-row-edit-a'); await later(1000);
    slow = true;
    await act(async () => { void fireEvent.press(view.getByTestId('content-attach-submit')); }); await later(600);
    await tap(view, 'content-attach-asks'); await later(1000);
    await act(async () => { answer!(); }); await later(3000);
    slow = false;
    await tap(view, 'content-row-edit-b'); await later(1000);
    if (there(view, 'check-in-asks-done')) { await tap(view, 'check-in-asks-done'); await later(1000); }
    await tap(view, 'content-attach-submit'); await later(1000);
    expect((mockSay.mock.calls.filter(([m]) => m === 'patch').at(-1)![2] as { cadence_payload: Row }).cadence_payload.check_in).toEqual({ ask: ['sleep'], own: [PLAN] });
  });
});
