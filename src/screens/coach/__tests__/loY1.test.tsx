/** Seat LO: one part undone, the suite's own cases over it. */
const only = /autosave off, a workout the phone/;
const real = global.it;
const pick = Object.assign(
  (name: string, ...rest: never[]) => (only.test(name) ? real : real.skip)(name, ...(rest as unknown as [jest.ProvidesCallback])),
  real, { each: (table: never[]) => (name: string, ...rest: never[]) => (only.test(name) ? real : real.skip).each(table)(name, ...(rest as unknown as [never])) },
);
jest.mock('../CoachWorkoutBuilderScreen', () => jest.requireActual('../loY1'));
describe('LO Y1', () => {
  Object.assign(global, { it: pick });
  require('./workoutBuilderAnyLine.test');
  Object.assign(global, { it: real });
});
