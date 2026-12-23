/**
 * Profile completion gating — covers what counts as "complete" for the
 * cold-outbound flow. The Home nudge, the Profile section header, and the
 * EditProfile screen all read this gate, so a regression here changes
 * behavior across three surfaces at once.
 */
import {
  getProfileCompletion,
  summarizeMissing,
  buildProfileUpdatePayload,
  resolveProfileFields,
  FIELD_LABEL,
  profileNudgeLine,
  TARGET_INPUT_FIELDS,
} from '../profileCompletion.mutE';
import type { CurrentUser } from '../../hooks/useCurrentUser';
import {
  ALL_THREE,
  EATS_EVERYTHING,
  HOME_SETUP,
  NEVER_ASKED,
  NO_EQUIPMENT,
  SIGNED_UP,
  SPORT_GOAL,
} from '../__fixtures__/savedProfileRows';

const fullProfile: NonNullable<CurrentUser['profile']> = {
  sex: 'female',
  dob: '1992-04-15',
  target_weight: 165,
  diet_type: 'omnivore',
  workout_days_per_week: 4,
  gym_membership: 'home_gym',
  // Wave 5: TDEE-critical fields + dietary safety required for "complete"
  current_weight: 172,
  height_cm: 168,
  activity_level: 'moderate',
  primary_goal: 'maintain',
  diet_restrictions: [],
};

function userWith(profile: Partial<NonNullable<CurrentUser['profile']>>): CurrentUser {
  return {
    id: 'u_1',
    email: 'a@b.co',
    profile,
  };
}

describe('getProfileCompletion', () => {
  it('reports complete when all six core fields are set', () => {
    const r = getProfileCompletion(userWith(fullProfile));
    expect(r.isComplete).toBe(true);
    expect(r.missing).toHaveLength(0);
    expect(r.percentComplete).toBe(100);
  });

  it('flags every missing field on a fresh profile', () => {
    const r = getProfileCompletion(userWith({}));
    expect(r.isComplete).toBe(false);
    expect(r.missing).toEqual([
      'sex',
      'dob',
      'target_weight',
      'diet_type',
      'workout_days_per_week',
      'gym_membership',
      // Wave 5 additions — TDEE inputs + dietary safety
      'current_weight',
      'height_cm',
      'activity_level',
      'primary_goal',
      'diet_restrictions',
    ]);
    expect(r.percentComplete).toBe(0);
  });

  it('treats empty strings, zero, and null as missing', () => {
    const r = getProfileCompletion(
      userWith({
        sex: '',
        dob: '   ',
        target_weight: 0,
        diet_type: undefined,
        workout_days_per_week: 0,
      }),
    );
    expect(r.missing).toContain('sex');
    expect(r.missing).toContain('dob');
    expect(r.missing).toContain('target_weight');
    expect(r.missing).toContain('diet_type');
    expect(r.missing).toContain('workout_days_per_week');
  });

  it('reports partial completion when some fields are set', () => {
    const r = getProfileCompletion(
      userWith({ sex: 'male', dob: '1990-01-01', target_weight: 170 }),
    );
    expect(r.filled).toEqual(['sex', 'dob', 'target_weight']);
    expect(r.missing).toEqual([
      'diet_type',
      'workout_days_per_week',
      'gym_membership',
      'current_weight',
      'height_cm',
      'activity_level',
      'primary_goal',
      'diet_restrictions',
    ]);
    // 3 of 11 required fields → ~27% (rounded from 27.27)
    expect(r.percentComplete).toBe(27);
  });

  it('treats an empty diet_restrictions array as "answered: none"', () => {
    // Safety gate: undefined = unanswered, [] = explicit "no restrictions".
    const r = getProfileCompletion(userWith({ diet_restrictions: [] }));
    expect(r.filled).toContain('diet_restrictions');
    expect(r.missing).not.toContain('diet_restrictions');
  });

  it('treats a non-array diet_restrictions value as missing', () => {
    // Defensive: legacy backend rows occasionally store the field as a
    // string. Until normalized, we treat it as unanswered so the user is
    // re-prompted rather than silently shown recipes that may include
    // their allergens.
    const r = getProfileCompletion(
      userWith({ diet_restrictions: 'peanut_allergy' as unknown as string[] }),
    );
    expect(r.missing).toContain('diet_restrictions');
  });

  it('treats a null user as fully missing', () => {
    const r = getProfileCompletion(null);
    expect(r.isComplete).toBe(false);
    expect(r.percentComplete).toBe(0);
  });
});

