/** LO lens, round 2 of growth-project-mobile#1231: the kept text of the health sheet, attacked. */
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
const OLD = 'Hey Jordan, your deep sleep dipped. Did your evenings change?';
const NEW = 'Hey Jordan, your sleep is back on track. What helped?';
const OWN = '  My own words,\n\ntyped for two minutes. ';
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
const open = async () => {
  const v = await render(<QueryClientProvider client={qc}><WearableInsightPanel side="coach" bucket="SLEEP_RECOVERY" clientId="c1" clientFirstName="Jordan" /></QueryClientProvider>);
  await waitFor(() => expect(v.getByTestId('coach-insight-panel')).toBeTruthy());
  await press(v, 'coach-insight-panel');
  await press(v, 'coach-insight-review-cta');
  return v;
};
const shut = (v: View) => act(async () => { fireEvent.press(v.getByLabelText('Dismiss the review sheet')); });
const again = async (v: View) => { await shut(v); await press(v, 'coach-insight-review-cta'); };
const box = (v: View) => v.getByTestId('coach-insight-draft-input').props.value;
const off = (v: View, id: string) => v.getByTestId(id).props.accessibilityState.disabled;
const type = (v: View, words: string) => act(async () => { fireEvent.changeText(v.getByTestId('coach-insight-draft-input'), words); });
const line = (v: View) => v.queryByTestId('coach-insight-sheet-error')?.props.children ?? null;
const sent = () => mockPost.mock.calls.map(([, b]) => [b.action, b.draft_body]);
const tell = (what: string, value: unknown) => process.stdout.write(`LOR2|${what}|${JSON.stringify(value)}\n`);

beforeEach(() => {
  jest.spyOn(AccessibilityInfo, 'isReduceMotionEnabled').mockResolvedValue(true);
  jest.spyOn(AccessibilityInfo, 'addEventListener').mockReturnValue(makeAccessibilitySubscription());
  qc = new QueryClient({ defaultOptions: { queries: { retryDelay: 1, gcTime: Infinity }, mutations: { retry: false } } });
  mockGet.mockReset().mockResolvedValue(insight(OLD));
  mockPost.mockReset().mockResolvedValue(ok);
});
afterEach(() => { qc.clear(); jest.restoreAllMocks(); });

const lostEdit = async () => {
  mockPost.mockRejectedValueOnce(server.noAnswer());
  const v = await open();
  await type(v, OWN);
  await press(v, 'coach-insight-edit-send');
  await waitFor(() => expect(line(v)).toBe(MAYBE));
  return v;
};

it('H1 two sends lost in a row: the newer words are kept, byte for byte, and one call goes for each tap', async () => {
  const v = await lostEdit();
  await again(v);
  expect(box(v)).toBe(OWN);
  await type(v, 'Shorter.');
  mockPost.mockRejectedValueOnce(server.brokeDown());
  await press(v, 'coach-insight-edit-send');
  await waitFor(() => expect([line(v), off(v, 'coach-insight-edit-send')]).toEqual([MAYBE, true]));
  await again(v);
  expect([box(v), line(v), sent()]).toEqual(['Shorter.', MAYBE, [['edit', OWN], ['edit', 'Shorter.']]]);
});

it('H2 opened again, the coach puts Roman\'s text back: Approve is on, sends that text once, and the line is gone after it', async () => {
  const v = await lostEdit();
  await again(v);
  await type(v, OLD);
  expect([off(v, 'coach-insight-approve'), off(v, 'coach-insight-edit-send')]).toEqual([false, true]);
  await press(v, 'coach-insight-approve');
  await waitFor(() => expect(v.getByText('Sent to Jordan')).toBeTruthy());
  await waitFor(() => expect(v.getByTestId('coach-insight-review-cta')).toBeTruthy(), { timeout: 5000 });
  await press(v, 'coach-insight-review-cta');
  expect([box(v), line(v), sent()]).toEqual([OLD, null, [['edit', OWN], ['approve', OLD]]]);
});

it('H3 opened again and refused for sure: its own sentence, the words stay in the box, and opened once more they are still there', async () => {
  const v = await lostEdit();
  await again(v);
  mockPost.mockRejectedValueOnce(server.blockedPair());
  await press(v, 'coach-insight-edit-send');
  await waitFor(() => expect(line(v)).toBe("You don't have access to message this client."));
  expect(box(v)).toBe(OWN);
  await again(v);
  expect([box(v), line(v)]).toEqual([OWN, MAYBE]);
});

