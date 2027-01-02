/**
 * BulkInviteScreen.test — Email Pipeline v1 (behavioral).
 *
 * Covers:
 *   - Renders in paste mode and shows the paste input.
 *   - Pasted lines are parsed into rows (email, name, note), every row is
 *     previewed valid or invalid, and display-unsafe rows never reach the API.
 *   - Submit hits `invitesApi.bulkInvite` with the cleaned valid rows, each
 *     with its name and note (the api layer translates that to the `rows`
 *     shape — covered in `invitesApi.test`).
 *   - Per-email result pills render after a successful response; Retry puts
 *     the failed rows back with their names and notes (INVITE-ONE-M).
 *   - A bulk failure shows a fixed safe notice, never the raw error.
 */

import React from 'react';
import { Alert, ScrollView } from 'react-native';
import * as DocumentPicker from 'expo-document-picker';
import { render, fireEvent, waitFor, within } from '@testing-library/react-native';

jest.mock('expo-clipboard', () => ({
  setStringAsync: jest.fn().mockResolvedValue(undefined),
}));

jest.mock('expo-document-picker', () => ({
  getDocumentAsync: jest.fn(),
}));

const mockBulkInvite = jest.fn();
jest.mock('../api/invites', () => {
  const actual = jest.requireActual('../api/invites');
  return {
    ...actual,
    invitesApi: {
      bulkInvite: (...args: unknown[]) => mockBulkInvite(...args),
    },
  };
});

const mockGoBack = jest.fn();
const mockNavigate = jest.fn();
jest.mock('@react-navigation/native', () => ({
  useNavigation: () => ({ canGoBack: () => true, goBack: mockGoBack, navigate: mockNavigate }),
  useFocusEffect: (effect: () => void | (() => void)) => jest.requireActual('react').useEffect(effect, [effect]),
}));

import BulkInviteScreen from '../screens/coach/BulkInviteScreen';

