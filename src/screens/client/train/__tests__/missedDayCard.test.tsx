/**
 * MISSED-DAY-CARD-M (row MISSED-DAY-M, frame C2_missed, behind clientTrainV2): the missed-day card under Train's
 * masthead, its three buttons, the calm line for a failed or offline save, the re-read after a save, Train never
 * showing the same missed workout twice, and the strip's struck-through day letter.
 * Week of Monday 2026-11-23; today is Wednesday 2026-11-25 (TrainHead takes `today`).
 */
import React from 'react';
import { StyleSheet, Text } from 'react-native';
import { act, fireEvent, render, waitFor } from '@testing-library/react-native';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { TrainDay, TrainHead, featuredWorkout, type TrainWorkout } from '../TrainToday';

const mockNavigate = jest.fn();
const mockUpdate = jest.fn();
jest.mock('@react-navigation/native', () => {
  const ReactLib = jest.requireActual('react');
  return {
    useNavigation: () => ({ navigate: mockNavigate }),
    useFocusEffect: (cb: () => undefined | (() => void)) => {
      // eslint-disable-next-line react-hooks/exhaustive-deps
      ReactLib.useEffect(() => cb(), []);
    },
  };
});
jest.mock('../../../../api/workoutBuilderApi', () => {
  const actual = jest.requireActual('../../../../api/workoutBuilderApi');
  return { ...actual, workoutBuilderApi: { ...actual.workoutBuilderApi, updateMyAssignment: (...a: unknown[]) => mockUpdate(...a) } };
});
jest.mock('../../../../components/workout/RefusedWorkoutCard', () => () => null);
jest.mock('../../../../hooks/useCalendar', () => ({ useMyCoaches: () => ({ data: [{ coach_id: 'coach', name: 'Sam Rivera' }] }) }));
jest.mock('../../../../hooks/useExerciseNames', () => ({ useExerciseNames: () => ({ names: { bench: 'Bench press', squat: 'Back squat' }, loading: false }) }));
jest.mock('../../../../storage/activeWorkoutSession', () => ({ loadActiveWorkoutSession: async () => null }));
jest.mock('@expo-google-fonts/cormorant-garamond', () => ({ CormorantGaramond_400Regular_Italic: 1, useFonts: () => [true] }));

const WED = '2026-11-25';
const exercise = (order: number, id: string) => ({
  exercise_external_id: id, order, sets: 3, reps_or_duration_seconds: 8, weight_lbs: 135, rest_seconds: 90, superset_group_id: null, notes: null,
});
const day = (id: string, date: string, plan: string, extra: Record<string, unknown> = {}) => ({
  id, workout_plan_id: `p-${id}`, client_id: 'c1', assigned_by_coach_id: 'coach', scheduled_for: `${date}T00:00:00.000Z`,
  completed_at: null, skipped_at: null, post_rpe: null, post_notes: null, snapshot_source: true,
  snapshot: { plan_name: plan, plan_type: 'strength' },
  workout_plan: { id: `p-${id}`, name: plan, type: 'strength', duration_estimate_minutes: 50, exercises: [] },
  exercises: [exercise(1, id === 'mon' ? 'bench' : 'squat')],
  ...extra,
}) as unknown as TrainWorkout;
const mon = day('mon', '2026-11-23', 'Upper body');
const wed = day('wed', WED, 'Full body A');
const fri = day('fri', '2026-11-27', 'Lower body');
const week = [mon, wed, fri];

let client: QueryClient;
beforeEach(() => {
  mockNavigate.mockReset();
  mockUpdate.mockReset();
  client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  jest.spyOn(client, 'invalidateQueries');
});

const head = (rows: TrainWorkout[], props: { on?: boolean; state?: 'loading' | 'failed' | 'ready' } = {}) => render(
  <QueryClientProvider client={client}>
    <TrainHead on={props.on ?? true} rows={rows} today={WED} state={props.state ?? 'ready'}><Text>Workouts</Text></TrainHead>
  </QueryClientProvider>,
);

/** testIDs and text in screen order (top to bottom), the order a screen reader moves through. */
function screenOrder(view: { toJSON: () => unknown }): string[] {
  const seen: string[] = [];
  const step = (node: unknown): void => {
    if (typeof node === 'string') { seen.push(node); return; }
    if (!node || typeof node !== 'object') return;
    if (Array.isArray(node)) { node.forEach(step); return; }
    const n = node as { props?: Record<string, unknown>; children?: unknown[] };
    if (typeof n.props?.testID === 'string') seen.push(n.props.testID);
    (n.children ?? []).forEach(step);
  };
  step(view.toJSON());
  return seen;
}

