/** LO: which 404 is told as "removed". The real reading of the answer, the real words. */
import { AxiosError } from 'axios';
const mockPatch = jest.fn();
jest.mock('../../services/api', () => ({ __esModule: true, default: { patch: (...a: unknown[]) => mockPatch(...a), post: jest.fn(), get: jest.fn() } }));
import { workoutAutosaveApi, WorkoutAutosaveApiError } from '../../api/workoutAutosaveApi';
import { describeAutosaveRefusal, isRemoved } from '../../screens/coach/workoutBuilderAccess';
const answer = (message: string) => new AxiosError('x', 'ERR_BAD_REQUEST', undefined, {}, { status: 404, statusText: '', headers: {}, config: {} as never, data: { statusCode: 404, message, error: 'Not Found' } });
it.each([['the switch of saving is off on the server', 'Cannot PATCH /api/workout-plans/p1/autosave'], ['a page between phone and server', '<html>Not found</html>']])('LO-10 %s: the workout is there and is not told as removed', async (_what, message) => {
  mockPatch.mockRejectedValueOnce(answer(message));
  const body = { base_revision_index: 0, lock_token: 'a'.repeat(16), ops: [{ op: 'plan_meta', meta: { name: 'Push' } }], cause: 'autosave' } as never;
  const err = (await workoutAutosaveApi.autosave({ planId: 'p1', body, idempotencyKey: 'k' }).catch((e: unknown) => e)) as WorkoutAutosaveApiError;
  expect([err.kind, err.status]).toEqual(['gone', 404]);
  const refusal = { status: err.status, code: null };
  expect([isRemoved(refusal), describeAutosaveRefusal(refusal)]).toEqual([false, expect.not.stringMatching(/was removed/)]);
});
