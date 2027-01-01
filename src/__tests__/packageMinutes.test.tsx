/**
 * MSG-TIME-M: a message or a check-in of a package that goes out some minutes after the client joined. The real page and the
 * real form; only the server and the phone's own pickers are stand-ins: what the coach reads and what is sent.
 */
import React from 'react';
import { cleanup, fireEvent, render, waitFor, within } from '@testing-library/react-native';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { SafeAreaProvider } from 'react-native-safe-area-context';

jest.mock('@expo/vector-icons', () => ({ Ionicons: () => null, MaterialIcons: () => null, Feather: () => null }));
jest.mock('../components/StatusBarBand', () => ({ ForestStatusBar: () => null, useStatusBarBand: () => undefined }));
jest.mock('../utils/haptics', () => ({ lightTap: jest.fn(), mediumTap: jest.fn(), warningTap: jest.fn(), successTap: jest.fn() }));
jest.mock('../services/sentry', () => ({ captureError: jest.fn() }));
jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'), useNavigation: () => ({ navigate: jest.fn() }),
}));
const mockGet = jest.fn();
const mockPost = jest.fn();
const mockPatch = jest.fn();
jest.mock('../services/api', () => ({
  __esModule: true,
  coachApi: {},
  default: { get: (...a: unknown[]) => mockGet(...a), post: (...a: unknown[]) => mockPost(...a), patch: (...a: unknown[]) => mockPatch(...a) },
}));
jest.mock('@react-native-community/datetimepicker', () => ({ __esModule: true, default: () => null }));

import CoachPackageContentsScreen from '../screens/coach/payments/CoachPackageContentsScreen';
import { handLine, inOrderOfDays, sentenceOf, timeOf } from '../screens/coach/payments/contents/planWords';
import type { PackageContent } from '../api/packageContentsApi';

const CONTENTS = '/v1/coach/packages/pkg1/contents';
/** What the server of MSG-TIME-BE says beside the pieces; an older one says nothing. */
const CAN = { after_minutes: { min: 1, max: 1440 } };
const AFTER = 'After they join';
const USUAL = ['5 minutes', '15 minutes', '30 minutes', '1 hour', '3 hours'];
const message = (id: string, cadence_kind: PackageContent['cadence_kind'], cadence_payload: PackageContent['cadence_payload'] = {}, asset_id = 'message'): PackageContent => ({
  id, package_id: 'pkg1', asset_type: 'auto_message', asset_id, asset_revision_id: null, display_order: 0, cadence_kind, cadence_payload,
  display_title: null, display_caption: `Words of ${id}`, created_at: 'a', updated_at: 'b', removed_at: null,
});
const minutes = (id: string, after_minutes: number, asset_id?: string) => message(id, 'relative_to_purchase', { after_minutes }, asset_id);

let client: QueryClient;
beforeEach(() => {
  jest.clearAllMocks();
  client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity } } });
  mockPost.mockResolvedValue({ data: {} });
  mockPatch.mockResolvedValue({ data: {} });
});
afterEach(async () => { await cleanup(); client.clear(); });

async function openPage(contents: PackageContent[], can: object = CAN) {
  mockGet.mockImplementation(async (url: string) => ({ data: url === CONTENTS ? { contents, ...can } : [] }));
  const navigation = { goBack: jest.fn(), navigate: jest.fn(), addListener: () => () => undefined };
  const page = await render(
    <SafeAreaProvider initialMetrics={{ frame: { x: 0, y: 0, width: 412, height: 915 }, insets: { top: 24, bottom: 24, left: 0, right: 0 } }}>
      <QueryClientProvider client={client}>
        <CoachPackageContentsScreen navigation={navigation as never} route={{ params: { packageId: 'pkg1', title: 'Elite' } } as never} />
      </QueryClientProvider>
    </SafeAreaProvider>,
  );
  await waitFor(() => expect(page.queryByTestId('content-loading')).toBeNull());
  return page;
}
type Page = Awaited<ReturnType<typeof openPage>>;
const openNew = async (kind: string, can?: object) => {
  const page = await openPage([], can);
  await fireEvent.press(page.getByTestId('content-add-button'));
  await fireEvent.press(page.getByLabelText(kind));
  return page;
};
const openSaved = async (content: PackageContent, can?: object) => {
  const page = await openPage([content], can);
  await fireEvent.press(page.getByTestId(`content-row-edit-${content.id}`));
  return page;
};
const tap = (page: Page, label: string) => fireEvent.press(page.getByLabelText(label));
const chosen = (page: Page, labels: string[]) => labels.filter((label) => page.getByLabelText(label).props.accessibilityState.selected);
const inForm = (page: Page) => within(page.getByTestId('content-attach-form'));
const save = (page: Page) => fireEvent.press(page.getByTestId('content-attach-submit'));
const own = (page: Page) => page.queryByTestId('content-attach-minutes');

