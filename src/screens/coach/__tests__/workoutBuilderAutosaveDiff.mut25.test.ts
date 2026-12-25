/**
 * workoutBuilderAutosaveDiff unit tests (MWB-4).
 *
 * The diff is the part most likely to silently send the wrong op, so it is
 * tested as a pure function: every op kind (plan_meta / upsert / remove /
 * reorder), the new-row-without-id case, the added-then-removed no-op case, and
 * the "nothing changed -> []" baseline that keeps an untouched screen quiet.
 *
 * Every produced op is ALSO round-tripped through the strict AutosaveOpSchema
 * so a diff can never emit a shape the backend would 400 on.
 */

jest.mock('../workoutBuilderAutosaveDiff', () => jest.requireActual('../workoutBuilderAutosaveDiff.mut25'));
import {
  diffWorkingCopy,
  layChanges,
  storedCopy,
  type KeptChange,
  type WorkoutBuilderWorkingCopy,
} from '../workoutBuilderAutosaveDiff';
import { AutosaveOpSchema, type AutosaveOp } from '../../../api/workoutAutosaveApi';

const UID_A = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const UID_B = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const UID_C = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';

function row(
  over: Partial<WorkoutBuilderWorkingCopy['rows'][number]> = {},
): WorkoutBuilderWorkingCopy['rows'][number] {
  return {
    rowId: undefined,
    exerciseExternalId: 'ex-1',
    sets: 3,
    repsOrDurationSeconds: 10,
    restSeconds: 60,
    weightLbs: null,
    supersetGroupId: null,
    notes: null,
    ...over,
  };
}

function copy(
  rows: WorkoutBuilderWorkingCopy['rows'],
  meta?: Partial<WorkoutBuilderWorkingCopy['meta']>,
): WorkoutBuilderWorkingCopy {
  return { meta: { name: 'Push day', type: 'strength', ...meta }, rows };
}

/** Assert every op validates against the strict backend-mirror schema. */
function expectAllOpsValid(ops: AutosaveOp[]): void {
  for (const op of ops) {
    expect(AutosaveOpSchema.safeParse(op).success).toBe(true);
  }
}

