/**
 * LS-1129 round 1: a saved routine from before our own list can hold "Behind The Back Wrist Curl" (a barbell held behind the
 * back, standing). The sign now opens Wrist Curl for it, whose steps begin "Sit and rest the forearms on the thighs with the
 * palms up": another movement. The name is one of the other names of that row, here and on the server. It should say that
 * there are no details, or open a row of its own.
 */
import { EXERCISE_LIST } from '../data/exerciseList';
import { catalogKey } from '../utils/workout/exerciseId';

it('the sign on "Behind The Back Wrist Curl" does not open the steps of the seated Wrist Curl', () => {
  const key = catalogKey('routine:r1:0:behind-the-back-wrist-curl', 'Behind The Back Wrist Curl');
  expect(EXERCISE_LIST.find((row) => row.id === key)?.name).not.toBe('Wrist Curl');
});

it('its near neighbor still opens (the case is fair)', () => {
  const key = catalogKey('routine:r1:0:wrist-curls', 'Wrist Curls');
  expect(EXERCISE_LIST.find((row) => row.id === key)?.name).toBe('Wrist Curl');
});
