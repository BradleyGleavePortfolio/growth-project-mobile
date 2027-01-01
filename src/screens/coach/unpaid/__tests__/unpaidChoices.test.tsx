/**
 * UNPAID-CHOICE-M, points 1, 2 and 4 to 14 (sheet 93, panels 1 to 5): the card on the Home and the page behind it, in real
 * tabs and stacks shaped like CoachNavigator's, with React Native's own Modal on an iPhone's one window at a time. The
 * server is a small one of our own that answers as UNPAID-CHOICE-BE does. Made-up people: coach Sam; Riley, Jordan, Kim.
 */
import React from 'react';
import { AccessibilityInfo, StyleSheet, Text } from 'react-native';
import { createNavigationContainerRef, NavigationContainer, StackActions, useIsFocused } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import { QueryClient } from '@tanstack/react-query';
import { act, fireEvent, render, within } from '@testing-library/react-native';
import { freshPhone, later } from '../../../../testSupport/phoneWindows';
import { reached, type Drawn } from '../../../../testSupport/voiceOver';
import type { ClientsStackParamList, CoachTabParamList } from '../../../../navigation/CoachNavigator';

jest.mock('react-native/Libraries/Modal/Modal', () => jest.requireActual('react-native/Libraries/Modal/Modal'));
jest.mock('react-native/Libraries/Modal/RCTModalHostViewNativeComponent', () => jest.requireActual('../../../../testSupport/phoneWindows').HOST);
jest.mock('react-native-safe-area-context', () => jest.requireActual('react-native-safe-area-context/jest/mock').default);
jest.mock('@expo/vector-icons', () => {
  const { View } = jest.requireActual('react-native');
  return { Ionicons: ({ name }: { name: string }) => <View testID={`icon-${name}`} /> };
});
jest.mock('../../../../ui/haptics/haptics.service', () => ({
  HapticService: { selection: jest.fn(), softImpact: jest.fn(), mediumImpact: jest.fn(), lightImpact: jest.fn(), success: jest.fn(), warning: jest.fn(), error: jest.fn() },
}));
const mockGet = jest.fn();
const mockPost = jest.fn();
jest.mock('../../../../services/api', () => ({
  __esModule: true, default: { get: (...a: unknown[]) => mockGet(...a), post: (...a: unknown[]) => mockPost(...a) }, coachApi: { getClients: jest.fn() },
}));
const mockSession = { now: 1 };
jest.mock('../../../../services/sessionFence', () => ({ sessionGeneration: () => mockSession.now }));

import { registerBlockSyncClient } from '../../../../lib/blockSync';
import { useCoachStore } from '../../../../store/coachStore';
import { colors, semantic } from '../../../../theme/tokens';
import { attachPushNavigator, routeInAppNotification, routePushTap, setPushSession, __resetPushTapRouterForTests } from '../../../../services/pushTapRouter';

type Row = ReturnType<typeof row>;
const row = (id: string, client_name: string | null, more: object = {}) => ({
  id, client_id: `client-${id}`, client_name, plan_name: 'Strength Coaching', amount_cents: 7900 as number | null, currency: 'usd',
  unpaid_since: '2026-12-18T17:00:00.000Z', closed_since: '2026-12-28T17:00:00.000Z', plan_ended: false, free_plan_names: ['Getting started'], state: 'waiting', ...more,
});
const RILEY = row('riley', 'Riley Hart');
const JORDAN = row('jordan', 'Jordan Lee', { plan_name: 'Marathon Block', amount_cents: 12900, unpaid_since: '2026-12-19T17:00:00.000Z' });
const KIM = row('kim', 'Kim Avery', { state: 'removing' });
const LIST = '/v1/coach/unpaid-choices';

