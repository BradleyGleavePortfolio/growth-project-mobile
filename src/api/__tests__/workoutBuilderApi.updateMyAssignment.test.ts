/**
 * MISSED-DAY-LOG-M (203-D63, row MISSED-DAY-M): the phone's one call that writes a workout day. The client moves her
 * own open day (`scheduled_for`) or leaves it (`skip: true`) with PATCH /assignments/:id (backend C1V2-C1, b#1051).
 * The server takes exactly one field per call; the answer is the assignment row, with `skipped_at` and `client_note`
 * on the shared type. Nothing is queued: a failed or offline write rejects to the caller, which shows one calm line.
 */
jest.mock('../../services/api', () => ({
  __esModule: true,
  default: { get: jest.fn(), patch: jest.fn() },
}));

import api from '../../services/api';
import { workoutBuilderApi, type ClientWorkoutAssignment } from '../workoutBuilderApi';

const mockApi = jest.mocked(api);

const answered = (over: Partial<ClientWorkoutAssignment> = {}): ClientWorkoutAssignment => ({
  id: 'asg-1',
  workout_plan_id: 'plan-1',
  client_id: 'client-1',
  assigned_by_coach_id: 'coach-1',
  scheduled_for: '2026-10-29T00:00:00.000Z',
  completed_at: null,
  post_rpe: null,
  post_notes: null,
  skipped_at: null,
  client_note: null,
  ...over,
});

beforeEach(() => {
  jest.clearAllMocks();
});

it('moves her open day: PATCH /assignments/:id with the new day and nothing else', async () => {
  mockApi.patch.mockResolvedValueOnce({ data: answered() });
  const res = await workoutBuilderApi.updateMyAssignment('asg-1', { scheduled_for: '2026-10-29' });
  expect(mockApi.patch).toHaveBeenCalledTimes(1);
  expect(mockApi.patch).toHaveBeenCalledWith('/assignments/asg-1', { scheduled_for: '2026-10-29' });
  expect(res.data.scheduled_for).toBe('2026-10-29T00:00:00.000Z');
});

it('leaves her day: PATCH /assignments/:id with skip true and nothing else', async () => {
  mockApi.patch.mockResolvedValueOnce({ data: answered({ skipped_at: '2026-10-28T17:00:00.000Z' }) });
  const res = await workoutBuilderApi.updateMyAssignment('asg-1', { skip: true });
  expect(mockApi.patch).toHaveBeenCalledWith('/assignments/asg-1', { skip: true });
  // The shared type carries the server's skipped day and the coach's day note (TrainToday reads them through it).
  expect(res.data.skipped_at).toBe('2026-10-28T17:00:00.000Z');
  expect(res.data.client_note).toBeNull();
});

it('never reaches the done call or the list read', async () => {
  mockApi.patch.mockResolvedValueOnce({ data: answered() });
  await workoutBuilderApi.updateMyAssignment('asg-1', { skip: true });
  expect(mockApi.patch.mock.calls.map(([url]) => url)).toEqual(['/assignments/asg-1']);
  expect(mockApi.get).not.toHaveBeenCalled();
});

it('hands a refused or offline write back to its caller, never retried or queued', async () => {
  const refused = Object.assign(new Error('Request failed with status code 409'), { response: { status: 409 } });
  mockApi.patch.mockRejectedValueOnce(refused);
  await expect(workoutBuilderApi.updateMyAssignment('asg-1', { skip: true })).rejects.toBe(refused);
  const offline = new Error('Network Error');
  mockApi.patch.mockRejectedValueOnce(offline);
  await expect(workoutBuilderApi.updateMyAssignment('asg-1', { scheduled_for: '2026-10-29' })).rejects.toBe(offline);
  expect(mockApi.patch).toHaveBeenCalledTimes(2);
});
