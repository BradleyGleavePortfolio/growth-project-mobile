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
const page = (name: string, clientId = 'c1') => (
  <QueryClientProvider client={qc}>
    <WearableInsightPanel side="coach" bucket="SLEEP_RECOVERY" clientId={clientId} clientFirstName={name} />
  </QueryClientProvider>
);
const open = async (name = 'Jordan') => {
  const v = await render(page(name));
  await waitFor(() => expect(v.getByTestId('coach-insight-panel')).toBeTruthy());
  await press(v, 'coach-insight-panel');
  await press(v, 'coach-insight-review-cta');
  return v;
};
const shut = (v: View) => act(async () => { fireEvent.press(v.getByLabelText('Dismiss the review sheet')); });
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

describe('the answer of a send is lost', () => {
  it.each([['no answer', server.noAnswer()], ['a breakdown', server.brokeDown()], ['a race', server.raceInFlight()]])(
    'approve, %s: no Retry, both send buttons off, no second call can be made', async (_n, err) => {
      mockPost.mockRejectedValueOnce(err);
      const v = await open();
      await press(v, 'coach-insight-approve');
      await waitFor(() => expect(line(v)).toBe(MAYBE));
      expect([!!v.queryByTestId('coach-insight-sheet-retry'), off(v, 'coach-insight-approve'), off(v, 'coach-insight-edit-send')]).toEqual([false, true, true]);
      await type(v, 'Another text');
      expect([off(v, 'coach-insight-approve'), off(v, 'coach-insight-edit-send')]).toEqual([true, true]);
      await press(v, 'coach-insight-approve');
      await press(v, 'coach-insight-edit-send');
      expect(actions()).toEqual(['approve']);
    });

  it('an edit, and no name on the page: "with this client"', async () => {
    mockPost.mockRejectedValueOnce(server.noAnswer());
    const v = await open('');
    await type(v, 'My own words');
    await press(v, 'coach-insight-edit-send');
    await waitFor(() => expect(line(v)).toBe('This may have been sent already. Look in your messages with this client before you send it again.'));
    expect([!!v.queryByTestId('coach-insight-sheet-retry'), box(v), actions()]).toEqual([false, 'My own words', ['edit']]);
  });

  it('the coach has looked and opens the sheet again: it still says so, and now it can be sent', async () => {
    mockPost.mockRejectedValueOnce(server.noAnswer());
    const v = await open();
    await press(v, 'coach-insight-approve');
    await waitFor(() => expect(line(v)).toBe(MAYBE));
    await act(async () => { fireEvent.press(v.getByLabelText('Dismiss the review sheet')); });
    expect(v.queryByTestId('coach-insight-sheet')).toBeNull();
    await press(v, 'coach-insight-review-cta');
    expect([line(v), off(v, 'coach-insight-approve')]).toEqual([MAYBE, false]);
  });

  describe("the coach's own words, after their answer was lost", () => {
    const OWN = 'My own words, typed for two minutes.';
    const lostEdit = async () => {
      mockPost.mockRejectedValueOnce(server.noAnswer());
      const v = await open();
      await type(v, OWN);
      await press(v, 'coach-insight-edit-send');
      await waitFor(() => expect(line(v)).toBe(MAYBE));
      return v;
    };

    it('the box keeps the text of that send and takes no other letter; opened again it holds it under the same line, and it can be sent and changed', async () => {
      const v = await lostEdit();
      expect([box(v), v.getByTestId('coach-insight-draft-input').props.editable]).toEqual([OWN, false]);
      await shut(v);
      await press(v, 'coach-insight-review-cta');
      expect([line(v), box(v), v.getByTestId('coach-insight-draft-input').props.editable]).toEqual([MAYBE, OWN, true]);
      expect([off(v, 'coach-insight-approve'), off(v, 'coach-insight-edit-send')]).toEqual([true, false]);
    });

    it('after a send that went the sheet starts from the text of Roman, without the line', async () => {
      const v = await lostEdit();
      await shut(v);
      await press(v, 'coach-insight-review-cta');
      await press(v, 'coach-insight-edit-send');
      await waitFor(() => expect(v.getByText('Sent to Jordan')).toBeTruthy());
      await waitFor(() => expect(v.getByTestId('coach-insight-review-cta')).toBeTruthy(), { timeout: 5000 }); // the card is back
      await press(v, 'coach-insight-review-cta');
      expect([line(v), box(v), actions()]).toEqual([null, OLD, ['edit', 'edit']]);
    });

    it('another client with the very same suggestion never gets them, and the first one still has them', async () => {
      const v = await lostEdit();
      await shut(v);
      await v.rerender(page('Sam', 'c2'));
      await waitFor(() => expect(v.getByTestId('coach-insight-review-cta')).toBeTruthy());
      await press(v, 'coach-insight-review-cta');
      expect([line(v), box(v)]).toEqual([null, OLD]);
      await shut(v);
      await v.rerender(page('Jordan'));
      await press(v, 'coach-insight-review-cta');
      expect([line(v), box(v)]).toEqual([MAYBE, OWN]);
    });

    it('another suggestion of Roman starts from its own text', async () => {
      const v = await lostEdit();
      await shut(v);
      mockGet.mockResolvedValue(insight(NEW));
      await act(async () => { await qc.refetchQueries(); });
      await waitFor(() => expect(v.getByText(NEW)).toBeTruthy());
      await press(v, 'coach-insight-review-cta');
      expect([line(v), box(v)]).toEqual([null, NEW]);
    });

    it('they stay in the page: signed out, the page is gone, and the next coach on this phone finds the text of Roman', async () => {
      const v = await lostEdit();
      await v.unmount();
      const next = await open();
      expect([line(next), box(next)]).toEqual([null, OLD]);
    });
  });

  it('a dismiss may be tried again, as before', async () => {
    mockPost.mockRejectedValueOnce(server.noAnswer());
    const v = await open();
    await press(v, 'coach-insight-dismiss');
    await waitFor(() => expect(v.getByTestId('coach-insight-sheet-retry')).toBeTruthy());
    expect([line(v), off(v, 'coach-insight-approve')]).toEqual(['Check your connection and try again.', false]);
    await press(v, 'coach-insight-sheet-retry');
    await waitFor(() => expect(v.queryByTestId('coach-insight-sheet')).toBeNull());
    expect(actions()).toEqual(['dismiss', 'dismiss']);
  });

  it('closing waits for the answer, so a second send cannot be made beside the first', async () => {
    let done!: (r: unknown) => void;
    mockPost.mockReturnValueOnce(new Promise((r) => { done = r; }));
    const v = await open();
    await press(v, 'coach-insight-approve');
    await act(async () => { fireEvent.press(v.getByLabelText('Dismiss the review sheet')); });
    expect(v.getByTestId('coach-insight-sheet')).toBeTruthy();
    await act(async () => done(ok));
    await waitFor(() => expect(v.getByText('Sent to Jordan')).toBeTruthy());
    expect(actions()).toEqual(['approve']);
  });

  it('two quick taps send once', async () => {
    mockPost.mockReturnValue(new Promise(() => undefined));
    const v = await open();
    const button = v.getByTestId('coach-insight-approve');
    await act(async () => { fireEvent.press(button); fireEvent.press(button); });
    expect(actions()).toEqual(['approve']);
  });
});