describe('diffWorkingCopy', () => {
  it('returns [] when nothing changed', () => {
    const c = copy([row({ rowId: UID_A })]);
    expect(diffWorkingCopy(c, c)).toEqual([]);
  });

  it('emits a plan_meta op when the name changes', () => {
    const prev = copy([], { name: 'Old' });
    const next = copy([], { name: 'New name' });
    const ops = diffWorkingCopy(prev, next);
    expect(ops).toEqual([{ op: 'plan_meta', meta: { name: 'New name' } }]);
    expectAllOpsValid(ops);
  });

  it('emits a plan_meta op when the type changes', () => {
    const prev = copy([], { type: 'strength' });
    const next = copy([], { type: 'cardio' });
    const ops = diffWorkingCopy(prev, next);
    expect(ops).toEqual([{ op: 'plan_meta', meta: { type: 'cardio' } }]);
    expectAllOpsValid(ops);
  });

  // BUILDER-TOP-M: a copy names the minutes only when the server saves them by themselves.
  it.each<[string, number | null | undefined, number | null | undefined, object | null]>([
    ['typed', 55, 50, { duration_estimate_minutes: 50 }], ['emptied', 55, null, { duration_estimate_minutes: null }], ['the first ones', null, 45, { duration_estimate_minutes: 45 }],
    ['as they were', 55, 55, null], ['not known before', undefined, 50, null], ['not known now', 55, undefined, null], ['known on neither side', undefined, undefined, null],
  ])('the minutes %s', (_what, was, now, meta) => {
    const ops = diffWorkingCopy(copy([], { minutes: was }), copy([], { minutes: now }));
    expect(ops).toEqual(meta ? [{ op: 'plan_meta', meta }] : []);
    expectAllOpsValid(ops);
  });

  it('ignores a blank name (does not emit an empty plan_meta)', () => {
    const prev = copy([], { name: 'Has name' });
    const next = copy([], { name: '   ' });
    expect(diffWorkingCopy(prev, next)).toEqual([]);
  });

  it('emits an upsert WITHOUT row_id for a brand-new on-device row', () => {
    const prev = copy([]);
    const next = copy([row({ exerciseExternalId: 'squat' })]);
    const ops = diffWorkingCopy(prev, next);
    expect(ops).toEqual([
      {
        op: 'upsert_exercise',
        payload: {
          exercise_external_id: 'squat',
          order: 1,
          sets: 3,
          reps_or_duration_seconds: 10,
          weight_lbs: null,
          rest_seconds: 60,
          superset_group_id: null,
          notes: null,
        },
      },
    ]);
    expectAllOpsValid(ops);
  });

  it('emits an upsert WITH row_id when a saved row field changes', () => {
    const prev = copy([row({ rowId: UID_A, sets: 3 })]);
    const next = copy([row({ rowId: UID_A, sets: 5 })]);
    const ops = diffWorkingCopy(prev, next);
    expect(ops).toHaveLength(1);
    expect(ops[0]).toMatchObject({ op: 'upsert_exercise', row_id: UID_A });
    expect((ops[0] as { payload: { sets: number } }).payload.sets).toBe(5);
    expectAllOpsValid(ops);
  });

  it('emits a remove_exercise for a saved row dropped from next', () => {
    const prev = copy([row({ rowId: UID_A }), row({ rowId: UID_B })]);
    const next = copy([row({ rowId: UID_A })]);
    const ops = diffWorkingCopy(prev, next);
    expect(ops).toContainEqual({ op: 'remove_exercise', row_id: UID_B });
    expectAllOpsValid(ops);
  });

  it('produces NO op for a row added then removed in the same session', () => {
    // An id-less row never persisted; dropping it leaves nothing to send.
    const prev = copy([row({ rowId: UID_A })]);
    const nextWithAdded = copy([row({ rowId: UID_A }), row({ exerciseExternalId: 'new' })]);
    const nextRemoved = copy([row({ rowId: UID_A })]);
    // add → 1 upsert; remove back → no ops vs the original baseline.
    expect(diffWorkingCopy(prev, nextWithAdded)).toHaveLength(1);
    expect(diffWorkingCopy(prev, nextRemoved)).toEqual([]);
  });

  it('emits a reorder over surviving server ids when order changes', () => {
    const prev = copy([
      row({ rowId: UID_A }),
      row({ rowId: UID_B }),
      row({ rowId: UID_C }),
    ]);
    const next = copy([
      row({ rowId: UID_C }),
      row({ rowId: UID_A }),
      row({ rowId: UID_B }),
    ]);
    const ops = diffWorkingCopy(prev, next);
    const reorder = ops.find((o) => o.op === 'reorder');
    expect(reorder).toEqual({ op: 'reorder', row_ids: [UID_C, UID_A, UID_B] });
    expectAllOpsValid(ops);
  });

  it('does not emit a reorder when only one saved row exists', () => {
    const prev = copy([row({ rowId: UID_A, sets: 3 })]);
    const next = copy([row({ rowId: UID_A, sets: 4 })]);
    const ops = diffWorkingCopy(prev, next);
    expect(ops.some((o) => o.op === 'reorder')).toBe(false);
  });

  it('orders ops meta -> upsert -> remove -> reorder', () => {
    const prev = copy([row({ rowId: UID_A }), row({ rowId: UID_B })], {
      name: 'Old',
    });
    const next = copy(
      [row({ rowId: UID_B, sets: 9 }), row({ exerciseExternalId: 'fresh' })],
      { name: 'Fresh' },
    );
    const ops = diffWorkingCopy(prev, next);
    const kinds = ops.map((o) => o.op);
    // plan_meta first, remove_exercise present for the dropped UID_A.
    expect(kinds[0]).toBe('plan_meta');
    expect(kinds).toContain('upsert_exercise');
    expect(kinds).toContain('remove_exercise');
    const removeIdx = kinds.indexOf('remove_exercise');
    const firstUpsert = kinds.indexOf('upsert_exercise');
    expect(firstUpsert).toBeLessThan(removeIdx);
    expectAllOpsValid(ops);
  });

  it('stays well under the 200-op cap for a realistic edit', () => {
    const prev = copy(
      Array.from({ length: 12 }, (_, i) => row({ rowId: `id-${i}` })),
    );
    // Touch one field on one row.
    const next = copy(
      prev.rows.map((r, i) => (i === 0 ? { ...r, sets: 99 } : r)),
    );
    const ops = diffWorkingCopy(prev, next);
    expect(ops.length).toBeLessThanOrEqual(200);
    expect(ops).toHaveLength(1);
  });
});

/**
 * ROW-NOTE-M: the three-way comparison, in short hand. A row is `name=exercise sets note`; the name is the row's own on
 * this phone, and for a row the server sent it is its id there. Every save gives new ids, so the server's never match.
 */
