import { AxiosHeaders, type AxiosAdapter } from 'axios';
import api from '../../services/api';
import { DEMO_USER, DEMO_RECIPES } from '../fixtures';
import { installAxiosMockAdapter } from '../mockAdapter';
jest.mock('../../services/api', () => ({ __esModule: true, default: { defaults: {} } }));

// STORE-CAPTURE-M: the coach Home counts 14 clients, so the roster answers all 14, Riley's row first (newest).
const FOURTEEN_CLIENTS = [expect.objectContaining({ id: DEMO_USER.id, name: DEMO_USER.name }),
  ...Array.from({ length: 13 }, () => expect.objectContaining({
    id: expect.any(String), created_at: expect.any(String), activity: expect.any(Object),
  }))];

describe('screenshot fixture path matching', () => {
  const original = process.env.EXPO_PUBLIC_SCREENSHOT_MODE;
  afterAll(() => {
    if (original === undefined) delete process.env.EXPO_PUBLIC_SCREENSHOT_MODE;
    else process.env.EXPO_PUBLIC_SCREENSHOT_MODE = original;
  });
  it.each([
    ['/coach/clients?status=active&take=50', FOURTEEN_CLIENTS],
    ['https://capture.invalid/coach/clients?status=active&take=50', FOURTEEN_CLIENTS],
    ['profile?include=coach', expect.objectContaining({ coach_id: DEMO_USER.coach_id })],
    ['/coach/invite-codes?active=true', []],
    [`/recipes/${DEMO_RECIPES[0].id}?source=store`, DEMO_RECIPES[0]],
  ])('returns the fixture for %s without changing the request', async (url, expected) => {
    process.env.EXPO_PUBLIC_SCREENSHOT_MODE = '1';
    installAxiosMockAdapter();
    const config = { method: 'get', url, headers: new AxiosHeaders() };
    const response = await (api.defaults.adapter as AxiosAdapter)(config);
    expect(response.status).toBe(200);
    expect(response.data).toEqual(expected);
    expect(response.config).toBe(config);
  });
});