describe('Roman has written a new version', () => {
  it('reads it again in the open sheet, puts it in the box, says so and sends nothing by itself; the next tap sends the new text', async () => {
    mockPost.mockRejectedValueOnce(server.suggestionChanged());
    const v = await open();
    mockGet.mockResolvedValue(insight(NEW));
    await press(v, 'coach-insight-approve');
    await waitFor(() => expect(box(v)).toBe(NEW));
    expect([line(v), !!v.queryByTestId('coach-insight-sheet-retry'), off(v, 'coach-insight-approve'), actions()]).toEqual([NEW_VERSION, false, false, ['approve']]);
    await press(v, 'coach-insight-approve');
    await waitFor(() => expect(v.getByText('Sent to Jordan')).toBeTruthy());
    expect(mockPost.mock.calls[1][1]).toMatchObject({ action: 'approve', draft_body: NEW });
  });

  it.each([['fails', () => mockGet.mockRejectedValue(server.brokeDown())], ['brings the same text', () => mockGet.mockResolvedValue(insight(OLD))]])(
    'the read %s: the sheet stays with its text, says today\'s sentence, and Retry reads again', async (_n, arrange) => {
      mockPost.mockRejectedValueOnce(server.suggestionChanged());
      const v = await open();
      arrange();
      await press(v, 'coach-insight-approve');
      await waitFor(() => expect(line(v)).toBe(TODAY));
      expect([box(v), !!v.getByTestId('coach-insight-sheet')]).toEqual([OLD, true]);
      mockGet.mockReset().mockResolvedValue(insight(NEW));
      mockPost.mockRejectedValueOnce(server.suggestionChanged());
      await press(v, 'coach-insight-sheet-retry');
      await waitFor(() => expect(box(v)).toBe(NEW));
      expect([line(v), actions()]).toEqual([NEW_VERSION, ['approve', 'approve']]);
    });

  it('can be closed while the new version is read, and the new version stands there when it is opened again', async () => {
    mockPost.mockRejectedValueOnce(server.suggestionChanged());
    const v = await open();
    let read!: (r: unknown) => void;
    mockGet.mockReturnValueOnce(new Promise((r) => { read = r; }));
    await press(v, 'coach-insight-approve');
    await waitFor(() => expect(mockGet).toHaveBeenCalledTimes(2));
    await act(async () => { await new Promise((r) => setTimeout(r, 0)); });
    await shut(v);
    expect(v.queryByTestId('coach-insight-sheet')).toBeNull();
    await act(async () => read(insight(NEW)));
    await waitFor(() => expect(v.getByText(NEW)).toBeTruthy());
    await press(v, 'coach-insight-review-cta');
    expect([box(v), off(v, 'coach-insight-approve'), actions()]).toEqual([NEW, false, ['approve']]);
  });

  it("the client's switch went off meanwhile: the card says so in place of the sheet, which does not come back by itself", async () => {
    mockPost.mockRejectedValueOnce(server.suggestionChanged());
    const v = await open();
    mockGet.mockRejectedValueOnce(server.clientSwitchOff());
    await press(v, 'coach-insight-approve');
    await waitFor(() => expect(v.getByText('AI help is off for this client')).toBeTruthy());
    expect(v.queryByTestId('coach-insight-sheet')).toBeNull();
    mockGet.mockResolvedValue(insight(NEW));
    await press(v, 'coach-insight-ai-refusal-retry');
    await waitFor(() => expect(v.getByTestId('coach-insight-panel')).toBeTruthy());
    expect([!!v.queryByTestId('coach-insight-sheet'), actions()]).toEqual([false, ['approve']]);
  });

  it('a new version that arrives by itself never replaces what the coach typed', async () => {
    const v = await open();
    await type(v, 'My own words');
    mockGet.mockResolvedValue(insight(NEW));
    await act(async () => { await qc.refetchQueries(); });
    await waitFor(() => expect(v.getByText(NEW, { includeHiddenElements: true })).toBeTruthy()); // on the card behind the sheet
    expect([box(v), line(v), off(v, 'coach-insight-edit-send')]).toEqual(['My own words', null, false]);
  });
});
