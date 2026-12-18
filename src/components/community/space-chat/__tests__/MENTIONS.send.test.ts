/**
 * COMMUNITY-MENTIONS-M (#ALM-E88, D89 op 2): what leaves the phone. CONTRACT: a space text carries
 * mentions [{ user_id, start, length }] (at most 20) only when the switch is on, the key is a space's
 * (chatRoute(key) === null) and there is at least one; production answers 400 to the field (trap 1), so with the switch
 * off, on a dm: / cc: key or with none, the POST is today's { body } / { body, parent_message_id }.
 * T4 send shape; T5 the outbox keeps a row's mentions across a reload (a malformed value goes, the row stays); T7 switch
 * off; T8 dm: and cc: keys never send the field; T15 the read schema takes mentions leniently.
 * The server, the device store, the connection, the sign-in binding and the crisis line are doubled; the outbox and
 * spaceChatApi are real.
 */
const mockPost = jest.fn();
jest.mock('../../../../services/api', () => ({
  __esModule: true,
  default: { post: (...a: unknown[]) => mockPost(...a), get: jest.fn(), delete: jest.fn() },
}));
const mockStore = new Map<string, string>();
jest.mock('../../../../storage/mmkv', () => ({
  cacheStorage: {
    getString: (k: string) => mockStore.get(k),
    getStringAsync: async (k: string) => mockStore.get(k),
    getAllKeys: async () => [...mockStore.keys()],
    set: (k: string, v: string) => { mockStore.set(k, v); },
    delete: (k: string) => { mockStore.delete(k); },
  },
}));
jest.mock('@react-native-community/netinfo', () => ({
  __esModule: true,
  default: { addEventListener: jest.fn(() => jest.fn()), fetch: jest.fn(async () => ({ isConnected: true, isInternetReachable: true })) },
}));
jest.mock('../../../../services/accountBinding', () => ({
  ...jest.requireActual('../../../../services/accountBinding'),
  bindingIsCurrent: () => true,
  captureAccountBinding: async () => ({ subject: 'viewer', epoch: 1 }),
  isAccountChangedError: () => false,
  boundRequestSignal: () => ({ signal: undefined, done: () => undefined }),
}));
jest.mock('../../../../services/sessionFence', () => ({
  ...jest.requireActual('../../../../services/sessionFence'),
  sessionGeneration: () => 1,
  sessionWritesSettled: async () => undefined,
}));
jest.mock('../../../../lib/communityCrisisLine', () => ({
  ...jest.requireActual('../../../../lib/communityCrisisLine'),
  crisisLineOwner: () => null,
  showCrisisLineFor: () => undefined,
}));

import { featureFlags } from '../../../../config/featureFlags';
import { spaceChatApi, SpaceMessageSchema } from '../spaceChatApi';
import { setSpaceOutboxOnline, spaceOutbox, startSpaceOutbox } from '../spaceChatOutbox';
import { registerChatTransport } from '../one-to-one/chatTransports';

const flags = featureFlags as unknown as Record<string, boolean>;
const answer = (body: string) => ({
  data: { message: { id: `m-${mockPost.mock.calls.length}`, cohort_id: 'space-1', sender_user_id: 'viewer', body, kind: 'text', created_at: '2026-12-07T20:00:00Z' } },
});
const settle = async () => {
  for (let i = 0; i < 20; i += 1) await new Promise((resolve) => setTimeout(resolve, 0));
};
const posted = () => mockPost.mock.calls.map((c) => c[1] as Record<string, unknown>);
const by = { binding: { subject: 'viewer', epoch: 1 }, session: 1 } as unknown as Parameters<typeof spaceChatApi.send>[4];
const one = [{ user_id: 'u-jordan', start: 0, length: 7 }];
type AddWithMentions = (cohortId: string, body: string, reply: undefined, mentions: typeof one) => void;
const add = spaceOutbox.add as unknown as AddWithMentions;
let user = 0;
const freshOutbox = async () => {
  user += 1;
  startSpaceOutbox(`viewer-${user}`);
  setSpaceOutboxOnline(true);
  await settle();
};

beforeEach(() => {
  mockPost.mockReset();
  mockPost.mockImplementation(async (_url: string, body: { body: string }) => answer(body.body));
  mockStore.clear();
  flags.communitySpaceMentions = true;
});
afterAll(() => { delete flags.communitySpaceMentions; });

