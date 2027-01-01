/** GROCERY-PAGE-M, point 4: ticks kept on the phone go out wherever the client is in the app, and sign-out says what it could not send. */
import { AppState } from 'react-native';
import { act, renderHook } from '@testing-library/react-native';
import { unsyncedLogsMessage } from '../../services/authActions';
import { queryClient } from '../../services/queryClient';
import { signOutQueues } from '../../services/signOutQueues';
import { finishTakeOff, sendAll } from '../../screens/client/grocery/changes';
import { useGroceryChangesSync } from '../useGroceryChangesSync';

jest.mock('../../screens/client/grocery/changes', () => ({ sendAll: jest.fn(async () => true), countWaiting: jest.fn(async () => 3), finishTakeOff: jest.fn() }));

it('sends at the start, when the connection returns and when the app comes back; never for a coach or with nobody signed in', async () => {
  const listeners: ((state: string) => void)[] = [];
  jest.spyOn(AppState, 'addEventListener').mockImplementation(((_: string, fn: (state: string) => void) => { listeners.push(fn); return { remove: () => listeners.splice(listeners.indexOf(fn), 1) }; }) as never);
  const hook = await renderHook(({ client, online }: { client: boolean; online: boolean }) => useGroceryChangesSync(client, online), { initialProps: { client: false, online: true } });
  expect(sendAll).not.toHaveBeenCalled();
  await hook.rerender({ client: true, online: true });
  expect(sendAll).toHaveBeenCalledTimes(1);
  expect(sendAll).toHaveBeenLastCalledWith(queryClient);
  await hook.rerender({ client: true, online: false });
  await hook.rerender({ client: true, online: true });
  expect(sendAll).toHaveBeenCalledTimes(2);
  await act(async () => { listeners.forEach((fn) => fn('background')); listeners.forEach((fn) => fn('active')); });
  expect(sendAll).toHaveBeenCalledTimes(3);
  await hook.unmount();
  expect(listeners).toEqual([]);
});

it('sign-out sends them once and names what is left in its own words, never as messages', async () => {
  const queue = signOutQueues().find((q) => q.words)!;
  expect(await queue.count('ann')).toBe(3);
  jest.mocked(sendAll).mockClear();
  await queue.send('ann');
  expect(jest.mocked(finishTakeOff).mock.invocationCallOrder[0]).toBeLessThan(jest.mocked(sendAll).mock.invocationCallOrder[0]); // what was just taken off goes too
  expect(unsyncedLogsMessage({ workouts: 0, foods: 1, messages: 0, others: [[3, ...queue.words!]] }))
    .toBe('1 food and 3 grocery list changes have not synced yet and will be removed from this phone.');
  expect(unsyncedLogsMessage({ workouts: 0, foods: 0, messages: 0, others: [[1, ...queue.words!]] }))
    .toBe('1 grocery list change has not synced yet and will be removed from this phone.');
});
