/** LO round 1 on growth-project-mobile#1192: a reviewer's own cases, on a throwaway branch only. */
import React from 'react';
import { Alert, ScrollView } from 'react-native';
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


const answered = (status: number, message: unknown = 'x') => Object.assign(new Error('refused'), { isAxiosError: true, response: { status, data: { message } } });
beforeEach(() => { jest.clearAllMocks(); jest.spyOn(console, 'error').mockImplementation(() => undefined); jest.spyOn(Alert, 'alert').mockImplementation(() => undefined); jest.spyOn(ScrollView.prototype, 'scrollToEnd').mockImplementation(() => undefined); });
const type = (view: Awaited<ReturnType<typeof render>>, t: string) => fireEvent.changeText(view.getByTestId('bulk-paste-input'), t);

it('LO: the row the server names is counted in what was sent, not in what was typed', async () => {
  mockBulkInvite.mockRejectedValueOnce(answered(400, ['rows.1.email must be an email']));
  const view = await render(<BulkInviteScreen />);
  await type(view, 'bad\nA@ex.com\na@ex.com\nb@ex.com, Bo\nc@ex.com');
  await fireEvent.press(view.getByTestId('bulk-submit'));
  await waitFor(() => expect(view.getByTestId('bulk-send-failed')).toBeTruthy());
  const marked = view.getAllByTestId('bulk-row-invalid').map((r) => within(r).getAllByText(/ex\.com|bad/)[0].props.children);
  expect(marked).toEqual(['bad', 'b@ex.com']);
  expect(view.getByLabelText('Send 2 invites')).toBeTruthy();
});

it('LO: every row refused: nothing is left to send, and the button waits', async () => {
  mockBulkInvite.mockRejectedValueOnce(answered(400, ['rows.0.email must be an email']));
  const view = await render(<BulkInviteScreen />);
  await type(view, 'a@ex.com');
  await fireEvent.press(view.getByTestId('bulk-submit'));
  await waitFor(() => expect(view.getByTestId('bulk-send-failed')).toBeTruthy());
  expect(view.getByTestId('bulk-submit').props.accessibilityState).toMatchObject({ disabled: true });
  await type(view, 'ab@ex.com');
  expect(view.getByTestId('bulk-submit').props.accessibilityState).toMatchObject({ disabled: false });
});

it.each([['a list that names no row', ['rows must contain no more than 100 elements']], ['a row that was never sent', ['rows.7.email must be an email']], ['a plain sentence', 'Bad Request']])('LO: a 400 with %s marks nothing and does not blame the connection', async (_n, message) => {
  mockBulkInvite.mockRejectedValueOnce(answered(400, message));
  const view = await render(<BulkInviteScreen />);
  await type(view, 'a@ex.com');
  await fireEvent.press(view.getByTestId('bulk-submit'));
  await waitFor(() => expect(view.getByText('Could not send invites. Your email list is still here. Try again in a moment.')).toBeTruthy());
  expect(view.queryByTestId('bulk-row-invalid')).toBeNull();
});

it('LO: after no answer a second Send that is answered takes the sentence away', async () => {
  mockBulkInvite.mockRejectedValueOnce(Object.assign(new Error('timeout'), { isAxiosError: true, code: 'ECONNABORTED' })).mockResolvedValueOnce({ results: [{ email: 'a@ex.com', status: 'created', emailQueued: true }] });
  const view = await render(<BulkInviteScreen />);
  await type(view, 'a@ex.com');
  await fireEvent.press(view.getByTestId('bulk-submit'));
  await waitFor(() => expect(view.getByTestId('bulk-check-list')).toBeTruthy());
  await fireEvent.press(view.getByTestId('bulk-submit'));
  await waitFor(() => expect(view.getByTestId('bulk-results')).toBeTruthy());
  expect(view.queryByTestId('bulk-send-failed')).toBeNull();
});
