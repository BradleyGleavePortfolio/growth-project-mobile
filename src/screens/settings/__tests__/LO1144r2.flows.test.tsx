/** LO round 2: a deletion and a change of mind on a bad line; unblocking while the page reads; who can see your data. */
import React from 'react';
import { Alert } from 'react-native';
import { act, fireEvent, render } from '@testing-library/react-native';
import { SafeAreaInsetsContext } from 'react-native-safe-area-context';
import { useBlockedUsersStore } from '../../../store/blockedUsersStore';
import { messagesModerationApi } from '../../../api/messagesApi';
import { readCoachSharing } from '../../../api/coachSharingApi';
import TrustCenterScreen from '../../TrustCenterScreen';
import BlockedUsersScreen from '../BlockedUsersScreen';
import CoachSharingScreen from '../CoachSharingScreen';
import DeleteAccountScreen from '../DeleteAccountScreen';

const mockGoBack = jest.fn();
/** What the page does when it comes back to the front: another tab was open over it. */
const mockOnFocus = new Set<() => unknown>();
/** The stack the page is in, and what holds that stack: the app's tab bar, or nothing in the flows before it. */
let mockTabs = true;
const mockNavigation = { goBack: mockGoBack, navigate: jest.fn(), addListener: (_focus: string, cb: () => unknown) => { mockOnFocus.add(cb); return () => { mockOnFocus.delete(cb); }; }, getState: () => ({ type: 'stack' }),
  getParent: () => (mockTabs ? { getState: () => ({ type: 'tab' }), getParent: () => undefined } : undefined) };
jest.mock('@expo/vector-icons', () => ({
  Ionicons: ({ name, size, style }: { name: string; size: number; style?: unknown }) => require('react').createElement(require('react-native').View, { testID: `icon-${name}`, style: [{ width: size, height: size }, style] }),
}));
jest.mock('@react-navigation/native', () => ({
  NavigationContext: require('react').createContext({ goBack: () => mockGoBack() }),
  useNavigation: () => mockNavigation,
  useFocusEffect: (cb: () => void) => { require('react').useEffect(() => { mockOnFocus.add(cb); const left = cb() as unknown as (() => void) | undefined; return () => { mockOnFocus.delete(cb); left?.(); }; }, [cb]); },
}));
const ALEX = { id: 'u', email: 'alex@example.com', role: 'student', coach_id: 'c' };
let mockUser: typeof ALEX | null = ALEX;
jest.mock('../../../hooks/useCurrentUser', () => ({ useCurrentUser: () => mockUser }));
jest.mock('../../../hooks/useFeatureFlags', () => ({ useFeatureFlags: () => ({ flags: {} }) }));
jest.mock('../../../services/sentry', () => ({ captureError: jest.fn(), captureErrorWithoutPii: jest.fn() }));
jest.mock('../../../services/authActions', () => ({ signOut: jest.fn() }));
jest.mock('../../../utils/appleAuth', () => ({ isAppleAuthAvailable: jest.fn(async () => true), reauthenticateWithApple: jest.fn() }));
jest.mock('../../../utils/googleReauth', () => ({ reauthenticateWithGoogle: jest.fn() }));
let mockProviders: string[] = ['email'];
jest.mock('../../../utils/authProviders', () => ({ getSignInProviders: jest.fn(async () => mockProviders) }));
let mockDeletion: Record<string, unknown> = {};
const mockIssue = jest.fn();
jest.mock('../../../services/api', () => ({
  __esModule: true, default: { get: jest.fn(async () => { throw new Error('off'); }), post: jest.fn() },
  isAccountDeletedError: (e: { gone?: boolean }) => !!e?.gone,
  deletionApi: {
    getDeletionStatus: jest.fn(async () => { if (mockDeletion.throws) throw mockDeletion.throws; return { data: mockDeletion }; }), issueRecentAuthToken: (...a: unknown[]) => mockIssue(...a),
    requestDeletion: jest.fn(async () => ({ data: mockScheduled })), cancelDeletion: jest.fn(async () => { throw { isAxiosError: true, message: 'no', response: { status: 500, data: { request_id: '3f2b8c1e-0000' } } }; }),
  },
}));
let mockSupport = 'opened';
let mockFontScale = 1;
let mockW = 390; let mockH = 844;
jest.mock('react-native/Libraries/Utilities/useWindowDimensions', () => ({ __esModule: true, default: () => ({ width: mockW, height: mockH, scale: 3, fontScale: mockFontScale }) }));
jest.mock('../../../services/support/crisp.service', () => ({ openSupportChat: () => mockSupport }));
let mockSharing: Record<string, unknown> = {};
jest.mock('../../../api/coachSharingApi', () => ({ readCoachSharing: jest.fn(async () => mockSharing) }));
let mockExport: () => Promise<unknown> = async () => null;
jest.mock('../../../services/dataExportApi', () => ({
  ...jest.requireActual('../../../services/dataExportApi'),
  dataExportApi: { getStatus: () => mockExport(), requestExport: jest.fn(), createDownloadLink: jest.fn() },
}));
let mockBlocked: unknown[] = [];
jest.mock('../../../api/messagesApi', () => ({ messagesModerationApi: { listBlocked: jest.fn(async () => ({ blocked: mockBlocked })), unblock: jest.fn() } }));

