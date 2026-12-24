/**
 * LATE-ANSWERS-M, points c and d: a food typed by hand, and a searched one without an id, is two requests: the food, then
 * its log. After a sign-out the second never goes out in the next person's name, the call never answers (any answer raises a
 * box, a haptic, an event or a photo) and a lost save's key does not come back. The real API client; the transport is doubled.
 * The first case is taken over from the LS lens of growth-project-mobile#1133 (btest/LS-1133-r1), its claim whole.
 */
const mockSecure: Record<string, string | null> = {};
jest.mock('expo-secure-store', () => ({
  getItemAsync: async (k: string) => mockSecure[k] ?? null,
  setItemAsync: async (k: string, v: string) => { mockSecure[k] = v; },
  deleteItemAsync: async (k: string) => { delete mockSecure[k]; },
}));
import { AxiosError } from 'axios';
import api, { logApi } from '../services/api';
import { secureStorage } from '../services/secureStorage';
import { holdSessionFence, sessionGeneration } from '../services/sessionFence';
import { clearUserCache, setUserCache } from '../lib/userCache';
import { authEvents } from '../utils/authEvents';
import { submitManualLogOnline, submitSearchLogOnline } from '../utils/log/logSubmit';
import { forgetSaveKeys, isSaveKeyKept, withSaveKey } from '../utils/log/saveKey';

type Reply = 'good' | 'refused' | 'no answer';
const LOST = ['refused', 'no answer'] as const;
/** What went out ("/foods as client-A"), the requests that wait for their answer, and what the page heard. */
let sent: string[] = [];
let waiting: Array<{ url: string; key: string; end: (r: Reply) => Promise<void> }> = [];
let heard: string[] = [];
const turns = () => new Promise<void>((r) => { setTimeout(r, 15); });
api.defaults.adapter = (config) => new Promise((resolve, reject) => {
  const answer = (status: number) => ({ data: { id: 'x1' }, status, statusText: '', headers: {}, config });
  sent.push(`${config.url} as ${String(config.headers?.Authorization).replace('Bearer jwt-', '')}`);
  waiting.push({
    url: String(config.url),
    key: String(config.headers?.['Idempotency-Key']),
    end: (r) => {
      if (r === 'good') resolve(answer(200)); else reject(new AxiosError(r, 'ERR', config, {}, r === 'refused' ? answer(400) : undefined));
      return turns();
    },
  });
});
const asks = async (url: string) => { for (let i = 0; i < 200 && waiting[0]?.url !== url; i += 1) await turns(); return waiting.shift()!; };
const signsIn = async (id: string) => { await secureStorage.setItem('supabase_token', `jwt-${id}`); await setUserCache({ id, email: `${id}@example.com`, role: 'student' }); };
/** What sign-out does here: the session and the account go, and the client store lets the kept keys go. */
const signsOut = async () => { await secureStorage.removeItem('supabase_token'); await clearUserCache(); forgetSaveKeys(); };

const day = { date: '2026-12-22', mealType: 'lunch' as const };
const found = (id: string) => ({ id, name: 'Soup', calories: 200, protein: 5, carbs: 20, fat: 6 }) as never;
const ADDS = {
  'typed by hand': () => submitManualLogOnline({ ...day, foodName: 'Soup', calories: '200', protein: '5', carbs: '20', fat: '6', quantity: '1', unit: 'serving' }),
  'searched, without an id': () => submitSearchLogOnline({ ...day, food: found(''), multiplier: 1 }),
  'of one request': () => submitSearchLogOnline({ ...day, food: found('soup'), multiplier: 1 }),
};
type Kind = keyof typeof ADDS;
const ALL = Object.keys(ADDS) as Kind[];
const TWO = ALL.slice(0, 2);
/** One tap on Add, up to the request before `url`. It is never awaited: the call of a person who left never answers. */
async function taps(kind: Kind, url: '/foods' | '/log/food') {
  void ADDS[kind]().then(() => heard.push('added'), () => heard.push('not added'));
  if (url === '/log/food' && kind !== 'of one request') await (await asks('/foods')).end('good');
  return asks(url);
}
beforeEach(async () => { await signsOut(); [sent, waiting, heard] = [[], [], []]; await signsIn('client-A'); });

