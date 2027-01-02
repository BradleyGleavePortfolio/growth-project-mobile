/**
 * MSG-TIME-M: the address of this phone's alerts reaches the account at once after "Turn on", and a send that failed goes
 * out again the next time the app is opened, from cold or from behind.
 */
import { AppState, type AppStateStatus } from 'react-native';

const mockRegister = jest.fn();
jest.mock('../pushNotifications', () => ({ registerForPushNotifications: (o: unknown) => mockRegister(o) }));
const mockSend = jest.fn();
jest.mock('../api', () => ({ usersApi: { updatePushToken: (t: string) => mockSend(t) } }));

let heard: (s: AppStateStatus) => void = () => undefined;
jest.spyOn(AppState, 'addEventListener').mockImplementation((_type, handler) => {
  heard = handler as (s: AppStateStatus) => void;
  return { remove: () => { heard = () => undefined; } } as ReturnType<typeof AppState.addEventListener>;
});

import { authEvents } from '../../utils/authEvents';
import { keepPushAddressSent, sendPushAddress } from '../pushAddress';

const settle = () => new Promise((r) => setTimeout(r, 0));
const openAgain = async () => { heard('background'); heard('active'); await settle(); };
let session: string | null;
let stop: () => void;
/** The app is opened from cold; what it does by itself is over. */
const openApp = async () => { stop = keepPushAddressSent(async () => session); await settle(); };

beforeEach(() => {
  session = 'signed-in';
  mockRegister.mockReset().mockResolvedValue({ token: null, granted: false });
  mockSend.mockReset().mockResolvedValue({ data: {} });
});
afterEach(() => stop());

it('"Turn on" sends it at once; what arrived is not sent again on the next open', async () => {
  await openApp();
  mockRegister.mockResolvedValue({ token: 'tok', granted: true });
  await sendPushAddress({ requestPermission: true });
  expect(mockSend.mock.calls).toEqual([['tok']]);
  await openAgain();
  expect(mockSend).toHaveBeenCalledTimes(1);
});

it.each<[string, () => void]>([
  ['the server did not get it', () => mockSend.mockRejectedValueOnce(new Error('Network Error'))],
  ['the phone had no address yet', () => mockRegister.mockResolvedValueOnce({ token: null, granted: true })],
])('%s: it goes out on the next open, without a question, and then no more', async (_, fails) => {
  await openApp();
  mockRegister.mockResolvedValue({ token: 'tok', granted: true });
  fails();
  await sendPushAddress({ requestPermission: true }).catch(() => undefined);
  mockSend.mockClear();
  await openAgain();
  expect(mockSend.mock.calls).toEqual([['tok']]);
  expect(mockRegister).toHaveBeenLastCalledWith({ requestPermission: false });
  await openAgain();
  expect(mockSend).toHaveBeenCalledTimes(1);
});

it('a failed send goes out after the app was closed too', async () => {
  mockRegister.mockResolvedValue({ token: 'tok', granted: true });
  mockSend.mockRejectedValueOnce(new Error('Network Error'));
  await openApp();
  stop();
  await openApp();
  expect(mockSend.mock.calls).toEqual([['tok'], ['tok']]);
});

// PUSH-PROOF: an account keeps one address. Another phone of the same person signed out and took it away, or the server let it
// go: this phone, signed in and allowed, was silent until the app was opened from cold.
it('what arrived goes out again when the app comes back to the front a minute later, not before', async () => {
  const now = jest.spyOn(Date, 'now').mockReturnValue(1_000_000);
  mockRegister.mockResolvedValue({ token: 'tok', granted: true });
  await openApp();
  now.mockReturnValue(1_059_000);
  await openAgain();
  expect(mockSend.mock.calls).toEqual([['tok']]);
  now.mockReturnValue(1_061_000);
  await openAgain();
  expect(mockSend.mock.calls).toEqual([['tok'], ['tok']]);
  now.mockRestore();
});

it('a send that never ends does not stop the one a minute later', async () => {
  const now = jest.spyOn(Date, 'now').mockReturnValue(1_000_000);
  mockRegister.mockReturnValueOnce(new Promise(() => undefined));
  await openApp();
  mockRegister.mockResolvedValue({ token: 'tok', granted: true });
  now.mockReturnValue(1_061_000);
  await openAgain();
  expect(mockSend.mock.calls).toEqual([['tok']]);
  now.mockRestore();
});

it('the phone\'s own question brings the app to the front again: the one send under way is not doubled', async () => {
  await openApp();
  let answer: (r: object) => void = () => undefined;
  mockRegister.mockReturnValueOnce(new Promise((r) => { answer = r; }));
  const turnedOn = sendPushAddress({ requestPermission: true });
  heard('inactive'); heard('active');
  answer({ token: 'tok', granted: true });
  await turnedOn;
  await settle();
  expect(mockSend).toHaveBeenCalledTimes(1);
});

it('nobody signed in: nothing is sent; who signs in next gets this phone at once', async () => {
  session = null;
  mockRegister.mockResolvedValue({ token: 'tok', granted: true });
  await openApp();
  await openAgain();
  expect(mockSend).not.toHaveBeenCalled();
  session = 'somebody';
  authEvents.emit();
  await settle();
  expect(mockSend.mock.calls).toEqual([['tok']]);
  authEvents.emit(); // another person on the same phone
  await settle();
  expect(mockSend).toHaveBeenCalledTimes(2);
});
