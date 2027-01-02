/**
 * QUIET-ENDED-M, C1: a client whose unpaid plan is over buys it again inside the app and goes back to Home. Home reads the
 * payment state again when it comes to the front while the line stands, so the line goes at once. No line, no extra read.
 * The provider, the banner and the reading of the answer are the real ones; the server is the stand-in.
 */
import React from 'react';
import { act, render, waitFor } from '@testing-library/react-native';

jest.mock('../../../services/sentry', () => ({ captureError: jest.fn() }));
const mockGet = jest.fn();
jest.mock('../../../services/api', () => ({ __esModule: true, default: { get: (...a: unknown[]) => mockGet(...a), post: jest.fn() } }));

import { DunningBanner } from '../DunningBanner';
import { DunningLockoutProvider } from '../DunningLockoutProvider';

const NONE = { enabled: true, state: 'none', purchase_id: null };
const ENDED = { ...NONE, ended_unpaid: {
  purchase_id: 'p1', plan_name: 'Strength Coaching', amount_cents: 4900, currency: 'usd', failed_at: '2026-10-05T17:00:00.000Z', kept_plan_name: null,
} };
const TITLE = 'Strength Coaching has ended';
const noop = () => undefined;

it('the plan is bought again in the app: back on Home the line is gone', async () => {
  let route = 'HomeMain';
  let moved: () => void = noop;
  const go = (to: string) => act(async () => { route = to; moved(); });
  const routeName = () => route;
  const subscribe = (listener: () => void) => { moved = listener; return noop; };
  mockGet.mockResolvedValue({ data: ENDED });
  const v = await render(
    <DunningLockoutProvider enabled onMessageCoach={noop} onOpenDataExport={noop} onOpenDeleteAccount={noop} onSignOut={noop}
      onOpenUpdateCard={noop} getCurrentRouteName={routeName} subscribeToRouteChanges={subscribe}>
      <DunningBanner surface="HomeScreen" presentation="section" />
    </DunningLockoutProvider>,
  );
  await waitFor(() => expect(v.getByText(TITLE)).toBeTruthy());

  await go('ClientPackages');
  expect(mockGet).toHaveBeenCalledTimes(1);
  mockGet.mockResolvedValue({ data: NONE }); // bought again
  await go('HomeMain');
  await waitFor(() => expect(v.queryByText(TITLE)).toBeNull());
  expect(mockGet).toHaveBeenCalledTimes(2);

  await go('Messages');
  await go('HomeMain');
  expect(mockGet).toHaveBeenCalledTimes(2); // no line, no extra read
});