describe('the first person has signed out', () => {
  it.each(TWO.flatMap((kind) => [
    [kind, 'the next one', ['client-B']], [kind, 'nobody', []], [kind, 'another person, then the first one again', ['client-B', 'client-A']],
  ] as const))('a food %s by the first person is never logged for the next one, who hears nothing; after the sign-out comes %s', async (kind, _who, after) => {
    const food = await taps(kind, '/foods');
    await signsOut();
    for (const id of after) { await signsOut(); await signsIn(id); }
    await food.end('good');
    expect(sent).toEqual(['/foods as client-A']);
    expect(heard).toEqual([]);
  });

  it.each([
    ...TWO.flatMap((kind) => LOST.map((r) => [kind, '/foods', r] as const)),
    ...ALL.flatMap((kind) => (['good', ...LOST] as const).map((r) => [kind, '/log/food', r] as const)),
  ])('a food %s whose %s ends late, %s: no box, no haptic, nothing is said', async (kind, last, reply) => {
    const waits = await taps(kind, last);
    await signsOut();
    await signsIn('client-B');
    await waits.end(reply);
    expect(heard).toEqual([]);
  });

  it.each(TWO)('a food %s, the sign-out just before the second request goes out: it does not go out', async (kind) => {
    const log = logApi.logFood;
    // The call is made for the first person; the sign-in changes before the API client has read the token.
    const spy = jest.spyOn(logApi, 'logFood').mockImplementation((data) => { const going = log(data); void signsIn('client-B'); return going; });
    await (await taps(kind, '/foods')).end('good');
    await turns();
    spy.mockRestore();
    expect(sent).toEqual(['/foods as client-A']);
    expect(heard).toEqual([]);
  });

  it('the key of a save lost after the sign-out does not come back: the next person logs the same food with a new one', async () => {
    const lost = await taps('of one request', '/log/food');
    await signsOut();
    await signsIn('client-B');
    await lost.end('no answer');
    expect((await taps('of one request', '/log/food')).key).not.toBe(lost.key);
  });
});

it('an answer in the middle of the sign-out the API client starts itself (the count moves only at its end): logged for nobody, and no key stays', async () => {
  const glass = ['water', '2026-12-22', 237];
  let fails: (e: Error) => void = () => undefined;
  const lost = withSaveKey(glass, () => new Promise((_ok, no) => { fails = no; })).catch(() => undefined);
  const food = await taps('typed by hand', '/foods');
  const hold = holdSessionFence(sessionGeneration(), 'signout')!;
  await secureStorage.removeItem('supabase_token', hold.pass);
  forgetSaveKeys();
  const next = signsIn('client-B'); // waits for the end of the sign-out
  await food.end('good');
  fails(new Error('Network Error'));
  await lost;
  expect(sent).toEqual(['/foods as client-A', '/log/food as undefined']); // without a person: the server refuses it
  hold.release(true);
  await next;
  await (await asks('/log/food')).end('refused');
  expect(heard).toEqual([]);
  expect(isSaveKeyKept(glass)).toBe(false);
});

describe('one person: a food of two requests is logged once and always answers, so Add is free again', () => {
  const renews = async () => {
    const hold = holdSessionFence(sessionGeneration())!;
    await secureStorage.setItem('supabase_token', 'jwt-client-A-renewed', hold.pass);
    hold.release();
  };
  it.each(TWO.flatMap((kind) => [
    [kind, 'the token is renewed in between', renews, 'client-A-renewed'], [kind, 'a coach code is added in between', async () => authEvents.emit(), 'client-A'],
  ] as const))('%s, %s', async (kind, _what, between, who) => {
    const food = await taps(kind, '/foods');
    await between();
    await food.end('good');
    await (await asks('/log/food')).end('good');
    expect(sent).toEqual(['/foods as client-A', `/log/food as ${who}`]);
    expect(heard).toEqual(['added']);
  });

  it.each(ALL.flatMap((kind) => LOST.map((r) => [kind, r] as const)))('%s, %s: the page hears it, and the next tap keeps the key only of a lost save', async (kind, reply) => {
    const log = await taps(kind, '/log/food');
    await log.end(reply);
    expect(heard).toEqual(['not added']);
    const again = await taps(kind, '/log/food');
    await again.end('good');
    expect(again.key === log.key).toBe(reply === 'no answer');
    expect(heard).toEqual(['not added', 'added']);
  });
});
