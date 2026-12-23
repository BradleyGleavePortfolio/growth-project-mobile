/**
 * LS round 1 on growth-project-mobile#1144: what the page says when it comes back to the front and the line is slow or
 * gone. Both cases held before this change.
 */
import React from 'react';
import { Alert } from 'react-native';
import { act, fireEvent, render } from '@testing-library/react-native';
import { useBlockedUsersStore } from '../../../store/blockedUsersStore';
import { messagesModerationApi } from '../../../api/messagesApi';
import { readCoachSharing } from '../../../api/coachSharingApi';
import BlockedUsersScreen from '../BlockedUsersScreen';
import TrustCenterScreen from '../../TrustCenterScreen';

const mockFront = new Set<() => unknown>();
const mockNavigation = { goBack: jest.fn(), navigate: jest.fn(), addListener: (_e: string, cb: () => unknown) => { mockFront.add(cb); return () => { mockFront.delete(cb); }; }, getState: () => ({ type: 'stack' }) };
jest.mock('@expo/vector-icons', () => ({ Ionicons: () => null }));
jest.mock('@react-navigation/native', () => ({
  NavigationContext: require('react').createContext(null), useNavigation: () => mockNavigation,
  useFocusEffect: (cb: () => unknown) => { require('react').useEffect(() => { mockFront.add(cb); cb(); return () => { mockFront.delete(cb); }; }, [cb]); },
}));
let mockUser: { id: string; role: string; coach_id: string | null } = { id: 'u', role: 'student', coach_id: null };
jest.mock('../../../hooks/useCurrentUser', () => ({ useCurrentUser: () => mockUser }));
jest.mock('../../../hooks/useFeatureFlags', () => ({ useFeatureFlags: () => ({ flags: {} }) }));
jest.mock('../../../services/sentry', () => ({ captureError: jest.fn(), captureErrorWithoutPii: jest.fn() }));
jest.mock('../../../services/api', () => ({ __esModule: true, default: { get: jest.fn(async () => { throw new Error('off'); }), post: jest.fn() } }));
jest.mock('../../../services/dataExportApi', () => ({ dataExportApi: { requestExport: jest.fn() } }));
jest.mock('../../../api/coachSharingApi', () => ({ readCoachSharing: jest.fn() }));
jest.mock('../../../api/messagesApi', () => ({ messagesModerationApi: { listBlocked: jest.fn(), unblock: jest.fn(async () => undefined) } }));

const settle = () => act(async () => { for (let i = 0; i < 8; i += 1) await Promise.resolve(); });
const comeBack = () => act(async () => { [...mockFront].forEach((cb) => { cb(); }); });
beforeEach(async () => { mockFront.clear(); await useBlockedUsersStore.getState().reset(); });

it('Blocked users: a person who was unblocked while the page read again on a slow line stays unblocked', async () => {
  const row = { blockedId: 'b1', displayName: 'Robin Vale', blockedAt: '2026-10-01T10:00:00Z' };
  const list = messagesModerationApi.listBlocked as jest.Mock;
  list.mockResolvedValueOnce({ blocked: [row] });
  const ui = await render(<BlockedUsersScreen />);
  await settle();
  let answer: (v: unknown) => void = () => undefined;
  list.mockReturnValueOnce(new Promise((ok) => { answer = ok; }));
  await comeBack(); // the read leaves while Robin is still blocked
  const asked = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
  await fireEvent.press(ui.getByLabelText('Unblock Robin Vale'));
  const [, unblock] = asked.mock.calls[0][2] as { onPress: () => Promise<void> }[];
  await act(async () => { await unblock.onPress(); });
  expect(ui.queryByText('Robin Vale')).toBeNull();
  await act(async () => { answer({ blocked: [row] }); });
  await settle();
  expect(useBlockedUsersStore.getState().isBlocked('b1')).toBe(false);
  expect(ui.queryByText('Robin Vale')).toBeNull();
});

it('Trust & Privacy: a coach joined in another tab is named when the read on the way back fails', async () => {
  const read = readCoachSharing as jest.Mock;
  read.mockResolvedValueOnce({ kind: 'no_coach' });
  const ui = await render(<TrustCenterScreen navigation={mockNavigation as never} />);
  await settle();
  expect(ui.queryByText(/^Your coach . everything you log/)).toBeNull();
  read.mockResolvedValue({ kind: 'error' });
  mockUser = { ...mockUser, coach_id: 'c' }; // the account's own coach link says it
  await ui.rerender(<TrustCenterScreen navigation={mockNavigation as never} />);
  await comeBack();
  await settle();
  expect(ui.getByText(/^Your coach . everything you log/)).toBeTruthy();
});
