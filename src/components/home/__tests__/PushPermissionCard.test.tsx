import React from 'react';
import { act, fireEvent, render, waitFor } from '@testing-library/react-native';

const mockGetPerms = jest.fn();
jest.mock('expo-notifications', () => ({ getPermissionsAsync: () => mockGetPerms() }));
const mockRegister = jest.fn();
jest.mock('../../../services/pushNotifications', () => ({
  registerForPushNotifications: (o: unknown) => mockRegister(o),
}));
const mockUpdate = jest.fn((_t: string) => Promise.resolve());
jest.mock('../../../services/api', () => ({ usersApi: { updatePushToken: (t: string) => mockUpdate(t) } }));
const mockStore = new Map<string, string>();
jest.mock('../../../storage/mmkv', () => ({
  prefsStorage: {
    getStringAsync: async (k: string) => mockStore.get(k),
    set: async (k: string, v: string) => void mockStore.set(k, v),
  },
}));
const mockUser = { id: 'u1', coach_id: '' };
jest.mock('../../../hooks/useCurrentUser', () => ({ useCurrentUser: () => mockUser }));
jest.mock('../../../theme/ThemeProvider', () => ({
  useTheme: () => ({ semanticColors: new Proxy({}, { get: () => '#000000' }) }),
}));

import PushPermissionCard, { pushPrimerDismissedKey } from '../PushPermissionCard';
import { useTourStore } from '../../../tour/tourStore';