/** The server: who waits, and what a choice does. `rows` may be changed by the test (Riley pays, Sam chose elsewhere). */
let rows: Row[] = [];
const waiting = () => rows.filter((r) => r.state === 'waiting');
const chosen = async (url: string, { choice }: { choice: string }) => {
  const r = rows.find(({ id }) => url === `${LIST}/${id}`)!;
  rows = rows.filter((other) => other !== r);
  const { id, client_id, client_name, plan_name, free_plan_names } = r;
  return { data: { id, choice, client_id, client_name, plan_name, free_plan_names, plan_ended: choice === 'remove' || r.plan_ended, chosen_at: '2026-12-29T09:00:00.000Z', left: waiting().length } };
};
const refusal = (status: number, code?: string) => ({ response: { status, data: { code, message: 'Never shown' } } });
const OFFLINE = new Error('Network Error');
const RED = new RegExp([colors.error, semantic.danger.fg, semantic.danger.border].join('|'), 'i');
/** An answer that comes when the test says so. */
const held = () => {
  let yes: (v: unknown) => void = () => undefined; let no: (e: unknown) => void = () => undefined;
  const answer = new Promise((a, b) => { yes = a; no = b; });
  return { answer, yes: (v: unknown) => act(async () => { yes(v); }), no: (e: unknown) => act(async () => { no(e); }) };
};

const Tab = createBottomTabNavigator<CoachTabParamList>();
const Clients = createNativeStackNavigator<ClientsStackParamList>();
const ref = createNavigationContainerRef<CoachTabParamList>();
let pull: (on: boolean) => void;
/* eslint-disable @typescript-eslint/no-var-requires */
const Home = () => {
  const { UnpaidCard } = require('../../home-v11/UnpaidCard');
  const [pulled, setPulled] = React.useState(false);
  pull = setPulled;
  return <UnpaidCard focused={useIsFocused()} pulled={pulled} />;
};
const Other = () => <Text>another page</Text>;
const ClientsTab = () => (
  <Clients.Navigator screenOptions={{ headerShown: false }}>
    <Clients.Screen name="ClientsList" component={Other} />
    <Clients.Screen name="NotificationCenter" component={Other} />
    <Clients.Screen name="CoachSafetyAlert" component={Other} />
    <Clients.Screen name="UnpaidChoices" getComponent={() => require('../UnpaidChoicesScreen').default} />
  </Clients.Navigator>
);
/* eslint-enable @typescript-eslint/no-var-requires */
type View = Awaited<ReturnType<typeof render>>;
let view: View;
async function app() {
  view = await render(
    <NavigationContainer ref={ref}>
      <Tab.Navigator screenOptions={{ headerShown: false }} backBehavior="history">
        <Tab.Screen name="CommandCenter" component={Home} />
        <Tab.Screen name="ClientsStack" component={ClientsTab} />
      </Tab.Navigator>
    </NavigationContainer>,
  );
  await later(0);
}
const here = () => [ref.getRootState().routes[ref.getRootState().index].name, ref.getCurrentRoute()?.name];
const HOME = ['CommandCenter', 'CommandCenter'];
const PAGE = ['ClientsStack', 'UnpaidChoices'];
const words = (id: string) => within(view.getByTestId(id)).queryAllByText(/./).map((t) => [t.props.children].flat().join(''));
const label = (id: string) => view.getByTestId(id).props.accessibilityLabel;
const press = async (id: string) => { await fireEvent.press(view.getByTestId(id)); await later(0); };
const back = async () => { await act(async () => ref.goBack()); await later(400); };
const has = (id: string) => view.queryByTestId(id) !== null;
const reads = () => mockGet.mock.calls.filter(([url]) => url === LIST).length;
const said = () => jest.mocked(AccessibilityInfo.announceForAccessibilityWithOptions).mock.calls.map(([w]) => w);
/** From the Home by its card, and past the first second of the page. */
const openFromHome = async () => { await app(); await press('home-unpaid'); await later(1100); };
const openSheet = async () => { await press('unpaid-remove'); await later(1100); };
const remove = async () => { await openSheet(); await press('unpaid-sheet-remove'); await later(400); };
const client = (id: string) => ({ id, firstName: id, lastName: '', status: 'active' }) as never;

