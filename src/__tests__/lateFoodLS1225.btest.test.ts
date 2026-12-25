/**
 * LS lens, round 1 on growth-project-mobile#1225: a food of two requests with the sign-out the API client really starts itself
 * (a refused renewal), with a renewal that goes well, and two equal foods of one person. The transport is doubled, the client is real.
 */
const mockSecure: Record<string, string | null> = {};
jest.mock('expo-secure-store', () => ({
  getItemAsync: async (k: string) => mockSecure[k] ?? null,
  setItemAsync: async (k: string, v: string) => { mockSecure[k] = v; },
  deleteItemAsync: async (k: string) => { delete mockSecure[k]; },
}));
import { AxiosError } from 'axios';
import api, { __resetRefreshStateForTests, __setRefreshSessionForTests, __setSignOutForTests } from '../services/api';
import { secureStorage } from '../services/secureStorage';
import { clearUserCache, setUserCache } from '../lib/userCache';
import { subscribeTutorialSignals } from '../tutorial/tutorialEvents';
import { submitManualLogOnline, submitSearchLogOnline } from '../utils/log/logSubmit';
import { forgetSaveKeys } from '../utils/log/saveKey';

let sent: string[] = [];
let waiting: Array<{ url: string; key: string; end: (status: number | 'lost') => Promise<void> }> = [];
let heard: string[] = [];
const turns = (ms = 20) => new Promise<void>((r) => { setTimeout(r, ms); });
api.defaults.adapter = (config) => new Promise((resolve, reject) => {
  const answer = (status: number) => ({ data: { id: 'x1' }, status, statusText: '', headers: {}, config });
  if (config.url === '/account-deletion/receipt') { reject(new AxiosError('none', 'ERR', config, {}, answer(404))); return; }
  sent.push(`${config.url} as ${String(config.headers?.Authorization).replace('Bearer jwt-', '')}`);
  waiting.push({
    url: String(config.url), key: String(config.headers?.['Idempotency-Key']),
    end: (s) => {
      if (s === 200) resolve(answer(200)); else reject(new AxiosError(String(s), 'ERR', config, {}, s === 'lost' ? undefined : answer(s)));
      return turns();
    },
  });
});
const asks = async (url: string) => { for (let i = 0; i < 100 && !waiting.some((w) => w.url === url); i += 1) await turns(5); return waiting.splice(waiting.findIndex((w) => w.url === url), 1)[0]; };
const signsIn = async (id: string) => {
  await secureStorage.setItem('supabase_token', `jwt-${id}`); await secureStorage.setItem('supabase_refresh_token', `r-${id}`);
  await setUserCache({ id, email: `${id}@example.com`, role: 'student' });
};
const signsOut = async () => { await secureStorage.removeItem('supabase_token'); await secureStorage.removeItem('supabase_refresh_token'); await clearUserCache(); forgetSaveKeys(); };
const day = { date: '2026-12-22', mealType: 'lunch' as const };
const typed = () => submitManualLogOnline({ ...day, foodName: 'Soup', calories: '200', protein: '5', carbs: '20', fat: '6', quantity: '1', unit: 'serving' });
const found = () => submitSearchLogOnline({ ...day, food: { id: 'soup', name: 'Soup', calories: 200, protein: 5, carbs: 20, fat: 6 } as never, multiplier: 1 });
const taps = (add: () => Promise<unknown>) => { void add().then(() => heard.push('added'), () => heard.push('not added')); };

beforeEach(async () => { __resetRefreshStateForTests(); await signsOut(); [sent, waiting, heard] = [[], [], []]; await signsIn('client-A'); });
afterAll(() => __resetRefreshStateForTests());

it.each(['/foods', '/log/food'] as const)('the renewal is refused on %s and the API client signs out: nobody hears of the food, nothing goes out for the next person', async (refusedOn) => {
  __setRefreshSessionForTests(async () => ({ data: { session: null }, error: Object.assign(new Error('Invalid Refresh Token'), { status: 400 }) }));
  let done = 0;
  __setSignOutForTests(async (_id, opts) => { // what signOut does with the session, under the fence it was given
    await secureStorage.removeItem('supabase_token', opts?.sessionFence); await secureStorage.removeItem('supabase_refresh_token', opts?.sessionFence);
    await clearUserCache(); forgetSaveKeys(); done += 1;
  });
  taps(typed);
  if (refusedOn === '/log/food') await (await asks('/foods')).end(200);
  await (await asks(refusedOn)).end(401);
  await turns(60);
  expect(done).toBe(1);
  await signsIn('client-B');
  await turns(60);
  expect(sent.filter((s) => !s.endsWith('client-A'))).toEqual([]);
  expect(heard).toEqual([]);
  taps(found);
  expect((await asks('/log/food')).key).toMatch(/^pfl_/);
});

it('one person: the token runs out on the second request, is renewed, and the food is logged and answered once', async () => {
  __setRefreshSessionForTests(async () => ({ data: { session: { access_token: 'jwt-client-A2', refresh_token: 'r-A2' } }, error: null }));
  taps(typed);
  await (await asks('/foods')).end(200);
  const log = await asks('/log/food');
  await log.end(401);
  const again = await asks('/log/food');
  expect(again.key).toBe(log.key);
  await again.end(200);
  expect(sent).toEqual(['/foods as client-A', '/log/food as client-A', '/log/food as client-A2']);
  expect(heard).toEqual(['added']);
});

it('one person: the same food twice at once, both lost: two keys, and two taps later take both, each once', async () => {
  taps(found); taps(found);
  await turns();
  const [one, two] = waiting.splice(0);
  expect(one.key).not.toBe(two.key);
  await one.end('lost'); await two.end('lost');
  taps(found); taps(found); taps(found);
  await turns();
  const keys = waiting.splice(0).map((w) => w.key);
  expect(keys.slice(0, 2)).toEqual([one.key, two.key]);
  expect([one.key, two.key]).not.toContain(keys[2]);
});

it('KNOWN, outside the change (api.ts:836): a food of the first person answered once the next one is in gives no "meal logged" to the tour of the next one', async () => {
  const told: string[] = [];
  const stop = subscribeTutorialSignals((s) => told.push(s));
  taps(found);
  const log = await asks('/log/food');
  await signsOut();
  await signsIn('client-B');
  await log.end(200);
  stop();
  expect(heard).toEqual([]);
  expect(told).toEqual([]);
});