describe('PushPermissionCard (deferred OS prompt)', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockStore.clear();
    mockUser.coach_id = '';
  });

  it.each([false, true])('keeps both permission actions with honest linked-coach copy: %s', async (linked) => {
    mockUser.coach_id = linked ? 'c1' : '';
    mockGetPerms.mockResolvedValue({ status: 'undetermined', canAskAgain: true });
    const { findByText, getByLabelText } = await render(<PushPermissionCard />);
    expect(await findByText(linked ? /plan updates from your coach/ : /reminders you set in the app/)).toBeTruthy();
    expect(getByLabelText('Turn on notifications')).toBeTruthy();
    expect(getByLabelText('Not now')).toBeTruthy();
  });

  it('shows when permission is undetermined and prompts only on tap', async () => {
    mockGetPerms.mockResolvedValue({ status: 'undetermined', canAskAgain: true });
    mockRegister.mockResolvedValue({ token: 'tok', granted: true });
    const { findByTestId, getByTestId, queryByTestId } = await render(<PushPermissionCard />);
    await findByTestId('push-permission-card');
    expect(mockRegister).not.toHaveBeenCalled();
    await fireEvent.press(getByTestId('push-permission-enable'));
    await waitFor(() => expect(mockRegister).toHaveBeenCalledWith({ requestPermission: true }));
    await waitFor(() => expect(mockUpdate).toHaveBeenCalledWith('tok'));
    await waitFor(() => expect(queryByTestId('push-permission-card')).toBeNull());
    expect(mockStore.get(pushPrimerDismissedKey('u1'))).toBe('true');
  });

  it('MSG-TIME-M: while a message of the coach waits it says why, in the order\'s words', async () => {
    mockUser.coach_id = 'c1';
    mockGetPerms.mockResolvedValue({ status: 'undetermined', canAskAgain: true });
    const shown = jest.fn();
    const { findByText, getByLabelText } = await render(<PushPermissionCard presentation="home" coachWrites onShown={shown} />);
    expect(await findByText('Your coach is writing to you. Turn on notifications so you see it.')).toBeTruthy();
    expect(shown).toHaveBeenLastCalledWith(true);
    expect(getByLabelText('Turn on notifications')).toBeTruthy();
    expect(getByLabelText('Not now')).toBeTruthy();
    expect(mockRegister).not.toHaveBeenCalled(); // the phone's own question only after the tap
    await fireEvent.press(getByLabelText('Not now'));
    expect(shown).toHaveBeenLastCalledWith(false);
  });

  it('coach audience (C-S-PUSH-3): coach copy, then the same token registration on tap', async () => {
    mockGetPerms.mockResolvedValue({ status: 'undetermined', canAskAgain: true });
    mockRegister.mockResolvedValue({ token: 'coach-tok', granted: true });
    const { findByTestId, getByTestId, getByText, queryByText } = await render(
      <PushPermissionCard audience="coach" />,
    );
    await findByTestId('push-permission-card');
    expect(getByText('Turn on notifications so you see client messages and bookings as they arrive.')).toBeTruthy();
    expect(queryByText(/plan updates from your coach/)).toBeNull();
    await fireEvent.press(getByTestId('push-permission-enable'));
    await waitFor(() => expect(mockRegister).toHaveBeenCalledWith({ requestPermission: true }));
    await waitFor(() => expect(mockUpdate).toHaveBeenCalledWith('coach-tok'));
    expect(mockStore.get(pushPrimerDismissedKey('u1'))).toBe('true');
  });

  it('TOUR-133: hides while the three pages are due, and stays away after them once it was answered', async () => {
    mockGetPerms.mockResolvedValue({ status: 'undetermined', canAskAgain: true });
    useTourStore.setState({ userId: 'u1', known: true });
    const { queryByTestId } = await render(<PushPermissionCard />);
    await act(async () => { await new Promise((r) => setTimeout(r, 10)); });
    expect(queryByTestId('push-permission-card')).toBeNull();
    mockStore.set(pushPrimerDismissedKey('u1'), 'true'); // "Not now", said before the pages were over
    await act(async () => useTourStore.setState({ seen: ['story'] }));
    await act(async () => { await new Promise((r) => setTimeout(r, 10)); });
    expect(queryByTestId('push-permission-card')).toBeNull();
    useTourStore.setState(useTourStore.getInitialState(), true);
  });

  it('TOUR-KEEP-M, TOUR-STORIES-M: stays away while the three pages are due, or nobody knows yet, so it does not come and go', async () => {
    mockGetPerms.mockResolvedValue({ status: 'undetermined', canAskAgain: true });
    useTourStore.setState({ userId: 'u1' });
    const { queryByTestId, findByTestId } = await render(<PushPermissionCard />);
    const still = async () => { await act(async () => { await new Promise((r) => setTimeout(r, 10)); }); return !!queryByTestId('push-permission-card'); };
    expect(await still()).toBe(false);
    await act(async () => useTourStore.setState({ known: true })); // the pages are due
    expect(await still()).toBe(false);
    await act(async () => useTourStore.setState({ skipped: true })); // the account said: skipped
    expect(await findByTestId('push-permission-card')).toBeTruthy();
    useTourStore.setState(useTourStore.getInitialState(), true);
  });

  it('stays hidden when already granted', async () => {
    mockGetPerms.mockResolvedValue({ status: 'granted', canAskAgain: true });
    const { queryByTestId } = await render(<PushPermissionCard />);
    await new Promise((r) => setTimeout(r, 10));
    expect(queryByTestId('push-permission-card')).toBeNull();
  });

  it('stays hidden after "Not now" (per-user key)', async () => {
    mockStore.set(pushPrimerDismissedKey('u1'), 'true');
    mockGetPerms.mockResolvedValue({ status: 'undetermined', canAskAgain: true });
    const { queryByTestId } = await render(<PushPermissionCard />);
    await new Promise((r) => setTimeout(r, 10));
    expect(queryByTestId('push-permission-card')).toBeNull();
    expect(mockGetPerms).not.toHaveBeenCalled();
  });

  it('"Not now" dismisses without prompting', async () => {
    mockGetPerms.mockResolvedValue({ status: 'undetermined', canAskAgain: true });
    const { findByTestId, queryByTestId } = await render(<PushPermissionCard />);
    await fireEvent.press(await findByTestId('push-permission-dismiss'));
    await waitFor(() => expect(queryByTestId('push-permission-card')).toBeNull());
    expect(mockRegister).not.toHaveBeenCalled();
  });
});
