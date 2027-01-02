// START-SELF: a coach gives one free package to everyone who joins, and reads per client what was given and what failed.
import React from 'react';
import { act, fireEvent, render, waitFor } from '@testing-library/react-native';

const mockApi = { get: jest.fn(), put: jest.fn() };
jest.mock('../services/api', () => ({ __esModule: true, default: {
  get: (...a: unknown[]) => mockApi.get(...a), put: (...a: unknown[]) => mockApi.put(...a), post: jest.fn(),
} }));
jest.mock('../theme/ThemeProvider', () => {
  const tokens = jest.requireActual('../theme/tokens').default;
  return { useTheme: () => ({ tokens, semanticColors: tokens.lightTokens, colors: jest.requireActual('../constants/colors').default }) };
});
jest.mock('expo-font', () => ({ isLoaded: () => true }));
jest.mock('../components/StatusBarBand', () => ({ ForestStatusBar: () => null }));
jest.mock('../lib/analytics', () => ({ track: jest.fn() }));
jest.mock('../hooks/useCurrentUser', () => ({ useCurrentUser: () => ({ id: 'coach_1', name: 'Coach Lee' }) }));

import { fromBackend } from '../api/packagesApi';
import CoachPackageEditScreen from '../screens/coach/payments/CoachPackageEditScreen';
import CoachPackageSubscribersScreen from '../screens/coach/payments/CoachPackageSubscribersScreen';

const LINE = 'Give this to everyone who joins';
const ROW = {
  id: 'pkg_1', coach_id: 'coach_1', name: 'First week', amount_cents: 0, currency: 'usd', billing_type: 'one_time' as const,
  is_active: true, archived_at: null, published_at: '2026-12-01T12:00:00Z', subscriber_count: 0, monthly_revenue_cents: 0, welcome: false,
};
const nav = { navigate: jest.fn(), goBack: jest.fn(), dispatch: jest.fn() } as never;
const open = (row: object = {}) => {
  const pkg = fromBackend({ ...ROW, ...row });
  return render(<CoachPackageEditScreen navigation={nav} route={{ params: { packageId: pkg.id, initialPackage: pkg } } as never} />);
};

beforeEach(() => {
  jest.clearAllMocks();
  mockApi.get.mockResolvedValue({ data: { state: 'active' } });
});

describe('START-SELF: the line on the package page', () => {
  it('turns the choice on and off at once, one request each', async () => {
    let answer: (v: unknown) => void = () => undefined;
    mockApi.put.mockImplementationOnce(() => new Promise((r) => { answer = r; }));
    const s = await open();
    expect(s.getByLabelText(LINE).props.accessibilityState).toMatchObject({ checked: false });
    await fireEvent(s.getByLabelText(LINE), 'valueChange', true);
    expect(s.getByLabelText(LINE).props.accessibilityState).toMatchObject({ checked: true, disabled: true });
    await fireEvent.press(s.getByTestId('package-welcome'));
    expect(mockApi.put.mock.calls).toEqual([['/v1/coach/packages/pkg_1/welcome', { on: true }]]);
    await act(async () => answer({ data: { ...ROW, welcome: true } }));
    expect(s.getByLabelText(LINE).props.accessibilityState).toMatchObject({ checked: true, disabled: false });

    mockApi.put.mockResolvedValueOnce({ data: ROW });
    await fireEvent.press(s.getByTestId('package-welcome'));
    await waitFor(() => expect(s.getByLabelText(LINE).props.accessibilityState).toMatchObject({ checked: false, disabled: false }));
    expect(mockApi.put).toHaveBeenLastCalledWith('/v1/coach/packages/pkg_1/welcome', { on: false });
  });

  it('REAL-MENDS: says which package it replaces, until this one is chosen', async () => {
    mockApi.get.mockImplementation(async (url: string) => (url === '/v1/coach/packages'
      ? { data: { packages: [ROW, { ...ROW, id: 'pkg_2', name: 'Strong Welcome', welcome: true }] } } : { data: { state: 'active' } }));
    const s = await open();
    expect(await s.findByText(/People who pay get the package they buy\. This replaces “Strong Welcome”\.$/)).toBeTruthy();
    mockApi.put.mockResolvedValueOnce({ data: { ...ROW, welcome: true } });
    await fireEvent.press(s.getByTestId('package-welcome'));
    await waitFor(() => expect(s.queryByText(/Strong Welcome/)).toBeNull());
  });

  it('goes back and says so when it was not saved', async () => {
    mockApi.put.mockRejectedValueOnce(Object.assign(new Error('Network Error'), { code: 'ERR_NETWORK' }));
    const s = await open();
    await fireEvent(s.getByLabelText(LINE), 'valueChange', true);
    expect(await s.findByText('The service could not be reached. Check your connection and try again.')).toBeTruthy();
    expect(s.getByLabelText(LINE).props.accessibilityState).toMatchObject({ checked: false, disabled: false });
  });

  it.each([
    ['the server does not know the choice yet', { welcome: undefined }],
    ['the package has a price', { amount_cents: 4900 }],
    ['it is a draft', { published_at: null }],
    ['it is archived', { is_active: false, archived_at: '2026-12-02T12:00:00Z' }],
  ])('stays away when %s', async (_why, row) => {
    const s = await open(row);
    expect(s.getByLabelText('Manage content')).toBeTruthy();
    expect(s.queryByText(LINE)).toBeNull();
  });
});

describe('START-SELF: what each client was given', () => {
  const buyer = (id: string, pieces?: object) => ({
    id, client_user_id: id, client: { name: id, email: null }, status: 'granted', billing_type: 'one_time', amount_cents: 0, currency: 'usd',
    entitlement_active: true, cancel_at_period_end: false, created_at: '2026-12-01T12:00:00Z', ...(pieces ? { pieces } : {}),
  });
  const list = async (...subscribers: object[]) => {
    mockApi.get.mockResolvedValue({ data: { package_id: 'pkg_1', currency: 'usd', subscriber_count: 1, monthly_revenue_cents: 0, next_offset: null, subscribers } });
    const s = await render(<CoachPackageSubscribersScreen navigation={nav} route={{ params: { packageId: 'pkg_1', title: 'First week' } } as never} />);
    await s.findByText('Sam');
    return s;
  };

  it('says what was given, what is to come, what failed and what was left out', async () => {
    const s = await list(
      buyer('Sam', { given: ['program', 'meal plan', 'message'], coming: ['check-in'], failed: [], left_out: [] }),
      buyer('Ana', { given: ['Warm-up film', 'message', 'message'], coming: [], failed: ['Program', 'Meal plan'], left_out: [] }),
      buyer('Lee', { given: [], coming: ['message', 'check-in'], failed: [], left_out: ['Program'] }),
    );
    for (const text of [
      'Given: program, meal plan, message. To come: check\u2011in.', 'Given: Warm\u2011up film, message (2).',
      'Could not be given: Program, Meal plan', 'To come: message, check\u2011in.',
      'Left out, one was running already: Program',
    ]) expect(s.getByText(text)).toBeTruthy();
  });

  it('says nothing for an empty package, or from a server that does not send it', async () => {
    const s = await list(buyer('Sam', { given: [], coming: [], failed: [], left_out: [] }), buyer('Ana'));
    expect(s.queryByText(/given|to come|left out/i)).toBeNull();
  });
});
