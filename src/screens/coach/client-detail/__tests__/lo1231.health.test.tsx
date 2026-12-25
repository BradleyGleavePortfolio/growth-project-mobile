/**
 * ROMAN-REFUSED-M: the health suggestion when the answer of a send is lost, and when Roman has written a new one since the
 * page was read. The real panel, sheet, hooks and calls; services/api is mocked at its edge with the server's own answers.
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
const NEW_VERSION = 'Roman wrote a new version since this page was opened. Read it before you send it.';
const TODAY = "Couldn't send right now. Try again.";
const OLD = 'Hey Jordan, your deep sleep dipped. Did your evenings change?';
const NEW = 'Hey Jordan, your sleep is back on track. What helped?';
const insight = (draft: string) => ({
  data: {
    observation: 'Deep sleep down 40% this week', hypothesis: 'Late caffeine', suggested_action: 'Ask about evenings',
    suggested_message_draft: draft, confidence_level: 'fairly_sure', source_metrics: ['SLEEP_DEEP_MIN'],
  },
});
const ok = { data: { status: 'ok', draft_id: '11111111-1111-4111-8111-111111111111', materialised_at: '2026-12-24T10:00:00Z' } };

type View = Awaited<ReturnType<typeof render>>;
let qc: QueryClient;
const press = (v: View, id: string) => act(async () => { fireEvent.press(v.getByTestId(id)); });
const open = async (name: string | undefined = 'Jordan') => {
  const v = await render(
    <QueryClientProvider client={qc}>
      <WearableInsightPanel side="coach" bucket="SLEEP_RECOVERY" clientId="c1" clientFirstName={name} />
    </QueryClientProvider>,
  );
  await waitFor(() => expect(v.getByTestId('coach-insight-panel')).toBeTruthy());
  await press(v, 'coach-insight-panel');
  await press(v, 'coach-insight-review-cta');
  return v;
};
const box = (v: View) => v.getByTestId('coach-insight-draft-input').props.value;
const off = (v: View, id: string) => v.getByTestId(id).props.accessibilityState.disabled;
const type = (v: View, words: string) => act(async () => { fireEvent.changeText(v.getByTestId('coach-insight-draft-input'), words); });
const line = (v: View) => v.queryByTestId('coach-insight-sheet-error')?.props.children ?? null;
const actions = () => mockPost.mock.calls.map(([, b]) => b.action);

beforeEach(() => {
  jest.spyOn(AccessibilityInfo, 'isReduceMotionEnabled').mockResolvedValue(true);
  jest.spyOn(AccessibilityInfo, 'addEventListener').mockReturnValue(makeAccessibilitySubscription());
  qc = new QueryClient({ defaultOptions: { queries: { retryDelay: 1, gcTime: Infinity }, mutations: { retry: false } } });
  mockGet.mockReset().mockResolvedValue(insight(OLD));
  mockPost.mockReset().mockResolvedValue(ok);
});
afterEach(() => { qc.clear(); jest.restoreAllMocks(); });


it('LO7 a lost edit: the coach closes the sheet to look in Messages and comes back: the typed words are still there', async () => {
  mockPost.mockRejectedValueOnce(server.noAnswer());
  const v = await open();
  await type(v, 'My own words, typed for two minutes.');
  await press(v, 'coach-insight-edit-send');
  await waitFor(() => expect(line(v)).toBe(MAYBE));
  await act(async () => { fireEvent.press(v.getByLabelText('Dismiss the review sheet')); });
  await press(v, 'coach-insight-review-cta');
  expect({ line: line(v), box: box(v), approveOff: off(v, 'coach-insight-approve') }).toEqual({ line: MAYBE, box: 'My own words, typed for two minutes.', approveOff: true });
});

it('LO8 a refusal for good (a block) on the health sheet: what stands there', async () => {
  mockPost.mockRejectedValue(server.blockedPair());
  const v = await open();
  await press(v, 'coach-insight-approve');
  await waitFor(() => expect(line(v)).not.toBeNull());
  expect({ line: line(v), retry: !!v.queryByTestId('coach-insight-sheet-retry') }).toEqual({ line: "You don't have access to message this client.", retry: true });
});
