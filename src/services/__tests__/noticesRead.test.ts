/** PHONE-FINDS-3-M: the bells hear of it as soon as the server has taken notices as read, and not when it could not. */
jest.mock('../api', () => ({ __esModule: true, default: { get: jest.fn(), post: jest.fn() } }));
jest.mock('../../config/featureFlags', () => ({ ...jest.requireActual('../../config/featureFlags'), NOTIFICATIONS_MOCK_ENABLED: false }));

import api from '../api';
import { onNoticesRead } from '../noticesRead';
import { markAllNotificationsRead, markNotificationRead } from '../notificationsApi';

const bell = jest.fn();
beforeEach(() => { jest.clearAllMocks(); onNoticesRead.add(bell); });
afterEach(() => { onNoticesRead.delete(bell); });

it.each([['all', markAllNotificationsRead], ['one', () => markNotificationRead('n-1')]])('%s: told after the answer, not before', async (_what, mark) => {
  let answers: () => void = () => undefined;
  jest.mocked(api.post).mockReturnValue(new Promise((r) => { answers = () => r({ data: {} } as never); }));
  const done = mark();
  await Promise.resolve();
  expect(bell).not.toHaveBeenCalled();
  answers();
  await done;
  expect(bell).toHaveBeenCalledTimes(1);
});

it('the server could not: nobody is told, and the page still hears that it failed', async () => {
  jest.mocked(api.post).mockRejectedValue(new Error('down'));
  await expect(markAllNotificationsRead()).rejects.toThrow('down');
  expect(bell).not.toHaveBeenCalled();
});