beforeEach(() => {
  freshPhone();
  jest.clearAllMocks();
  mockSession.now = 1;
  rows = [RILEY];
  mockGet.mockImplementation(async () => ({ data: { total: rows.length, items: rows } }));
  mockPost.mockImplementation(chosen);
  useCoachStore.setState({ clients: [client('client-riley'), client('client-jordan')], filterStatus: 'active' });
  __resetPushTapRouterForTests();
});
afterEach(async () => { await view?.unmount(); jest.useRealTimers(); });

describe('the card on the Home', () => {
  it('point 1: one waits: the first name, and the whole card is one button that opens the page', async () => {
    await app();
    expect(words('home-unpaid')).toEqual(["Riley's plan is unpaid", 'Choose what happens next']);
    expect(view.getByTestId('home-unpaid').props).toMatchObject({ accessibilityRole: 'button', accessibilityLabel: "Riley's plan is unpaid. Choose what happens next" });
    await press('home-unpaid');
    expect(here()).toEqual(PAGE);
  });
  it('point 1: several wait: the number, and one that is being removed does not count', async () => {
    rows = [RILEY, JORDAN, KIM];
    await app();
    expect(label('home-unpaid')).toBe('2 unpaid plans. Choose what happens next');
    expect(words('home-unpaid')).toEqual(['2', '2 unpaid plans', 'Choose what happens next']);
  });
  it('point 1: only one that is being removed: no card', async () => {
    rows = [KIM];
    await app();
    expect(view.toJSON()).not.toBeNull();
    expect(has('home-unpaid')).toBe(false);
  });
  it.each([
    ['nobody waits', async () => ({ data: { total: 0, items: [] } })],
    ['a 404', async () => { throw refusal(404); }],
    ['a 403', async () => { throw refusal(403); }],
    ['no signal', async () => { throw OFFLINE; }],
    ['a page of a hotel', async () => ({ data: '<html>' })],
    ['no list in it', async () => ({ data: { total: 1 } })],
    ['nothing in it', async () => ({ data: null })],
    ['a row without a name of the plan', async () => ({ data: { total: 2, items: [RILEY, { ...JORDAN, plan_name: null }] } })],
    ['a row without a free package', async () => ({ data: { total: 1, items: [{ ...RILEY, free_plan_names: [] }] } })],
    ['a row in a state nobody knows', async () => ({ data: { total: 1, items: [{ ...RILEY, state: 'soon' }] } })],
  ])('point 2: %s: no card, no gap and no word', async (_, answer) => {
    mockGet.mockImplementation(answer as never);
    await app();
    expect(reads()).toBe(1);
    expect(view.queryAllByText(/unpaid|Choose|loaded/i)).toEqual([]);
    expect(has('home-unpaid')).toBe(false);
  });
  it('point 2: read on opening, on each return and with a pull, by no clock; a read that fails takes the card away', async () => {
    await app();
    await later(600_000);
    expect(reads()).toBe(1);
    await act(async () => ref.navigate('ClientsStack')); await act(async () => ref.navigate('CommandCenter')); await later(0);
    expect([reads(), has('home-unpaid')]).toEqual([2, true]);
    mockGet.mockRejectedValue(OFFLINE);
    await act(async () => pull(true)); await act(async () => pull(false)); await later(0);
    expect([reads(), has('home-unpaid')]).toEqual([3, false]);
  });
});

