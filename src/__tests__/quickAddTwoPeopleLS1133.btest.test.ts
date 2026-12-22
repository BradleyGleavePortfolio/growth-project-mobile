/**
 * LS lens, round 1 on growth-project-mobile#1133, a follow-up and not a finding against it (older than it, same on main):
 * a food typed by hand is two requests, the food and then its log. The first person adds it on a slow line and signs out,
 * the next one signs in, then the first request is answered: the second request goes out in the next person's name.
 */
const mockSecure: Record<string, string | null> = {};
jest.mock('expo-secure-store', () => ({
  getItemAsync: async (k: string) => mockSecure[k] ?? null,
  setItemAsync: async (k: string, v: string) => { mockSecure[k] = v; },
  deleteItemAsync: async (k: string) => { delete mockSecure[k]; },
}));
import type { AxiosAdapter } from 'axios';
import api from '../services/api';
import { secureStorage } from '../services/secureStorage';
import { clearUserCache, setUserCache } from '../lib/userCache';
import { submitManualLogOnline } from '../utils/log/logSubmit';

const signsIn = async (id: string) => {
  await secureStorage.setItem('supabase_token', `jwt-${id}`);
  await setUserCache({ id, email: `${id}@example.com`, role: 'student' });
};
it('a food typed by hand by the first person is never logged for the next one', async () => {
  const sent: Array<[string, string]> = [];
  let answer: () => void = () => undefined;
  const adapter: AxiosAdapter = async (config) => {
    sent.push([`${config.method} ${config.url}`, String(config.headers?.Authorization)]);
    if (config.url === '/foods') await new Promise<void>((r) => { answer = r; });
    return { data: { id: 'x1' }, status: 200, statusText: '', headers: {}, config };
  };
  const old = api.defaults.adapter;
  api.defaults.adapter = adapter;
  try {
    await signsIn('client-A');
    const adding = submitManualLogOnline({ foodName: 'Soup', calories: '200', protein: '5', carbs: '20', fat: '6', quantity: '1', unit: 'serving', date: '2026-12-22', mealType: 'lunch' } as never).catch(() => 'stopped');
    while (sent.length === 0) await new Promise((r) => setTimeout(r, 5));
    await secureStorage.removeItem('supabase_token'); await clearUserCache();
    await signsIn('client-B');
    answer();
    await adding;
    expect(sent.filter(([, who]) => who !== 'Bearer jwt-client-A')).toEqual([]);
  } finally { api.defaults.adapter = old; }
});