const OPEN = { state: 'none', grace_days: 14 };
const mockScheduled = { state: 'confirmed', grace_days: 14, purge_after: '2027-01-05T12:00:00Z', cancellable: true };
const READY = { id: 'e', status: 'READY', created_at: '2026-12-22T09:00:00Z', completed_at: '2026-12-22T09:01:00Z', expires_at: '2026-12-29T09:01:00Z',
  file_size_bytes: 4200000, download_token: 't', download_available: true, next_request_at: '2099-01-01T09:00:00Z' };
const TWO = [{ blockedId: 'b1', displayName: 'Robin Vale', blockedAt: '2026-10-01T10:00:00Z' }, { blockedId: 'b2', displayName: 'Casey Holt', blockedAt: '2026-11-01T10:00:00Z' }];



import { deletionApi } from '../../../services/api';
const settle = () => act(async () => { await new Promise((done) => setTimeout(done, 3)); });
const el = (page: React.ReactElement) => <SafeAreaInsetsContext.Provider value={{ top: 24, bottom: 24, left: 0, right: 0 }}>{page}</SafeAreaInsetsContext.Provider>;
const later = <T,>() => { let yes: (v: T) => void = () => undefined; let nope: (e: unknown) => void = () => undefined; const p = new Promise<T>((a, b) => { yes = a; nope = b; }); return { p, yes, nope }; };
const back = () => act(async () => { [...mockOnFocus].forEach((come) => come()); await new Promise((done) => setTimeout(done, 3)); });
const list = messagesModerationApi.listBlocked as jest.Mock;
const lift = messagesModerationApi.unblock as jest.Mock;
const held = () => useBlockedUsersStore.getState().blocked.map((b) => b.id);
const no = { isAxiosError: true, message: 'Network Error' };
let ask: jest.SpyInstance;
const yes = (n: number) => { const b = ask.mock.calls[n][2]; return b[b.length - 1].onPress(); };

beforeEach(async () => {
  jest.clearAllMocks(); mockOnFocus.clear();
  mockTabs = true; mockUser = ALEX; mockProviders = ['email']; mockDeletion = OPEN; mockSharing = { kind: 'ok', state: { coachId: 'c' } }; mockBlocked = [];
  list.mockReset().mockImplementation(async () => ({ blocked: mockBlocked })); lift.mockReset().mockResolvedValue(undefined);
  mockIssue.mockReset().mockResolvedValue({ data: { token: 'r' } });
  await useBlockedUsersStore.getState().reset();
  ask = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
});

