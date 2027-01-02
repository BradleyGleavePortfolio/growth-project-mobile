/** THIRTY-DAYS: the two switches of a package: only with a server that has them, saved with the form, and only what was turned is sent. */
import React from 'react';
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { Alert } from 'react-native';

jest.mock('../components/StatusBarBand', () => ({ ForestStatusBar: () => null }));
jest.mock('../lib/analytics', () => ({ track: jest.fn() }));
jest.mock('../hooks/useCurrentUser', () => ({ useCurrentUser: () => ({ id: 'u1', name: 'Coach Lee' }) }));
const mockPatch = jest.fn();
jest.mock('../services/api', () => ({ __esModule: true, default: { patch: (...a: unknown[]) => mockPatch(...a), get: jest.fn(() => new Promise(() => undefined)) } }));

import { fromBackend } from '../api/packagesApi';
import CoachPackageEditScreen from '../screens/coach/payments/CoachPackageEditScreen';

const row = { id: 'p1', coach_id: 'u1', name: 'Twelve weeks', description: 'My words.', amount_cents: 9900, currency: 'usd', billing_type: 'recurring' as const, interval: 'month' as const, interval_count: 1, is_active: true, published_at: null };
const mount = (over: object) => render(
  <CoachPackageEditScreen navigation={{ navigate: jest.fn(), goBack: jest.fn(), dispatch: jest.fn() } as never}
    route={{ params: { packageId: 'p1', initialPackage: fromBackend({ ...row, ...over }) } } as never} />,
);
const scan = () => screen.queryByLabelText('With a body scan');

beforeEach(() => { jest.clearAllMocks(); jest.spyOn(Alert, 'alert').mockImplementation(() => undefined); });

it('a server without the page: no switch, and nothing of it is sent', async () => {
  await mount({});
  expect(screen.queryByLabelText('Show the first 30 days')).toBeNull();
  mockPatch.mockResolvedValue({ data: row });
  await act(async () => { void fireEvent.press(screen.getByLabelText('Save changes')); });
  expect(Object.keys(mockPatch.mock.calls[0][1] as object).filter((k) => k.startsWith('first'))).toEqual([]);
});

it('turned on and saved with the form; the scan stands only under it', async () => {
  await mount({ first_days: false, first_days_scan: false });
  expect(scan()).toBeNull();
  await fireEvent(screen.getByLabelText('Show the first 30 days'), 'valueChange', true);
  expect(mockPatch).not.toHaveBeenCalled();
  await fireEvent(screen.getByLabelText('With a body scan'), 'valueChange', true);
  mockPatch.mockResolvedValue({ data: { ...row, first_days: true, first_days_scan: true } });
  await act(async () => { void fireEvent.press(screen.getByLabelText('Save changes')); });
  expect(mockPatch.mock.calls[0][1]).toMatchObject({ first_days: true, first_days_scan: true });
  expect(scan()?.props.value).toBe(true);
  // Saved again with nothing turned: the two are not sent.
  mockPatch.mockClear();
  await act(async () => { void fireEvent.press(screen.getByLabelText('Save changes')); });
  expect(Object.keys(mockPatch.mock.calls[0][1] as object).filter((k) => k.startsWith('first'))).toEqual([]);
});
