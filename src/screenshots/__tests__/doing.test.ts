/** IOS-SIMULATOR-WALK-M: what a person does on the walk stays, as on the server (doing.ts, coaching.ts). */
import { AxiosHeaders, type AxiosAdapter, type AxiosResponse } from 'axios';
import { ThreadMessageSchema } from '../../api/messagingV2Api';
import { env } from '../../config/env';
import { addDays, getTodayString } from '../../utils/date';
import { COACH_ANSWERS } from '../coaching';
import { DEMO_USER } from '../fixtures';
import api from '../../services/api';
import { installAxiosMockAdapter } from '../mockAdapter';
import { seedDemoUser } from '../seed';
import { CHAT_DRAFT_KEY_PREFIX } from '../../lib/chatDrafts';
import { cacheStorage } from '../../storage/mmkv';
import { resolveCoachTargets } from '../../utils/coach/foodReview';

jest.mock('../../services/api', () => ({ __esModule: true, default: { defaults: {} } }));

const kept = { mode: process.env.EXPO_PUBLIC_SCREENSHOT_MODE, fetch: globalThis.fetch };
const ask = (method: string, url: string, data?: unknown): Promise<AxiosResponse> => (
  (api.defaults.adapter as AxiosAdapter)({ method, url, data: data && JSON.stringify(data), headers: new AxiosHeaders() }));
const riley = `/coach/clients/${DEMO_USER.id}`;

beforeAll(() => {
  process.env.EXPO_PUBLIC_SCREENSHOT_MODE = '1';
  globalThis.fetch = jest.fn(async () => new Response('the real one'));
  installAxiosMockAdapter();
});
afterAll(() => {
  globalThis.fetch = kept.fetch;
  if (kept.mode === undefined) delete process.env.EXPO_PUBLIC_SCREENSHOT_MODE;
  else process.env.EXPO_PUBLIC_SCREENSHOT_MODE = kept.mode;
});

it('a food is found by what was typed, and once logged it stands in the day and in the coach\'s file', async () => {
  const { results } = (await ask('get', '/foods/search?q=banana&limit=20')).data;
  expect(results.map((f: { name: string }) => f.name)).toContain('Banana, raw');
  expect((await ask('get', '/foods/search?q=zucchini')).data.results).toEqual([]);
  const before = (await ask('get', '/log/daily?date=2026-05-02')).data;
  await ask('post', '/log/food', { food_item_id: results[0].id, meal_type: 'dinner', quantity_multiplier: 2, date: getTodayString() });
  const after = (await ask('get', '/log/daily?date=2026-05-02')).data;
  expect(after.entries).toHaveLength(before.entries.length + 1);
  const file = (await ask('get', `${riley}/summary?date=2026-05-02`)).data;
  expect(file.today.entries).toHaveLength(after.entries.length);
  expect(file.today.total_calories).toBe(1270 + 2 * 89);
});

it('the coach\'s file shows the target the client reads on Home', async () => {
  const home = (await ask('get', '/me/macros/current')).data;
  const { profile } = (await ask('get', `${riley}/summary`)).data;
  const fromTheCoach = (await ask('get', `${riley}/macros/current`)).data;
  expect(resolveCoachTargets(fromTheCoach, profile)).toEqual({ calories: home.calories_kcal, protein: home.protein_g, carbs: home.carbs_g, fat: home.fats_g });
});

it.each(['client', 'coach'] as const)('a start as the %s empties the chat boxes, so a road walked again types its message once', async (audience) => {
  for (const chat of [`${DEMO_USER.id}:client:coach`, `${DEMO_USER.coach_id}:coach:${DEMO_USER.id}`, `${DEMO_USER.id}:roman`]) {
    await cacheStorage.set(`${CHAT_DRAFT_KEY_PREFIX}${chat}`, JSON.stringify({ text: 'Tell me how the knees feel' }));
  }
  await cacheStorage.set('something-else', 'stays');
  await seedDemoUser(audience);
  expect(await cacheStorage.getAllKeys()).toEqual(['something-else']);
});

it('a message stands in the chat, from the side that sent it, in the server\'s own shape', async () => {
  const mine = (await ask('post', '/messages', { body: 'Hello', client_message_id: 'k1' })).data;
  const coachs = (await ask('post', `${riley}/messages`, { body: 'Hello back' })).data;
  expect([ThreadMessageSchema.parse(mine).sender_role, ThreadMessageSchema.parse(coachs).sender_role]).toEqual(['client', 'coach']);
  for (const chat of ['/messages', `${riley}/messages`]) {
    expect((await ask('get', chat)).data.slice(-2).map((m: { body: string }) => m.body)).toEqual(['Hello', 'Hello back']);
  }
});

