/** LS: the case break 08 needs. A's copy is still being read when A signs out and B signs in. */
import AsyncStorage from '@react-native-async-storage/async-storage';
const mockSent: Array<{ tour: unknown }> = [];
jest.mock('../../services/api', () => ({ __esModule: true, default: {
  get: async () => ({ data: { tour: { skipped: false, seen: [] } } }),
  patch: async (_p: string, body: { tour: unknown }) => { mockSent.push(body); return { data: { tour: { skipped: true, seen: [] } } }; },
} }));
import { hydrateTour, tourCopyKey, useTourStore } from '../tourStore';
const flush = async () => { for (let i = 0; i < 5; i++) await new Promise((r) => setTimeout(r, 0)); };

it("A's copy, read late, reaches neither B's phone nor B's account", async () => {
  await AsyncStorage.setItem(tourCopyKey('a'), JSON.stringify({ skipped: true, seen: ['story'], unsent: { restart: false, skipped: true, seen: [] } }));
  const read = AsyncStorage.getItem;
  let go = () => {}; let goB = () => {};
  const slow = { a: new Promise<void>((r) => { go = r; }), b: new Promise<void>((r) => { goB = r; }) };
  const spy = jest.spyOn(AsyncStorage, 'getItem').mockImplementation(async (key: string) => { await (key.endsWith(':a') ? slow.a : slow.b); return read.call(AsyncStorage, key); });
  void hydrateTour('a');
  useTourStore.setState(useTourStore.getInitialState(), true);
  void hydrateTour('b');
  go(); await flush(); // A's comes first, B's own copy is still being read
  goB(); await flush();
  spy.mockRestore();
  expect({ user: useTourStore.getState().userId, skipped: useTourStore.getState().skipped, sent: mockSent }).toEqual({ user: 'b', skipped: false, sent: [] });
});
