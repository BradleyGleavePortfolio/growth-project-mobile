/**
 * COACH-WORDS-M: the plan is refused because the coach cannot take a payment yet. Whoever came by a link and has not joined has
 * no chat with a coach, so the notice carries "Email support" as the refusal beside it (COACH_NOT_FOUND) does. PurchaseFeedback
 * is what the plan sheet, the shared link and the page behind a coach's code all draw; Your plans draws its own.
 */
import React from 'react';
import { Alert, Linking } from 'react-native';
import { fireEvent, render, waitFor } from '@testing-library/react-native';

jest.mock('../../../theme/ThemeProvider', () => {
  const tokens = jest.requireActual('../../../theme/tokens').default;
  return { useTheme: () => ({ tokens, semanticColors: tokens.lightTokens, colorScheme: 'light' }) };
});
const mockGet = jest.fn();
const mockPost = jest.fn();
jest.mock('../../../services/api', () => ({ __esModule: true, default: { get: () => mockGet(), post: () => mockPost() } }));
const mockCapture = jest.fn();
jest.mock('../../../services/sentry', () => ({ captureError: () => mockCapture() }));
jest.mock('expo-clipboard', () => ({ setStringAsync: jest.fn(async () => true) }));

import type { PackagePurchase } from '../../../hooks/usePackagePurchase';
import { describeBackendFailure } from '../../../lib/packagePayment';
import PurchaseFeedback from '../PurchaseFeedback';
import YourPlansPanel from '../YourPlansPanel';

const CODES = ['COACH_NOT_CONNECTED', 'COACH_NOT_PAYOUT_READY'];
const refusal = (code: string) => Object.assign(new Error('synthetic'), { response: { status: 409, data: { code, error: code }, headers: { 'x-request-id': 'ref12345-zz' } }, config: { headers: {} } });
const drawn = (view: Awaited<ReturnType<typeof render>>) => JSON.stringify(view.toJSON());
let openURL: jest.SpyInstance;
beforeEach(() => { jest.clearAllMocks(); openURL = jest.spyOn(Linking, 'openURL').mockResolvedValue(true); });
afterEach(() => jest.restoreAllMocks());

describe.each(CODES)('%s', (code) => {
  it.each(['sheet', 'share_link'] as const)('%s: "Email support" is there, a tap opens the mail, the reference stands once', async (surface) => {
    const notice = describeBackendFailure(refusal(code), 'payment_intent', null, { surface });
    const purchase = { state: { phase: 'idle', notice, priceChange: null, alreadyActive: null, success: null }, busy: false } as unknown as PackagePurchase;
    const view = await render(<PurchaseFeedback purchase={purchase} onContinue={jest.fn()} onOpenPlan={jest.fn()} />);
    expect(drawn(view).match(/ref12345/g)).toHaveLength(1);
    await fireEvent.press(view.getByRole('button', { name: 'Email support' }));
    expect(openURL).toHaveBeenCalledTimes(1);
    expect(openURL).toHaveBeenCalledWith(expect.stringMatching(/^mailto:/));
    expect(mockCapture).not.toHaveBeenCalled();
  });

  it('Your plans: the same', async () => {
    mockGet.mockResolvedValue({ data: { plans: [{
      purchase_id: 'purchase-1', package_id: 'pkg-1', package_name: 'Monthly coaching', state: 'active', entitlement_active: true, amount_cents: 9900, currency: 'usd',
      interval: 'month', interval_count: 1, next_charge_at: '2027-01-02T12:00:00.000Z', cancel_at_period_end: false, access_ends_at: null, can_cancel: true, can_resume: false,
    }] } });
    mockPost.mockRejectedValue(refusal(code));
    jest.spyOn(Alert, 'alert').mockImplementation((_t, _b, buttons) => { (buttons ?? []).find((b) => b.style === 'destructive')?.onPress?.(); });
    const view = await render(<YourPlansPanel />);
    await waitFor(() => expect(view.getByTestId('your-plan-end-purchase-1')).toBeTruthy());
    await fireEvent.press(view.getByTestId('your-plan-end-purchase-1'));
    await waitFor(() => expect(view.getByTestId('your-plan-error')).toBeTruthy());
    expect(drawn(view).match(/ref12345/g)).toHaveLength(1);
    await fireEvent.press(view.getByRole('button', { name: 'Email support' }));
    expect(openURL).toHaveBeenCalledTimes(1);
  });
});
