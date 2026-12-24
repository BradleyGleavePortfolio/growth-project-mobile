/** PLAN-DAY-DRAFT-M: the words for an exercise the coach changed on one client's day, on both sides, shown and spoken. */
import {
  changeWords, clientLine, clientStartedLine, clientTakenOutLine, coachLine, coachTakenOutLine, restSpoken, restWords, setsWords, weightWords, type Was,
} from '../changeLine';

const NAMES: Record<string, string> = {
  squat: 'Back squat', 'seed:legs-001': 'Back squat', lunge: 'Walking lunge', calf: 'Calf raise', dead: 'Romanian deadlift',
};
const nameOf = (id: string) => NAMES[id];
const row = { sets: 3, reps_or_duration_seconds: 8, unit: 'reps', rest_seconds: 120 as number | null, weight_lbs: null as number | null };
type Row = Partial<typeof row>;
const coach = (was: Was, now: Row = {}, first: string | null = 'Jordan') => coachLine({ ...row, ...now }, { was }, first, nameOf);
const client = (was: Was, now: Row = {}, first: string | null = 'Sam') => clientLine({ ...row, ...now }, { was }, first, nameOf);

describe('one changed exercise', () => {
  // was | the row now, where it matters | shown to the coach | shown to the client | read aloud; the client hears whose change it is
  const cases: Array<[string, Was, Row, string, string, string]> = [
    ['the count', { reps_or_duration_seconds: 10 }, {}, 'was 3 × 10', 'was 3 × 10', 'was 3 sets of 10'],
    ['sets alone', { sets: 4 }, {}, 'was 4 × 8', '3 sets, was 4', 'was 4 sets of 8'],
    ['one set now', { sets: 4 }, { sets: 1 }, 'was 4 × 8', '1 set, was 4', 'was 4 sets of 8'],
    ['one set before', { sets: 1 }, {}, 'was 1 × 8', '3 sets, was 1', 'was 1 set of 8'],
    ['sets and count', { sets: 4, reps_or_duration_seconds: 6 }, {}, 'was 4 × 6', 'was 4 × 6', 'was 4 sets of 6'],
    ['a timed count', { reps_or_duration_seconds: 60 }, { unit: 'seconds' }, 'was 3 × 60 sec', 'was 3 × 60 sec', 'was 3 sets of 60 seconds'],
    ['reps before', { reps_or_duration_seconds: 10, unit: 'reps' }, { unit: 'seconds' }, 'was 3 × 10 reps', 'was 3 × 10 reps', 'was 3 sets of 10 reps'],
    ['one rep before', { reps_or_duration_seconds: 1, unit: 'reps' }, { unit: 'seconds' }, 'was 3 × 1 rep', 'was 3 × 1 rep', 'was 3 sets of 1 rep'],
    ['sets and the unit', { sets: 4, unit: 'reps' }, { unit: 'seconds' }, 'was 4 × 8 reps', 'was 4 × 8 reps', 'was 4 sets of 8 reps'],
    ['the unit alone', { unit: 'seconds' }, { reps_or_duration_seconds: 60 }, 'was 3 × 60 sec', 'was 3 × 60 sec', 'was 3 sets of 60 seconds'],
    ['another exercise', { exercise_external_id: 'squat' }, {}, 'was Back squat', 'was Back squat', 'was Back squat'],
    ['the rest', { rest_seconds: 90 }, {}, 'was rest 1:30', 'was rest 1:30', 'was rest 1 minute 30 seconds'],
    ['no rest before', { rest_seconds: 0 }, {}, 'was no rest', 'was no rest', 'was no rest'],
    ['a rest that was not given', { rest_seconds: null }, {}, 'was rest 1:00', 'was rest 1:00', 'was rest 1 minute'],
    ['the weight', { weight_lbs: 185 }, { weight_lbs: 205 }, 'was 185 lb', 'was 185 lb', 'was 185 pounds'],
    ['a weight with a point, now none', { weight_lbs: 187.5 }, {}, 'was 187.5 lb', 'was 187.5 lb', 'was 187.5 pounds'],
    ['no weight before', { weight_lbs: null }, { weight_lbs: 45 }, 'was no weight', 'was no weight', 'was no weight'],
    ['body weight before', { weight_lbs: 0 }, { weight_lbs: 45 }, 'was no weight', 'was no weight', 'was no weight'],
  ];
  it.each(cases)('%s', (_, was, now, forCoach, forClient, spoken) => {
    expect(coach(was, now)).toEqual({ shown: `Changed for Jordan · ${forCoach}`, spoken: `Changed, ${spoken}` });
    expect(client(was, now)).toEqual({ shown: `Changed by Sam · ${forClient}`, spoken: `Changed by Sam, ${spoken}` });
    expect(changeWords({ ...row, ...now }, was, nameOf)).toEqual({ shown: forCoach, spoken });
  });
  const onlyWho: Array<[string, Was, Row]> = [
    ['only the note', { notes: 'Slow down' }, {}],
    ['a name that is not known yet, whatever else changed', { exercise_external_id: 'new', sets: 5, weight_lbs: 185 }, {}],
    ['from no weight to body weight', { weight_lbs: null }, { weight_lbs: 0 }],
    ['from body weight to no weight', { weight_lbs: 0 }, {}],
    ['a rest that is trained as before', { rest_seconds: null }, { rest_seconds: 60 }],
  ];
  it.each(onlyWho)('says only who for %s', (_, was, now) => {
    expect(coach(was, now)).toEqual({ shown: 'Changed for Jordan', spoken: 'Changed for Jordan' });
    expect(client(was, now)).toEqual({ shown: 'Changed by Sam', spoken: 'Changed by Sam' });
    expect(changeWords({ ...row, ...now }, was, nameOf)).toEqual({ shown: '', spoken: '' });
  });
  it('says one thing, the first that holds: exercise, sets and count, weight, rest', () => {
    const all: Was = { notes: null, rest_seconds: 90, weight_lbs: 185, sets: 4, exercise_external_id: 'squat' };
    const said = (['exercise_external_id', 'sets', 'weight_lbs', 'rest_seconds', 'notes'] as const).map((f) => {
      const words = changeWords(row, all, nameOf).shown;
      delete all[f];
      return words;
    });
    expect(said).toEqual(['was Back squat', 'was 4 × 8', 'was 185 lb', 'was rest 1:30', '']);
    expect(client({ sets: 4, rest_seconds: 90 })?.shown).toBe('Changed by Sam · 3 sets, was 4');
    expect(coach({ weight_lbs: null, rest_seconds: 90 }, { weight_lbs: 0 })?.shown).toBe('Changed for Jordan · was rest 1:30');
  });
  it('the same exercise under an older id is not another exercise', () => {
    // Swapped away in one save and back in another: "Changed for Jordan", never "was Back squat" on a Back squat.
    const [now, older] = [{ ...row, exercise_external_id: 'seed:legs-001' }, { exercise_external_id: 'squat' }];
    const names = (id: string) => (id === 'seed:legs-001' ? 'Back squat' : NAMES[id]);
    expect([changeWords(now, older, names).shown, changeWords(now, { ...older, sets: 4 }, names).shown]).toEqual(['', 'was 4 × 8']);
    expect([changeWords(now, { exercise_external_id: 'lunge' }, names).shown, changeWords(now, older, () => null).shown]).toEqual(['was Walking lunge', '']);
    expect(changeWords(now, { ...older, sets: 4 }, () => null).shown).toBe('');
  });
  it('never says pounds or lb when the weight stayed', () => {
    for (const was of [{ sets: 4 }, { exercise_external_id: 'squat' }, { rest_seconds: 0 }, { notes: 'x' }, { unit: 'seconds' as const }]) {
      for (const line of [coach(was, { weight_lbs: 185 }), client(was, { weight_lbs: 185 })]) {
        expect(`${line?.shown} ${line?.spoken}`).not.toMatch(/\blb\b|pound|weight/);
      }
    }
  });
  it('has no line without a change, and ignores a field it does not know', () => {
    const tempo = { tempo: '3-1-1' } as unknown as Was;
    for (const was of [null, undefined, {}, tempo]) {
      expect(coachLine(row, { was }, 'Jordan', nameOf)).toBeNull();
      expect(clientLine(row, { was, added: false }, 'Sam', nameOf)).toBeNull();
    }
    expect(coach({ ...tempo, sets: 4 })?.shown).toBe('Changed for Jordan · was 4 × 8');
  });
  it('names an added exercise, and says "your client" and "your coach" without a name', () => {
    expect(coachLine(row, { added: true, was: null }, 'Jordan', nameOf)).toEqual({ shown: 'Added for Jordan', spoken: 'Added for Jordan' });
    expect(clientLine(row, { added: true }, 'Sam', nameOf)).toEqual({ shown: 'Added by Sam', spoken: 'Added by Sam' });
    for (const none of [null, undefined, '']) {
      expect(coachLine(row, { was: { sets: 4 } }, none, nameOf)?.shown).toBe('Changed for your client · was 4 × 8');
      expect(coachLine(row, { added: true }, none, nameOf)?.spoken).toBe('Added for your client');
      expect(clientLine(row, { was: { sets: 4 } }, none, nameOf)?.shown).toBe('Changed by your coach · 3 sets, was 4');
      expect(clientLine(row, { added: true }, none, nameOf)?.spoken).toBe('Added by your coach');
      expect(clientTakenOutLine(['lunge'], none, nameOf, [])).toBe('Your coach took out Walking lunge.');
    }
  });
});

