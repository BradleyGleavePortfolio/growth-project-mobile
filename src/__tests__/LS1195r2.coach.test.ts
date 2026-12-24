/** LS lens, round 2 of growth-project-mobile#1195: the coach's "Restrictions" for the rows today's sign-up and Edit profile leave on the server. */
import { extractClientDietaryRestrictions as says } from '../utils/coach/clientSafetyContext';
import { NEVER_ASKED, SIGNED_UP } from '../lib/__fixtures__/savedProfileRows';

const DONE = { ...SIGNED_UP, dietary_restrictions: [] as string[] };
it.each([['a gym', ['full_gym']], ['a mix', ['full_gym', 'dumbbells']], ['home, some', ['home_gym', 'dumbbells']], ['home, nothing named', ['home_gym']], ['nothing', ['bodyweight_only']]])(
  'sign-up finished with "Nothing", training at %s: answered, none', (_where, equipment_access) => {
    expect(says({ ...DONE, equipment_access })).toEqual([]);
  });
it('in the middle of sign-up with nuts named already: nuts, never "Not asked"', () => {
  expect(says({ ...DONE, dietary_restrictions: ['nuts'], onboardingCompleted: false, equipment_access: [] })).toEqual(['nuts']);
});
it('nobody asked, then a diet and a place picked on Edit profile: still not asked', () => {
  expect(says({ ...NEVER_ASKED, dietary_pattern: 'vegan', has_gym_membership: true })).toBeUndefined();
});
it('all taken off again on Edit profile after sign-up: none', () => {
  expect(says({ ...DONE, equipment_access: ['bodyweight_only'], has_gym_membership: false })).toEqual([]);
});
