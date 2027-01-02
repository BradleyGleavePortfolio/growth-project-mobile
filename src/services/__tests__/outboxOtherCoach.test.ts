// UNSENT-STAYS: what waits on this phone was written for one coach. The line asks the server who the coach is before each
// send, and never gives it to another one: it stays on the phone as not sent, with the name of the coach it was for.
import AsyncStorage from '@react-native-async-storage/async-storage';
import { coachIs, drainOutbox, readOutbox, releaseOutbox, removeFromOutbox, sendCardViaOutbox, sendViaOutbox } from '../messageOutbox';
import type { ShareSnapshot } from '../../api/shareCardApi';

type Coach = { id: string; name: string };
const SAM: Coach = { id: 'coach-sam', name: 'Sam Rivera' };
const ALEX: Coach = { id: 'coach-alex', name: 'Alex Kim' };
const mockAccount: { id: string; coach_id?: string } = { id: 'client-A' };
const mockServer: { coach: Coach | null; asks: number; got: string[]; down: number } = { coach: null, asks: 0, got: [], down: 0 };
const mockRefuse = (status?: number, error?: string) => Object.assign(new Error('no'), { isAxiosError: true, ...(status ? { response: { status, data: { error } } } : {}) });
jest.mock('../api', () => ({ __esModule: true, default: {
  get: async (url: string) => {
    if (url !== '/v1/clients/me/coach') throw new Error(url);
    mockServer.asks += 1;
    if (mockServer.down) throw mockRefuse(mockServer.down);
    if (!mockServer.coach) throw mockRefuse(404, 'COACH_NOT_ASSIGNED');
    return { data: { ...mockServer.coach, avatar_url: null } };
  },
  post: jest.fn(async (_url: string, b: { body: string; client_message_id: string }) => {
    mockServer.got.push(`${mockServer.coach?.name}: ${b.body}`);
    return { data: { id: `srv-${b.client_message_id}`, coach_id: mockServer.coach?.id, client_id: 'client-A', sender_id: 'client-A', body: b.body, client_message_id: b.client_message_id, created_at: '2027-01-01T10:00:00.000Z' } };
  }),
} }));
jest.mock('../../lib/userCache', () => ({ readUserCacheSync: () => mockAccount, patchUserCache: jest.fn(async (p: object) => { Object.assign(mockAccount, p); }) }));
jest.mock('../../tutorial/tutorialEvents', () => ({ emitTutorialSignal: jest.fn() }));
const post: jest.Mock = jest.requireMock('../api').default.post;
const NetInfo = jest.requireMock('@react-native-community/netinfo');
const signal = (on: boolean) => { NetInfo.__setState({ isConnected: on, isInternetReachable: on }); mockServer.down = on ? 0 : 503; };
const line = () => readOutbox('client-A').map((i) => [i.body, i.away ? 'away' : i.failed ? 'failed' : 'waits', i.to?.name]);
const OUTBOX = 'messages_thread_outbox_client-A';

beforeEach(async () => {
  await AsyncStorage.clear();
  post.mockClear();
  NetInfo.__reset();
  releaseOutbox();
  mockAccount.coach_id = SAM.id;
  Object.assign(mockServer, { coach: SAM, asks: 0, got: [], down: 0 });
});

it('a text that waited while the coach changed never goes to the new coach, and a new text goes past it', async () => {
  await coachIs('client-A', SAM);
  signal(false);
  await sendViaOutbox('client-A', 'my knee hurts', null);
  await sendViaOutbox('client-A', 'see you friday', null);
  signal(true);
  mockServer.coach = ALEX;
  await drainOutbox('client-A', true); // a tap on Send again, too
  expect(mockServer.got).toEqual([]);
  expect(line()).toEqual([['my knee hurts', 'away', 'Sam Rivera'], ['see you friday', 'away', 'Sam Rivera']]);
  expect(mockAccount.coach_id).toBe(ALEX.id); // the app knows the new coach from here on
  await sendViaOutbox('client-A', 'hello', null);
  expect(mockServer.got).toEqual(['Alex Kim: hello']);
  expect(line()).toHaveLength(2);
});

it('it stays through a new start of the app, for good, and goes only when the client deletes it', async () => {
  await coachIs('client-A', SAM);
  signal(false);
  await sendViaOutbox('client-A', 'my knee hurts', null);
  signal(true);
  await coachIs('client-A', ALEX); // the chat's own read says it first
  expect(line()).toEqual([['my knee hurts', 'away', 'Sam Rivera']]);
  releaseOutbox();
  mockServer.coach = SAM; // the old coach again: what was called not sent does not go by itself
  await drainOutbox('client-A', true);
  expect([line(), mockServer.got]).toEqual([[['my knee hurts', 'away', 'Sam Rivera']], []]);
  expect(removeFromOutbox('client-A', readOutbox('client-A')[0].key)).toBe(true);
  await new Promise((r) => setImmediate(r));
  expect(JSON.parse((await AsyncStorage.getItem(OUTBOX))!)).toEqual([]);
});

it('no answer to who the coach is: nothing is sent, and it goes once the answer is there', async () => {
  await coachIs('client-A', SAM);
  mockServer.down = 500;
  await sendViaOutbox('client-A', 'hi', null);
  expect([post.mock.calls.length, line()]).toEqual([0, [['hi', 'failed', 'Sam Rivera']]]);
  mockServer.down = 0;
  await drainOutbox('client-A', true);
  expect([mockServer.got, line()]).toEqual([['Sam Rivera: hi'], []]);
});

it('between two coaches it waits, and the second one never gets it', async () => {
  await coachIs('client-A', SAM);
  mockServer.coach = null;
  await sendViaOutbox('client-A', 'hi', null);
  expect([post.mock.calls.length, line()]).toEqual([0, [['hi', 'waits', 'Sam Rivera']]]);
  mockServer.coach = ALEX;
  await drainOutbox('client-A');
  expect([mockServer.got, line()]).toEqual([[], [['hi', 'away', 'Sam Rivera']]]);
});

it('one the build before this one saved is for the coach this phone knew then', async () => {
  await AsyncStorage.setItem(OUTBOX, JSON.stringify([{ key: 'k1', body: 'old one', replyToId: null, createdAt: '2026-12-31T08:00:00.000Z' }]));
  mockServer.coach = ALEX;
  await drainOutbox('client-A');
  expect([mockServer.got, line()]).toEqual([[], [['old one', 'away', undefined]]]);
});

it('written with no signal on a new start, it still has the name of the coach the phone last heard of', async () => {
  await coachIs('client-A', SAM);
  releaseOutbox();
  signal(false);
  await sendViaOutbox('client-A', 'hi', null);
  expect(line()).toEqual([['hi', 'waits', 'Sam Rivera']]);
});

it('a card on its way from an open sheet leaves the line, so a second tap is for the coach the sheet names then', async () => {
  const card = { card_type: 'workout' } as unknown as ShareSnapshot;
  await coachIs('client-A', SAM);
  mockServer.coach = ALEX;
  await expect(sendCardViaOutbox('client-A', card, 'k-card')).resolves.toBe('failed');
  expect([post.mock.calls.length, line()]).toEqual([0, []]);
  await expect(sendCardViaOutbox('client-A', card, 'k-card')).resolves.toBe('sent');
});