it.each([
  ['one', ['lunge'], 'Taken out: Walking lunge', 'Sam took out Walking lunge.'],
  ['two', ['lunge', 'calf'], 'Taken out: Walking lunge, Calf raise', 'Sam took out Walking lunge and Calf raise.'],
  ['three', ['lunge', 'calf', 'dead'], 'Taken out: Walking lunge, Calf raise, Romanian deadlift', 'Sam took out Walking lunge, Calf raise and Romanian deadlift.'],
  ['the same one twice, and one whose name is not known', ['new', 'calf', 'calf'], 'Taken out: Calf raise', 'Sam took out Calf raise.'],
  ['none that can be named', ['new'], null, null],
  ['none', [], null, null],
])('taken out: %s', (_, gone, forCoach, forClient) => {
  expect([coachTakenOutLine(gone, nameOf, []), clientTakenOutLine(gone, 'Sam', nameOf, [])]).toEqual([forCoach, forClient]);
});
it.each([
  ['one of three', ['lunge', 'calf', 'dead'], ['squat', 'calf'], 'Taken out: Walking lunge, Romanian deadlift', 'Sam took out Walking lunge and Romanian deadlift.'],
  ['the only one, under its newer id', ['squat'], ['seed:legs-001'], null, null],
  ['all of them', ['lunge', 'calf'], ['calf', 'dead', 'lunge'], null, null],
  ['others, one whose name is not known', ['lunge'], ['squat', 'new'], 'Taken out: Walking lunge', 'Sam took out Walking lunge.'],
])('taken out, and still on the day: %s', (_, gone, standing, forCoach, forClient) => {
  expect([coachTakenOutLine(gone, nameOf, standing), clientTakenOutLine(gone, 'Sam', nameOf, standing)]).toEqual([forCoach, forClient]);
});

