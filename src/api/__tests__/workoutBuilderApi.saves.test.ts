/**
 * BUILDER-SAVE-M: the writes of a workout plan, in the form the server takes. It refuses each of them (400) without an
 * Idempotency-Key that is a UUID, and the exercises unless they come as { rows } (the server's workout-builder.controller.ts,
 * RequiredIdempotencyKey, and workout-builder.dto.ts, UpsertExerciseRowsDto).
 */
import { workoutBuilderApi } from '../workoutBuilderApi';

const mockSend = jest.fn(async (..._sent: unknown[]) => ({ data: {} }));
jest.mock('../../services/api', () => ({
  __esModule: true,
  default: {
    post: (...a: unknown[]) => mockSend('post', ...a),
    patch: (...a: unknown[]) => mockSend('patch', ...a),
    put: (...a: unknown[]) => mockSend('put', ...a),
  },
}));

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const sent = () => mockSend.mock.calls.map(([method, url, body, config]) => ({
  method, url, body, key: (config as { headers?: Record<string, string> } | undefined)?.headers?.['Idempotency-Key'],
}));
const plan = { name: 'Push day', type: 'strength' as const };
const row = { exercise_external_id: 'seed:push-001', order: 1, sets: 3, reps_or_duration_seconds: 10 };
const day = { client_id: 'c1', scheduled_for: '2026-12-23' };

beforeEach(() => mockSend.mockClear());

describe('every write of a workout plan is one the server takes', () => {
  it.each([
    ['a new workout', () => workoutBuilderApi.createPlan(plan), 'post', '/workout-plans', plan],
    ['its name and type', () => workoutBuilderApi.updatePlan('p1', plan), 'patch', '/workout-plans/p1', plan],
    ['its exercises', () => workoutBuilderApi.setExercises('p1', [row]), 'put', '/workout-plans/p1/exercises', { rows: [row] }],
    ['giving it to a client', () => workoutBuilderApi.assignPlan('p1', day), 'post', '/workout-plans/p1/assignments', day],
  ] as [string, () => Promise<unknown>, string, string, object][])('%s: the body as it is read there, and a key of its own each time', async (_, write, method, url, body) => {
    await write();
    await write();
    const [first, second] = sent();
    expect(first).toMatchObject({ method, url, key: expect.stringMatching(UUID) });
    expect(first.body).toEqual(body);
    expect(second.key).not.toBe(first.key);
  });

  it('a new workout asked for again under the same key: the server gives back the one it made', async () => {
    const key = '20000000-0000-4000-8000-000000000002';
    await workoutBuilderApi.createPlan(plan, key);
    await workoutBuilderApi.createPlan(plan, key);
    expect(sent().map((s) => s.key)).toEqual([key, key]);
  });
});
