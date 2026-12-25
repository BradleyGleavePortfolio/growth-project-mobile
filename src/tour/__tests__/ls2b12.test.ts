jest.mock('../tourStore', () => jest.requireActual('../tourStore__ls2b12'));
/**
 * TOUR-KEEP-M (owner #203-E165: "if i say skip today, dont show me ever again"): what the account remembers of the
 * tour, on this phone and on every other one of the same person. The server here does what growth-project-backend#1396
 * does: seen adds, skipped sticks, restart empties both before it takes the rest of the same body.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';

interface Said { seen?: string[]; skipped?: true; restart?: true }
const mockServer = {
  tour: { skipped: false, seen: [] as string[] },
  older: false, // the server without #1396: 200, and no "tour" in the answer
  status: 200, // 0 is no connection
  lost: false, // the server did it, the answer never arrives
  held: null as Promise<void> | null, // the answer waits for this
  reads: 0,
  sent: [] as Said[],
  under: 0,
  most: 0, // requests under way at the same moment, at most
};
const mockAnswer = async (path: string, body?: Record<string, unknown>) => {
  if (path !== '/users/me/preferences') throw new Error(`unexpected ${path}`);
  if (body && Object.keys(body).join() !== 'tour') throw new Error(`more than the tour: ${Object.keys(body).join()}`);
  const said = body?.tour as Said | undefined;
  if (said) mockServer.sent.push(said);
  else mockServer.reads += 1;
  const { status, older, held, lost } = mockServer;
  if (said && status === 200 && !older) {
    const before = said.restart ? { skipped: false, seen: [] } : mockServer.tour;
    mockServer.tour = { skipped: before.skipped || said.skipped === true, seen: [...new Set([...before.seen, ...(said.seen ?? [])])] };
  }
  const data = older ? { units: 'imperial' } : { units: 'imperial', tour: { skipped: mockServer.tour.skipped, seen: [...mockServer.tour.seen] } };
  mockServer.under += 1;
  mockServer.most = Math.max(mockServer.most, mockServer.under);
  try { await held; } finally { mockServer.under -= 1; }
  if (status !== 200) throw Object.assign(new Error('refused'), status ? { response: { status } } : {});
  if (lost) throw new Error('Network Error');
  return { data };
};
jest.mock('../../services/api', () => ({
  __esModule: true,
  default: { get: (path: string) => mockAnswer(path), patch: (path: string, body: Record<string, unknown>) => mockAnswer(path, body) },
}));

import { hydrateTour, markSeen, readTourCopy, restartTour, skipTour, tourCopyKey, useTourStore } from '../tourStore';

const flush = async () => { for (let i = 0; i < 4; i++) await new Promise((r) => setTimeout(r, 0)); };
const now = () => { const { known, skipped, seen } = useTourStore.getState(); return { known, skipped, seen }; };
/** The app is closed, or the person signs out: memory is empty, the phone's copy stays. */
const close = () => useTourStore.setState(useTourStore.getInitialState(), true);
const open = async (userId = 'u1') => { void hydrateTour(userId); await flush(); };
const newPhone = async () => { close(); await AsyncStorage.clear(); };
/** Puts one phone away and takes the other one up, each with its own storage. */
const otherPhone = async (storage: Record<string, string> = {}) => {
  const keys = await AsyncStorage.getAllKeys();
  const mine = Object.fromEntries(await Promise.all(keys.map(async (k) => [k, (await AsyncStorage.getItem(k)) ?? ''] as const)));
  await newPhone();
  for (const [k, v] of Object.entries(storage)) await AsyncStorage.setItem(k, v);
  return mine;
};
const hold = () => { let go = () => {}; mockServer.held = new Promise<void>((r) => { go = r; }); return () => { mockServer.held = null; go(); }; };

beforeEach(async () => {
  await newPhone();
  Object.assign(mockServer, { tour: { skipped: false, seen: [] }, older: false, status: 200, lost: false, held: null, reads: 0, sent: [], under: 0, most: 0 });
});