const deferred = () => {
  let resolve!: (v: unknown) => void;
  let reject!: (e: unknown) => void;
  const promise = new Promise((res, rej) => { resolve = res; reject = rej; });
  return { promise, resolve, reject };
};

describe('MISSED-DAY-CARD-M: the card draws as C2_missed', () => {
  it('shows the latest open missed day this week under the masthead, with its words and three buttons in reading order', async () => {
    const view = await head(week);
    expect(view.getByTestId('missed-day-card')).toBeTruthy();
    expect(view.getByText('Monday · Upper body')).toBeTruthy();
    const order = screenOrder(view);
    const want = [
      'train-masthead', 'missed-day-card', 'Monday · Upper body', 'Missed, and that is fine.',
      'One missed day does not undo the week. Choose what happens to it.', 'Move to Thursday', 'Log it for Monday', 'Leave it',
    ].map((m) => order.indexOf(m));
    expect(want.every((i) => i >= 0)).toBe(true);
    expect([...want].sort((a, b) => a - b)).toEqual(want);
    for (const name of ['Move to Thursday', 'Log it for Monday', 'Leave it']) expect(view.getByRole('button', { name })).toBeTruthy();
    expect(view.getByRole('header', { name: 'Missed, and that is fine.' })).toBeTruthy();
  });

  it('shows one card at a time: the later of two missed days', async () => {
    const tue = day('tue', '2026-11-24', 'Pull day');
    const view = await head([mon, tue, wed]);
    expect(view.getByText('Tuesday · Pull day')).toBeTruthy();
    expect(view.queryByText('Monday · Upper body')).toBeNull();
    expect(view.getAllByTestId('missed-day-card')).toHaveLength(1);
  });

  it('offers no Move when every day from tomorrow to Sunday has a workout; Log it and Leave it stay', async () => {
    const full = ['2026-11-26', '2026-11-27', '2026-11-28', '2026-11-29'].map((d, i) => day(`d${i}`, d, 'Later'));
    const view = await head([mon, wed, ...full]);
    expect(view.queryByText(/^Move to /)).toBeNull();
    expect(view.getByText('Log it for Monday')).toBeTruthy();
    expect(view.getByText('Leave it')).toBeTruthy();
  });

  it.each([
    ['the switch is off', week, { on: false }],
    ['the week is still loading', week, { state: 'loading' as const }],
    ['nothing before today is open', [day('mon', '2026-11-23', 'Upper body', { completed_at: '2026-11-23T18:00:00.000Z' }), wed], {}],
    ['the open day was left', [day('mon', '2026-11-23', 'Upper body', { skipped_at: '2026-11-24T08:00:00.000Z' }), wed], {}],
    ['the open day is last week', [day('sun', '2026-11-22', 'Upper body'), wed], {}],
  ])('shows no card when %s', async (_why, rows, props) => {
    const view = await head(rows as TrainWorkout[], props);
    expect(view.queryByTestId('missed-day-card')).toBeNull();
    expect(view.queryByText('Missed, and that is fine.')).toBeNull();
  });
});