it('a workout saved is the first of the list', async () => {
  await ask('post', '/workouts', { workout_name: 'Upper body', exercises: [] });
  expect((await ask('get', '/workouts?limit=50')).data[0]).toMatchObject({ workout_name: 'Upper body', id: expect.any(String) });
});

it('what the account remembers of Roman\'s tips stays: skipped as the demo client is seeded, brought back, seen, skipped again', async () => {
  const kept = async () => (await ask('get', '/users/me/preferences')).data.tour;
  const tell = async (tour: object) => { expect((await ask('patch', '/users/me/preferences', { tour })).status).toBe(200); return kept(); };
  expect(await kept()).toEqual({ skipped: true, seen: [] });
  expect(await tell({ restart: true })).toEqual({ skipped: false, seen: [] });
  expect(await tell({ seen: ['train'] })).toEqual({ skipped: false, seen: ['train'] });
  expect(await tell({ seen: ['food', 'train'], skipped: true })).toEqual({ skipped: true, seen: ['train', 'food'] });
  expect(await tell({ seen: ['you'] })).toEqual({ skipped: true, seen: ['train', 'food', 'you'] });
  expect(await tell({ restart: true, seen: ['home'] })).toEqual({ skipped: false, seen: ['home'] });
});

it('a day of food and a program given to a client stay given', async () => {
  const [plan] = (await ask('get', '/coach/daily-meal-plans')).data;
  await ask('post', `/coach/daily-meal-plans/${plan.id}/assignments`, { client_id: DEMO_USER.id, starts_on: '2026-05-02' });
  expect((await ask('get', `/coach/daily-meal-plans/${plan.id}/assignments`)).data).toEqual([expect.objectContaining({ client_id: DEMO_USER.id, ends_on: null })]);
  const [program] = (await ask('get', '/v1/coach/programs')).data.items;
  const given = (await ask('post', `/v1/coach/programs/${program.id}/assign`, { client_ids: [DEMO_USER.id], start_date: '2026-05-04' })).data;
  expect(given.summary).toEqual({ total: 1, assigned: 1, already_assigned: 0, failed: 0 });
  expect((await ask('get', `/v1/coach/programs/${program.id}/assignees`)).data.items).toEqual([expect.objectContaining({ client_id: DEMO_USER.id, end_date: '2026-05-31' })]);
});

it('the coach\'s calendar gives the calls of the week that is asked for', async () => {
  const week = async (from: string, to: string) => (await (api.defaults.adapter as AxiosAdapter)({ method: 'get', url: '/scheduling/coach/calendar',
    params: { from: `${from}T00:00:00.000Z`, to: `${to}T00:00:00.000Z` }, headers: new AxiosHeaders() })).data;
  const day = (ahead: number) => addDays(getTodayString(), ahead);
  expect((await week(day(-6), day(1))).sessions.map((s: { id: string }) => s.id)).toEqual(['call-1', 'call-3']);
  const next = await week(day(1), day(8));
  expect(next.sessions).toEqual([expect.objectContaining({ id: 'call-2', client_name: DEMO_USER.name })]);
  expect(next.stretches).toHaveLength(10);
});

it('Roman\'s answer is a fixed text, read with fetch; every other call to the server gets "no route", and the rest of the net is left alone', async () => {
  const sent = await fetch(`${env.API_URL}/roman/sessions/s1/messages`, { method: 'POST', body: JSON.stringify({ content: 'Dinner?' }) });
  expect(await sent.text()).toMatch(/"type":"delta"[\s\S]*290 kcal[\s\S]*"type":"done"/);
  const warn = jest.spyOn(console, 'warn').mockImplementation(() => undefined);
  expect((await fetch(`${env.API_URL}/roman/other`)).status).toBe(404);
  expect(warn).toHaveBeenCalledWith('[screenshot mock] no route for GET /roman/other');
  warn.mockRestore();
  expect(await (await fetch('https://elsewhere.invalid/')).text()).toBe('the real one');
});

it('answers for one client only, the made-up one, and asks nobody else\'s name', async () => {
  const warn = jest.spyOn(console, 'warn').mockImplementation(() => undefined);
  expect((await ask('get', '/coach/clients/somebody-else/summary')).status).toBe(404);
  expect((await ask('get', '/coach/daily-meal-plans/no-such-plan')).status).toBe(404);
  warn.mockRestore();
  expect(COACH_ANSWERS.every(({ pattern }) => pattern.source.startsWith('^'))).toBe(true);
});