function short(text: string, meta?: Partial<WorkoutBuilderWorkingCopy['meta']>, removed?: string[]): WorkoutBuilderWorkingCopy {
  const rows = text.split(',').map((r) => r.trim()).filter(Boolean).map((r) => {
    const [, key, exerciseExternalId, sets, note] = /^(\w+)=(\w+) (\d+) ?(.*)$/.exec(r) as RegExpExecArray;
    return row({ key, exerciseExternalId, sets: Number(sets), notes: note || null, ...(/^T/.test(key) ? { rowId: key } : {}) });
  });
  return { ...copy(rows, meta), ...(removed ? { removed } : {}) };
}
const seen = (c: WorkoutBuilderWorkingCopy) => c.rows.map((r) => `${r.exerciseExternalId} ${r.sets} ${r.notes ?? ''}`.trim()).join(', ');
const steps = (ops: AutosaveOp[]) => ops.map((op) => {
  if (op.op === 'plan_meta') return `meta ${JSON.stringify(op.meta)}`;
  if (op.op === 'reorder') return `order ${op.row_ids.join(' ')}`;
  if (op.op === 'remove_exercise') return `remove ${op.row_id}`;
  return `${op.row_id ?? 'add'} ${op.payload.exercise_external_id} ${op.payload.sets} ${op.payload.notes ?? ''}`.trim();
});