describe('summarizeMissing', () => {
  it('returns empty string for a complete profile', () => {
    expect(summarizeMissing([])).toBe('');
  });

  it('uses "and" for two missing fields, in sentence case', () => {
    expect(summarizeMissing(['sex', 'dob'])).toBe('sex and date of birth');
  });

  it('lists the first two and counts the rest', () => {
    expect(
      summarizeMissing(['sex', 'dob', 'target_weight', 'diet_type']),
    ).toBe('sex, date of birth, and 2 more');
  });

  it('B29: never capitalises a label mid-sentence', () => {
    expect(summarizeMissing(['diet_restrictions'])).toBe('allergies and restrictions');
  });

  it('exposes a label for every required field', () => {
    const fields = [
      'sex',
      'dob',
      'target_weight',
      'diet_type',
      'workout_days_per_week',
      'gym_membership',
    ] as const;
    for (const f of fields) {
      expect(FIELD_LABEL[f]).toBeTruthy();
    }
  });
});

describe('profileNudgeLine (B29, SHOTS-134B e)', () => {
  const none = { hasCoachPlan: false, hasTargets: false };
  const shown = { hasCoachPlan: false, hasTargets: true };
  const plan = { hasCoachPlan: true, hasTargets: true };
  const ALLERGIES = 'Add allergies and restrictions so food suggestions take them into account.';

  it.each([
    ['targets shown', shown],
    ['no targets yet', none],
    ['a coach plan', plan],
  ] as const)('allergies alone, %s: says what they change and never claims daily targets', (_s, state) => {
    const line = profileNudgeLine(['diet_restrictions'], state);
    expect(line).toBe(ALLERGIES);
    expect(line).not.toMatch(/target/i);
  });

  it('claims daily targets only for the six target inputs, and names only those', () => {
    expect(profileNudgeLine(['height_cm'], none)).toBe('Add height to set daily targets.');
    expect(profileNudgeLine(['target_weight', 'activity_level', 'diet_restrictions'], none))
      .toBe('Add activity level to set daily targets.');
    expect(profileNudgeLine(['sex', 'dob', 'target_weight', 'current_weight', 'diet_restrictions'], none))
      .toBe('Add sex, date of birth, and 1 more to set daily targets.');
    expect([...TARGET_INPUT_FIELDS].sort()).toEqual(
      ['activity_level', 'current_weight', 'dob', 'height_cm', 'primary_goal', 'sex'],
    );
  });

  it('drops the targets claim when no missing field feeds targets, or targets are already shown', () => {
    expect(profileNudgeLine(['diet_type', 'gym_membership'], none)).toBe('Add diet preference and equipment access to your profile.');
    expect(profileNudgeLine(['height_cm'], shown)).toBe('Add height to your profile.');
    expect(profileNudgeLine(['target_weight', 'diet_restrictions'], none)).toBe(ALLERGIES);
  });

  it('keeps the coach-plan line when something besides allergies is missing', () => {
    expect(profileNudgeLine(['height_cm', 'diet_type'], plan)).toBe('Add height and diet preference so your plan reflects you.');
    expect(profileNudgeLine(['sex'], { hasCoachPlan: true, hasTargets: false })).toBe('Add sex so your plan reflects you.');
  });

  it('every line is sentence case: a capital only on the first word', () => {
    const fields = Object.keys(FIELD_LABEL) as (keyof typeof FIELD_LABEL)[];
    for (const state of [none, shown, plan]) {
      for (const f of fields) {
        expect(profileNudgeLine([f], state)).toMatch(/^Add [^A-Z]+\.$/);
      }
      expect(profileNudgeLine(fields, state)).toMatch(/^Add [^A-Z]+\.$/);
    }
  });
});

