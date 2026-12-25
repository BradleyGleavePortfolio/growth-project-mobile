/** Review of growth-project-mobile#1234, LS lens, point 1: another person on the same phone, and a late answer of the one before. */
import { act, renderHook } from '@testing-library/react-native';

let mockUser: object | null = null;
jest.mock('../useCurrentUser', () => ({ useCurrentUser: () => mockUser }));
const mockState = jest.fn();
jest.mock('../../api/consultationApi', () => ({ consultationApi: { getState: () => mockState() } }));
import { useCaloriesHeld } from '../useCaloriesHeld';

const person = (id: string) => ({ id, profile: { dob: '1990-01-01' } });
const quiet = () => act(async () => { await new Promise((r) => setTimeout(r, 5)); });

it('the answers of one person are never used for the next, late or not, and each is asked once', async () => {
  const answers: ((state: object) => void)[] = [];
  mockState.mockImplementation(() => new Promise((done) => { answers.push(done); }));
  mockUser = person('a');
  const h = await renderHook(() => useCaloriesHeld());
  expect(h.result.current('lose_moderate')).toBeUndefined();
  mockUser = person('b');
  await h.rerender({});
  await act(async () => { answers[0]({ answers: { P7: 'yes' } }); });
  expect(h.result.current('lose_moderate')).toBeUndefined();
  await act(async () => { answers[1]({ answers: { P7: 'no' } }); });
  expect(h.result.current('lose_moderate')).toBe(false);
  mockUser = person('a');
  await h.rerender({});
  expect(h.result.current('lose_moderate')).toBeUndefined();
  await act(async () => { answers[2]({ answers: { P7: 'yes' } }); });
  expect(h.result.current('lose_moderate')).toBe(true);
  for (let i = 0; i < 10; i += 1) await h.rerender({});
  await quiet();
  expect(mockState).toHaveBeenCalledTimes(3);
});