describe('a skip is for good', () => {
  it('reaches the account at once, and a new phone is told by the one read', async () => {
    await open();
    expect(now()).toEqual({ known: true, skipped: false, seen: [] });
    skipTour();
    expect(now().skipped).toBe(true); // at once, before any answer
    await flush();
    expect(mockServer.sent).toEqual([{ skipped: true }]);
    await newPhone();
    mockServer.reads = 0;
    await open();
    expect(now()).toEqual({ known: true, skipped: true, seen: [] });
    expect({ reads: mockServer.reads, sent: mockServer.sent.length }).toEqual({ reads: 1, sent: 1 });
  });

  it('a failed read on a new phone is not "never skipped": unknown, and the next opening has the answer', async () => {
    mockServer.tour = { skipped: true, seen: [] };
    for (const status of [0, 403, 500]) {
      mockServer.status = status;
      await open();
      expect(now()).toEqual({ known: false, skipped: false, seen: [] });
      expect(await readTourCopy('u1')).toBeNull(); // and nothing is written that would say so later
      close();
    }
    mockServer.status = 200;
    await open();
    expect(now()).toEqual({ known: true, skipped: true, seen: [] });
  });

  it('an answer that makes no sense is no answer', async () => {
    const api = jest.requireMock('../../services/api').default;
    const read = api.get;
    for (const data of ['<html>', { tour: null }, { tour: 'yes' }, { tour: { skipped: 'no', seen: [] } }, { tour: { skipped: false } }]) {
      api.get = async () => ({ data });
      await open();
      expect({ data, known: now().known }).toEqual({ data, known: false });
      close();
    }
    api.get = read;
  });

  it('two taps on Skip are one request', async () => {
    await open();
    skipTour();
    skipTour();
    await flush();
    skipTour();
    await flush();
    expect(mockServer.sent).toEqual([{ skipped: true }]);
  });

  it('offline: skip, close, open online: sent once', async () => {
    await open();
    mockServer.status = 0;
    skipTour();
    await flush();
    close();
    mockServer.status = 200;
    mockServer.sent = [];
    await open();
    expect(now()).toEqual({ known: true, skipped: true, seen: [] });
    await open(); // back to the front
    close();
    await open();
    expect({ sent: mockServer.sent, account: mockServer.tour.skipped }).toEqual({ sent: [{ skipped: true }], account: true });
  });

  it.each([['the payment lock', 403], ['a server fault', 500], ['no connection', 0]])('%s: one attempt each time, never a loop, and nothing is lost', async (_name, status) => {
    await open();
    mockServer.status = status;
    skipTour();
    markSeen('train');
    await flush();
    expect(mockServer.sent).toEqual([{ skipped: true }, { skipped: true, seen: ['train'] }]); // each tap got its own one attempt
    for (let i = 0; i < 3; i++) await flush();
    expect(mockServer.sent).toHaveLength(2);
    await open(); // the app comes back to the front
    expect(mockServer.sent).toHaveLength(3);
    close();
    await open(); // the next opening
    expect(mockServer.sent).toHaveLength(4);
    expect(now()).toEqual({ known: true, skipped: true, seen: ['train'] });
    mockServer.status = 200;
    await open();
    expect(mockServer.tour).toEqual({ skipped: true, seen: ['train'] });
  });

  it('an older server, three openings long: still skipped here, still unsent, and sent once the server knows it', async () => {
    mockServer.older = true;
    await open();
    expect(now().known).toBe(true); // its 200 is an answer: a new client gets the tour as today
    skipTour();
    await flush();
    for (let i = 0; i < 3; i++) {
      close();
      await open();
      expect(now()).toEqual({ known: true, skipped: true, seen: [] });
      expect(useTourStore.getState().unsent.skipped).toBe(true);
    }
    mockServer.older = false;
    close();
    await open();
    expect(mockServer.tour.skipped).toBe(true);
    expect(useTourStore.getState().unsent).toEqual({ restart: false, skipped: false, seen: [] });
  });
});