// Reusable shell for the now-larger EditProfileFormState. Lets each test
// override only the keys it cares about.
const blankForm = {
  sex: null,
  dob: '',
  targetWeight: '',
  dietType: null,
  workoutDaysPerWeek: null,
  gymMembership: null,
  currentWeight: '',
  heightCm: '',
  activityLevel: null,
  primaryGoal: null,
  dietRestrictions: [] as string[],
  dietRestrictionsAnswered: false,
} as const;

describe('buildProfileUpdatePayload', () => {
  it('emits snake_case keys for every set field', () => {
    const payload = buildProfileUpdatePayload({
      ...blankForm,
      sex: 'female',
      dob: '1992-04-15',
      targetWeight: '165',
      dietType: 'vegetarian',
      workoutDaysPerWeek: 4,
      gymMembership: 'home_gym',
    });
    expect(payload).toEqual({
      sex: 'female',
      dob: '1992-04-15',
      target_weight: 165,
      diet_type: 'vegetarian',
      workout_days_per_week: 4,
      gym_membership: 'home_gym',
    });
  });

  it('omits unset fields so the backend keeps prior values', () => {
    const payload = buildProfileUpdatePayload({
      ...blankForm,
      gymMembership: 'no_gym',
    });
    expect(payload).toEqual({ gym_membership: 'no_gym' });
  });

  it('drops a target weight that is empty or non-positive', () => {
    expect(
      buildProfileUpdatePayload({ ...blankForm, targetWeight: '0' }),
    ).toEqual({});
    expect(
      buildProfileUpdatePayload({ ...blankForm, targetWeight: 'abc' }),
    ).toEqual({});
  });

  it('coerces a numeric string target weight', () => {
    const payload = buildProfileUpdatePayload({
      ...blankForm,
      targetWeight: '172.5',
    });
    expect(payload).toEqual({ target_weight: 172.5 });
  });

  it('emits TDEE-critical fields when the form supplies them', () => {
    const payload = buildProfileUpdatePayload({
      ...blankForm,
      currentWeight: '180',
      heightCm: '178',
      activityLevel: 'moderate',
      primaryGoal: 'lose_moderate',
    });
    expect(payload).toEqual({
      current_weight: 180,
      height_cm: 178,
      activity_level: 'moderate',
      primary_goal: 'lose_moderate',
    });
  });

  it('only emits diet_restrictions once the user has answered', () => {
    // Unanswered → field absent so backend keeps any prior value.
    expect(
      buildProfileUpdatePayload({
        ...blankForm,
        dietRestrictions: ['Nut Allergy'],
        dietRestrictionsAnswered: false,
      }).diet_restrictions,
    ).toBeUndefined();

    // Answered "none" → empty array is sent so backend records the answer.
    expect(
      buildProfileUpdatePayload({
        ...blankForm,
        dietRestrictions: [],
        dietRestrictionsAnswered: true,
      }),
    ).toEqual({ diet_restrictions: [] });

    // Answered with selections → array is sent verbatim.
    expect(
      buildProfileUpdatePayload({
        ...blankForm,
        dietRestrictions: ['Nut Allergy', 'Vegan'],
        dietRestrictionsAnswered: true,
      }),
    ).toEqual({ diet_restrictions: ['Nut Allergy', 'Vegan'] });
  });
});