describe('the page', () => {
  it('point 4: one waits: straight to that client, the two sentences of the owner, neither marked as the better one', async () => {
    await openFromHome();
    expect(words('unpaid-client-riley')).toEqual([
      "Riley's plan is unpaid", 'Strength Coaching, $79',
      'Unpaid since December 18. On December 28 the plan closed for Riley Hart by itself. Getting started is still open.',
      'Remove them from the active client roster?', 'Ends both plans. No card is charged later.',
      'Keep them on the Getting started plan?', 'Ends this alert. If Riley pays later, Strength Coaching opens again.',
      'Everything Riley logged stays, whichever you choose.',
    ]);
    const look = (id: string) => StyleSheet.flatten(view.getByTestId(id).props.style);
    expect(look('unpaid-remove')).toEqual(look('unpaid-keep'));
    expect(reached(view.getByTestId('unpaid-client-riley') as unknown as Drawn).filter(({ role }) => role === 'button').map(({ says }) => says)).toEqual([
      'Back', 'Remove them from the active client roster? Ends both plans. No card is charged later.',
      'Keep them on the Getting started plan? Ends this alert. If Riley pays later, Strength Coaching opens again.',
    ]);
  });
  it('point 5: several wait: the list in the order of the server, a client behind each row, Back to the list and then to the Home', async () => {
    rows = [RILEY, JORDAN, KIM];
    await openFromHome();
    expect(words('unpaid-list')).toEqual([
      'Unpaid plans', '2 clients', 'Choose what happens next, one client at a time.',
      'Riley Hart', 'Strength Coaching, $79', 'Unpaid since December 18', 'Jordan Lee', 'Marathon Block, $129', 'Unpaid since December 19',
      'Kim Avery', 'Strength Coaching, $79', 'Being removed',
    ]);
    expect(view.getByTestId('unpaid-row-kim').props.accessibilityRole).toBeUndefined();
    await press('unpaid-row-kim');
    expect(has('unpaid-list')).toBe(true);
    await press('unpaid-row-jordan');
    expect(words('unpaid-client-jordan').slice(0, 2)).toEqual(["Jordan's plan is unpaid", 'Marathon Block, $129']);
    await back();
    expect([has('unpaid-list'), ...here()]).toEqual([true, ...PAGE]);
    await back();
    expect(here()).toEqual(HOME);
  });
  it('point 5: from the bell Back leads to the bell', async () => {
    await app();
    await act(async () => ref.navigate('ClientsStack', { screen: 'NotificationCenter', initial: false }));
    setPushSession({ kind: 'app', userId: 'sam', role: 'coach' });
    const off = attachPushNavigator(ref as never);
    await act(async () => { expect(routeInAppNotification('UnpaidChoices')).toBe(true); });
    await later(0);
    expect([has('unpaid-client-riley'), ...here()]).toEqual([true, ...PAGE]);
    await back();
    expect(here()).toEqual(['ClientsStack', 'NotificationCenter']);
    off();
  });
  it('point 5: from the bell, one of two answered: Done leads to the list and Back still to the bell', async () => {
    rows = [RILEY, JORDAN];
    await app();
    await act(async () => ref.navigate('ClientsStack', { screen: 'NotificationCenter', initial: false }));
    await act(async () => ref.navigate('ClientsStack', { screen: 'UnpaidChoices', initial: false }));
    await later(0);
    await press('unpaid-row-riley'); await later(1100);
    await press('unpaid-keep');
    await press('unpaid-done');
    expect([has('unpaid-list'), ...here()]).toEqual([true, ...PAGE]);
    await back();
    expect(here()).toEqual(['ClientsStack', 'NotificationCenter']);
  });
  it('point 6: a plan that has ended can be bought again and never comes back by a payment', async () => {
    rows = [{ ...RILEY, plan_ended: true }];
    await openFromHome();
    expect(words('unpaid-remove')).toEqual(['Remove them from the active client roster?', 'Ends Getting started too. No card is charged later.']);
    expect(words('unpaid-keep')).toEqual(['Keep them on the Getting started plan?', 'Ends this alert. Strength Coaching has ended. Riley can buy it again.']);
    await openSheet();
    expect(words('unpaid-sheet')).toContain('Strength Coaching has ended. No card is charged for it later.');
    await press('unpaid-sheet-back'); await later(400);
    await press('unpaid-keep');
    expect(words('unpaid-answer')).toEqual(['Riley stays on Getting started', 'No more alerts about this plan', 'Strength Coaching has ended. Riley can buy it again.', 'Done']);
  });
});

