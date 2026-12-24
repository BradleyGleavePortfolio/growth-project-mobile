/**
 * LATE-ANSWERS-M, points c and d: a food typed by hand, and a searched one without an id, is two requests: the food, then
 * its log. The first person adds it on a slow line and signs out, the next one signs in. The second request never goes out
 * in the next person's name, the call never answers (any answer raises a box, a haptic, an event or a photo), and the key of
 * a lost save does not come back. The real API client, session store and saves; the transport is doubled.
 * The first case is taken over from the LS lens of growth-project-mobile#1133 (btest/LS-1133-r1), its claim whole.
 */
const mockSecure: Record<string, string | null> = {};
jest.mock('expo-secure-store', () => ({
  getItemAsync: async (k: string) => mockSecure[k] ?? null,
  setItemAsync: async (k: string, v: string) => { mockSecure[k] = v; },
  deleteItemAsync: async (k: string) => { delete mockSecure[k]; },
}));
import { AxiosError, type AxiosAdapter } from 'axios';
import api, { logApi } from '../services/api';
import { secureStorage } from '../services/secureStorage';
import { holdSessionFence, sessionGeneration } from '../services/sessionFence';
import { clearUserCache, setUserCache } from '../lib/userCache';
import { authEvents } from '../utils/authEvents';
import { submitManualLogOnline, submitSearchLogOnline } from '../utils/log/logSubmit';
import { forgetSaveKeys, isSaveKeyKept, withSaveKey } from '../utils/log/saveKey';

type Reply = 'good' | 'refused' | 'no answer';
interface Asked { what: string; key: string; end: (r: Reply) => Promise<void> }
let sent: string[] = [];
let waiting: Asked[] = [];
let heard: string[] = [];
const turns = () => new Promise<void>((r) => { setTimeout(r, 15); });
const adapter: AxiosAdapter = (config) => new Promise((resolve, reject) => {
  sent.push(`${config.url} as ${String(config.headers?.Authorization).replace('Bearer jwt-', '')}`);
  waiting.push({
    what: String(config.url),
    key: String(config.headers?.['Idempotency-Key']),
    end: async (r) => {
      const answer = (status: number) => ({ data: { id: 'x1' }, status, statusText: '', headers: {}, config });
      if (r === 'good') resolve(answer(200));
      else reject(new AxiosError(r, 'ERR', config, {}, r === 'refused' ? answer(400) : undefined));
      await turns();
    },
  });
});
const asks = async (what: string): Promise<Asked> => {
  for (let i = 0; i < 200 && !waiting.some((w) => w.what === what); i += 1) await turns();
  return waiting.splice(waiting.findIndex((w) => w.what === what), 1)[0];
};

const signsIn = async (id: string) => {
  await secureStorage.setItem('supabase_token', `jwt-${id}`);
  await setUserCache({ id, email: `${id}@example.com`, role: 'student' });
};
/** What sign-out does here: the session and the account go, and the client store lets the kept keys go. */
const signsOut = async () => { await secureStorage.removeItem('supabase_token'); await clearUserCache(); forgetSaveKeys(); };
const day = { date: '2026-12-22', mealType: 'lunch' as const };
const found = (id: string) => ({ id, name: 'Soup', calories: 200, protein: 5, carbs: 20, fat: 6, nutrient_basis: 'PER_100G', serving_size_grams: 100 });
const ADDS = {
  'typed by hand': () => submitManualLogOnline({ ...day, foodName: 'Soup', calories: '200', protein: '5', carbs: '20', fat: '6', quantity: '1', unit: 'serving' }),
  'searched, without an id': () => submitSearchLogOnline({ ...day, food: found('') as never, multiplier: 1 }),
  'one request': () => submitSearchLogOnline({ ...day, food: found('soup') as never, multiplier: 1 }),
};
type Kind = keyof typeof ADDS;
const TWO: Kind[] = ['typed by hand', 'searched, without an id'];
const ALL = Object.keys(ADDS) as Kind[];
/** One tap on Add. It is never awaited: the call of a person who left never answers. */
const taps = (kind: Kind) => { void ADDS[kind]().then(() => heard.push('added'), () => heard.push('not added')); };

const usual = api.defaults.adapter;
beforeEach(async () => {
  api.defaults.adapter = adapter;
  await signsOut();
  [sent, waiting, heard] = [[], [], []];
  await signsIn('client-A');
});
afterEach(() => { jest.restoreAllMocks(); });
afterAll(() => { api.defaults.adapter = usual; });

