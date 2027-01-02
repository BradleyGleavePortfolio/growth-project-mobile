/**
 * B-NOTIF-6: the Phase 9 preferences screen against the live backend.
 *
 * GET/PATCH /notifications/preferences use flat columns and reject unknown
 * keys (forbidNonWhitelisted), so the nested screen model (channels,
 * muteAll, quietHours) must be mapped both ways. QUIET-PICK: quiet hours are
 * the person's own; a server from before that has one fixed window.
 */

jest.mock('../../config/featureFlags', () => ({ NOTIFICATIONS_MOCK_ENABLED: false }));
jest.mock('../api', () => ({
  __esModule: true,
  default: { get: jest.fn(), patch: jest.fn() },
}));

import api from '../api';
import {
  fetchNotificationPreferences,
  preferencesFromBackend,
  preferencesToBackend,
  FIXED_QUIET_HOURS,
  saveNotificationPreferences,
} from '../notificationsApi';

const mockGet = (api as unknown as { get: jest.Mock }).get;
const mockPatch = (api as unknown as { patch: jest.Mock }).patch;

const ROW = {
  user_id: 'u-1',
  muted: false,
  message_push: false,
  message_inapp: true,
  message_email: true,
  milestone_push: true,
  milestone_inapp: false,
  milestone_email: true,
  // No sender on the server reads these three: the answers under them are not the page's.
  missed_checkin_push: false,
  missed_checkin_inapp: false,
  missed_checkin_email: true,
  nudge_missed_checkin_push: true,
  nudge_missed_checkin_inapp: true,
  nudge_missed_checkin_email: false,
  build_week_push: true,
  build_week_inapp: true,
  build_week_email: true,
  quiet_hours_start: '22:00',
  quiet_hours_end: '06:00',
  timezone: 'America/New_York',
};

beforeEach(() => {
  jest.clearAllMocks();
});

describe('reading the backend row', () => {
  it('a flat row becomes the screen model (it used to be returned as-is, with no quietHours)', async () => {
    mockGet.mockResolvedValue({ data: ROW });
    const prefs = await fetchNotificationPreferences();
    expect(mockGet).toHaveBeenCalledWith('/notifications/preferences');
    expect(prefs.muteAll).toBe(false);
    expect(prefs.channels.message).toEqual({ push: false, in_app: true, email: true });
    expect(prefs.channels.milestone).toEqual({ push: true, in_app: false, email: true });
    expect(prefs.channels.check_in).toEqual({ push: true, in_app: true, email: false });
    expect(prefs.quietHours).toEqual({ enabled: true, startTime: '21:00', endTime: '08:00', fixed: true });
  });

  it('QUIET-PICK: a server without quiet_hours_enabled keeps one window for everybody, whatever its two columns hold', () => {
    expect(preferencesFromBackend(ROW).quietHours).toEqual(FIXED_QUIET_HOURS);
  });

  it.each([
    [{ quiet_hours_enabled: false }, { enabled: false, startTime: '22:00', endTime: '06:00' }],
    [{ quiet_hours_enabled: true, quiet_hours_start: '23:15', quiet_hours_end: '07:00' }, { enabled: true, startTime: '23:15', endTime: '07:00' }],
    // Times nobody can keep: the wheels start at the first ones, and switching on sends those.
    [{ quiet_hours_enabled: false, quiet_hours_start: '22:00', quiet_hours_end: '22:00' }, { enabled: false, startTime: '22:00', endTime: '06:00' }],
    [{ quiet_hours_enabled: false, quiet_hours_start: '9 PM', quiet_hours_end: null }, { enabled: false, startTime: '22:00', endTime: '06:00' }],
  ])('QUIET-PICK: %j reads as the hours of this person', (columns, hours) => {
    expect(preferencesFromBackend({ ...ROW, ...columns }).quietHours).toEqual(hours);
  });

  it('muted reads through; a missing column reads as on (the schema default)', () => {
    const prefs = preferencesFromBackend({ muted: true });
    expect(prefs.muteAll).toBe(true);
    expect(prefs.channels.build_week).toEqual({ push: true, in_app: true, email: true });
    expect(preferencesFromBackend(null).muteAll).toBe(false);
  });

  it('a missing email column of check-in reminders and direct messages reads as off, as the server has them', () => {
    const { channels } = preferencesFromBackend({});
    expect(channels.check_in).toEqual({ push: true, in_app: true, email: false });
    expect(channels.message).toEqual({ push: true, in_app: true, email: false });
  });
});

describe('saving', () => {
  it('mute all sends { muted } only', async () => {
    mockPatch.mockResolvedValue({ data: { ...ROW, muted: true } });
    const saved = await saveNotificationPreferences({ muteAll: true });
    expect(mockPatch).toHaveBeenCalledWith('/notifications/preferences', { muted: true });
    expect(saved.muteAll).toBe(true);
  });

  it('a channel switch sends that column, and never quietHours, channels or muteAll keys, nor quiet hours to a server that cannot keep them', async () => {
    mockPatch.mockResolvedValue({ data: { ...ROW, message_push: true } });
    await saveNotificationPreferences({
      channels: { message: { push: true } } as never,
      quietHours: { ...FIXED_QUIET_HOURS, enabled: false },
    });
    const body = mockPatch.mock.calls[0][1];
    expect(body).toEqual({ message_push: true });
    expect(Object.keys(body)).not.toEqual(expect.arrayContaining(['quietHours', 'channels', 'muteAll']));
  });

  it('kinds without a backend switch are not sent', () => {
    expect(
      preferencesToBackend({
        channels: {
          tip: { push: false, in_app: false, email: false },
          system: { push: false, in_app: false, email: false },
          check_in: { push: false, in_app: true, email: true },
        } as never,
      }),
    ).toEqual({ nudge_missed_checkin_push: false, nudge_missed_checkin_inapp: true, nudge_missed_checkin_email: true });
  });

  it('a rejected save is passed to the screen (it restores the switch)', async () => {
    mockPatch.mockRejectedValue(Object.assign(new Error('HTTP 400'), { response: { status: 400 } }));
    await expect(saveNotificationPreferences({ muteAll: true })).rejects.toThrow('HTTP 400');
  });
});