describe('the choice', () => {
  it('point 8: Remove asks first, in four short lines, and nothing is sent before its button', async () => {
    await openFromHome();
    await openSheet();
    expect(words('unpaid-sheet')).toEqual([
      'Remove Riley Hart?', 'Riley leaves your active client roster and moves to Archived.', 'Getting started ends today and cannot be given to Riley again.',
      'Strength Coaching ends today. No card is charged for it later.', 'Everything Riley logged stays.', 'Remove Riley', 'Go back',
    ]);
    const { accessibilityViewIsModal, onAccessibilityEscape } = view.getByTestId('unpaid-sheet').props;
    expect([accessibilityViewIsModal, typeof onAccessibilityEscape]).toEqual([true, 'function']);
    await press('unpaid-sheet-back'); await later(400);
    expect([has('unpaid-sheet'), has('unpaid-client-riley'), mockPost.mock.calls.length]).toEqual([false, true, 0]);
    await openSheet();
    await fireEvent.press(view.getByTestId('unpaid-scrim', { includeHiddenElements: true })); await later(400); // a screen reader has "Go back"
    expect([has('unpaid-sheet'), mockPost.mock.calls.length]).toEqual([false, 0]);
  });
  it.each([150, 300, 600, 900])('point 8: two quick taps remove nobody: a second one after %s ms is dropped and not kept', async (ms) => {
    await openFromHome();
    await press('unpaid-remove');
    await later(ms);
    await press('unpaid-sheet-remove');
    await later(5000);
    expect([mockPost.mock.calls.length, has('unpaid-sheet')]).toEqual([0, true]);
    await press('unpaid-sheet-back'); await later(400);
    await press('unpaid-remove'); await later(300); // it counts anew each time it comes up
    await press('unpaid-sheet-remove');
    expect(mockPost).not.toHaveBeenCalled();
    await later(800);
    await press('unpaid-sheet-remove');
    expect(mockPost.mock.calls).toEqual([[`${LIST}/riley`, { choice: 'remove' }]]);
  });
  it('point 8: the second tap on a row of the list does not choose Keep', async () => {
    rows = [RILEY, JORDAN];
    await openFromHome();
    await press('unpaid-row-riley');
    await press('unpaid-keep');
    expect(mockPost).not.toHaveBeenCalled();
  });
  it('point 9: Keep goes out at once and says how the plan comes back', async () => {
    await openFromHome();
    await press('unpaid-keep');
    expect(mockPost.mock.calls).toEqual([[`${LIST}/riley`, { choice: 'keep' }]]);
    expect(words('unpaid-answer')).toEqual(['Riley stays on Getting started', 'No more alerts about this plan', 'If Riley pays later, Strength Coaching opens again by itself.', 'Done']);
    expect(said()).toEqual(['Saving your choice', 'Riley stays on Getting started. No more alerts about this plan. If Riley pays later, Strength Coaching opens again by itself.']);
  });
  it.each([['unpaid-keep', 'Saving your choice', 'icon-chevron-forward'], ['unpaid-remove', 'Removing Riley', 'icon-chevron-forward']])('point 10: on its way both rest, %s shows it, a second tap sends nothing', async (id, says) => {
    const wire = held();
    mockPost.mockReturnValue(wire.answer);
    await openFromHome();
    if (id === 'unpaid-keep') await press(id); else await remove();
    expect(view.getByTestId(id).props).toMatchObject({ accessibilityLabel: says, accessibilityState: { disabled: true, busy: true } });
    const other = id === 'unpaid-keep' ? 'unpaid-remove' : 'unpaid-keep';
    expect(view.getByTestId(other).props.accessibilityState).toEqual({ disabled: true, busy: false });
    expect([within(view.getByTestId(id)).queryByTestId('icon-chevron-forward'), !!within(view.getByTestId(other)).queryByTestId('icon-chevron-forward')]).toEqual([null, true]);
    await press(id); await press(other); await later(1100);
    expect([mockPost.mock.calls.length, has('unpaid-sheet')]).toEqual([1, false]);
    await wire.yes(await chosen(`${LIST}/riley`, { choice: id === 'unpaid-keep' ? 'keep' : 'remove' }));
    expect(has('unpaid-answer')).toBe(true);
  });
  it('point 10, attack a: the page was left before the answer came: the Home hears it and reads again', async () => {
    const wire = held();
    mockPost.mockReturnValue(wire.answer);
    await openFromHome();
    await press('unpaid-keep');
    await back();
    expect([here(), has('home-unpaid')]).toEqual([HOME, true]);
    const before = reads();
    await wire.yes(await chosen(`${LIST}/riley`, { choice: 'keep' }));
    expect([has('home-unpaid'), reads(), here()]).toEqual([false, before + 1, HOME]);
  });
  it('point 11: after Remove: what ended, Done to the Home, and the card is gone without a pull', async () => {
    await openFromHome();
    await remove();
    expect(has('unpaid-sheet')).toBe(false);
    expect(words('unpaid-answer')).toEqual(['Riley is off your active roster', 'Both plans have ended', 'No card is charged later. What Riley logged stays.', 'Done']);
    expect(view.getAllByRole('button').filter((b) => within(view.getByTestId('unpaid-answer')).queryAllByRole('button').includes(b))).toHaveLength(1);
    mockGet.mockReturnValue(new Promise(() => undefined)); // before anybody could read anew
    await press('unpaid-done'); await later(400);
    expect([here(), has('home-unpaid')]).toEqual([HOME, false]);
  });
  it('point 11: opened by the push, not from the card: Done leads to the Home all the same', async () => {
    await app();
    await act(async () => ref.navigate('ClientsStack', { screen: 'UnpaidChoices', initial: false }));
    await later(1100);
    await press('unpaid-keep');
    await press('unpaid-done'); await later(400);
    expect([here(), has('home-unpaid')]).toEqual([HOME, false]);
  });
  it('point 11: somebody still waits: Done leads to the list, and the Home counts one less', async () => {
    rows = [RILEY, JORDAN, row('ana', 'Ana Ruiz')];
    await openFromHome();
    await press('unpaid-row-riley'); await later(1100);
    await press('unpaid-keep');
    await press('unpaid-done');
    expect(words('unpaid-list')).toEqual(expect.arrayContaining(['2 clients', 'Jordan Lee', 'Ana Ruiz']));
    expect(words('unpaid-list')).not.toContain('Riley Hart');
    await back();
    expect([here(), label('home-unpaid')]).toEqual([HOME, '2 unpaid plans. Choose what happens next']);
  });
  it.each([
    [409, 'PAID_MEANWHILE', ['Riley has paid', 'Nothing was changed', 'Strength Coaching is open again.', 'Done']],
    [409, 'CHOICE_ALREADY_MADE', ['Already chosen', 'A choice for Riley was made before. Nothing was changed now.', 'Done']],
    [404, 'UNPAID_CHOICE_NOT_FOUND', ['No unpaid plans', 'There is nothing to choose right now.', 'Done']],
    [503, 'REMOVE_PENDING', ['Riley is being removed', 'The payments are still being stopped. This finishes by itself.', 'Done']],
  ])('point 12: %s %s in plain words, nothing red, the list is read anew and Done leads on', async (status, code, says) => {
    mockPost.mockRejectedValue(refusal(status, code));
    await openFromHome();
    const before = reads();
    await remove();
    expect(words('unpaid-answer')).toEqual(says);
    expect(JSON.stringify(view.toJSON())).not.toMatch(RED);
    expect(reads()).toBeGreaterThan(before);
    rows = code === 'REMOVE_PENDING' ? [{ ...RILEY, state: 'removing' }] : [];
    await press('unpaid-done'); await later(400);
    expect([here(), has('home-unpaid')]).toEqual([HOME, false]);
  });
  it('point 12: no longer there while others wait: "No unpaid plans" would not be true, and Done leads to the list', async () => {
    rows = [RILEY, JORDAN];
    mockPost.mockRejectedValue(refusal(404, 'UNPAID_CHOICE_NOT_FOUND'));
    await openFromHome();
    await press('unpaid-row-riley'); await later(1100);
    rows = [JORDAN];
    await press('unpaid-keep');
    expect(words('unpaid-answer')).toEqual(['Nothing was changed', 'There is nothing to choose for Riley right now.', 'Done']);
    await press('unpaid-done');
    expect(words('unpaid-list')).toEqual(expect.arrayContaining(['1 client', 'Jordan Lee']));
  });
  it.each([
    ['a 502 of Stripe', refusal(502, 'STRIPE_UNREACHABLE'), 'Nothing was changed. Try again in a minute.'],
    ['a lost connection', OFFLINE, 'No answer came. Check your connection and try again.'],
    ['a server that broke off', refusal(500), 'No answer came. Check your connection and try again.'],
    ['a refusal without a code', refusal(429), 'Nothing was changed. Try again in a minute.'],
  ])('point 12: %s keeps the page, says so over the choices, and the same tap can be made again', async (_, error, says) => {
    mockPost.mockRejectedValueOnce(error);
    await openFromHome();
    await press('unpaid-keep');
    expect(words('unpaid-client-riley')).toHaveLength(9);
    expect(words('unpaid-client-riley').indexOf(says)).toBe(3); // right over the two choices
    expect(said().filter((w) => w === says)).toHaveLength(1);
    await press('unpaid-keep');
    expect([mockPost.mock.calls.length, has('unpaid-answer')]).toEqual([2, true]);
  });
  it('point 12: the list could not be read: words, and Try again reads it', async () => {
    mockGet.mockRejectedValue(OFFLINE);
    await app();
    await act(async () => ref.navigate('ClientsStack', { screen: 'UnpaidChoices', initial: false })); await later(0);
    expect(words('unpaid-failed')).toEqual(['Unpaid plans', 'Unpaid plans could not be loaded.', 'Try again']);
    mockGet.mockImplementation(async () => ({ data: { total: 1, items: rows } }));
    await press('unpaid-error-retry');
    expect(has('unpaid-client-riley')).toBe(true);
  });
  it('point 13: after Remove the client is off the active list everywhere; after Keep nobody goes', async () => {
    const cache = new QueryClient();
    const again = jest.spyOn(cache, 'invalidateQueries');
    registerBlockSyncClient(cache);
    await openFromHome();
    await press('unpaid-keep');
    expect([useCoachStore.getState().clients.map((c) => c.id), again.mock.calls.length]).toEqual([['client-riley', 'client-jordan'], 0]);
    await view.unmount();
    rows = [RILEY];
    await openFromHome();
    await remove();
    expect([useCoachStore.getState().clients.map((c) => c.id), again.mock.calls]).toEqual([['client-jordan'], [[{ queryKey: ['coach', 'dm-roster'] }]]]);
  });
});

