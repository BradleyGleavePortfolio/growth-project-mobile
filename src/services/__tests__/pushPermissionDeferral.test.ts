/**
 * Rule 28: sign-in must not show the OS push prompt, and the tap handler
 * must be installed at the app root.
 */
import * as fs from 'fs';
import * as path from 'path';
import { AppState, type AppStateStatus } from 'react-native';

const mockGetPerms = jest.fn();
const mockRequestPerms = jest.fn();
const mockGetToken = jest.fn();
const mockAddResponse = jest.fn();
const mockAddReceived = jest.fn((_cb: unknown) => ({ remove: jest.fn() }));
const mockGetLast = jest.fn();
const mockClearLast = jest.fn(() => Promise.resolve());
jest.mock('expo-notifications', () => ({
  getPermissionsAsync: () => mockGetPerms(),
  requestPermissionsAsync: () => mockRequestPerms(),
  getExpoPushTokenAsync: () => mockGetToken(),
  setNotificationChannelAsync: jest.fn(),
  setNotificationHandler: jest.fn(),
  addNotificationReceivedListener: (cb: unknown) => mockAddReceived(cb),
  addNotificationResponseReceivedListener: (cb: unknown) => mockAddResponse(cb),
  getLastNotificationResponseAsync: () => mockGetLast(),
  clearLastNotificationResponseAsync: () => mockClearLast(),
  AndroidImportance: { MAX: 5 },
}));

const mockUpdatePushToken = jest.fn((_t: string) => Promise.resolve({ data: {} }));
jest.mock('../api', () => ({ usersApi: { updatePushToken: (t: string) => mockUpdatePushToken(t) } }));

import { authEvents } from '../../utils/authEvents';
import { keepPushAddressSent } from '../pushAddress';
import {
  registerForPushNotifications,
  installNotificationResponseHandler,
  fallbackScreenForKind,
  installForegroundHandler,
} from '../pushNotifications';
import { foregroundBannerStore } from '../../store/foregroundBannerStore';

function response(id: string, data: Record<string, unknown>) {
  return { notification: { request: { identifier: id, content: { data } } } };
}

describe('registerForPushNotifications', () => {
  beforeEach(() => jest.clearAllMocks());

  it('requestPermission:false never prompts when permission is undetermined', async () => {
    mockGetPerms.mockResolvedValue({ status: 'undetermined' });
    const res = await registerForPushNotifications({ requestPermission: false });
    expect(res).toEqual({ token: null, granted: false });
    expect(mockRequestPerms).not.toHaveBeenCalled();
    expect(mockGetToken).not.toHaveBeenCalled();
  });

  it('requestPermission:false still registers the token when already granted', async () => {
    mockGetPerms.mockResolvedValue({ status: 'granted' });
    mockGetToken.mockResolvedValue({ data: 'ExponentPushToken[abc]' });
    const res = await registerForPushNotifications({ requestPermission: false });
    expect(res).toEqual({ token: 'ExponentPushToken[abc]', granted: true });
    expect(mockRequestPerms).not.toHaveBeenCalled();
  });

  it('default (explicit opt-in) still prompts', async () => {
    mockGetPerms.mockResolvedValue({ status: 'undetermined' });
    mockRequestPerms.mockResolvedValue({ status: 'granted' });
    mockGetToken.mockResolvedValue({ data: 'tok' });
    const res = await registerForPushNotifications();
    expect(mockRequestPerms).toHaveBeenCalledTimes(1);
    expect(res.token).toBe('tok');
  });
});

describe('keepPushAddressSent: start, sign-in and return to the front never open the phone\'s own question', () => {
  const settle = () => new Promise((r) => setTimeout(r, 0));

  it.each(['undetermined', 'denied', 'granted'])('permission %s', async (status) => {
    jest.clearAllMocks();
    mockGetPerms.mockResolvedValue({ status });
    mockRequestPerms.mockResolvedValue({ status: 'granted' });
    mockGetToken.mockRejectedValue(new Error('no address yet')); // never arrives, so every return to the front tries again
    let heard: (s: AppStateStatus) => void = () => undefined;
    jest.spyOn(AppState, 'addEventListener').mockImplementationOnce((_type, handler) => {
      heard = handler as (s: AppStateStatus) => void;
      return { remove: jest.fn() } as unknown as ReturnType<typeof AppState.addEventListener>;
    });
    let session: string | null = 'signed-in';
    const stop = keepPushAddressSent(async () => session);
    try {
      await settle();
      expect(mockGetPerms).toHaveBeenCalledTimes(1); // the start
      session = null;
      authEvents.emit('logout');
      await settle();
      expect(mockGetPerms).toHaveBeenCalledTimes(1);
      session = 'somebody';
      authEvents.emit('login');
      await settle();
      expect(mockGetPerms).toHaveBeenCalledTimes(2); // the sign-in
      heard('background');
      heard('active');
      await settle();
      expect(mockGetPerms).toHaveBeenCalledTimes(3); // the return
      expect(mockRequestPerms).not.toHaveBeenCalled();
    } finally {
      stop();
    }
  });
});

