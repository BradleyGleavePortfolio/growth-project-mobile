/**
 * LS lens, growth-project-mobile#1231 B1. The coach rewrites Roman's health message and sends it; the answer is lost (or the
 * phone has no signal at all). The sheet says "Look in your messages with Jordan before you send it again" and both send
 * buttons go off, so the only way on is to close the sheet. What the coach typed must be there when it is opened again.
 */
import React from 'react';
import { AccessibilityInfo } from 'react-native';
import { act, fireEvent, render, waitFor } from '@testing-library/react-native';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import * as server from '../../../../testSupport/romanAnswers';
import { makeAccessibilitySubscription } from '../../../client/wearables/testSupport/accessibilityMocks';
import { WearableInsightPanel } from '../WearableInsightPanel';

const mockGet = jest.fn();
const mockPost = jest.fn();
jest.mock('../../../../services/api', () => ({
  __esModule: true,
  default: { get: (...a: unknown[]) => mockGet(...a), post: (...a: unknown[]) => mockPost(...a) },
}));

const MAYBE = 'This may have been sent already. Look in your messages with Jordan before you send it again.';
const ROMAN = 'Hey Jordan, your deep sleep dipped. Did your evenings change?';
const OWN = 'Jordan, forget the numbers this week. Your dad comes first. Call me when you can, we will move Thursday.';
type View = Awaited<ReturnType<typeof render>>;
const press = (v: View, id: string) => act(async () => { fireEvent.press(v.getByTestId(id)); });
let qc: QueryClient;

beforeEach(() => {
  jest.spyOn(AccessibilityInfo, 'isReduceMotionEnabled').mockResolvedValue(true);
  jest.spyOn(AccessibilityInfo, 'addEventListener').mockReturnValue(makeAccessibilitySubscription());
  qc = new QueryClient({ defaultOptions: { queries: { retryDelay: 1, gcTime: Infinity }, mutations: { retry: false } } });
  mockGet.mockReset().mockResolvedValue({ data: {
    observation: 'Deep sleep down', hypothesis: 'Late caffeine', suggested_action: 'Ask', suggested_message_draft: ROMAN, confidence_level: 'fairly_sure', source_metrics: ['SLEEP_DEEP_MIN'],
  } });
  mockPost.mockReset();
});
afterEach(() => { qc.clear(); jest.restoreAllMocks(); });

it.each([['no signal', server.noAnswer()], ['a time-out', server.noAnswer('ECONNABORTED')], ['the server broke down, nothing was sent', server.materialiseFailed()]])(
  'B1 %s: the coach looks in the messages, opens the sheet again, and the typed words are still there and can be sent', async (_n, err) => {
    const v = await render(<QueryClientProvider client={qc}><WearableInsightPanel side="coach" bucket="SLEEP_RECOVERY" clientId="c1" clientFirstName="Jordan" /></QueryClientProvider>);
    await waitFor(() => expect(v.getByTestId('coach-insight-panel')).toBeTruthy());
    await press(v, 'coach-insight-panel');
    await press(v, 'coach-insight-review-cta');
    await act(async () => { fireEvent.changeText(v.getByTestId('coach-insight-draft-input'), OWN); });
    mockPost.mockRejectedValueOnce(err);
    await press(v, 'coach-insight-edit-send');
    await waitFor(() => expect(v.getByTestId('coach-insight-sheet-error').props.children).toBe(MAYBE));
    await act(async () => { fireEvent.press(v.getByLabelText('Dismiss the review sheet')); });
    await press(v, 'coach-insight-review-cta');
    expect(v.getByTestId('coach-insight-draft-input').props.value).toBe(OWN); // today: Roman's text, which was never sent
    mockPost.mockResolvedValueOnce({ data: { status: 'ok', draft_id: '11111111-1111-4111-8111-111111111111', materialised_at: '2026-12-24T10:00:00Z' } });
    await press(v, 'coach-insight-edit-send');
    expect(mockPost.mock.calls.map(([, b]) => [b.action, b.draft_body])).toEqual([['edit', OWN], ['edit', OWN]]);
  });
