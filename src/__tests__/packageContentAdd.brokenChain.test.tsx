/**
 * PACKAGE-CONTENT-M: a time that never comes. "On completion" waits for the workout right before it, so it is offered only
 * when that workout goes out itself. Take the first workout of a chain out and the next one waits for nothing (server
 * drip-trigger.service.ts: the first piece never fires on completion). Every piece behind it then waits for a workout no
 * client gets, and the form must not say "Goes out when the client finishes ...". The real page and form; only the server
 * is a stand-in, and it closes the gap in the order as the real one does.
 */
import React from 'react';
import { Alert } from 'react-native';
import { act, cleanup, fireEvent, render, waitFor } from '@testing-library/react-native';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { SafeAreaProvider } from 'react-native-safe-area-context';

jest.mock('@expo/vector-icons', () => ({ Ionicons: () => null, MaterialIcons: () => null, Feather: () => null }));
// COACH-PACKAGE-PARTS-C-M: the green Masthead paints the status bar on focus; no navigator here.
jest.mock('../components/StatusBarBand', () => ({ ForestStatusBar: () => null, useStatusBarBand: () => undefined }));
jest.mock('../utils/haptics', () => ({ lightTap: jest.fn(), mediumTap: jest.fn(), warningTap: jest.fn(), successTap: jest.fn() }));
jest.mock('../services/sentry', () => ({ captureError: jest.fn() }));
jest.mock('@react-native-community/datetimepicker', () => ({ __esModule: true, default: () => null }));
type Row = { id: string; display_title: string; cadence_kind: string } & Record<string, unknown>;
let mockRows: Row[] = [];
jest.mock('../services/api', () => ({
  __esModule: true,
  coachApi: {},
  default: {
    get: jest.fn(async (url: string) => (url.endsWith('/contents') ? { data: { contents: mockRows } } : url === '/coach/daily-meal-plans' ? { data: [] } : { data: { items: [], next_cursor: null, goal_tags: [], media: [] } })),
    delete: jest.fn(async (url: string) => { mockRows = mockRows.filter((r) => !url.endsWith(`/${r.id}`)).map((r, i) => ({ ...r, display_order: i })); return { data: {} }; }),
  },
}));

import CoachPackageContentsScreen from '../screens/coach/payments/CoachPackageContentsScreen';

const workout = (id: string, display_title: string, cadence_kind: string, display_order: number): Row => ({
  id, package_id: 'pkg1', asset_type: 'workout_plan', asset_id: `plan-${id}`, asset_revision_id: null, display_order, cadence_kind, cadence_payload: {},
  display_title, display_caption: null, created_at: 'a', updated_at: 'b', removed_at: null,
});
let alert: jest.SpyInstance;
let client: QueryClient;
beforeEach(() => {
  mockRows = [workout('w1', 'Leg day', 'immediate', 0), workout('w2', 'Push day', 'on_completion', 1), workout('w3', 'Pull day', 'on_completion', 2)];
  alert = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
  client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
});
afterEach(async () => { await cleanup(); client.clear(); alert.mockRestore(); });

async function openPage() {
  const navigation = { goBack: jest.fn(), navigate: jest.fn(), addListener: () => () => undefined };
  const page = await render(
    <SafeAreaProvider initialMetrics={{ frame: { x: 0, y: 0, width: 390, height: 844 }, insets: { top: 47, bottom: 34, left: 0, right: 0 } }}>
      <QueryClientProvider client={client}>
        <CoachPackageContentsScreen navigation={navigation as never} route={{ params: { packageId: 'pkg1', title: 'Elite' } } as never} />
      </QueryClientProvider>
    </SafeAreaProvider>,
  );
  await waitFor(() => expect(page.queryByTestId('content-list')).toBeTruthy());
  return page;
}
type Page = Awaited<ReturnType<typeof openPage>>;
/** As the coach does it: the bin beside the piece, then Remove. */
async function takeOut(page: Page, id: string) {
  await fireEvent.press(page.getByTestId(`content-row-remove-${id}`));
  const buttons = alert.mock.calls[0][2] as { text: string; onPress?: () => Promise<void> }[];
  await act(async () => { await buttons.find((b) => b.text === 'Remove')?.onPress?.(); });
  await waitFor(() => expect(page.queryByTestId('content-list')).toBeTruthy());
  expect(page.queryByTestId(`content-row-${id}`)).toBeNull();
}
async function addMessage(page: Page) {
  await fireEvent.press(page.getByTestId('content-add-button'));
  await fireEvent.press(page.getByLabelText('Message'));
  await fireEvent.press(page.getByTestId('content-attach-cadence-disclosure'));
}

it('the first workout of a chain is taken out: On completion is not offered behind a workout that never goes out', async () => {
  const page = await openPage();
  await takeOut(page, 'w1');
  await addMessage(page);
  expect(page.queryByLabelText('On completion')).toBeNull();
});

it('and a piece that waits behind such a workout says that nothing sends it, not that it goes out', async () => {
  const page = await openPage();
  await takeOut(page, 'w1');
  await fireEvent.press(page.getByTestId('content-row-edit-w3'));
  expect(page.queryByText('Goes out when the client finishes Push day.')).toBeNull();
  expect(page.getByText('Nothing sends this yet. Pick another time.')).toBeTruthy();
});

it('a whole chain stays as it is: On completion is offered and names the last workout', async () => {
  const page = await openPage();
  await addMessage(page);
  await fireEvent.press(page.getByLabelText('On completion'));
  expect(page.getByText('Goes out when the client finishes Pull day.')).toBeTruthy();
});

it('a workout in the middle taken out: the next one waits for the one before it and still goes out', async () => {
  const page = await openPage();
  await takeOut(page, 'w2');
  await fireEvent.press(page.getByTestId('content-row-edit-w3'));
  expect(page.getByText('Goes out when the client finishes Leg day.')).toBeTruthy();
});
