/**
 * INVITE-STRIPE-STOP-M on the glass: the block that stands in place of sharing, as the phone's own layout engine places it
 * (testSupport/phoneScreen.ts). Its words are whole, its button takes a thumb, and in the foot of Invite by email it leaves
 * the page its room, also at 200 percent text on a small phone. What the block does: inviteStripeStop.table.test.tsx.
 */
import React from 'react';
import { Dimensions, ScrollView, View } from 'react-native';
import { act, fireEvent, render, waitFor, type RenderResult } from '@testing-library/react-native';
import { NavigationContext } from '@react-navigation/native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { onPhone, type Part, type Placed } from '../testSupport/phoneScreen';

jest.mock('@expo/vector-icons', () => {
  const R = jest.requireActual('react');
  const { View: V } = jest.requireActual('react-native');
  const Ionicons = ({ name, size }: { name: string; size: number }) => R.createElement(V, { testID: `icon-${name}`, style: { width: size, height: size } });
  Ionicons.glyphMap = {};
  return { Ionicons };
});
jest.mock('../components/StatusBarBand', () => ({ ForestStatusBar: () => null, useStatusBarBand: () => undefined }));
jest.mock('../components/roman/RomanAvatar', () => {
  const R = jest.requireActual('react');
  const { View: V } = jest.requireActual('react-native');
  return ({ size }: { size: number }) => R.createElement(V, { style: { width: size, height: size } });
});
jest.mock('../services/sentry', () => ({ captureError: jest.fn(), setSentryUser: jest.fn() }));
jest.mock('../utils/haptics', () => ({ mediumTap: jest.fn(), successTap: jest.fn(), warningTap: jest.fn() }));
jest.mock('../ui/haptics/haptics.service', () => ({ HapticService: { softImpact: jest.fn(), selection: jest.fn(), success: jest.fn(), error: jest.fn() } }));
jest.mock('expo-document-picker', () => ({ getDocumentAsync: jest.fn() }));
jest.mock('../hooks/useCurrentUser', () => ({ useCurrentUser: () => ({ id: 'coach-1', role: 'coach' }) }));
let mockNeeds = true;
const mockPost = jest.fn();
const mockRow = { id: 'i1', code: 'TGP-FRNT234', client_email: 'amy@example.org', created_at: '2026-12-20T10:00:00Z', expires_at: null, max_uses: null, used_count: 0, revoked: false };
jest.mock('../services/api', () => ({
  __esModule: true,
  default: {
    // share_needs_get_paid as growth-project-backend#1383 answers it (src/invite-codes/invite-codes.controller.ts, linkAnswer).
    get: async (url: string) => ({ data: url === '/coaches/me/invite-link' ? { code: 'TGP-LNKK234', url: 'https://app.example.test/join/TGP-LNKK234', share_needs_get_paid: mockNeeds } : [mockRow, { ...mockRow, id: 'i2', accepted_at: '2026-12-21T10:00:00Z' }] }),
    post: (...a: unknown[]) => mockPost(...a),
  },
  coachApi: { listInviteCodes: async () => ({ data: [mockRow] }) },
}));

import InviteShareCard from '../components/coach/setup/InviteShareCard';
import { EmptyStateNoClients } from '../ui/empty-states/EmptyStateNoClients';
import CoachInvitesScreen from '../screens/coach/CoachInvitesScreen';
import BulkInviteScreen from '../screens/coach/BulkInviteScreen';
import InviteCodesScreen from '../screens/coach/InviteCodesScreen';

jest.setTimeout(300000);
type Phone = { width: number; height: number; fontScale: number; clock: number };
const TAB_BAR = 60;
const PHONES: Phone[] = [
  ...[1, 1.3, 2].flatMap((fontScale) => [{ width: 375, height: 667, fontScale, clock: 20 }, { width: 390, height: 844, fontScale, clock: 47 }]),
  { width: 320, height: 568, fontScale: 1, clock: 20 }, { width: 320, height: 568, fontScale: 1.3, clock: 20 }, { width: 360, height: 640, fontScale: 2, clock: 24 },
];
const named = (p: Phone): [string, Phone] => [`${p.width} by ${p.height}, text at ${Math.round(p.fontScale * 100)} percent`, p];
const realWindow = Dimensions.get('window');
const listeners: Record<string, Array<() => void>> = { focus: [], blur: [] };
const nav = {
  navigate: jest.fn(), goBack: jest.fn(), dispatch: jest.fn(), canGoBack: () => true, isFocused: () => true, getState: () => ({ type: 'stack', routes: [], routeNames: [] }), getParent: () => undefined,
  addListener: (name: string, run: () => void) => { listeners[name]?.push(run); return () => { listeners[name] = listeners[name]?.filter((l) => l !== run); }; },
} as never;
const fire = (name: 'focus' | 'blur') => act(async () => { [...listeners[name]].forEach((run) => run()); });