it.each(['Message', 'Check-in'])('%s: After they join stands between Right away and On a day, 15 minutes are chosen, and a tap picks another', async (kind) => {
  const page = await openNew(kind);
  const times = within(page.getByTestId('content-attach-cadence-advanced')).getAllByRole('button').map((b) => b.props.accessibilityLabel);
  expect(times.slice(0, 4)).toEqual(['Right away', AFTER, 'On a day', 'On a date']);
  await tap(page, AFTER);
  expect(chosen(page, [...USUAL, 'Own number'])).toEqual(['15 minutes']);
  expect(own(page)).toBeNull(); // no keyboard for the usual ones
  expect(page.queryByTestId('content-attach-time')).toBeNull(); // it has no hour
  expect(inForm(page).getByText('15 minutes after they join.')).toBeTruthy();
  await fireEvent.changeText(page.getByTestId('content-attach-message'), 'Welcome!');
  await tap(page, '1 hour');
  expect(chosen(page, [...USUAL, 'Own number'])).toEqual(['1 hour']);
  expect(inForm(page).getByText('1 hour after they join.')).toBeTruthy();
  await save(page);
  expect(mockPost.mock.calls.map(([, body]) => [body.cadence_kind, body.cadence_payload])).toEqual([['relative_to_purchase', { after_minutes: 60 }]]);
});

it('Own number: what stood there is in the box, 1 to 1440 is saved, anything else says why', async () => {
  const page = await openNew('Message');
  await fireEvent.changeText(page.getByTestId('content-attach-message'), 'Welcome!');
  await tap(page, AFTER);
  await tap(page, 'Own number');
  expect(own(page)!.props.value).toBe('15');
  expect(chosen(page, [...USUAL, 'Own number'])).toEqual(['Own number']);
  for (const wrong of ['', '0', '1441', '4.5']) {
    await fireEvent.changeText(own(page)!, wrong);
    await save(page);
    expect(page.getByText('Pick from 1 minute to 24 hours.')).toBeTruthy();
  }
  expect(mockPost).not.toHaveBeenCalled();
  await fireEvent.changeText(own(page)!, '150');
  expect(inForm(page).getByText('2 hours 30 minutes after they join.')).toBeTruthy();
  await save(page);
  expect(mockPost.mock.calls[0][1].cadence_payload).toEqual({ after_minutes: 150 });
});

it('a saved one opens as it is; back to a day nothing of the minutes is left, and what a check-in asks goes along', async () => {
  const asks = { ask: ['mood'], own: [] };
  const piece = { ...minutes('c1', 45, 'check_in'), cadence_payload: { after_minutes: 45, check_in: asks } };
  let page = await openSaved(piece);
  expect(own(page)!.props.value).toBe('45');
  await save(page);
  expect(mockPatch.mock.calls[0][1]).toMatchObject({ cadence_kind: 'relative_to_purchase' });
  expect(mockPatch.mock.calls[0][1].cadence_payload).toEqual({ after_minutes: 45, check_in: asks });
  await cleanup();
  page = await openSaved(piece);
  await tap(page, 'On a day');
  await save(page);
  expect(mockPatch.mock.calls[1][1].cadence_payload).toEqual({ offset_days: 6, at: '09:00', check_in: asks });
});

it('not for a PDF; and with a server that cannot do it the choice is not there, for a new one nor for a saved one', async () => {
  const pdf = await openNew('PDF');
  await fireEvent.press(pdf.getByTestId('content-attach-cadence-disclosure'));
  expect(pdf.getByLabelText('On a day')).toBeTruthy();
  expect(pdf.queryByLabelText(AFTER)).toBeNull();
  await cleanup();
  const older = await openNew('Message', {});
  expect(older.getByLabelText('On a day')).toBeTruthy();
  expect(older.queryByLabelText(AFTER)).toBeNull();
  await cleanup();
  const day = await openSaved(message('m1', 'relative_to_purchase', { offset_days: 2, at: '09:00' }), {});
  expect(day.queryByLabelText(AFTER)).toBeNull();
});

it('the list reads it in words and puts it between Right away and Day 1, the sooner first', () => {
  expect([1, 5, 15, 60, 61, 90, 120, 180, 1440].map((n) => timeOf(minutes('a', n)))).toEqual([
    '1 minute', '5 minutes', '15 minutes', '1 hour', '1 hour 1 minute', '1 hour 30 minutes', '2 hours', '3 hours', '24 hours',
  ].map((long) => `${long} after they join`));
  expect(sentenceOf(minutes('a', 15))).toBe('15 minutes after they join.');
  const order = [message('day1', 'relative_to_purchase', { offset_days: 0, at: '00:00' }), minutes('hour', 60), minutes('quarter', 15), message('now', 'immediate')];
  expect(inOrderOfDays(order).map(({ id }) => id)).toEqual(['now', 'quarter', 'hour', 'day1']);
});

it('sent by hand to those who have the package already, it waits for no hour today', () => {
  const early = new Date(2026, 11, 30, 7);
  expect(handLine(minutes('a', 15), new Date(2026, 11, 30), early)).toBe('Goes out now.');
});