describe('layChanges (ROW-NOTE-M): what the coach changed, on top of the newest plan', () => {
  const START = 'a=bench 3, b=plank 3';
  it.each<[string, { base?: string; mine: string; removed?: string[]; sent?: string[]; theirs: string; shows: string; sends?: string[] }]>([
    ['nothing changed', { mine: START, theirs: 'T1=bench 3, T2=plank 3', shows: 'bench 3, plank 3' }],
    ['the coach changed a field', { mine: 'a=bench 3 Slow, b=plank 3', theirs: 'T1=bench 3, T2=plank 3', shows: 'bench 3 Slow, plank 3', sends: ['T1 bench 3 Slow'] }],
    ['the server changed a field', { mine: START, theirs: 'T1=bench 5 Hold, T2=plank 3', shows: 'bench 5 Hold, plank 3' }],
    ['both changed the same field: the coach\'s value', { mine: 'a=bench 3 Slow, b=plank 3', theirs: 'T1=bench 3 Hold, T2=plank 3', shows: 'bench 3 Slow, plank 3', sends: ['T1 bench 3 Slow'] }],
    ['both changed the same field the same way', { mine: 'a=bench 3 Slow, b=plank 3', theirs: 'T1=bench 3 Slow, T2=plank 3', shows: 'bench 3 Slow, plank 3' }],
    ['both changed one row, each another field', { mine: 'a=bench 3 Slow, b=plank 3', theirs: 'T1=bench 5, T2=plank 3', shows: 'bench 5 Slow, plank 3', sends: ['T1 bench 5 Slow'] }],
    ['each changed another row', { mine: 'a=bench 3 Slow, b=plank 3', theirs: 'T1=bench 3, T2=plank 5', shows: 'bench 3 Slow, plank 5', sends: ['T1 bench 3 Slow'] }],
    ['a row gone there stays gone, changed here or not', { mine: 'a=bench 3 Slow, b=plank 3', theirs: 'T2=plank 3', shows: 'plank 3' }],
    ['a row removed here', { mine: 'b=plank 3', removed: ['a'], theirs: 'T1=bench 3, T2=plank 3', shows: 'plank 3', sends: ['T2 plank 3', 'remove T1'] }],
    ['a row removed here and changed there', { mine: 'a=bench 3', removed: ['b'], theirs: 'T1=bench 3, T2=plank 5', shows: 'bench 3', sends: ['remove T2'] }],
    ['a row removed on both sides', { mine: 'a=bench 3', removed: ['b'], theirs: 'T1=bench 3', shows: 'bench 3' }],
    ['a row the coach never removed, and the page does not have', { mine: 'a=bench 3', theirs: 'T1=bench 3, T2=plank 3', shows: 'bench 3, plank 3' }],
    ['a row added here', { mine: `${START}, c=squat 4 Deep`, theirs: 'T1=bench 3, T2=plank 3', shows: 'bench 3, plank 3, squat 4 Deep', sends: ['add squat 4 Deep'] }],
    ['a row added there', { mine: START, theirs: 'T1=bench 3, T3=row 3, T2=plank 3', shows: 'bench 3, row 3, plank 3' }],
    ['a row added on both sides', { mine: `${START}, c=squat 4`, theirs: 'T1=bench 3, T2=plank 3, T3=row 3', shows: 'bench 3, plank 3, row 3, squat 4', sends: ['add squat 4'] }],
    ['the same exercise added on both sides: both stay', { mine: `${START}, c=squat 4`, theirs: 'T1=bench 3, T2=plank 3, T3=squat 4', shows: 'bench 3, plank 3, squat 4, squat 4', sends: ['add squat 4'] }],
    ['the same exercise twice, the second changed', { base: 'a=bench 3, b=bench 3', mine: 'a=bench 3, b=bench 3 Slow', theirs: 'T1=bench 3, T2=bench 3', shows: 'bench 3, bench 3 Slow', sends: ['T2 bench 3 Slow'] }],
    ['the same exercise twice, the first removed here', { base: 'a=bench 3 One, b=bench 3 Two', mine: 'b=bench 3 Two', removed: ['a'], theirs: 'T1=bench 3 One, T2=bench 3 Two', shows: 'bench 3 Two', sends: ['T2 bench 3 Two', 'remove T1'] }],
    ['the same exercise twice, swapped there', { base: 'a=bench 3 One, b=bench 3 Two', mine: 'a=bench 5 One, b=bench 3 Two', theirs: 'T1=bench 3 Two, T2=bench 3 One', shows: 'bench 3 Two, bench 5 One', sends: ['T2 bench 5 One'] }],
    ['the order changed here', { mine: 'b=plank 3, a=bench 3', theirs: 'T1=bench 3, T2=plank 3', shows: 'plank 3, bench 3', sends: ['T2 plank 3', 'T1 bench 3', 'order T2 T1'] }],
    ['the order changed there', { mine: START, theirs: 'T2=plank 3, T1=bench 3', shows: 'plank 3, bench 3' }],
    ['the order changed there, a field here', { mine: 'a=bench 3 Slow, b=plank 3', theirs: 'T2=plank 3, T1=bench 3', shows: 'plank 3, bench 3 Slow', sends: ['T1 bench 3 Slow'] }],
    ['the order changed here, and a row added there', { mine: 'b=plank 3, a=bench 3', theirs: 'T1=bench 3, T2=plank 3, T3=row 3', shows: 'plank 3, bench 3, row 3', sends: ['T2 plank 3', 'T1 bench 3', 'order T2 T1 T3'] }],
    ['the order changed here, and a row gone there: it stays gone', { base: `${START}, c=row 3`, mine: 'c=row 3, a=bench 3, b=plank 3', theirs: 'T1=bench 3, T3=row 3', shows: 'row 3, bench 3', sends: ['T3 row 3', 'T1 bench 3', 'order T3 T1'] }],
    ['nothing loaded: every row of the server stays', { base: '', mine: '', theirs: 'T1=bench 3, T2=plank 3', shows: 'bench 3, plank 3' }],
    ['nothing loaded, and a row added on the empty page', { base: '', mine: 'c=squat 4', theirs: 'T1=bench 3, T2=plank 3', shows: 'bench 3, plank 3, squat 4', sends: ['add squat 4'] }],
    ['an emptied plan', { mine: '', removed: ['a', 'b'], theirs: 'T1=bench 3, T2=plank 3', shows: '', sends: ['remove T1', 'remove T2'] }],
    ['a save that may have landed, and did: its new row is not added again', { mine: `${START}, c=squat 4 Deep`, sent: [`${START}, c=squat 4`], theirs: 'T1=bench 3, T2=plank 3, T3=squat 4', shows: 'bench 3, plank 3, squat 4 Deep', sends: ['T3 squat 4 Deep'] }],
    ['a save that did land, and the coach took the words back', { mine: START, sent: ['a=bench 3 Slow, b=plank 3'], theirs: 'T1=bench 3 Slow, T2=plank 3', shows: 'bench 3, plank 3', sends: ['T1 bench 3'] }],
    ['a save that did land, and the coach moved the rows back', { mine: START, sent: ['b=plank 3, a=bench 3'], theirs: 'T2=plank 3, T1=bench 3', shows: 'bench 3, plank 3', sends: ['T1 bench 3', 'T2 plank 3', 'order T1 T2'] }],
    ['the same exercise three times, the first of two saves did land: the words taken back go from their own row', {
      base: 'a=bench 3 One, b=bench 3, c=bench 3', sent: ['a=bench 3 One, b=bench 3 Two, c=bench 3', 'a=bench 3, b=bench 3 Two, c=bench 3'], mine: 'a=bench 3, b=bench 3 Two, c=bench 3',
      theirs: 'T1=bench 3 One, T2=bench 3 Two, T3=bench 3', shows: 'bench 3, bench 3 Two, bench 3', sends: ['T1 bench 3'] }],
    ['the same exercise twice, the words taken from the first row to the second, the first of two saves did land', {
      base: 'a=bench 3, b=bench 3', sent: ['a=bench 3 One, b=bench 3', 'a=bench 3, b=bench 3 One'], mine: 'a=bench 3, b=bench 3 One',
      theirs: 'T1=bench 3 One, T2=bench 3', shows: 'bench 3, bench 3 One', sends: ['T1 bench 3', 'T2 bench 3 One'] }],
  ])('%s', (_name, { base = START, mine, removed, sent = [], theirs, shows, sends = [] }) => {
    const laid = layChanges(short(theirs), [{ base: short(base), mine: short(mine, {}, removed), sent: sent.map((s) => short(s)) }]);
    expect(seen(laid.mine)).toBe(shows);
    const ops = diffWorkingCopy(laid.base, laid.mine);
    expect(steps(ops)).toEqual(sends);
  });

  it('the name and the type: what the coach changed, and else the server\'s', () => {
    const base = short('', { name: 'Push day', type: 'strength' });
    const lay = (mine: Partial<WorkoutBuilderWorkingCopy['meta']>) => {
      const laid = layChanges(short('', { name: 'Legs', type: 'cardio' }), [{ base, mine: { ...base, meta: { ...base.meta, ...mine } } }]);
      return [laid.mine.meta, steps(diffWorkingCopy(laid.base, laid.mine))];
    };
    expect(lay({})).toEqual([{ name: 'Legs', type: 'cardio' }, []]);
    expect(lay({ name: 'Pull day' })).toEqual([{ name: 'Pull day', type: 'cardio' }, ['meta {"name":"Pull day"}']]);
    expect(lay({ type: 'mobility' })).toEqual([{ name: 'Legs', type: 'mobility' }, ['meta {"type":"mobility"}']]);
  });

  // BUILDER-TOP-M
  it.each<[string, number | null | undefined, number | null | undefined, number | null | undefined, number | null | undefined, string[]]>([
    ['changed here', 55, 50, 55, 50, ['meta {"duration_estimate_minutes":50}']], ['changed there', 55, 55, 40, 40, []], ['changed on both sides: the coach\'s', 55, 50, 40, 50, ['meta {"duration_estimate_minutes":50}']],
    ['emptied here', 55, null, 55, null, ['meta {"duration_estimate_minutes":null}']], ['a server that does not save them by themselves', undefined, undefined, undefined, undefined, []],
    ['steps kept by an older version of the app', undefined, undefined, 40, 40, []],
  ])('the minutes: %s', (_what, was, mine, theirs, shows, sends) => {
    const laid = layChanges(short('', { minutes: theirs }), [{ base: short('', { minutes: was }), mine: short('', { minutes: mine }) }]);
    expect([laid.mine.meta.minutes, steps(diffWorkingCopy(laid.base, laid.mine))]).toEqual([shows, sends]);
  });

  it('the unit: seconds chosen here or there, and a row the server names no unit for', () => {
    const plan = (unit?: 'reps' | 'seconds', notes: string | null = null, key = 'a') => copy([row({ key, unit, notes })]);
    const unit = (theirs: WorkoutBuilderWorkingCopy, base: WorkoutBuilderWorkingCopy, mine: WorkoutBuilderWorkingCopy) => layChanges(theirs, [{ base, mine }]).mine.rows[0].unit;
    expect(unit(plan('seconds', null, 'T1'), plan('reps'), plan('reps', 'Slow'))).toBe('seconds');
    expect(unit(plan('reps', null, 'T1'), plan('reps'), plan('seconds'))).toBe('seconds');
    expect(unit(plan(undefined, null, 'T1'), plan(), plan('reps', 'Slow'))).toBe('reps');
  });

  it('two visits, one after the other: both are on the newest plan, the later one last', () => {
    const laid = layChanges(short('T1=bench 5, T2=plank 3'), [
      { base: short('a=bench 3, b=plank 3'), mine: short('a=bench 3 One, c=squat 4', {}, ['b']) },
      { base: short('x=bench 3, y=plank 3'), mine: short('x=bench 3 Two, y=plank 3 Hold') },
    ]);
    expect(seen(laid.mine)).toBe('bench 5 Two, squat 4');
    expect(steps(diffWorkingCopy(laid.base, laid.mine))).toEqual(['T1 bench 5 Two', 'add squat 4', 'remove T2']);
  });

  it('the steps an older version kept: its words and its new row, never its removals or its order', () => {
    const payload = (exercise: string, sets: number) => ({ exercise_external_id: exercise, order: 1, sets, reps_or_duration_seconds: 10, weight_lbs: null, rest_seconds: 60, superset_group_id: null, notes: null });
    const kept: KeptChange = { steps: [
      { op: 'plan_meta', meta: { name: 'Legs' } },
      { op: 'upsert_exercise', row_id: 'T1', payload: payload('bench', 5) },
      { op: 'upsert_exercise', row_id: 'gone', payload: payload('row', 5) },
      { op: 'upsert_exercise', payload: payload('squat', 4) },
      { op: 'upsert_exercise', payload: payload('plank', 3) },
      { op: 'remove_exercise', row_id: 'T2' },
      { op: 'reorder', row_ids: ['T2', 'T1'] },
    ] };
    const laid = layChanges(short('T1=bench 3, T2=plank 3'), [kept]);
    expect(seen(laid.mine)).toBe('bench 5, plank 3, squat 4');
    expect(steps(diffWorkingCopy(laid.base, laid.mine))).toEqual(['meta {"name":"Legs"}', 'T1 bench 5', 'add squat 4']);
  });

  it.each([
    ['the only one', 'T1=bench 3', '', ['c']],
    ['one of two', 'T1=bench 3, T2=bench 3', 'T2=bench 3, ', ['T2', 'c']],
  ])('an exercise taken out and added again, %s, then a page that opened on the plan from before', (_, before, left, keys) => {
    const first = { base: short(before), mine: short(`${left}c=bench 3 New`, {}, ['T1']) };
    const page = { base: short(before), mine: short(before) };
    const laid = layChanges(short(before), [first, page]);
    expect(laid.mine.rows.map((r) => r.key)).toEqual(keys);
    expect(laid.mine.rows.at(-1)?.notes).toBe('New');
    expect(steps(diffWorkingCopy(laid.base, laid.mine))).toEqual(expect.arrayContaining(['add bench 3 New', 'remove T1']));
  });

  it('the steps an older version kept, with reps or sets of 0: 1, so one 0 does not stop every later save', () => {
    const payload = { exercise_external_id: 'bench', order: 1, sets: 0, reps_or_duration_seconds: 0, weight_lbs: null, rest_seconds: 0, superset_group_id: null, notes: 'Slow' };
    const [row] = layChanges(short('T1=bench 3'), [{ steps: [{ op: 'upsert_exercise', row_id: 'T1', payload }] }]).mine.rows;
    expect([row.sets, row.repsOrDurationSeconds, row.restSeconds, row.notes]).toEqual([1, 1, 0, 'Slow']);
  });
});