describe('Delete account, then a change of mind on a bad line', () => {
  it('asks once, answers, takes the old answer away at the next press, and says when it is kept', async () => {
    const ui = await render(el(<DeleteAccountScreen navigation={mockNavigation as never} />));
    await settle();
    await fireEvent.changeText(ui.getByTestId('confirm-input'), 'delete');
    await fireEvent.changeText(ui.getByTestId('password-input'), 'a-password');
    const slow = later<unknown>(); mockIssue.mockReturnValueOnce(slow.p);
    await fireEvent.press(ui.getByTestId('confirm-button')); await fireEvent.press(ui.getByTestId('confirm-button'));
    expect(mockIssue).toHaveBeenCalledTimes(1);
    await act(async () => { slow.yes({ data: { token: 'r' } }); }); await settle();
    expect(deletionApi.requestDeletion).toHaveBeenCalledTimes(1);
    expect(ui.getByTestId('deletion-date')).toBeTruthy();
    // a change of mind, no signal
    const cancel = deletionApi.cancelDeletion as jest.Mock;
    cancel.mockRejectedValueOnce(no);
    await fireEvent.press(ui.getByTestId('keep-account-button'));
    await act(async () => { await yes(0); });
    expect(ui.getByText(/^The server could not be reached/)).toBeTruthy();
    // again: the old answer goes while the new one is on its way, the button shows it works and takes no second press
    const second = later<unknown>(); cancel.mockReturnValueOnce(second.p);
    await fireEvent.press(ui.getByTestId('keep-account-button'));
    await act(async () => { void yes(1); });
    expect(ui.queryByText(/^The server could not be reached/)).toBeNull();
    expect(ui.getByTestId('keep-account-button').props.accessibilityState).toMatchObject({ busy: true, disabled: true });
    await fireEvent.press(ui.getByTestId('keep-account-button'));
    expect(ask).toHaveBeenCalledTimes(2);
    mockDeletion = OPEN;
    await act(async () => { second.yes({}); }); await settle();
    expect(cancel).toHaveBeenCalledTimes(2);
    expect(ask.mock.calls[2][0]).toBe('Deletion cancelled');
    expect(ui.getByTestId('confirm-input').props.value).toBe('');
  });
  it('the way back when only the last read fails: said as kept, and the page offers Try again', async () => {
    mockDeletion = mockScheduled;
    const ui = await render(el(<DeleteAccountScreen navigation={mockNavigation as never} />));
    await settle();
    (deletionApi.cancelDeletion as jest.Mock).mockResolvedValueOnce({});
    await fireEvent.press(ui.getByTestId('keep-account-button'));
    mockDeletion = { throws: no };
    await act(async () => { await yes(0); }); await settle();
    expect(ask.mock.calls[1][0]).toBe('Deletion cancelled');
    expect(ui.getByTestId('status-retry')).toBeTruthy();
  });
});