it('H4 a new version of Roman comes while the sheet opened again is open: the words stay in the box', async () => {
  const v = await lostEdit();
  await again(v);
  mockGet.mockResolvedValue(insight(NEW));
  await act(async () => { await qc.refetchQueries(); });
  await waitFor(() => expect(v.getByText(NEW, { includeHiddenElements: true })).toBeTruthy());
  tell('H4 line and Edit then send off, after a new version came', [line(v), off(v, 'coach-insight-edit-send')]);
  expect(box(v)).toBe(OWN);
});

it('H5 a new version read, approved, its answer lost: the sheet cannot be closed while that send runs; opened again it holds the new text and the line', async () => {
  mockPost.mockRejectedValueOnce(server.suggestionChanged());
  const v = await open();
  mockGet.mockResolvedValue(insight(NEW));
  await press(v, 'coach-insight-approve');
  await waitFor(() => expect([box(v), line(v)]).toEqual([NEW, NEW_VERSION]));
  let fail!: (e: Error) => void;
  mockPost.mockReturnValueOnce(new Promise((_, no) => { fail = no; }));
  await press(v, 'coach-insight-approve');
  await shut(v);
  expect(v.getByTestId('coach-insight-sheet')).toBeTruthy();
  await act(async () => fail(server.noAnswer('ECONNABORTED')));
  await waitFor(() => expect(line(v)).toBe(MAYBE));
  await again(v);
  expect([box(v), line(v), off(v, 'coach-insight-approve'), sent()]).toEqual([NEW, MAYBE, false, [['approve', OLD], ['approve', NEW]]]);
});

it('H6 closed while it reads and opened again before the read ends: typed words stand, nothing goes by itself', async () => {
  mockPost.mockRejectedValueOnce(server.suggestionChanged());
  const v = await open();
  let read!: (r: unknown) => void;
  mockGet.mockReturnValueOnce(new Promise((r) => { read = r; }));
  await press(v, 'coach-insight-approve');
  await waitFor(() => expect(mockGet).toHaveBeenCalledTimes(2));
  await act(async () => { await new Promise((r) => setTimeout(r, 0)); });
  await again(v);
  expect([box(v), line(v)]).toEqual([OLD, null]);
  await type(v, 'Typed meanwhile');
  await act(async () => read(insight(NEW)));
  await waitFor(() => expect(v.getByText(NEW, { includeHiddenElements: true })).toBeTruthy());
  expect([box(v), sent()]).toEqual(['Typed meanwhile', [['approve', OLD]]]);
});

it('H7 closed while it reads, and the read fails: the page says that it did not load, and Retry brings the suggestion back', async () => {
  mockPost.mockRejectedValueOnce(server.suggestionChanged());
  const v = await open();
  let fail!: (e: Error) => void;
  mockGet.mockReset().mockReturnValueOnce(new Promise((_, no) => { fail = no; })).mockRejectedValue(server.brokeDown());
  await press(v, 'coach-insight-approve');
  await waitFor(() => expect(mockGet).toHaveBeenCalledTimes(1));
  await act(async () => { await new Promise((r) => setTimeout(r, 0)); });
  await shut(v);
  await act(async () => fail(server.brokeDown()));
  await waitFor(() => expect(v.getByTestId('coach-insight-error')).toBeTruthy(), { timeout: 5000 });
  expect(v.queryByTestId('coach-insight-sheet')).toBeNull();
  mockGet.mockReset().mockResolvedValue(insight(NEW));
  await press(v, 'coach-insight-retry');
  await waitFor(() => expect(v.getByTestId('coach-insight-panel')).toBeTruthy());
  expect([!!v.queryByTestId('coach-insight-sheet'), sent()]).toEqual([false, [['approve', OLD]]]);
});

it('H8 dismissed after a lost answer: nothing is sent; what stands when it is opened again', async () => {
  const v = await lostEdit();
  await press(v, 'coach-insight-dismiss');
  await waitFor(() => expect(v.queryByTestId('coach-insight-sheet')).toBeNull());
  await press(v, 'coach-insight-panel');
  await press(v, 'coach-insight-review-cta');
  tell('H8 box and line after a dismiss', [box(v), line(v)]);
  expect(sent().map(([a]) => a)).toEqual(['edit', 'dismiss']);
});