describe('installNotificationResponseHandler', () => {
  beforeEach(() => jest.clearAllMocks());

  it('routes live taps and the cold-start tap with their ids', async () => {
    let live: ((r: unknown) => void) | undefined;
    mockAddResponse.mockImplementation((cb: (r: unknown) => void) => {
      live = cb;
      return { remove: jest.fn() };
    });
    mockGetLast.mockResolvedValue(response('cold', { actionScreen: 'Messages' }));
    const onResponse = jest.fn();
    const cleanup = installNotificationResponseHandler(onResponse);
    await Promise.resolve();
    await Promise.resolve();
    expect(onResponse).toHaveBeenCalledWith('Messages', undefined, 'cold');
    live?.(response('warm', { actionScreen: 'Timeline', actionParams: { id: 'm1' } }));
    expect(onResponse).toHaveBeenCalledWith('Timeline', { id: 'm1' }, 'warm');
    cleanup();
  });

  it('C3: consumes the cold-start response after routing it, so a remount cannot re-route it', async () => {
    mockAddResponse.mockImplementation(() => ({ remove: jest.fn() }));
    mockGetLast.mockResolvedValueOnce(response('cold', { actionScreen: 'Messages' })).mockResolvedValue(null);
    const onResponse = jest.fn();
    installNotificationResponseHandler(onResponse)();
    await Promise.resolve();
    await Promise.resolve();
    // cleanup ran before the promise resolved: nothing routed, nothing consumed
    expect(onResponse).not.toHaveBeenCalled();
    mockGetLast.mockReset();
    mockGetLast.mockResolvedValueOnce(response('cold', { actionScreen: 'Messages' })).mockResolvedValue(null);
    const cleanup = installNotificationResponseHandler(onResponse);
    await Promise.resolve();
    await Promise.resolve();
    expect(onResponse).toHaveBeenCalledTimes(1);
    expect(mockClearLast).toHaveBeenCalledTimes(1);
    cleanup();
    // Remount (e.g. JS reload): native store is now empty, so no replay.
    const again = installNotificationResponseHandler(onResponse);
    await Promise.resolve();
    await Promise.resolve();
    expect(onResponse).toHaveBeenCalledTimes(1);
    again();
  });
});

it.each(['deepLink', 'deep_link'])('keeps %s on foreground banner payloads for the shared URL receiver', (key) => {
  const stop = installForegroundHandler();
  const listener = mockAddReceived.mock.calls[mockAddReceived.mock.calls.length - 1]?.[0] as (n: unknown) => void;
  listener({ request: { identifier: 'meal', content: { title: 'Plan note', body: '',
    data: { [key]: 'tgp://meal-plan/137c1340-c8a2-45d6-a006-7a6e695ed845' },
  } } });
  expect(foregroundBannerStore.getState().banner?.deepLink).toBe('tgp://meal-plan/137c1340-c8a2-45d6-a006-7a6e695ed845');
  stop();
  foregroundBannerStore.getState().reset();
});

describe('AUDIT-09-125: a push without actionScreen still opens a screen', () => {
  beforeEach(() => jest.clearAllMocks());

  it('routes by kind: community, workout reminder, everything else to the notification center', () => {
    let live: ((r: unknown) => void) | undefined;
    mockAddResponse.mockImplementation((cb: (r: unknown) => void) => {
      live = cb;
      return { remove: jest.fn() };
    });
    mockGetLast.mockResolvedValue(null);
    const onResponse = jest.fn();
    const cleanup = installNotificationResponseHandler(onResponse);
    live?.(response('c1', { kind: 'community_post_replied', target_id: 'p1' }));
    expect(onResponse).toHaveBeenLastCalledWith('Community', undefined, 'c1');
    live?.(response('w1', { kind: 'workout_reminder', deep_link: 'tgp://workouts' }));
    expect(onResponse).toHaveBeenLastCalledWith('WorkoutMain', undefined, 'w1', 'tgp://workouts');
    live?.(response('n1', { kind: 'nudge_missed_checkin' }));
    expect(onResponse).toHaveBeenLastCalledWith('NotificationCenter', undefined, 'n1');
    live?.(response('m1', { kind: 'message_received', actionScreen: 'Messages' }));
    expect(onResponse).toHaveBeenLastCalledWith('Messages', undefined, 'm1');
    live?.(response('x1', {}));
    expect(onResponse).toHaveBeenLastCalledWith(undefined, undefined, 'x1');
    // RENEWAL-M: backend #1127 sends the generic center + tgp://home; the tap opens Home and its renewal pop-up.
    live?.(response('r1', { kind: 'plan_renewal', actionScreen: 'NotificationCenter', deepLink: 'tgp://home' }));
    expect(onResponse).toHaveBeenLastCalledWith('PlanRenewal', undefined, 'r1', 'tgp://home');
    cleanup();
  });

  it('fallbackScreenForKind ignores a missing or non-string kind', () => {
    expect(fallbackScreenForKind(undefined)).toBeUndefined();
    expect(fallbackScreenForKind(7)).toBeUndefined();
    expect(fallbackScreenForKind('')).toBeUndefined();
  });
});

describe('app wiring (source guards)', () => {
  const APP = fs.readFileSync(path.join(__dirname, '..', '..', '..', 'App.tsx'), 'utf8');
  it('App.tsx installs the tap handler once, routed through pushTapRouter', () => {
    expect(APP).toMatch(/return installNotificationResponseHandler\(routePushTap\);\s*\n\s*\}, \[\]\);/);
  });
  it('sign-in token registration never requests permission', () => {
    // The call lives in pushAddress.ts; what it does is proved above (keepPushAddressSent).
    expect(APP).toMatch(/useEffect\(\(\) => keepPushAddressSent\(/);
    expect(APP).not.toMatch(/registerForPushNotifications\(\)/);
  });
});

it('RENEWAL-M: a plan_renewal banner in the foreground opens the renewal pop-up too', () => {
  const stop = installForegroundHandler();
  const listener = mockAddReceived.mock.calls[mockAddReceived.mock.calls.length - 1]?.[0] as (n: unknown) => void;
  listener({ request: { identifier: 'renew', content: { title: 'Your plan', body: '', data: { kind: 'plan_renewal', actionScreen: 'NotificationCenter' } } } });
  expect(foregroundBannerStore.getState().banner?.actionScreen).toBe('PlanRenewal');
  stop();
  foregroundBannerStore.getState().reset();
});
