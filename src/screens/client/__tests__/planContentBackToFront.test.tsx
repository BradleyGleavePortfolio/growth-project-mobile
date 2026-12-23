/**
 * EDGES-C-M, fix round 1: What you unlocked and What your plan includes stay mounted under their tab. A page that said there
 * is nothing yet reads again when its tab comes back to the front, and does not say it while that read runs. The tabs are
 * the real ones.
 */
import React from 'react';
import { Text } from 'react-native';
import { act, render, waitFor } from '@testing-library/react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { NavigationContainer, createNavigationContainerRef } from '@react-navigation/native';
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';

jest.mock('../../../config/featureFlags', () => {
  const real = jest.requireActual('../../../config/featureFlags');
  return { ...real, featureFlags: { ...real.featureFlags, clientBillingV2: true } };
});
jest.mock('../../../services/api', () => ({ __esModule: true, default: { get: jest.fn(async () => ({ data: { name: 'Sam Carter' } })) } }));
const mockDrops = jest.fn();
jest.mock('../../../api/clientPaymentsApi', () => ({
  clientPaymentsApi: { getPurchaseDrops: () => mockDrops(), getPackages: async () => ({ ok: true, data: [] }), getPurchases: async () => ({ ok: true, data: [] }) },
}));

import PurchaseUnpackScreen from '../PurchaseUnpackScreen';
import DeliverablesScreen from '../DeliverablesScreen';

const ready = {
  id: '1', asset_type: 'workout_program', asset_id: 'a', asset_revision_id: null, cadence_kind: 'immediate', display_title: 'Strength base',
  display_caption: null, fire_at: null, fired_at: '2026-05-01T10:00:00Z', status: 'fired', materialised_ref: 'm',
};
const Tab = createBottomTabNavigator();
const nav = createNavigationContainerRef<Record<string, undefined>>();
const open = (Page: React.ComponentType) => render(
  <SafeAreaProvider initialMetrics={{ frame: { x: 0, y: 0, width: 390, height: 844 }, insets: { top: 47, bottom: 34, left: 0, right: 0 } }}>
    <NavigationContainer ref={nav}>
      <Tab.Navigator screenOptions={{ headerShown: false }}>
        <Tab.Screen name="A" component={Page} initialParams={{ purchaseId: 'buy1', packageName: 'Monthly coaching' }} />
        <Tab.Screen name="B">{() => <Text>another tab</Text>}</Tab.Screen>
      </Tab.Navigator>
    </NavigationContainer>
  </SafeAreaProvider>,
);
const go = (name: string) => act(async () => { nav.navigate(name as never); });
const hidden = { includeHiddenElements: true };
const PAGES = [
  ['What you unlocked', PurchaseUnpackScreen, 'Nothing released yet.', 'purchase-unpack-skeleton', 'purchase-unpack-list'],
  ['What your plan includes', DeliverablesScreen, 'No content listed', 'deliverables-skeleton', 'deliverables-list'],
] as const;

beforeEach(() => mockDrops.mockReset());

describe.each(PAGES)('%s', (_n, Page, nothing, lines, list) => {
  it.each([
    ['nothing', []], ['nothing but steps that failed or were canceled', [{ ...ready, status: 'failed' }, { ...ready, id: '2', status: 'canceled' }]],
  ])('opened with %s, then to another tab and back: it reads again, says nothing meanwhile, and shows what came', async (_what, data) => {
    mockDrops.mockResolvedValue({ ok: true, data });
    const v = await open(Page);
    await waitFor(() => expect(v.getByText(nothing)).toBeTruthy());
    await go('B');
    const reads = mockDrops.mock.calls.length;
    let answer: (r: object) => void = () => undefined;
    mockDrops.mockReturnValue(new Promise((r) => { answer = r; }));
    await go('A');
    expect(mockDrops).toHaveBeenCalledTimes(reads + 1);
    expect(v.queryByText(nothing, hidden)).toBeNull();
    expect(v.getByTestId(lines, hidden)).toBeTruthy();
    expect(v.getByText(/^Monthly coaching/)).toBeTruthy();
    await act(async () => { answer({ ok: true, data: [ready] }); });
    expect(v.getByTestId(list)).toBeTruthy();
    expect(v.getByText('Strength base')).toBeTruthy();
  });

  it('opened where the list is not here yet, then to another tab and back: it reads again and shows what came', async () => {
    mockDrops.mockResolvedValue({ ok: false, reason: 'not_configured' });
    const v = await open(Page);
    await waitFor(() => expect(v.queryByTestId(lines, hidden)).toBeNull());
    await go('B');
    const reads = mockDrops.mock.calls.length;
    let answer: (r: object) => void = () => undefined;
    mockDrops.mockReturnValue(new Promise((r) => { answer = r; }));
    await go('A');
    expect(mockDrops).toHaveBeenCalledTimes(reads + 1);
    expect(v.getByTestId(lines, hidden)).toBeTruthy();
    await act(async () => { answer({ ok: true, data: [ready] }); });
    expect(v.getByTestId(list)).toBeTruthy();
  });

  it('a list that is there stays there on the way back', async () => {
    mockDrops.mockResolvedValue({ ok: true, data: [ready] });
    const v = await open(Page);
    await waitFor(() => expect(v.getByText('Strength base')).toBeTruthy());
    await go('B');
    mockDrops.mockReturnValue(new Promise(() => undefined));
    await go('A');
    expect(v.getByText('Strength base')).toBeTruthy();
    expect(v.queryByTestId(lines, hidden)).toBeNull();
  });
});

it.each([
  ['a list', { ok: true, data: [ready] }, 'deliverables-list'], ['nothing listed', { ok: true, data: [] }, 'deliverables-empty'],
  ['no list here', { ok: false, reason: 'not_configured' }, 'deliverables-empty'], ['not loaded', { ok: false, reason: 'error' }, 'deliverables-error'],
])('What your plan includes, %s: pulling the page down reads it again', async (_n, answer, id) => {
  mockDrops.mockResolvedValue(answer);
  const v = await open(DeliverablesScreen);
  await waitFor(() => expect(v.getByTestId(id)).toBeTruthy());
  const reads = mockDrops.mock.calls.length;
  await act(async () => { await v.getByTestId(id).props.refreshControl.props.onRefresh(); });
  expect(mockDrops).toHaveBeenCalledTimes(reads + 1);
});

it('while What your plan includes loads the lines can be seen on the paper, as on the other green pages', async () => {
  mockDrops.mockReturnValue(new Promise(() => undefined));
  const v = await open(DeliverablesScreen);
  const { lightTokens, colors } = jest.requireActual('../../../theme/tokens');
  const drawn = JSON.stringify(v.toJSON());
  expect(v.getByTestId('deliverables-skeleton', hidden)).toBeTruthy();
  expect(drawn).toContain(lightTokens.data.trackLight);
  expect(drawn).not.toContain(colors.cream);
});