async function show(page: React.ReactElement, p: Phone): Promise<RenderResult> {
  Dimensions.set({ window: { width: p.width, height: p.height, scale: 3, fontScale: p.fontScale } });
  const view = await render(
    <SafeAreaProvider initialMetrics={{ frame: { x: 0, y: 0, width: p.width, height: p.height }, insets: { top: p.clock, bottom: 0, left: 0, right: 0 } }}>
      <NavigationContext.Provider value={nav}>{page}</NavigationContext.Provider>
    </SafeAreaProvider>,
  );
  await act(async () => undefined);
  return view;
}
const lay = (view: RenderResult, p: Phone) => {
  const tree = view.toJSON() as unknown as Part | Part[];
  return onPhone(Array.isArray(tree) ? tree : [tree], { width: p.width, height: p.height - TAB_BAR, fontScale: p.fontScale });
};
const at = (places: Placed[], id: string) => places.find((q) => q.part.props.testID === id)!;
const said = (part: Part | string): string => (typeof part === 'string' ? part : (part.children ?? []).map(said).join(''));
const word = (places: Placed[], text: string) => places.find((q) => q.part.type === 'Text' && said(q.part) === text)!;
const foot = (q: Placed) => q.y + q.height;
/** The block: inside the page's gutters, a button of 48 or more, and its one word whole on one line. */
function whole(places: Placed[], p: Phone) {
  const [block, button, sentence, label] = [at(places, 'share-needs-get-paid'), at(places, 'share-get-paid'), word(places, 'Finish Get paid setup to share your link.'), word(places, 'Get paid')];
  for (const q of [block, button, sentence]) expect([q.x >= 20 - 0.5, q.x + q.width <= p.width - 20 + 0.5]).toEqual([true, true]);
  expect(button.height).toBeGreaterThanOrEqual(48);
  expect(sentence.y).toBeGreaterThanOrEqual(block.y - 0.5);
  expect(foot(sentence)).toBeLessThanOrEqual(button.y + 0.5);
  expect(label.x).toBeGreaterThanOrEqual(button.x);
  expect(label.x + label.width).toBeLessThanOrEqual(button.x + button.width);
  expect(Math.round(label.height)).toBeLessThanOrEqual(Math.ceil(22 * p.fontScale) + 1);
  return { block, button, sentence };
}

beforeEach(() => { mockNeeds = true; mockPost.mockReset(); jest.spyOn(console, 'error').mockImplementation(() => undefined); });
afterEach(() => { jest.restoreAllMocks(); Dimensions.set({ window: realWindow }); });

it.each(PHONES.map(named))('Invite by email, %s: the foot holds the block whole, and the page keeps its room', async (_name, p) => {
  const view = await show(<BulkInviteScreen />, p);
  const places = lay(view, p);
  const { block, button } = whole(places, p);
  expect(foot(button)).toBeLessThanOrEqual(p.height - TAB_BAR);
  // What is left over the foot shows the field in use whole: 150 points of it at least.
  expect([p.fontScale, Math.round(block.y - p.clock) >= 220]).toEqual([p.fontScale, true]);
});