describe('MISSED-DAY-CARD-M: the three buttons', () => {
  it('Log it for Monday opens the logger with the workout and the missed day, and writes nothing itself', async () => {
    const view = await head(week);
    await fireEvent.press(view.getByText('Log it for Monday'));
    expect(mockNavigate).toHaveBeenCalledTimes(1);
    const [screen, params] = mockNavigate.mock.calls[0];
    expect(screen).toBe('ActiveWorkout');
    expect(params).toEqual(expect.objectContaining({ routineId: 'p-mon', routineName: 'Upper body', assignmentId: 'mon', logDay: '2026-11-23' }));
    expect(JSON.parse(params.exercises)).toEqual([expect.objectContaining({ exerciseId: 'bench', exerciseName: 'Bench press' })]);
    expect(mockUpdate).not.toHaveBeenCalled();
  });

  it('Move to Thursday moves her own day, then reads the week again; the card goes', async () => {
    mockUpdate.mockResolvedValueOnce({ data: { id: 'mon', scheduled_for: '2026-11-26T00:00:00.000Z' } });
    const view = await head(week);
    await fireEvent.press(view.getByText('Move to Thursday'));
    await waitFor(() => expect(view.queryByTestId('missed-day-card')).toBeNull());
    expect(mockUpdate).toHaveBeenCalledTimes(1);
    expect(mockUpdate).toHaveBeenCalledWith('mon', { scheduled_for: '2026-11-26' });
    expect(client.invalidateQueries).toHaveBeenCalledWith(expect.objectContaining({ queryKey: ['assignments'] }));
  });

  it('Leave it leaves the day (skip), then reads the week again; the card goes and does not come back', async () => {
    mockUpdate.mockResolvedValueOnce({ data: { id: 'mon', skipped_at: '2026-11-25T09:00:00.000Z' } });
    const view = await head(week);
    await fireEvent.press(view.getByText('Leave it'));
    await waitFor(() => expect(view.queryByTestId('missed-day-card')).toBeNull());
    expect(mockUpdate).toHaveBeenCalledWith('mon', { skip: true });
    expect(client.invalidateQueries).toHaveBeenCalledWith(expect.objectContaining({ queryKey: ['assignments'] }));
    await view.rerender(
      <QueryClientProvider client={client}>
        <TrainHead on rows={[day('mon', '2026-11-23', 'Upper body', { skipped_at: '2026-11-25T09:00:00.000Z' }), wed, fri]} today={WED} state="ready">
          <Text>Workouts</Text>
        </TrainHead>
      </QueryClientProvider>,
    );
    expect(view.queryByTestId('missed-day-card')).toBeNull();
  });

  it('draws and saves where no query cache is mounted (screen tests draw Train that way); only the re-read is skipped', async () => {
    mockUpdate.mockResolvedValueOnce({ data: { id: 'mon', skipped_at: '2026-11-25T09:00:00.000Z' } });
    const view = await render(<TrainHead on rows={week} today={WED} state="ready"><Text>Workouts</Text></TrainHead>);
    expect(view.getByText('Monday · Upper body')).toBeTruthy();
    await fireEvent.press(view.getByText('Leave it'));
    await waitFor(() => expect(view.queryByTestId('missed-day-card')).toBeNull());
    expect(mockUpdate).toHaveBeenCalledWith('mon', { skip: true });
  });

  it('after a save, the next missed day this week takes the card at once, before the week is read again, and keeps it after the read', async () => {
    const tue = day('tue', '2026-11-24', 'Pull day');
    mockUpdate.mockResolvedValueOnce({ data: { id: 'tue' } });
    const view = await head([mon, tue, wed]);
    await fireEvent.press(view.getByText('Leave it'));
    await waitFor(() => expect(view.queryByText('Tuesday · Pull day')).toBeNull());
    // Before the read: Monday's card, and Tuesday (left where it was) does not take Thursday.
    expect(view.getByText('Monday · Upper body')).toBeTruthy();
    expect(view.getByText('Move to Thursday')).toBeTruthy();
    await view.rerender(
      <QueryClientProvider client={client}>
        <TrainHead on rows={[mon, day('tue', '2026-11-24', 'Pull day', { skipped_at: '2026-11-25T09:00:00.000Z' }), wed]} today={WED} state="ready">
          <Text>Workouts</Text>
        </TrainHead>
      </QueryClientProvider>,
    );
    // After the read: the same card.
    expect(view.getByText('Monday · Upper body')).toBeTruthy();
    expect(view.getByText('Move to Thursday')).toBeTruthy();
    expect(view.queryByText('Tuesday · Pull day')).toBeNull();
  });

  it('takes one tap at a time: while a save runs the buttons are busy and a second tap sends nothing', async () => {
    const pending = deferred();
    mockUpdate.mockReturnValueOnce(pending.promise);
    const view = await head(week);
    await fireEvent.press(view.getByText('Move to Thursday'));
    await fireEvent.press(view.getByText('Leave it'));
    await fireEvent.press(view.getByText('Move to Thursday'));
    expect(mockUpdate).toHaveBeenCalledTimes(1);
    expect(view.getByRole('button', { name: 'Leave it' }).props.accessibilityState).toEqual(expect.objectContaining({ disabled: true }));
    await act(async () => { pending.resolve({ data: {} }); });
  });
});

/**
 * FIX-MDC-1 (LO C1 = LS C1, OPERATOR RULING 7365482316): two missed days this week, Monday and Tuesday; today Wednesday
 * with its own workout; Friday taken. Every save holds until the week read shows it, so the card never works from
 * the week as it was before a save: Move never offers a day a save just filled, and a day a save moved never comes back.
 */
