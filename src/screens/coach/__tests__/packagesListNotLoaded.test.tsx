/**
 * PACKAGE-CONTENT-M part j: the coach's list of packages. A list that did not load is not an empty list: the page says
 * what failed and offers Try again, never "No packages yet". Known packages stay under the error line.
 */
import React from 'react';
import { act, fireEvent, render, waitFor } from '@testing-library/react-native';

jest.mock('@expo/vector-icons', () => ({ Ionicons: () => null }));
jest.mock('../../../components/StatusBarBand', () => ({ ForestStatusBar: () => null }));
jest.mock('../../../lib/analytics', () => ({ track: jest.fn() }));
jest.mock('../../../utils/haptics', () => ({ mediumTap: jest.fn() }));
const mockList = jest.fn();
jest.mock('../../../api/packagesApi', () => ({ coachPackagesApi: { list: () => mockList() } }));

import CoachPackagesListScreen from '../payments/CoachPackagesListScreen';

const NO_SIGNAL = 'The service could not be reached. Check your connection and try again.';
const pack = (title: string) => ({ id: title, title, status: 'active', priceCents: 14900, currency: 'usd', billingInterval: 'monthly', intervalCount: 1, subscriberCount: 2, monthlyRevenueCents: 29800 });
const noSignal = () => Promise.reject(Object.assign(new Error('Network Error'), { code: 'ERR_NETWORK' }));
const later = () => { let answer: (titles: string[]) => void = () => undefined; const read = new Promise((r) => { answer = (t) => r({ data: t.map(pack) }); }); return { read, answer }; };

let focus: () => void;
async function open() {
  const navigation = { goBack: jest.fn(), navigate: jest.fn(), addListener: (_e: string, cb: () => void) => { focus = cb; return () => undefined; } };
  const page = await render(<CoachPackagesListScreen navigation={navigation as never} />);
  return page;
}
const back = () => act(async () => { focus(); });
beforeEach(() => mockList.mockReset());

it('opened without a signal it says so with Try again, not "No packages yet", and Try again reads the list', async () => {
  mockList.mockImplementation(noSignal);
  const page = await open();
  expect(await page.findByText(NO_SIGNAL)).toBeTruthy();
  expect(page.queryByText('No packages yet')).toBeNull();
  expect(page.queryByText('Create your first package')).toBeNull();
  mockList.mockResolvedValue({ data: [pack('Twelve weeks')] });
  await fireEvent.press(page.getByLabelText('Try again'));
  expect(await page.findByText('Twelve weeks')).toBeTruthy();
  expect(page.queryByText(NO_SIGNAL)).toBeNull();
});

it('known packages stay on the page with the error line above them', async () => {
  mockList.mockResolvedValueOnce({ data: [pack('Twelve weeks')] });
  const page = await open();
  await page.findByText('Twelve weeks');
  const again = later();
  mockList.mockReturnValueOnce(again.read);
  await back();
  expect(page.getByText('Twelve weeks')).toBeTruthy(); // also while the list is read again
  await act(async () => again.answer(['Twelve weeks']));
  mockList.mockImplementation(noSignal);
  await back();
  expect(page.getByText(NO_SIGNAL)).toBeTruthy();
  expect(page.getByText('Twelve weeks')).toBeTruthy();
  expect(page.queryByLabelText('Try again')).toBeNull();
});

it('a coach without packages reads "No packages yet", and it is not said while the list is read again', async () => {
  mockList.mockResolvedValueOnce({ data: [] });
  const page = await open();
  expect(await page.findByText('No packages yet')).toBeTruthy();
  const again = later();
  mockList.mockReturnValueOnce(again.read);
  await back();
  expect(page.queryByText('No packages yet')).toBeNull();
  await act(async () => again.answer(['Made on another tab']));
  expect(page.getByText('Made on another tab')).toBeTruthy();
});

it('an old answer that comes late does not replace the newest one', async () => {
  const [first, second] = [later(), later()];
  mockList.mockReturnValueOnce(first.read).mockReturnValueOnce(second.read);
  const page = await open();
  await back();
  await act(async () => second.answer(['Twelve weeks']));
  await act(async () => first.answer([]));
  await waitFor(() => expect(page.getByText('Twelve weeks')).toBeTruthy());
  expect(page.queryByText('No packages yet')).toBeNull();
});

it('an old empty answer says nothing while the newest read still runs', async () => {
  const [first, second] = [later(), later()];
  mockList.mockReturnValueOnce(first.read).mockReturnValueOnce(second.read);
  const page = await open();
  await back();
  await act(async () => first.answer([]));
  expect(page.queryByText('No packages yet')).toBeNull();
  await act(async () => second.answer(['Twelve weeks']));
  expect(page.getByText('Twelve weeks')).toBeTruthy();
});