it('a count and a weight as they stand now: shown and read aloud', () => {
  const now = [{}, { unit: 'seconds' }, { sets: 1, unit: null }, { sets: 1, reps_or_duration_seconds: 1, unit: 'seconds' }];
  expect(now.map((r) => setsWords({ ...row, ...r }))).toEqual([
    { shown: '3 × 8', spoken: '3 sets of 8' }, { shown: '3 × 8 sec', spoken: '3 sets of 8 seconds' },
    { shown: '1 × 8', spoken: '1 set of 8' }, { shown: '1 × 1 sec', spoken: '1 set of 1 second' },
  ]);
  expect([185, 187.5, 1].map(weightWords)).toEqual([
    { shown: '185 lb', spoken: '185 pounds' }, { shown: '187.5 lb', spoken: '187.5 pounds' }, { shown: '1 lb', spoken: '1 pound' },
  ]);
  // 0 is body weight: for a reader neither 0 nor none is a weight.
  expect([0, null, undefined].map(weightWords)).toEqual(Array(3).fill({ shown: 'no weight', spoken: 'no weight' }));
});

it('a rest: shown and read aloud', () => {
  const rests = [120, 90, 45, 61, 0, null, undefined];
  expect(rests.map(restWords)).toEqual(['rest 2:00', 'rest 1:30', 'rest 0:45', 'rest 1:01', 'no rest', 'rest 1:00', 'rest 1:00']);
  expect(rests.map(restSpoken)).toEqual([
    'rest 2 minutes', 'rest 1 minute 30 seconds', 'rest 45 seconds', 'rest 1 minute 1 second', 'no rest', 'rest 1 minute', 'rest 1 minute',
  ]);
});

it('a workout the coach changed after the client started it', () => {
  const rest = 'changed this workout after you started. You finish it as it began.';
  expect(['Sam', null, undefined, ''].map((first) => clientStartedLine(first))).toEqual([`Sam ${rest}`, ...Array(3).fill(`Your coach ${rest}`)]);
});
