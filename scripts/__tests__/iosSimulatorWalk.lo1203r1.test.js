/** Seat LO, round 1 of growth-project-mobile#1203, finding B1: a step may not end green on another page. Red until it is mended. */
const { roadsOf } = require('../ios-walk/roads');

const roads = ['client', 'coach'].flatMap((who) => roadsOf(who).map((road) => ({ who, ...road })));
const waits = (command) => command.extendedWaitUntil?.visible;

it("LO-B1: the coach's client-food waits for a food after the press on its card, so another page there is red", () => {
  const step = roads.find((road) => road.name === 'coach-client').steps.find(({ page }) => page === 'client-food');
  const press = step.do.map((command) => 'tapOn' in command).lastIndexOf(true);
  expect(press).toBeGreaterThan(-1);
  const after = step.do.slice(press + 1).map(waits).filter(Boolean).map((visible) => visible.text ?? visible);
  expect(after.some((words) => new RegExp(words).test('Oats with berries'))).toBe(true);
});

it('LO-B1: no road ends on a press or on a search that cannot fail (25 pushes, then on it goes)', () => {
  // The six pages of the stand-in (01 to 06) end with pushes on purpose: every word was asked for before.
  const open = roads.filter((road) => !/^\d\d-/.test(road.name)).filter((road) => !waits(road.steps.at(-1).do.at(-1)))
    .map((road) => `${road.who}/${road.name}/${road.steps.at(-1).page}`);
  expect(open).toEqual([]);
});
