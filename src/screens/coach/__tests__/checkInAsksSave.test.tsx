/**
 * CHECKIN-ASKS-M, C1 of both reviews of growth-project-mobile#1296: "What it asks" while a save is on its way. The page and
 * its pages go through React Native's own Modal; the phone behind it is the stand-in that knows a window over a window.
 */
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

import CoachPackageContentsScreen from '../payments/CoachPackageContentsScreen';

const AT = '/v1/coach/packages/pkg1/contents';
type Asks = { ask: string[]; own: { id: string; kind: string; text: string }[] };
const FIRST: Asks = { ask: ['energy'], own: [{ id: 'aaaaaaa1', kind: 'words', text: 'What was the hardest part?' }] };
const NEXT: Asks = { ask: ['sleep'], own: [{ id: 'aaaaaaa2', kind: 'scale', text: 'How closely did you follow the plan?' }] };
const checkIn = (id: string, check_in: Asks) => ({
  id, package_id: 'pkg1', asset_type: 'auto_message', asset_id: 'check_in', display_order: 0, cadence_kind: 'relative_to_purchase', display_title: null,
  display_caption: 'How did it go?', created_at: 'a', updated_at: 'b', cadence_payload: { offset_days: 6, at: '09:00', check_in },
});
/** The answer to the save, given when the case says so; null: saves are answered at once. */
let answer: (() => void) | null;
let slow: boolean;

beforeEach(() => {
  freshPhone();
  [answer, slow] = [null, false];
  jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
  jest.spyOn(Keyboard, 'dismiss').mockImplementation(() => undefined);
  mockSay.mockReset().mockImplementation(async (method: string, url: string) => {
    if (method !== 'get') return slow ? new Promise((yes) => { answer = () => yes({ data: {} }); }) : { data: {} };
    return { data: url === AT ? { contents: [checkIn('a', FIRST), checkIn('b', NEXT)] } : /daily-meal-plans/.test(url) ? [] : { items: [], next_cursor: null } };
  });
});
afterEach(() => { jest.useRealTimers(); jest.restoreAllMocks(); as('ios'); });

let view: RenderResult;
const tap = async (id: string) => { await fireEvent.press(view.getByTestId(id)); await later(1000); };
const there = (id: string) => view.queryByTestId(id) !== null;
/** What the coach has in front. */
const front = () => {
  if (!phone.up) return 'the list';
  if (phone.up.props.visible === false) return 'a window that stays and that nobody can close';
  return there('check-in-asks-done') ? 'What it asks' : there('content-attach-form') ? 'the form' : 'an empty window';
};
const openFirst = async () => {
  const navigation = { goBack: jest.fn(), navigate: jest.fn(), addListener: () => () => undefined };
  view = await render(
    <SafeAreaProvider initialMetrics={{ frame: { x: 0, y: 0, width: 390, height: 844 }, insets: { top: 47, bottom: 34, left: 0, right: 0 } }}>
      <QueryClientProvider client={new QueryClient()}>
        <CoachPackageContentsScreen navigation={navigation as never} route={{ params: { packageId: 'pkg1', title: 'Strength' } } as never} />
      </QueryClientProvider>
    </SafeAreaProvider>,
  );
  await later(1000);
  await tap('content-row-edit-a');
  slow = true;
};
const comes = async () => { await act(async () => { answer!(); }); await later(3000); slow = false; };

it.each(['ios', 'android'])('%s: "What it asks" takes no tap while the save is on its way, and nothing is left of the form after it', async (os) => {
  as(os);
  await openFirst();
  await tap('content-attach-submit');
  await tap('content-attach-asks');
  expect(front()).toBe('the form');
  await comes();
  expect(front()).toBe('the list');
  await tap('content-row-edit-b');
  await tap('content-attach-asks');
  expect(front()).toBe('What it asks'); // the next one opens as always
});

it('tapped in the same moment as Save, on a phone with a window for each: the next check-in opens as itself and keeps its questions', async () => {
  as('android');
  await openFirst();
  await act(async () => {
    const both = ['content-attach-submit', 'content-attach-asks'].map((id) => view.getByTestId(id).props);
    for (const { onClick } of both) onClick({ stopPropagation: () => undefined });
  });
  await later(1000);
  expect(front()).toBe('What it asks');
  await comes();
  await tap('content-row-edit-b');
  expect(front()).toBe('the form');
  await tap('content-attach-submit');
  const kept = mockSay.mock.calls.filter(([method]) => method === 'patch').at(-1)![2] as { cadence_payload: { check_in: Asks } };
  expect(kept.cadence_payload.check_in).toEqual(NEXT);
});