it('a skip while nobody has answered yet is kept on the phone: the person has said it', async () => {
  mockServer.status = 0;
  await open();
  skipTour();
  await flush();
  close();
  await open();
  expect(now()).toEqual({ known: true, skipped: true, seen: [] });
});

describe('what a person has seen', () => {
  it('on two phones adds up', async () => {
    await open();
    markSeen('home');
    markSeen('home');
    await flush();
    const first = await otherPhone();
    await open();
    expect(now().seen).toEqual(['home']);
    markSeen('train');
    await flush();
    await otherPhone(first);
    await open();
    expect(now()).toEqual({ known: true, skipped: false, seen: ['home', 'train'] });
    expect(mockServer.sent).toEqual([{ seen: ['home'] }, { seen: ['train'] }]);
  });

  it('keeps an id of a newer app, through a close without a connection too', async () => {
    mockServer.tour = { skipped: false, seen: ['a_page_of_next_year'] };
    await open();
    markSeen('food');
    await flush();
    close();
    mockServer.status = 0;
    await open();
    expect(now().seen).toEqual(['a_page_of_next_year', 'food']);
    expect(mockServer.sent).toEqual([{ seen: ['food'] }]);
  });

  it('one request at a time, the rest together after it', async () => {
    await open();
    const go = hold();
    for (const id of ['home', 'train', 'food']) markSeen(id);
    skipTour();
    await flush();
    expect(mockServer.sent).toEqual([{ seen: ['home'] }]);
    go();
    await flush();
    expect(mockServer.sent).toEqual([{ seen: ['home'] }, { seen: ['train', 'food'], skipped: true }]);
    expect({ account: mockServer.tour, most: mockServer.most }).toEqual({ account: { skipped: true, seen: ['home', 'train', 'food'] }, most: 1 });
  });

  it('seen while nobody has answered yet writes no copy that would claim the person never skipped', async () => {
    mockServer.status = 0;
    await open();
    markSeen('home');
    await flush();
    expect(now().known).toBe(false);
    expect(await readTourCopy('u1')).toBeNull();
  });
});

describe('"Show the tips again"', () => {
  it('takes a skip back on the account, and what is seen after it is kept', async () => {
    mockServer.tour = { skipped: true, seen: ['home', 'story'] };
    await open();
    restartTour();
    expect(now()).toEqual({ known: true, skipped: false, seen: [] });
    markSeen('home');
    await flush();
    expect(mockServer.tour).toEqual({ skipped: false, seen: ['home'] });
    expect(now()).toEqual({ known: true, skipped: false, seen: ['home'] });
  });

  it('while the skip is still on its way: the older answer does not bring the skip back', async () => {
    await open();
    const go = hold();
    skipTour();
    await flush();
    restartTour();
    go();
    await flush();
    expect(now()).toEqual({ known: true, skipped: false, seen: [] });
    expect(mockServer.sent).toEqual([{ skipped: true }, { restart: true }]);
    expect(mockServer.tour.skipped).toBe(false);
  });

  it('twice while the first one is on its way: what was seen between the two does not come back', async () => {
    await open();
    restartTour();
    await flush();
    const go = hold();
    restartTour();
    markSeen('home');
    await flush();
    restartTour();
    go();
    await flush();
    expect(now()).toEqual({ known: true, skipped: false, seen: [] });
    expect(mockServer.tour).toEqual({ skipped: false, seen: [] });
  });

  it('while the first read is still out: the answer of before does not bring the skip back', async () => {
    mockServer.tour = { skipped: true, seen: ['home'] };
    const go = hold();
    await open();
    restartTour();
    expect(now()).toEqual({ known: true, skipped: false, seen: [] });
    go();
    await flush();
    expect(now()).toEqual({ known: true, skipped: false, seen: [] });
    expect({ sent: mockServer.sent, account: mockServer.tour, most: mockServer.most }).toEqual({ sent: [{ restart: true }], account: { skipped: false, seen: [] }, most: 1 });
  });

  it('its answer is lost, then the person taps Skip: both go together and the Skip is what stays', async () => {
    mockServer.tour = { skipped: true, seen: ['home'] };
    await open();
    mockServer.lost = true;
    restartTour();
    await flush();
    expect(mockServer.tour).toEqual({ skipped: false, seen: [] }); // the server did it, the phone does not know
    mockServer.lost = false;
    skipTour();
    await flush();
    expect(mockServer.sent).toEqual([{ restart: true }, { restart: true, skipped: true }]);
    expect({ here: now().skipped, account: mockServer.tour.skipped }).toEqual({ here: true, account: true });
    await newPhone();
    await open();
    expect(now().skipped).toBe(true);
  });

  it('Skip while the restart is on its way: sent after it, and the Skip is what stays', async () => {
    await open();
    const go = hold();
    restartTour();
    await flush();
    skipTour();
    go();
    await flush();
    expect(mockServer.sent).toEqual([{ restart: true }, { skipped: true }]);
    expect({ here: now().skipped, account: mockServer.tour.skipped }).toEqual({ here: true, account: true });
  });

  it('without a connection, closed and opened: the account hears it once', async () => {
    mockServer.tour = { skipped: true, seen: [] };
    await open();
    mockServer.status = 0;
    restartTour();
    markSeen('home');
    await flush();
    close();
    mockServer.status = 200;
    mockServer.sent = [];
    await open();
    expect(now()).toEqual({ known: true, skipped: false, seen: ['home'] });
    expect({ sent: mockServer.sent, account: mockServer.tour }).toEqual({ sent: [{ restart: true, seen: ['home'] }], account: { skipped: false, seen: ['home'] } });
  });
});