describe('a row that is missing (ROW-NOTE-M)', () => {
  const removes = (mine: string, removed?: string[]) =>
    steps(diffWorkingCopy(short('T1=bench 3, T2=plank 3'), short(mine, {}, removed))).filter((s) => s.startsWith('remove'));

  it('is never removed on the server unless the coach took it out', () => {
    expect(removes('')).toEqual([]);
    expect(removes('', [])).toEqual([]);
    expect(removes('T2=plank 3', ['T1'])).toEqual(['remove T1']);
  });
});

describe('a save while a row has no id yet (ROW-NOTE-M)', () => {
  it('has no reorder, and the copy the server then holds has the new row last, so its place is still to be sent', () => {
    const before = short('T1=bench 3, T2=plank 3');
    const typed = short('T2=plank 3, c=squat 4, T1=bench 3');
    expect(steps(diffWorkingCopy(before, typed)).some((s) => s.startsWith('order'))).toBe(false);
    const stored = storedCopy(before, typed);
    expect(seen(stored)).toBe('bench 3, plank 3, squat 4');
    const laid = layChanges(short('T4=bench 3, T5=plank 3, T6=squat 4'), [{ base: stored, mine: typed }]);
    expect(steps(diffWorkingCopy(laid.base, laid.mine)).at(-1)).toBe('order T5 T6 T4');
  });

  it('with every id known, the copy the server holds is the one that was sent', () => {
    const typed = short('T2=plank 3 Slow, T1=bench 3');
    expect(storedCopy(short('T1=bench 3, T2=plank 3'), typed)).toEqual(typed);
  });
});
