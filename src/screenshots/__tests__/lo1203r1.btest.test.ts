/** Seat LO, round 1 of growth-project-mobile#1203: the coach's file of the walk, read by the app's own rule. Throwaway. */
import { AxiosHeaders, type AxiosAdapter, type AxiosResponse } from 'axios';
import { resolveCoachTargets } from '../../utils/coach/foodReview';
import { DEMO_USER } from '../fixtures';
import api from '../../services/api';
import { installAxiosMockAdapter } from '../mockAdapter';

jest.mock('../../services/api', () => ({ __esModule: true, default: { defaults: {} } }));
const ask = (url: string): Promise<AxiosResponse> => (
  (api.defaults.adapter as AxiosAdapter)({ method: 'get', url, headers: new AxiosHeaders() }));

beforeAll(() => { process.env.EXPO_PUBLIC_SCREENSHOT_MODE = '1'; installAxiosMockAdapter(); });

it('LO-C1: the coach sees the daily target the client reads on Home (2,200), in the shape GET /coach/clients/:id/summary has', async () => {
  const target = (await ask(`/coach/clients/${DEMO_USER.id}/macros/current`)).data;
  const { profile } = (await ask(`/coach/clients/${DEMO_USER.id}/summary?date=2026-05-02`)).data;
  expect(resolveCoachTargets(target, profile)?.calories).toBe(2200);
});