describe('the first person has signed out', () => {
  it.each(TWO)('a food %s by the first person is never logged for the next one, and the next one hears nothing', async (kind) => {
    taps(kind);
    const food = await asks('/foods');
    await signsOut();
    await signsIn('client-B');
    await food.end('good');
    expect(sent.filter((s) => !s.endsWith('client-A'))).toEqual([]);
    expect(sent).toEqual(['/foods as client-A']);
    expect(heard).toEqual([]);
  });

  it.each(TWO.flatMap((kind) => (['refused', 'no answer'] as Reply[]).map((r) => [kind, r] as const)))('a food %s whose first request ends late, %s: no box', async (kind, reply) => {
    taps(kind);
    const food = await asks('/foods');
    await signsOut();
    await signsIn('client-B');
    await food.end(reply);
    expect(heard).toEqual([]);
  });

  it.each(ALL.flatMap((kind) => (['good', 'refused', 'no answer'] as Reply[]).map((r) => [kind, r] as const)))('a food %s whose last request ends late, %s: nothing is said', async (kind, reply) => {
    taps(kind);
    if (kind !== 'one request') await (await asks('/foods')).end('good');
    const log = await asks('/log/food');
    await signsOut();
    await signsIn('client-B');
    await log.end(reply);
    expect(sent.every((s) => s.endsWith('client-A'))).toBe(true);
    expect(heard).toEqual([]);
  });

  it.each(TWO)('a food %s, the sign-out just before the second request goes out: it does not go out', async (kind) => {
    const log = logApi.logFood;
    // The call is made for the first person; the sign-in changes before the API client has read the token.
    jest.spyOn(logApi, 'logFood').mockImplementation((data) => { const going = log(data); void signsIn('client-B'); return going; });
    taps(kind);
    await (await asks('/foods')).end('good');
    await turns();
    expect(sent).toEqual(['/foods as client-A']);
    expect(heard).toEqual([]);
  });

  it.each(TWO)('a food %s: another person was there and the first one is back before the answer: logged for nobody', async (kind) => {
    taps(kind);
    const food = await asks('/foods');
    for (const id of ['client-B', 'client-A']) { await signsOut(); await signsIn(id); }
    await food.end('good');
    expect(sent).toEqual(['/foods as client-A']);
    expect(heard).toEqual([]);
  });

  it('nobody follows: nothing is sent without a person', async () => {
    taps('typed by hand');
    const food = await asks('/foods');
    await signsOut();
    await food.end('good');
    expect(sent).toEqual(['/foods as client-A']);
  });

  it.each(['the next person', 'the first person again'])('the key of a save lost after the sign-out does not come back: %s logs the same food with a new one', async (who) => {
    taps('one request');
    const lost = await asks('/log/food');
    await signsOut();
    await signsIn(who === 'the next person' ? 'client-B' : 'client-A');
    await lost.end('no answer');
    taps('one request');
    const own = await asks('/log/food');
    expect(own.key).toMatch(/^pfl_/);
    expect(own.key).not.toBe(lost.key);
  });
});

describe('the sign-out the API client starts itself after a refused renewal: the count moves only when it has ended', () => {
  /** The first half: the fence is held and the session is gone from the phone. Returns the end. */
  const beginsSignOut = async () => {
    const hold = holdSessionFence(sessionGeneration(), 'signout')!;
    await secureStorage.removeItem('supabase_token', hold.pass);
    await clearUserCache();
    forgetSaveKeys();
    return () => hold.release(true);
  };
  it('a food answered in the middle is logged for nobody: the request carries no person, and the next one signs in after it', async () => {
    taps('typed by hand');
    const food = await asks('/foods');
    const ends = await beginsSignOut();
    const next = signsIn('client-B'); // waits for the end of the sign-out
    await food.end('good');
    expect(sent).toEqual(['/foods as client-A', '/log/food as undefined']);
    ends();
    await next;
    await (await asks('/log/food')).end('refused');
    expect(sent.filter((s) => s.endsWith('client-B'))).toEqual([]);
    expect(heard).toEqual([]);
  });

  it('a key put back in the middle is nobody\'s: the next person takes a new one', async () => {
    const intent = ['water', '2026-12-22', 237];
    let end: (e: Error) => void = () => undefined;
    let first = '';
    const glass = withSaveKey(intent, (key) => { first = key; return new Promise((_ok, no) => { end = no; }); }).catch(() => undefined);
    const ends = await beginsSignOut();
    end(new Error('Network Error'));
    await glass;
    ends();
    await signsIn('client-B');
    expect(isSaveKeyKept(intent)).toBe(false);
    expect(await withSaveKey(intent, async (key) => key)).not.toBe(first);
  });
});

describe('one person: a food of two requests is logged once and always answers, so Add is free again', () => {
  const renews = async () => {
    const hold = holdSessionFence(sessionGeneration())!;
    await secureStorage.setItem('supabase_token', 'jwt-client-A-renewed', hold.pass);
    hold.release();
  };
  it.each(TWO.flatMap((kind) => [
    [kind, 'nothing in between', async () => undefined, 'client-A'],
    [kind, 'the token is renewed in between', renews, 'client-A-renewed'],
    [kind, 'a coach code is added in between', async () => { authEvents.emit(); }, 'client-A'],
  ] as const))('%s, %s', async (kind, _what, between, who) => {
    taps(kind);
    const food = await asks('/foods');
    await between();
    await food.end('good');
    await (await asks('/log/food')).end('good');
    expect(sent).toEqual(['/foods as client-A', `/log/food as ${who}`]);
    expect(heard).toEqual(['added']);
  });

  it.each(ALL.flatMap((kind) => (['refused', 'no answer'] as Reply[]).map((r) => [kind, r] as const)))('%s, %s: the page hears it, and the next tap keeps the key only of a lost save', async (kind, reply) => {
    taps(kind);
    if (kind !== 'one request') await (await asks('/foods')).end('good');
    const log = await asks('/log/food');
    await log.end(reply);
    expect(heard).toEqual(['not added']);
    taps(kind);
    if (kind !== 'one request') await (await asks('/foods')).end('good');
    const again = await asks('/log/food');
    await again.end('good');
    expect(again.key === log.key).toBe(reply === 'no answer');
    expect(heard).toEqual(['not added', 'added']);
  });
});