// AUDIT-12-125: sign-in and /auth/me return the stored profile row, whose
// columns use the server names. Answers given in onboarding must still count.
describe('server column names (sign-in / auth/me profile row)', () => {
  const serverRow = {
    sex: 'female',
    date_of_birth: '1992-04-15T00:00:00.000Z',
    target_weight_lbs: 165,
    dietary_pattern: 'none',
    workout_days_per_week: 4,
    has_gym_membership: true,
    current_weight_lbs: 172,
    height_cm: 168,
    activity_level: 'moderate',
    goal_type: 'maintenance',
    dietary_restrictions: ['Nut Allergy'],
  };

  it('counts a completed server profile as complete (no Home nudge)', () => {
    const r = getProfileCompletion(userWith(serverRow));
    expect(r.missing).toEqual([]);
    expect(r.isComplete).toBe(true);
  });

  it('maps server columns onto the Edit Profile vocabulary', () => {
    const f = resolveProfileFields(serverRow);
    expect(f.dob).toBe('1992-04-15');
    expect(f.target_weight).toBe(165);
    expect(f.current_weight).toBe(172);
    expect(f.diet_type).toBe('omnivore');
    expect(f.gym_membership).toBe('yes_regular');
    expect(f.primary_goal).toBe('maintain');
    expect(f.diet_restrictions).toEqual(['Nut Allergy']);
  });

  it('prefers the app names and keeps an empty server restrictions list unanswered', () => {
    const f = resolveProfileFields({ ...serverRow, primary_goal: 'lose_fast', dietary_restrictions: [] });
    expect(f.primary_goal).toBe('lose_fast');
    expect(f.diet_restrictions).toBeUndefined();
    expect(getProfileCompletion(userWith({ ...serverRow, dietary_restrictions: [] })).missing).toEqual([
      'diet_restrictions',
    ]);
  });

  // PROFILE-NOTICE-M: three honest answers of today's sign-up were read as "not answered".
  describe('after today\'s sign-up', () => {
    const missing = (row: object) => getProfileCompletion(userWith(row)).missing;

    it.each([
      ['eats everything', EATS_EVERYTHING],
      ['trains at home with some equipment', HOME_SETUP],
      ['trains without equipment', NO_EQUIPMENT],
      ['trains for a sport or an event', SPORT_GOAL],
      ['all three', ALL_THREE],
      ['all three, without equipment', { ...ALL_THREE, ...NO_EQUIPMENT }],
    ])('%s: every question counts as answered', (_who, answers) => {
      const r = getProfileCompletion(userWith({ ...SIGNED_UP, ...answers }));
      expect(r.missing).toEqual([]);
      expect(r.percentComplete).toBe(100);
    });

    it('a goal weight that was left out still counts as missing, and nothing else does', () => {
      const r = missing({ ...SIGNED_UP, ...ALL_THREE, target_weight_lbs: null });
      expect(r).toEqual(['target_weight']);
      expect(profileNudgeLine(r, { hasCoachPlan: false, hasTargets: true })).toBe('Add target weight to your profile.');
    });

    it('Edit profile\'s choice: Home setup, Bodyweight only, a gym as before', () => {
      const gym = (answers: object) => resolveProfileFields({ ...SIGNED_UP, ...answers }).gym_membership;
      expect(gym(HOME_SETUP)).toBe('home_gym');
      expect(gym(NO_EQUIPMENT)).toBe('no_gym');
      expect(gym({ has_gym_membership: false, equipment_access: ['dumbbells'] })).toBe('no_gym');
      expect(gym({})).toBe('yes_regular');
      expect(gym({ equipment_access: ['full_gym', 'dumbbells'] })).toBe('yes_regular'); // a mix of gym and home
      expect(gym({ equipment_access: [] })).toBe('yes_regular');
      expect(gym({ has_gym_membership: true, equipment_access: ['home_gym'] })).toBe('yes_regular'); // joined a gym since
    });

    it('a client who took the gym back on Edit profile has answered, and no choice is made up', () => {
      const row = { ...SIGNED_UP, has_gym_membership: false }; // the server keeps ["full_gym"] and a plain no
      expect(missing(row)).toEqual([]);
      expect(['yes_regular', 'yes_occasional', 'home_gym', 'no_gym']).not.toContain(
        resolveProfileFields(row).gym_membership,
      );
    });

    it('a sport or an event is never read as another goal', () => {
      expect(resolveProfileFields({ ...SIGNED_UP, ...SPORT_GOAL }).primary_goal).toBe('performance');
    });

    it('what the client chose on Edit profile wins over the server columns', () => {
      const f = resolveProfileFields({
        ...SIGNED_UP, ...ALL_THREE, primary_goal: 'gain', gym_membership: 'no_gym', diet_restrictions: ['Nut Allergy'],
      });
      expect([f.primary_goal, f.gym_membership, f.diet_restrictions]).toEqual(['gain', 'no_gym', ['Nut Allergy']]);
      // Restrictions edited and cleared: answered, on this phone and after the next sign-in.
      expect(missing({ ...SIGNED_UP, diet_restrictions: [] })).toEqual([]);
    });
  });

  // An empty list says "nothing" only after today's sign-up. Everyone else was never asked: the safety prompt stays.
  describe('an empty list from a client nobody asked stays unanswered', () => {
    const missing = (row: object) => getProfileCompletion(userWith(row)).missing;
    const { onboardingCompleted: _done, ...notMarkedDone } = SIGNED_UP;

    it.each<[string, object]>([
      ['an old account that finished an older sign-up', NEVER_ASKED],
      ['the same, later saved on Edit profile',
        { ...NEVER_ASKED, onboarding_completed: true, diet_type: 'vegan', dietary_pattern: 'vegan', gym_membership: 'home_gym' }],
      ['a sign-up left before the food questions',
        { ...SIGNED_UP, ...EATS_EVERYTHING, dietary_pattern: null, onboardingCompleted: false }],
      ['a sign-up paused between the two food questions', { ...SIGNED_UP, ...EATS_EVERYTHING, onboardingCompleted: false }],
      ['no way of eating saved', { ...SIGNED_UP, ...EATS_EVERYTHING, dietary_pattern: null }],
      ['an empty way of eating', { ...SIGNED_UP, ...EATS_EVERYTHING, dietary_pattern: '' }],
      ['no word on whether sign-up was finished', { ...SIGNED_UP, ...EATS_EVERYTHING, onboardingCompleted: null }],
      ['only the older sign-up\'s own mark on this phone', { ...notMarkedDone, ...EATS_EVERYTHING, onboarding_completed: true }],
      ['no equipment list at all', { ...SIGNED_UP, ...EATS_EVERYTHING, equipment_access: null }],
      ['an equipment list that is text', { ...SIGNED_UP, ...EATS_EVERYTHING, equipment_access: 'home_gym' }],
    ])('%s', (_who, row) => {
      expect(missing(row)).toContain('diet_restrictions');
      expect(resolveProfileFields(row).diet_restrictions).toBeUndefined();
    });

    it.each<[string, unknown]>([['null', null], ['text', 'peanut_allergy'], ['not there', undefined]])(
      'a list that is %s is no answer, even after today\'s sign-up',
      (_what, list) => {
        expect(missing({ ...SIGNED_UP, dietary_restrictions: list })).toEqual(['diet_restrictions']);
      },
    );

    it('a list that still holds the word "nothing" is an answer, as before', () => {
      expect(missing({ ...NEVER_ASKED, dietary_restrictions: ['nothing'] })).toEqual([]);
    });

    it('an account with no gym and no equipment list has not answered about equipment, as before', () => {
      expect(missing({ ...NEVER_ASKED, has_gym_membership: false })).toEqual(['gym_membership', 'diet_restrictions']);
    });
  });
});