describe('MISSED-DAY-CARD-M: every save holds until the week read shows it', () => {
  const tue = day('tue', '2026-11-24', 'Pull day');
  const two = [mon, tue, wed, fri];
  // The week as Train reads it again. A read that fails keeps the rows Train had and stays ready
  // (WorkoutScreen's trainState is 'failed' only with no rows), so the card is drawn again from the same rows.
  const read = (view: Awaited<ReturnType<typeof head>>, rows: TrainWorkout[]) => view.rerender(
    <QueryClientProvider client={client}>
      <TrainHead on rows={rows} today={WED} state="ready"><Text>Workouts</Text></TrainHead>
    </QueryClientProvider>,
  );
  const moveTuesday = async () => {
    const view = await head(two);
    expect(view.getByText('Tuesday · Pull day')).toBeTruthy();
    await fireEvent.press(view.getByText('Move to Thursday'));
    expect(await view.findByText('Monday · Upper body')).toBeTruthy();
    return view;
  };

  it("P1: after Tuesday moves to Thursday, Monday's card offers the next free day (Saturday), not Thursday, and a tap sends that day", async () => {
    mockUpdate.mockResolvedValueOnce({ data: {} }).mockResolvedValueOnce({ data: {} });
    const view = await moveTuesday();
    expect(view.queryByText('Move to Thursday')).toBeNull();
    await fireEvent.press(view.getByText('Move to Saturday'));
    await waitFor(() => expect(mockUpdate).toHaveBeenCalledTimes(2));
    expect(mockUpdate.mock.calls).toEqual([['tue', { scheduled_for: '2026-11-26' }], ['mon', { scheduled_for: '2026-11-28' }]]);
  });

  it("P2: after Tuesday moves and Monday is left before the read, Tuesday's card stays hidden", async () => {
    mockUpdate.mockResolvedValueOnce({ data: {} }).mockResolvedValueOnce({ data: {} });
    const view = await moveTuesday();
    await fireEvent.press(view.getByText('Leave it'));
    await waitFor(() => expect(mockUpdate).toHaveBeenCalledTimes(2));
    await waitFor(() => expect(view.queryByText('Monday · Upper body')).toBeNull());
    expect(view.queryByText('Tuesday · Pull day')).toBeNull();
    expect(view.queryByTestId('missed-day-card')).toBeNull();
    expect(mockUpdate.mock.calls).toEqual([['tue', { scheduled_for: '2026-11-26' }], ['mon', { skip: true }]]);
  });

  it('P3: a week read that fails after the saves keeps both saves applied', async () => {
    mockUpdate.mockResolvedValueOnce({ data: {} }).mockResolvedValueOnce({ data: {} });
    const view = await moveTuesday();
    await read(view, [...two]); // the read fails: the same rows again
    expect(view.getByText('Monday · Upper body')).toBeTruthy();
    expect(view.queryByText('Move to Thursday')).toBeNull();
    expect(view.getByText('Move to Saturday')).toBeTruthy();
    await fireEvent.press(view.getByText('Leave it'));
    await waitFor(() => expect(view.queryByTestId('missed-day-card')).toBeNull());
    await read(view, [...two]); // fails again
    expect(view.queryByTestId('missed-day-card')).toBeNull();
    expect(view.queryByText('Tuesday · Pull day')).toBeNull();
  });

  it('once the read shows a save, the read wins again: when the coach later sets Tuesday back, its card returns', async () => {
    mockUpdate.mockResolvedValueOnce({ data: {} });
    const view = await moveTuesday();
    await read(view, [mon, day('tue', '2026-11-26', 'Pull day'), wed, fri]); // the read shows Tuesday on Thursday
    expect(view.getByText('Monday · Upper body')).toBeTruthy();
    expect(view.getByText('Move to Saturday')).toBeTruthy();
    await read(view, [mon, tue, wed, fri]); // the coach sets it back to Tuesday
    expect(view.getByText('Tuesday · Pull day')).toBeTruthy();
    expect(view.getByText('Move to Thursday')).toBeTruthy();
  });

  it('a save the read already shows when its answer comes back is dropped at once: when the coach sets Tuesday back, its card returns', async () => {
    const pending = deferred();
    mockUpdate.mockReturnValueOnce(pending.promise);
    const view = await head(two);
    await fireEvent.press(view.getByText('Move to Thursday'));
    await read(view, [mon, day('tue', '2026-11-26', 'Pull day'), wed, fri]); // a read lands before the save's answer, already showing it
    await act(async () => { pending.resolve({ data: {} }); });
    expect(view.getByText('Monday · Upper body')).toBeTruthy();
    await read(view, [mon, tue, wed, fri]); // the coach sets it back to Tuesday
    expect(view.getByText('Tuesday · Pull day')).toBeTruthy();
  });

  it("a newer change in the read wins over a save: the coach put Tuesday on Saturday, so Monday's Move offers Thursday", async () => {
    mockUpdate.mockResolvedValueOnce({ data: {} });
    const view = await moveTuesday();
    await read(view, [mon, day('tue', '2026-11-28', 'Pull day'), wed, fri]);
    expect(view.getByText('Monday · Upper body')).toBeTruthy();
    expect(view.getByText('Move to Thursday')).toBeTruthy();
  });

  it("a day already done or left elsewhere (409) holds as left, not as the move she asked for: Monday's Move still offers Thursday", async () => {
    mockUpdate.mockRejectedValueOnce({ response: { status: 409, data: {} }, isAxiosError: true });
    const view = await moveTuesday();
    expect(view.queryByText(/^That did not save\./)).toBeNull();
    expect(view.getByText('Move to Thursday')).toBeTruthy();
    expect(client.invalidateQueries).toHaveBeenCalledWith(expect.objectContaining({ queryKey: ['assignments'] }));
  });
});