describe('COMMUNITY-MENTIONS-M: the send and the read', () => {
  it('T4: send posts mentions only when there are some; [] or none is today\'s body', async () => {
    type SendWith = (...a: [...Parameters<typeof spaceChatApi.send>, typeof one?]) => ReturnType<typeof spaceChatApi.send>;
    const send = spaceChatApi.send as unknown as SendWith;
    await send('space-1', '@Jordan hi', 'k1', undefined, by, one);
    await send('space-1', '@Jordan hi', 'k2', 'parent-1', by, one);
    await send('space-1', 'plain', 'k3', undefined, by, []);
    await send('space-1', 'plain', 'k4', undefined, by);
    expect(posted()).toEqual([
      { body: '@Jordan hi', mentions: one },
      { body: '@Jordan hi', parent_message_id: 'parent-1', mentions: one },
      { body: 'plain' },
      { body: 'plain' },
    ]);
    // Through the outbox: a space row with a mention sends it; one without sends today's body.
    await freshOutbox();
    mockPost.mockClear();
    add('space-1', '@Jordan hi', undefined, one);
    await settle();
    spaceOutbox.add('space-1', 'no tag');
    await settle();
    expect(posted()).toEqual([{ body: '@Jordan hi', mentions: one }, { body: 'no tag' }]);
  });

  it('T5: a row keeps its mentions across a reload; a malformed value is dropped and the row kept', async () => {
    const id = 'viewer-reload';
    mockStore.set(`space_outbox_${id}`, JSON.stringify([
      { localId: 'a', key: 'a', cohortId: 'space-1', body: '@Jordan hi', createdAt: '2026-12-07T20:00:00.000Z', state: 'waiting', mentions: one },
      { localId: 'b', key: 'b', cohortId: 'space-1', body: 'kept words', createdAt: '2026-12-07T20:00:01.000Z', state: 'waiting', mentions: 'broken' },
      { localId: 'c', key: 'c', cohortId: 'space-1', body: 'kept too', createdAt: '2026-12-07T20:00:02.000Z', state: 'waiting', mentions: [{ user_id: 7, start: 'x' }] },
    ]));
    setSpaceOutboxOnline(true);
    startSpaceOutbox(id);
    await settle();
    expect(posted()).toEqual([
      { body: '@Jordan hi', mentions: one },
      { body: 'kept words' },
      { body: 'kept too' },
    ]);
  });

  it('T7: with the switch off nothing differs from today: no field is posted, whatever the row holds', async () => {
    flags.communitySpaceMentions = false;
    await freshOutbox();
    mockPost.mockClear();
    add('space-1', '@Jordan hi', undefined, one);
    await settle();
    expect(posted()).toEqual([{ body: '@Jordan hi' }]);
  });

  it('T8: a dm: or cc: key never sends the field (its transport gets today\'s arguments)', async () => {
    const dm = jest.fn(async () => ({ id: 'dm-1' }));
    const cc = jest.fn(async () => ({ id: 'cc-1' }));
    const offDm = registerChatTransport('dm', { send: dm } as never);
    const offCc = registerChatTransport('cc', { send: cc } as never);
    await freshOutbox();
    mockPost.mockClear();
    add('dm:chat-9', '@Jordan hi', undefined, one);
    await settle();
    add('cc:chat-8', '@Jordan hi', undefined, one);
    await settle();
    expect(mockPost).not.toHaveBeenCalled();
    expect(dm).toHaveBeenCalledTimes(1);
    expect(cc).toHaveBeenCalledTimes(1);
    for (const call of [...dm.mock.calls, ...cc.mock.calls] as unknown[][]) {
      expect(call).toHaveLength(5);
      expect(JSON.stringify(call)).not.toContain('mentions');
      expect(JSON.stringify(call)).not.toContain('u-jordan');
    }
    offDm();
    offCc();
  });

  it('T15: the read schema takes mentions leniently: absent or malformed is [], a good list is kept', () => {
    const base = { id: 'm1', cohort_id: 'space-1', sender_user_id: 'u-riley', body: '@Jordan hi', kind: 'text', created_at: '2026-12-07T20:00:00Z' };
    const good = [{ id: 'u-jordan', name: 'Jordan Lee', places: [{ start: 0, length: 7 }] }];
    const read = (v: unknown) => (SpaceMessageSchema.parse(v) as { mentions?: unknown }).mentions;
    expect(read({ ...base, mentions: good })).toEqual(good);
    expect(read(base)).toEqual([]); // an older server sends none: the row draws as today
    expect(read({ ...base, mentions: null })).toEqual([]);
    expect(read({ ...base, mentions: 'x' })).toEqual([]);
    expect(read({ ...base, mentions: [{ id: 1 }] })).toEqual([]);
    expect(read({ ...base, mentions: [{ id: 'u-jordan', name: 'Jordan Lee', places: [{ start: 'x', length: 7 }] }] })).toEqual([]);
    // A bad list never fails the page.
    expect(() => SpaceMessageSchema.parse({ ...base, mentions: { nope: true } })).not.toThrow();
  });
});