describe('two people on one phone', () => {
  it('A signs out while the read is out, B signs in: nothing of A reaches B, and B does not wait for it', async () => {
    mockServer.tour = { skipped: true, seen: ['home'] };
    const go = hold();
    await open('a');
    close(); // authActions resetUserScopedStores
    mockServer.held = null;
    mockServer.tour = { skipped: false, seen: [] };
    await open('b');
    expect(now()).toEqual({ known: true, skipped: false, seen: [] });
    go();
    await flush();
    expect({ user: useTourStore.getState().userId, ...now() }).toEqual({ user: 'b', known: true, skipped: false, seen: [] });
    expect(await readTourCopy('a')).toBeNull();
  });

  it('A signs out while the read is out and nobody signs in: the answer finds nobody', async () => {
    mockServer.tour = { skipped: true, seen: ['home'] };
    const go = hold();
    await open('a');
    close();
    go();
    await flush();
    expect(useTourStore.getState()).toEqual(useTourStore.getInitialState());
  });

  it('A signs out and in again: an answer of the first time does not undo a skip of the second', async () => {
    const go = hold();
    await open('a');
    close();
    mockServer.held = null;
    await open('a');
    skipTour();
    await flush();
    go(); // "not skipped", as it was
    await flush();
    expect(now().skipped).toBe(true);
  });

  it("A's copy is still being read when A signs out and B signs in: it reaches neither B's phone nor B's account (LS N1)", async () => {
    await AsyncStorage.setItem(tourCopyKey('a'), JSON.stringify({ skipped: true, seen: ['story'], unsent: { restart: false, skipped: true, seen: [] } }));
    const read = AsyncStorage.getItem;
    let goA = () => {};
    let goB = () => {};
    const slow = { a: new Promise<void>((r) => { goA = r; }), b: new Promise<void>((r) => { goB = r; }) };
    const spy = jest.spyOn(AsyncStorage, 'getItem').mockImplementation(async (key: string) => {
      await (key === tourCopyKey('a') ? slow.a : slow.b);
      return read.call(AsyncStorage, key);
    });
    void hydrateTour('a');
    close();
    void hydrateTour('b');
    goA(); // A's comes first, B's own is still being read
    await flush();
    goB();
    await flush();
    spy.mockRestore();
    expect({ user: useTourStore.getState().userId, ...now(), sent: mockServer.sent }).toEqual({ user: 'b', known: true, skipped: false, seen: [], sent: [] });
    expect(await readTourCopy('a')).toMatchObject({ skipped: true });
  });

  it('nobody signed in: nothing is kept and nothing is sent', async () => {
    skipTour();
    markSeen('home');
    restartTour();
    await flush();
    expect({ ...now(), sent: mockServer.sent }).toEqual({ known: false, skipped: false, seen: [], sent: [] });
  });

  it('the copy is one per person, and a caller before the store is up reads only that one', async () => {
    await open('a');
    skipTour();
    await flush();
    close();
    expect(await readTourCopy('a')).toMatchObject({ skipped: true, seen: [] });
    expect(await readTourCopy('b')).toBeNull();
    expect((await AsyncStorage.getAllKeys())).toEqual([tourCopyKey('a')]);
    expect(tourCopyKey('a')).toBe('tgp.tour.v1:a');
  });
});