describe('Blocked users', () => {
  const A = { blockedId: 'b1', displayName: 'Bartholomew Featherstonehaugh', blockedAt: '2026-10-01T10:00:00Z' };
  const B = { blockedId: 'b2', displayName: 'Casey Holt', blockedAt: '2026-11-01T10:00:00Z' };
  const open = async () => { const ui = await render(el(<BlockedUsersScreen />)); await settle(); return ui; };

  it('one read at the opening and one at each way back', async () => {
    mockBlocked = [A]; await open();
    expect(list).toHaveBeenCalledTimes(1);
    await back(); expect(list).toHaveBeenCalledTimes(2);
    await back(); expect(list).toHaveBeenCalledTimes(3);
  });
  it('the answer lands before the unblock is through: the person leaves with the unblock and stays away', async () => {
    mockBlocked = [A, B]; const ui = await open();
    const read = later<unknown>(); list.mockReturnValueOnce(read.p); await back();
    const gone = later<unknown>(); lift.mockReturnValueOnce(gone.p);
    await fireEvent.press(ui.getByLabelText('Unblock Bartholomew Featherstonehaugh'));
    await act(async () => { void yes(0); });
    await act(async () => { read.yes({ blocked: [A, B] }); }); await settle();
    expect(held()).toEqual(['b1', 'b2']);
    await act(async () => { gone.yes(undefined); }); await settle();
    expect(held()).toEqual(['b2']); expect(ui.queryByText(A.displayName)).toBeNull();
    expect(lift).toHaveBeenCalledTimes(1);
  });
  it('the unblock fails while the page reads: the person stays, and the phone says so', async () => {
    mockBlocked = [A]; const ui = await open();
    const read = later<unknown>(); list.mockReturnValueOnce(read.p); await back();
    lift.mockRejectedValueOnce(no);
    await fireEvent.press(ui.getByLabelText('Unblock Bartholomew Featherstonehaugh'));
    await act(async () => { await yes(0); });
    await act(async () => { read.yes({ blocked: [A] }); }); await settle();
    expect(ask.mock.calls[1][0]).toBe('Could not unblock');
    expect(ui.getByText(A.displayName)).toBeTruthy();
  });
  it('the last person: No blocked users once the list is empty, also when an older answer comes after it', async () => {
    mockBlocked = [A]; const ui = await open();
    const read = later<unknown>(); list.mockReturnValueOnce(read.p); await back();
    await fireEvent.press(ui.getByLabelText('Unblock Bartholomew Featherstonehaugh'));
    await act(async () => { await yes(0); });
    await act(async () => { read.yes({ blocked: [A] }); }); await settle();
    expect(held()).toEqual([]); expect(ui.getByText('No blocked users')).toBeTruthy();
  });
  it('another person on the same phone while a read runs: nobody of the first account shows', async () => {
    mockBlocked = [A]; const read = later<unknown>(); list.mockReturnValueOnce(read.p);
    const ui = await open();
    useBlockedUsersStore.getState().retire();
    mockUser = { ...ALEX, id: 'v' }; mockBlocked = [];
    await ui.rerender(el(<BlockedUsersScreen />)); await settle();
    await act(async () => { read.yes({ blocked: [A] }); }); await settle();
    expect(held()).toEqual([]); expect(useBlockedUsersStore.getState().userId).toBe('v');
    expect(ui.queryByText(A.displayName)).toBeNull();
  });
  it('C2, red at d4ca117b: a person the phone did not list yet when the read left, unblocked in Community safety meanwhile, stays away', async () => {
    const read = later<unknown>(); list.mockReturnValueOnce(read.p);
    const ui = await open();
    await act(async () => { await useBlockedUsersStore.getState().unblock('b1'); });
    await act(async () => { read.yes({ blocked: [A] }); }); await settle();
    expect(held()).toEqual([]); expect(ui.queryByText(A.displayName)).toBeNull();
  });
});

describe('who can see your data', () => {
  const coach = /^Your coach — everything you log/;
  it('one read at the opening, one at each way back, none for a coach account', async () => {
    const ui = await render(el(<TrustCenterScreen navigation={mockNavigation as never} />)); await settle();
    expect(readCoachSharing).toHaveBeenCalledTimes(1);
    await back(); expect(readCoachSharing).toHaveBeenCalledTimes(2);
    await ui.unmount();
    (readCoachSharing as jest.Mock).mockClear(); mockUser = { ...ALEX, role: 'coach' };
    await render(el(<TrustCenterScreen navigation={mockNavigation as never} />)); await settle(); await back();
    expect(readCoachSharing).toHaveBeenCalledTimes(0);
  });
  it('a coach read once stays through a failed read, a coach just joined shows after one', async () => {
    const page = <TrustCenterScreen navigation={mockNavigation as never} />;
    const ui = await render(el(page)); await settle();
    expect(ui.getByText(coach)).toBeTruthy();
    mockSharing = { kind: 'error' }; await back();
    expect(ui.getByText(coach)).toBeTruthy(); await ui.unmount();
    mockUser = { ...ALEX, coach_id: '' };
    const two = await render(el(page)); await settle();
    expect(two.queryByText(coach)).toBeNull();
    mockUser = ALEX; await two.rerender(el(<TrustCenterScreen navigation={mockNavigation as never} />)); await back();
    expect(two.getByText(coach)).toBeTruthy();
  });
  it('Coach sharing: one read at the opening and one at each way back', async () => {
    await render(el(<CoachSharingScreen />)); await settle();
    expect(readCoachSharing).toHaveBeenCalledTimes(1);
    await back(); expect(readCoachSharing).toHaveBeenCalledTimes(2);
  });
});