/**
 * FIX-MDC-2 (LO C1 = LS C1 round 2, OPERATOR RULING 7386717563): a save is kept by the day the week read shows, not
 * the day a kept save put it on. Tuesday is missed; on Wednesday she moves it to Thursday, and every read fails until
 * Friday, so on Friday the card shows the moved workout as Thursday's (as the server has it). A second save on that
 * row must hold too: Tuesday's card must not come back with Move and Leave it.
 */
describe('MISSED-DAY-CARD-M: a second save on a kept row holds until the week read shows it', () => {
  const tue = day('tue', '2026-11-24', 'Pull day');
  const FRI = '2026-11-27';
  const on = (rows: TrainWorkout[], today: string) => (
    <QueryClientProvider client={client}>
      <TrainHead on rows={rows} today={today} state="ready"><Text>Workouts</Text></TrainHead>
    </QueryClientProvider>
  );
  /** Wednesday: Tuesday moves to Thursday. Friday: the read still fails, so the card shows Thursday's workout. */
  const movedThenFriday = async () => {
    mockUpdate.mockResolvedValue({ data: {} });
    const view = await render(on([tue], WED));
    await fireEvent.press(view.getByText('Move to Thursday'));
    await waitFor(() => expect(view.queryByTestId('missed-day-card')).toBeNull());
    await view.rerender(on([tue], FRI)); // Friday; every read since failed (the same rows)
    expect(view.getByText('Thursday · Pull day')).toBeTruthy();
    return view;
  };

  it('A7: a kept Move whose day has passed, moved again before any read shows it: the old missed day does not come back', async () => {
    const view = await movedThenFriday();
    await fireEvent.press(view.getByText('Move to Saturday'));
    await waitFor(() => expect(view.queryByText('Thursday · Pull day')).toBeNull());
    expect(view.queryByText('Tuesday · Pull day')).toBeNull();
    expect(view.queryByTestId('missed-day-card')).toBeNull();
    expect(mockUpdate.mock.calls).toEqual([['tue', { scheduled_for: '2026-11-26' }], ['tue', { scheduled_for: '2026-11-28' }]]);
  });

  it('A7b: after those two Moves, and another failed read, no Leave it is offered that could skip the workout she has just moved twice', async () => {
    const view = await movedThenFriday();
    await fireEvent.press(view.getByText('Move to Saturday'));
    await waitFor(() => expect(view.queryByText('Thursday · Pull day')).toBeNull());
    await view.rerender(on([tue], FRI)); // the read fails again
    expect(view.queryByText('Leave it')).toBeNull();
    expect(view.queryByText(/^Move to /)).toBeNull();
    expect(mockUpdate).not.toHaveBeenCalledWith('tue', { skip: true });
    expect(mockUpdate).toHaveBeenCalledTimes(2);
  });

  it("J: Leave it on a kept Move whose day has passed, with every read failing: the skip holds and Tuesday's card does not come back", async () => {
    const view = await movedThenFriday();
    await fireEvent.press(view.getByText('Leave it'));
    await waitFor(() => expect(view.queryByText('Thursday · Pull day')).toBeNull());
    expect(view.queryByText('Tuesday · Pull day')).toBeNull();
    expect(view.queryByTestId('missed-day-card')).toBeNull();
    await view.rerender(on([tue], FRI)); // the read fails again
    expect(view.queryByTestId('missed-day-card')).toBeNull();
    expect(mockUpdate.mock.calls).toEqual([['tue', { scheduled_for: '2026-11-26' }], ['tue', { skip: true }]]);
  });
});