describe('the copy on the phone', () => {
  it('is known at once, without a connection', async () => {
    await open();
    skipTour();
    await flush();
    close();
    const go = hold();
    await open();
    expect(now()).toEqual({ known: true, skipped: true, seen: [] });
    go();
    await flush();
  });

  it.each(['not json', '[]', '5', 'null', '{"seen":["home"]}'])('that reads %s is no copy: the account is asked', async (raw) => {
    mockServer.tour = { skipped: true, seen: [] };
    mockServer.status = 0;
    await AsyncStorage.setItem(tourCopyKey('u1'), raw);
    await open();
    expect(now().known).toBe(false);
    mockServer.status = 200;
    await open();
    expect(now()).toEqual({ known: true, skipped: true, seen: [] });
  });

  it('with a number among the ids keeps the rest, the skip first of all', async () => {
    mockServer.status = 0;
    await AsyncStorage.setItem(tourCopyKey('u1'), JSON.stringify({ skipped: true, seen: ['home', 5, null, 'food'], unsent: 'what' }));
    await open();
    expect(now()).toEqual({ known: true, skipped: true, seen: ['home', 'food'] });
  });

  it('the account wins over it: a restart on another phone is taken over', async () => {
    await open();
    skipTour();
    await flush();
    close();
    mockServer.tour = { skipped: false, seen: ['train'] };
    await open();
    expect(now()).toEqual({ known: true, skipped: false, seen: ['train'] });
  });

  it('still being read when something is tapped: what it has to send is not lost', async () => {
    mockServer.status = 0;
    await open();
    skipTour();
    await flush();
    close();
    mockServer.status = 200;
    mockServer.sent = [];
    const read = AsyncStorage.getItem;
    let go = () => {};
    const slow = new Promise<void>((r) => { go = r; });
    const spy = jest.spyOn(AsyncStorage, 'getItem').mockImplementation(async (key: string) => { await slow; return read.call(AsyncStorage, key); });
    await open();
    markSeen('home');
    await flush();
    expect(mockServer.sent).toEqual([]);
    go();
    await flush();
    spy.mockRestore();
    expect({ sent: mockServer.sent, ...now() }).toEqual({ sent: [{ skipped: true, seen: ['home'] }], known: true, skipped: true, seen: ['home'] });
  });

  it('closed between the tap on Skip and the write: the account has it all the same', async () => {
    await open();
    const write = jest.spyOn(AsyncStorage, 'setItem').mockRejectedValue(new Error('closed'));
    skipTour();
    await flush();
    write.mockRestore();
    close();
    await open();
    expect(now().skipped).toBe(true);
  });
});

it('a read that takes half a minute: unknown until it is there, then known', async () => {
  mockServer.tour = { skipped: true, seen: [] };
  const go = hold();
  await open();
  for (let i = 0; i < 5; i++) await open(); // the app goes to the back and to the front meanwhile
  expect({ ...now(), reads: mockServer.reads }).toEqual({ known: false, skipped: false, seen: [], reads: 1 });
  go();
  await flush();
  expect(now()).toEqual({ known: true, skipped: true, seen: [] });
});
