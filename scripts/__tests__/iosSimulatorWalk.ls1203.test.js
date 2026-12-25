/**
 * LS lens, growth-project-mobile#1203 round 1, B1: a step of the walk is green although its page never came up.
 *
 * Seen on the walk's own green run 51686907454 (large text, small phone): the picture of the coach's page of a
 * client's food (14-coach-client-food-small.png) is the chat with that client. The press on the Food card landed on
 * "Message Riley", which is pinned over it; `to()` then scrolled the chat 25 times for "Oats with berries", did not
 * find it, and the step ended green: in Maestro a `repeat` that runs out of turns is no fault. walk.json says found.
 */
const { roadsOf } = require('../ios-walk/roads');

const stepOf = (who, page) => roadsOf(who).flatMap((road) => road.steps).find((step) => step.page === page);

/** The words or the id a command of the walk names, as Maestro reads them: the whole line, small and capital alike. */
const names = (selector, line) => new RegExp(`^(?:${typeof selector === 'string' ? selector : selector.text ?? '(?!)'})$`, 'i').test(line);

/** Does the step end green on a page where everything stands but this line? Only a wait, a press or a scroll that must
 * find its thing stops a step; a `repeat`, a swipe and typing never do. */
const greenWithout = (step, line) => step.do.every((command) => {
  if (command.extendedWaitUntil) return !names(command.extendedWaitUntil.visible, line);
  if (command.tapOn) return !names(command.tapOn, line);
  if (command.scrollUntilVisible) return command.scrollUntilVisible.optional || !names(command.scrollUntilVisible.element, line);
  return true;
});

describe('a step is red when what it goes to see is not there', () => {
  it.each([
    ['coach', 'client-food', 'Oats with berries'],
    ['client', 'calendar', 'Upper body'],
  ])('%s, %s: without "%s" on the page', (who, page, line) => {
    expect(greenWithout(stepOf(who, page), line)).toBe(false);
  });

  it('the same reading of the walk calls a missing thing red where the step waits for it', () => {
    expect(greenWithout(stepOf('client', 'food-saved'), 'Banana, raw added to Dinner.')).toBe(false);
    expect(greenWithout(stepOf('coach', 'food-given'), 'Assigned to Riley from Sat, May 2.')).toBe(false);
  });
});

it('the last press or search of a road is followed by a wait for what it must bring', () => {
  const acts = (command) => Boolean(command.tapOn || command.repeat?.while);
  const blind = ['client', 'coach'].flatMap((who) => roadsOf(who)).map((road) => road.steps[road.steps.length - 1])
    .filter(({ do: all }) => {
      const last = all.map(acts).lastIndexOf(true);
      return last >= 0 && !all.slice(last + 1).some((command) => command.extendedWaitUntil);
    }).map((step) => step.page);
  expect(blind).toEqual([]);
});