describe('the bell and the push', () => {
  const signIn = () => act(async () => setPushSession({ kind: 'app', userId: 'sam', role: 'coach' }));
  it('point 14: from a cold start the tap waits for the coach and opens the page over the list of clients', async () => {
    routePushTap('UnpaidChoices', undefined, 'push-1');
    await app();
    const off = attachPushNavigator(ref as never);
    await signIn(); await later(0);
    expect([has('unpaid-client-riley'), ...here()]).toEqual([true, ...PAGE]);
    await back();
    expect(here()).toEqual(['ClientsStack', 'ClientsList']);
    off();
  });
  it('point 14, attack c: nobody waits any more when the push is tapped: W17, a way back, nothing red', async () => {
    rows = [];
    await app();
    const off = attachPushNavigator(ref as never);
    await signIn();
    await act(async () => { routePushTap('UnpaidChoices', undefined, 'push-2'); }); await later(0);
    expect(words('unpaid-nobody')).toEqual(['No unpaid plans', 'There is nothing to choose right now.']);
    expect(within(view.getByTestId('unpaid-nobody')).getByLabelText('Back')).toBeTruthy();
    expect(JSON.stringify(view.toJSON())).not.toMatch(RED);
    off();
  });
  it('point 14: another push that comes while a client of the list is open opens its page', async () => {
    rows = [RILEY, JORDAN];
    await openFromHome();
    await press('unpaid-row-riley');
    await act(async () => ref.dispatch({ ...StackActions.popToTop(), target: ref.getRootState().routes.find((r) => r.name === 'ClientsStack')?.state?.key }));
    expect(here()).toEqual(['ClientsStack', 'ClientsList']); // the tab of the clients, tapped again
  });
});