describe('BulkInviteScreen — RTL', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
  });

  it('renders the paste mode by default', async () => {
    const { getByTestId, getByLabelText } = await render(<BulkInviteScreen />);
    expect(getByLabelText('Paste').props.accessibilityState).toMatchObject({ checked: true });
    expect(getByTestId('bulk-paste-input')).toBeTruthy();
  });

  it('paste parses valid emails, surfaces the count, and sends them to the API on submit', async () => {
    mockBulkInvite.mockResolvedValueOnce({
      results: [
        { email: 'a@ex.com', status: 'created', emailQueued: true, inviteId: 'i1' },
        { email: 'b@ex.com', status: 'reused', emailQueued: true, inviteId: 'i2' },
        { email: 'c@ex.com', status: 'failed', emailQueued: false, error: 'x' },
      ],
    });

    const { getByTestId, getAllByTestId } = await render(<BulkInviteScreen />);
    await fireEvent.changeText(
      getByTestId('bulk-paste-input'),
      'a@ex.com\nb@ex.com\nc@ex.com',
    );
    await fireEvent.press(getByTestId('bulk-submit'));

    await waitFor(() => {
      expect(mockBulkInvite).toHaveBeenCalledTimes(1);
    });
    expect(mockBulkInvite).toHaveBeenCalledWith(
      [{ email: 'a@ex.com' }, { email: 'b@ex.com' }, { email: 'c@ex.com' }],
      undefined,
    );

    await waitFor(() => {
      expect(getByTestId('bulk-results')).toBeTruthy();
    });

    expect(getAllByTestId('bulk-result-created')).toHaveLength(1);
    expect(getAllByTestId('bulk-result-reused')).toHaveLength(1);
    expect(getAllByTestId('bulk-result-failed')).toHaveLength(1);
    expect(getByTestId('bulk-copy-failed')).toBeTruthy();
    expect(getByTestId('bulk-retry-failed')).toBeTruthy();
  });

  it('surfaces a parsed summary with valid + invalid counts', async () => {
    const { getByTestId } = await render(<BulkInviteScreen />);
    await fireEvent.changeText(
      getByTestId('bulk-paste-input'),
      'a@ex.com\nnot-an-email\nb@ex.com',
    );
    expect(getByTestId('bulk-parsed-summary')).toBeTruthy();
  });

  it('rejects HTML-flavored "email" candidates as invalid', async () => {
    mockBulkInvite.mockResolvedValueOnce({ results: [] });
    const { getByTestId } = await render(<BulkInviteScreen />);
    await fireEvent.changeText(
      getByTestId('bulk-paste-input'),
      'a@ex.com\n"<script>"@ex.com\nattacker<x>@ex.com',
    );
    // Parsed summary surfaces both groups while the paste field still
    // holds the input.
    expect(getByTestId('bulk-parsed-summary')).toBeTruthy();
    await fireEvent.press(getByTestId('bulk-submit'));
    await waitFor(() => expect(mockBulkInvite).toHaveBeenCalledTimes(1));
    // Only the clean address survives validation; the HTML-flavored rows
    // are filtered out before the network call.
    expect(mockBulkInvite).toHaveBeenCalledWith([{ email: 'a@ex.com' }], undefined);
  });

  it('bulk failure: shows a fixed safe notice, never the raw error message, and keeps the list', async () => {
    mockBulkInvite.mockRejectedValueOnce(
      new Error('ECONNREFUSED postgres://_TOKEN@host'),
    );
    const { getByTestId, queryByText } = await render(<BulkInviteScreen />);
    await fireEvent.changeText(getByTestId('bulk-paste-input'), 'a@ex.com, Alice');
    await fireEvent.press(getByTestId('bulk-submit'));
    await waitFor(() => expect(getByTestId('bulk-send-failed')).toBeTruthy());
    expect(queryByText(
      'Could not send invites. Your email list is still here. Check your connection and try sending the invites again.',
    )).toBeTruthy();
    expect(queryByText(/ECONNREFUSED/)).toBeNull();
    expect(getByTestId('bulk-paste-input').props.value).toBe('a@ex.com, Alice');
  });

  // COACH-INVITES-C-M (MP-2, MP-3): what the answer to Send says, and that it says no more than is known.
  const answered = (status: number, message: unknown = 'x') => Object.assign(new Error('refused'), { isAxiosError: true, response: { status, data: { message } } });
  const send = async (view: Awaited<ReturnType<typeof render>>, answer: unknown, lines = 'a@ex.com, Alice, Knee\nb@ex.com\nc@ex.com') => {
    jest.spyOn(console, 'error').mockImplementation(() => undefined);
    mockBulkInvite.mockRejectedValueOnce(answer);
    await fireEvent.changeText(view.getByTestId('bulk-paste-input'), lines);
    await fireEvent.press(view.getByTestId('bulk-submit'));
    await waitFor(() => expect(view.getByTestId('bulk-send-failed')).toBeTruthy());
    return within(view.getByTestId('bulk-send-failed'));
  };

  it('a mistyped address is marked before Send and never sent', async () => {
    mockBulkInvite.mockResolvedValueOnce({ results: [] });
    const view = await render(<BulkInviteScreen />);
    await fireEvent.changeText(view.getByTestId('bulk-paste-input'), 'joe@example.c\njoe@example.com1\na@ex.com');
    expect(view.getAllByTestId('bulk-row-invalid')).toHaveLength(2);
    await fireEvent.press(view.getByTestId('bulk-submit'));
    await waitFor(() => expect(mockBulkInvite).toHaveBeenCalledWith([{ email: 'a@ex.com' }], undefined));
  });

  it('rows the server refuses are marked, the rest stay typed, and Send takes the rest', async () => {
    const view = await render(<BulkInviteScreen />);
    const notice = await send(view, answered(400, ['rows.1.email must be an email', 'rows.1.email must be shorter than or equal to 254 characters']));
    expect(notice.getByText('Could not send invites. Your email list is still here. Fix the rows marked invalid, or send the rest.')).toBeTruthy();
    expect(within(view.getByTestId('bulk-row-invalid')).getByText('b@ex.com')).toBeTruthy();
    expect(view.getAllByTestId('bulk-row-valid')).toHaveLength(2);
    expect(view.getByTestId('bulk-paste-input').props.value).toBe('a@ex.com, Alice, Knee\nb@ex.com\nc@ex.com');
    mockBulkInvite.mockResolvedValueOnce({ results: [] });
    await fireEvent.press(view.getByLabelText('Send 2 invites'));
    await waitFor(() => expect(mockBulkInvite).toHaveBeenLastCalledWith([{ email: 'a@ex.com', name: 'Alice', note: 'Knee' }, { email: 'c@ex.com' }], undefined));
  });

  it('a refused row that is mended counts again', async () => {
    const view = await render(<BulkInviteScreen />);
    await send(view, answered(400, ['rows.1.email must be an email']));
    await fireEvent.changeText(view.getByTestId('bulk-paste-input'), 'a@ex.com\nbo@ex.com\nc@ex.com');
    expect(view.queryByTestId('bulk-row-invalid')).toBeNull();
    expect(view.queryByTestId('bulk-send-failed')).toBeNull();
  });

  it.each([
    ['no answer in time', Object.assign(new Error('timeout of 120000ms exceeded'), { isAxiosError: true, code: 'ECONNABORTED' })],
    ['the connection lost', Object.assign(new Error('Network Error'), { isAxiosError: true, code: 'ERR_NETWORK' })],
    ['a server that broke off in the middle', answered(502)],
  ])('%s: never says that nothing was sent, and opens the way to the list', async (_name, answer) => {
    const view = await render(<BulkInviteScreen />);
    const notice = await send(view, answer);
    expect(notice.getByText('Some invites may have gone out. Check the list before you send again.')).toBeTruthy();
    expect(view.queryByText(/Could not send|still here/)).toBeNull();
    expect(view.getByTestId('bulk-paste-input').props.value).toContain('a@ex.com, Alice, Knee');
    await fireEvent.press(notice.getByText('Emailed invites'));
    expect(mockNavigate).toHaveBeenCalledWith('CoachInvites');
  });

  it('a refusal that is not the connection and names no row does not blame the connection', async () => {
    const view = await render(<BulkInviteScreen />);
    const notice = await send(view, answered(429));
    expect(notice.getByText('Could not send invites. Your email list is still here. Try again in a moment.')).toBeTruthy();
    expect(notice.queryByText('Emailed invites')).toBeNull();
  });

  it('the answer stands at the foot of a long list, so the page goes to it', async () => {
    const toEnd = jest.spyOn(ScrollView.prototype, 'scrollToEnd').mockImplementation(() => undefined);
    const view = await render(<BulkInviteScreen />);
    await send(view, answered(429), Array.from({ length: 50 }, (_, i) => `u${i}@ex.com`).join('\n')); // over 50 the page asks first
    await fireEvent(view.getByTestId('bulk-send-failed'), 'layout', { nativeEvent: { layout: { x: 0, y: 9000, width: 342, height: 80 } } });
    expect(toEnd).toHaveBeenCalledTimes(1);
  });

  // A phone tells a new place as well as a new size: the band of no connection goes, or a row above is mended.
  it('each answer is brought into view once: the page stays where the coach went, and the next answer comes again', async () => {
    const toEnd = jest.spyOn(ScrollView.prototype, 'scrollToEnd').mockImplementation(() => undefined);
    const view = await render(<BulkInviteScreen />);
    let last: [unknown, number] = [null, 0];
    const stands = async (y: number) => { // told for a new box, also where the old one stood, and for a new place
      const box = view.getByTestId('bulk-send-failed');
      if (last[0] === box && last[1] === y) return;
      last = [box, y];
      await fireEvent(box, 'layout', { nativeEvent: { layout: { x: 24, y, width: 342, height: 120 } } });
    };
    toEnd.mockClear();
    await send(view, answered(502));
    for (const answers of [1, 2]) {
      if (answers === 2) { // Send again, with the list as it stands
        mockBulkInvite.mockRejectedValueOnce(answered(502));
        await fireEvent.press(view.getByTestId('bulk-submit'));
        await waitFor(() => expect(view.getByTestId('bulk-send-failed')).toBeTruthy());
      }
      await stands(9000);
      expect(toEnd).toHaveBeenCalledTimes(answers);
      await stands(9047);
      await stands(9000);
      expect(toEnd).toHaveBeenCalledTimes(answers);
    }
  });

  it('previews every row with its name and note, and sends them (INVITE-ONE-M)', async () => {
    mockBulkInvite.mockResolvedValueOnce({ results: [] });
    const { getByTestId, getAllByTestId, getByText } = await render(<BulkInviteScreen />);
    await fireEvent.changeText(
      getByTestId('bulk-paste-input'),
      'a@ex.com, Alice, Knee first, then hips\nbad-row, Bob\nb@ex.com\tBea',
    );
    expect(getByText('Parsed rows (3)')).toBeTruthy();
    expect(getAllByTestId('bulk-row-valid')).toHaveLength(2);
    expect(getAllByTestId('bulk-row-invalid')).toHaveLength(1);
    expect(getByText('Alice')).toBeTruthy();
    expect(getByText('Knee first, then hips')).toBeTruthy();
    expect(getByText('Bob')).toBeTruthy();
    await fireEvent.changeText(getByTestId('bulk-message-input'), 'Welcome aboard');
    await fireEvent.press(getByTestId('bulk-submit'));
    await waitFor(() => expect(mockBulkInvite).toHaveBeenCalledTimes(1));
    expect(mockBulkInvite).toHaveBeenCalledWith(
      [
        { email: 'a@ex.com', name: 'Alice', note: 'Knee first, then hips' },
        { email: 'b@ex.com', name: 'Bea' },
      ],
      'Welcome aboard',
    );
  });

  it('retry puts the failed rows back with their names, notes and the message', async () => {
    mockBulkInvite.mockResolvedValueOnce({
      results: [
        { email: 'a@ex.com', status: 'created', emailQueued: true, inviteId: 'i1' },
        { email: 'b@ex.com', status: 'failed', emailQueued: false, error: 'x' },
      ],
    });
    const { getByTestId, getByText } = await render(<BulkInviteScreen />);
    await fireEvent.changeText(getByTestId('bulk-paste-input'), 'a@ex.com, Alice\nb@ex.com, Bea, Mon, Wed');
    await fireEvent.changeText(getByTestId('bulk-message-input'), 'Hi');
    await fireEvent.press(getByTestId('bulk-submit'));
    await waitFor(() => expect(getByTestId('bulk-results')).toBeTruthy());
    expect(getByText('Bea')).toBeTruthy();
    await fireEvent.press(getByTestId('bulk-retry-failed'));
    expect(getByTestId('bulk-paste-input').props.value).toBe('b@ex.com, Bea, Mon, Wed');
    expect(getByTestId('bulk-message-input').props.value).toBe('Hi');
  });

  // COACH-BUILDS: an address with a mistake is not lost when the others go out.
  describe('what could not be sent stays', () => {
    const box = (view: Awaited<ReturnType<typeof render>>) => view.getByTestId('bulk-paste-input').props.value;
    const sendAll = async (view: Awaited<ReturnType<typeof render>>, results: object[] = []) => {
      mockBulkInvite.mockResolvedValueOnce({ results });
      await fireEvent.press(view.getByTestId('bulk-submit'));
      await waitFor(() => expect(view.getByTestId('bulk-results')).toBeTruthy());
    };

    it('the line is in the box as it was typed, marked as before, and nobody who was invited is', async () => {
      const long = `dana.example.com, Dana ${'x'.repeat(130)}, Knee, then  hips`;
      const view = await render(<BulkInviteScreen />);
      await fireEvent.changeText(view.getByTestId('bulk-paste-input'), `a@ex.com, Alice\n${long}\n\nb@ex.com; c@ex;d@ex.com\na@ex.com, ${'y'.repeat(121)}`);
      await sendAll(view);
      expect(mockBulkInvite.mock.calls[0][0].map((r: { email: string }) => r.email)).toEqual(['a@ex.com', 'b@ex.com', 'd@ex.com']);
      expect(box(view)).toBe(`${long}\nc@ex`);
      expect([view.getAllByTestId('bulk-row-invalid').length, !!view.getByText('0 valid · 2 invalid')]).toEqual([2, true]);
      await fireEvent.press(view.getByTestId('bulk-submit'));
      expect(mockBulkInvite).toHaveBeenCalledTimes(1);
    });

    it('a row of a file stands in the box too, and a cell of two addresses does not bring back the one that was invited', async () => {
      (DocumentPicker.getDocumentAsync as jest.Mock).mockResolvedValueOnce({ canceled: false, assets: [{ uri: 'file:///list.csv', name: 'list.csv' }] });
      const read = global.fetch;
      global.fetch = (async () => ({ text: async () => 'email\na@ex.com\ndana.example.com\n"A@ex.com; b@ex.com"\n' })) as unknown as typeof fetch;
      const view = await render(<BulkInviteScreen />);
      await fireEvent.press(view.getByLabelText('Upload CSV'));
      await fireEvent.press(view.getByTestId('bulk-csv-pick'));
      await waitFor(() => expect(view.getByText('1 valid · 2 invalid')).toBeTruthy());
      await sendAll(view);
      expect(view.getByLabelText('Paste').props.accessibilityState).toMatchObject({ checked: true });
      expect(box(view)).toBe('dana.example.com\nb@ex.com');
      global.fetch = read;
    });

    it('Retry brings the failed rows back beside it, and a list without a mistake leaves the box empty', async () => {
      const view = await render(<BulkInviteScreen />);
      await fireEvent.changeText(view.getByTestId('bulk-paste-input'), 'a@ex.com, Alice\ndana.example.com');
      await sendAll(view, [{ email: 'a@ex.com', status: 'failed', emailQueued: false, error: 'x' }]);
      await fireEvent.press(view.getByTestId('bulk-retry-failed'));
      expect(box(view)).toBe('a@ex.com, Alice\ndana.example.com');
      await fireEvent.changeText(view.getByTestId('bulk-paste-input'), 'a@ex.com, Alice');
      await sendAll(view);
      expect(box(view)).toBe('');
    });
  });

  it('over the cap of 100: the summary says so and Send stays off', async () => {
    const { getByTestId, getByText } = await render(<BulkInviteScreen />);
    const lines = Array.from({ length: 101 }, (_, i) => `u${i}@ex.com`).join('\n');
    await fireEvent.changeText(getByTestId('bulk-paste-input'), lines);
    expect(getByText('101 valid · over cap (max 100)')).toBeTruthy();
    expect(getByText('+1 more')).toBeTruthy();
    expect(getByTestId('bulk-submit').props.accessibilityState).toMatchObject({ disabled: true });
  });
});