const HINT = 'One per line, or comma / tab separated with optional name and note.';
const WIDE = [1, 1.15, 1.3, 2].map((fontScale) => ({ width: 390, height: 844, fontScale, clock: 47 }));
it.each([...WIDE, PHONES[0]].map(named).flatMap(([name, p]) => [true, false].map((stopped) => [name, stopped, p] as const)))('Invite by email, %s, stopped %s: the foot does not cut the hint in two (COACH-WORDS-M)', async (_name, stopped, p) => {
  mockNeeds = stopped;
  const view = await show(<BulkInviteScreen />, p);
  const places = lay(view, p);
  const [hint, box, top] = [word(places, HINT), at(places, 'bulk-paste-input'), at(places, stopped ? 'share-needs-get-paid' : 'bulk-submit').y];
  expect(foot(hint)).toBeLessThanOrEqual(box.y); // over the box it explains
  expect(p.fontScale < 2 ? foot(hint) <= top : hint.y >= top).toBe(true); // whole in sight, and at 200 percent none of it
});

it.each(PHONES.map(named))('Invites, the empty Clients page, the invite card and the older Codes page, %s: the block stands whole', async (_name, p) => {
  for (const page of [<CoachInvitesScreen key="i" navigation={nav} />, <EmptyStateNoClients key="e" onInvite={jest.fn()} />, <View key="c" style={{ paddingHorizontal: 20 }}><InviteShareCard /></View>, <InviteCodesScreen key="o" navigation={nav} />]) {
    const view = await show(page, p);
    whole(lay(view, p), p);
    await view.unmount();
  }
});

it('Invites: the block stands over the first invite and under the green top', async () => {
  const p = PHONES[1];
  const view = await show(<CoachInvitesScreen navigation={nav} />, p);
  const places = lay(view, p);
  const { block } = whole(places, p);
  expect(block.y).toBeGreaterThan(foot(at(places, 'coach-invites-filter-all')));
  expect(foot(block)).toBeLessThan(at(places, 'invite-row-i1').y);
});

it('Invites: every row keeps its height when its signs go, also an accepted one that has none left', async () => {
  const p = PHONES[1];
  const heights: number[] = [];
  for (const needs of [false, true]) {
    mockNeeds = needs;
    const view = await show(<CoachInvitesScreen navigation={nav} />, p);
    heights.push(...['i1', 'i2'].map((id) => Math.round(at(lay(view, p), `invite-row-${id}`).height)));
    expect(view.queryByTestId('invite-copy-i2') === null).toBe(needs);
    await view.unmount();
  }
  expect(heights.slice(2)).toEqual(heights.slice(0, 2));
});

it('the empty Clients page: the button stands where Share my link stood, when the two sentences take one line each', async () => {
  const p = { ...PHONES[1], width: 430 };
  mockNeeds = false;
  const ready = await show(<EmptyStateNoClients onInvite={jest.fn()} />, p);
  const share = at(lay(ready, p), 'share-code-btn');
  await ready.unmount();
  mockNeeds = true;
  const stopped = await show(<EmptyStateNoClients onInvite={jest.fn()} />, p);
  const paid = at(lay(stopped, p), 'share-get-paid');
  expect([paid.x, paid.y, paid.width]).toEqual([share.x, share.y, share.width]);
});

it('Invite by email: an answer that stands is not brought into view again when the block comes into the foot', async () => {
  const toEnd = jest.spyOn(ScrollView.prototype, 'scrollToEnd').mockImplementation(() => undefined);
  mockNeeds = false;
  mockPost.mockRejectedValue(Object.assign(new Error('x'), { isAxiosError: true, response: { status: 502, data: {} } }));
  const view = await show(<BulkInviteScreen />, PHONES[1]);
  await fireEvent.changeText(view.getByTestId('bulk-paste-input'), 'amy@example.org');
  await fireEvent.press(view.getByTestId('bulk-submit'));
  await waitFor(() => expect(view.getByTestId('bulk-send-failed')).toBeTruthy());
  const stands = (y: number) => fireEvent(view.getByTestId('bulk-send-failed'), 'layout', { nativeEvent: { layout: { x: 24, y, width: 342, height: 120 } } });
  await stands(900);
  expect(toEnd).toHaveBeenCalledTimes(1);
  await fire('blur');
  mockNeeds = true;
  await fire('focus');
  expect(view.getByTestId('share-needs-get-paid')).toBeTruthy();
  await stands(860);
  await stands(900);
  expect(toEnd).toHaveBeenCalledTimes(1);
  expect(view.getByText('Some invites may have gone out. Check the list before you send again.')).toBeTruthy();
});