describe('attacks', () => {
  it('a: the coach signed out before the answer: no list, no roster and no page hears of it', async () => {
    const wire = held();
    mockPost.mockReturnValue(wire.answer);
    await openFromHome();
    await remove();
    mockSession.now += 1;
    const before = reads();
    await wire.yes(await chosen(`${LIST}/riley`, { choice: 'remove' }));
    expect([has('unpaid-answer'), reads(), useCoachStore.getState().clients.length]).toEqual([false, before, 2]);
  });
  it('a: the answer comes after 60 seconds, or never: the page waits and sends nothing by itself', async () => {
    const wire = held();
    mockPost.mockReturnValue(wire.answer);
    await openFromHome();
    await press('unpaid-keep');
    await later(60_000);
    expect([mockPost.mock.calls.length, label('unpaid-keep')]).toEqual([1, 'Saving your choice']);
    await wire.no(OFFLINE);
    expect([mockPost.mock.calls.length, view.queryAllByText('No answer came. Check your connection and try again.').length]).toEqual([1, 1]);
  });
  it('b: Remove for Riley, then at once Keep for Jordan: no word of one on the page of the other', async () => {
    const [one, two] = [held(), held()];
    rows = [RILEY, JORDAN];
    mockPost.mockReturnValueOnce(one.answer).mockReturnValueOnce(two.answer);
    await openFromHome();
    await press('unpaid-row-riley'); await later(1100);
    await remove();
    await back();
    await press('unpaid-row-jordan'); await later(1100);
    expect(view.getByTestId('unpaid-keep').props.accessibilityState).toEqual({ disabled: false, busy: false });
    await press('unpaid-keep');
    await one.no(refusal(502, 'STRIPE_UNREACHABLE'));
    expect(words('unpaid-client-jordan').join(' ')).not.toMatch(/Riley|Nothing was changed/);
    await two.yes(await chosen(`${LIST}/jordan`, { choice: 'keep' }));
    expect(words('unpaid-answer')[0]).toBe('Jordan stays on Getting started');
    await press('unpaid-done');
    await press('unpaid-row-riley');
    expect(words('unpaid-client-riley')).toContain('Nothing was changed. Try again in a minute.');
  });
  it("b: Riley is removed while Jordan's page is open: that page stands as it stood, and nothing of Riley is said on it", async () => {
    const wire = held();
    rows = [RILEY, JORDAN];
    mockPost.mockReturnValueOnce(wire.answer);
    await openFromHome();
    await press('unpaid-row-riley'); await later(1100);
    await remove();
    await back();
    await press('unpaid-row-jordan'); await later(1100);
    const [stood, saidBefore] = [words('unpaid-client-jordan'), said().length];
    await wire.yes(await chosen(`${LIST}/riley`, { choice: 'remove' }));
    expect([has('unpaid-answer'), words('unpaid-client-jordan'), said().length]).toEqual([false, stood, saidBefore]);
    await back();
    expect(words('unpaid-list')).toEqual(expect.arrayContaining(['1 client', 'Jordan Lee']));
    expect(words('unpaid-list')).not.toContain('Riley Hart');
  });
  it('c: Riley pays while the sheet is open: Riley has paid, and nothing was changed', async () => {
    await openFromHome();
    await openSheet();
    rows = [];
    mockPost.mockRejectedValue(refusal(409, 'PAID_MEANWHILE'));
    await press('unpaid-sheet-remove'); await later(400);
    expect([words('unpaid-answer')[0], useCoachStore.getState().clients.length]).toEqual(['Riley has paid', 2]);
  });
  it('d: no name: "This client" on the card, on the page and in the sheet', async () => {
    rows = [{ ...RILEY, client_name: '  ' }];
    await openFromHome();
    expect(words('unpaid-client-riley').slice(0, 3)).toEqual(["This client's plan is unpaid", 'Strength Coaching, $79', 'Unpaid since December 18. On December 28 the plan closed for this client by itself. Getting started is still open.']);
    await openSheet();
    expect(words('unpaid-sheet').slice(0, 2)).toEqual(['Remove this client?', 'This client leaves your active client roster and moves to Archived.']);
  });
});