describe('MISSED-DAY-CARD-M: a failed or offline save shows one calm line, no queue', () => {
  it.each([
    ['offline (no answer)', { message: 'Network Error', isAxiosError: true }, 'That did not save. Check your connection, then try again.'],
    ['the server failed', { response: { status: 500, data: {} }, isAxiosError: true }, 'That did not save. Try again in a moment.'],
  ])('%s: the card stays with one line, nothing is queued or retried, and a new tap tries again', async (_why, error, line) => {
    mockUpdate.mockRejectedValueOnce(error);
    const view = await head(week);
    await fireEvent.press(view.getByText('Leave it'));
    expect(await view.findByText(line)).toBeTruthy();
    expect(view.getByTestId('missed-day-card')).toBeTruthy();
    expect(view.getAllByText(/^That did not save\./)).toHaveLength(1);
    expect(mockUpdate).toHaveBeenCalledTimes(1);
    expect(client.invalidateQueries).not.toHaveBeenCalled();
    mockUpdate.mockResolvedValueOnce({ data: {} });
    await fireEvent.press(view.getByText('Move to Thursday'));
    await waitFor(() => expect(view.queryByTestId('missed-day-card')).toBeNull());
    expect(mockUpdate).toHaveBeenCalledTimes(2);
  });

  it('a day already finished or left elsewhere (409) is read again with no line', async () => {
    mockUpdate.mockRejectedValueOnce({ response: { status: 409, data: {} }, isAxiosError: true });
    const view = await head(week);
    await fireEvent.press(view.getByText('Move to Thursday'));
    await waitFor(() => expect(view.queryByTestId('missed-day-card')).toBeNull());
    expect(view.queryByText(/^That did not save\./)).toBeNull();
    expect(client.invalidateQueries).toHaveBeenCalledWith(expect.objectContaining({ queryKey: ['assignments'] }));
  });
});

describe('MISSED-DAY-CARD-M: Train shows the missed workout once', () => {
  const dayView = (rows: TrainWorkout[]) => render(
    <QueryClientProvider client={client}>
      <TrainDay workout={featuredWorkout(rows, WED)} hasAny={rows.length > 0} state="ready" coachless={false} coachId="coach" userId="c1"
        onStart={jest.fn()} onRetry={jest.fn()} today={WED} />
    </QueryClientProvider>,
  );

  it('with nothing open today or later, the day under the card does not repeat the missed workout', async () => {
    const view = await dayView([mon]);
    expect(view.queryByTestId('train-day')).toBeNull();
    expect(view.queryByText('Upper body')).toBeNull();
  });

  it("with a workout today, today's workout leads under the card as before", async () => {
    const view = await dayView(week);
    expect(view.getByTestId('train-day')).toBeTruthy();
    expect(view.getByText('Full body A')).toBeTruthy();
  });

  it('a missed day from last week is still offered by the day as before (the card is this week only)', async () => {
    const view = await dayView([day('sun', '2026-11-22', 'Upper body')]);
    expect(view.getByText('Upper body')).toBeTruthy();
  });
});

describe('MISSED-DAY-CARD-M: the strip draws the Missed mark', () => {
  const letterStyle = (view: Awaited<ReturnType<typeof head>>, letter: string) => StyleSheet.flatten(view.getAllByText(letter, { includeHiddenElements: true })[0].props.style);

  it("strikes through a missed day's letter and no other", async () => {
    const view = await head(week);
    expect(letterStyle(view, 'M')).toEqual(expect.objectContaining({ textDecorationLine: 'line-through' }));
    expect(letterStyle(view, 'W').textDecorationLine).toBeUndefined();
    expect(letterStyle(view, 'F').textDecorationLine).toBeUndefined();
    expect(view.getByTestId('train-day-0').props.accessibilityLabel).toBe('23, missed');
  });

  it('a day she left reads missed and is struck through too', async () => {
    const view = await head([day('mon', '2026-11-23', 'Upper body', { skipped_at: '2026-11-24T08:00:00.000Z' }), wed]);
    expect(letterStyle(view, 'M')).toEqual(expect.objectContaining({ textDecorationLine: 'line-through' }));
  });
});
