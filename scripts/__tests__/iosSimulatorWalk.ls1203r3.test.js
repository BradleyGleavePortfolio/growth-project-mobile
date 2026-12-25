/**
 * LS lens, growth-project-mobile#1203 round 3: the waits of the walker run one after the other, and the page may change in between.
 * "workout-sent" asks for "2 of 4 done" first, which the summary says from the press on, and for Train's button after it. So a Train
 * that still loads, or still says "1 of 4 done", ends the road green. With the two waits the other way round it does not.
 */
import React from 'react';
import { render } from '@testing-library/react-native';

jest.mock('@expo/vector-icons', () => ({ Ionicons: () => null }));
jest.mock('../../src/components/StatusBarBand', () => ({ useStatusBarBand: () => undefined }));
jest.mock('../../src/components/workout/RefusedWorkoutCard', () => ({ __esModule: true, default: () => null, RefusedWorkoutCard: () => null }));
const mockDay = (id, scheduled_for, completed_at = null, skipped_at = null) => ({ id, scheduled_for, completed_at, skipped_at });
const mockWeek = (today) => [mockDay('a', '2026-04-27', null, '2026-05-02T17:00:00Z'), mockDay('b', '2026-04-29', '2026-04-29T18:00:00Z'),
  mockDay('today', '2026-05-02', today), mockDay('c', '2026-05-03')];
jest.mock('../../src/hooks/useWorkoutBuilder', () => ({ useMyWorkoutAssignments: () => ({ data: mockWeek(null) }) }));
jest.mock('../../src/hooks/useCalendar', () => ({ useMyCoaches: () => ({ data: [{ coach_id: 'k1', name: 'Sam Carter' }] }) }));
jest.mock('../../src/hooks/useReducedMotion', () => ({ useReducedMotion: () => true }));

import WorkoutSummaryC5 from '../../src/screens/client/active-workout/WorkoutSummaryC5';
import { TrainMasthead } from '../../src/screens/client/train/TrainToday';
import { TROUBLE, roadsOf } from '../ios-walk/roads';

const step = roadsOf('client').flatMap((road) => road.steps).find(({ page }) => page === 'workout-sent');

function read(node, found = { ids: [], lines: [] }) {
  if (Array.isArray(node)) node.forEach((n) => read(n, found));
  else if (typeof node === 'string') found.lines.push(node);
  else if (node) {
    const { testID, accessibilityLabel, value, placeholder } = node.props;
    if (testID) found.ids.push(testID);
    found.lines.push(...[accessibilityLabel, value, placeholder].filter(Boolean));
    read(node.children ?? [], found);
  }
  return found;
}
const whole = (words, line) => new RegExp(`^(?:${words})$`, 'i').test(line);
const met = (what, page) => (typeof what === 'object' && what.id !== undefined
  ? page.ids.some((id) => whole(what.id, id)) : page.lines.some((line) => whole(typeof what === 'string' ? what : what.text, line)));

/** The pages as they come up one after the other: each wait is met on the page that stands there or on a later one, never on one that is gone. */
function greenOver(waits, pages) {
  let at = 0;
  for (const what of waits) {
    while (at < pages.length && !met(what, pages[at])) at += 1;
    if (at === pages.length) return false;
  }
  return !pages.at(-1).lines.some((line) => new RegExp(TROUBLE, 'i').test(line));
}

const waitsOf = ({ do: commands }) => commands.slice(commands.map((c) => 'tapOn' in c).lastIndexOf(true) + 1)
  .flatMap((c) => (c.extendedWaitUntil ? [c.extendedWaitUntil.visible] : []));

const summary = async () => read((await render(
  <WorkoutSummaryC5 assignmentId="today" today="2026-05-02" minutes={0} sets={1} volume={1120} lines={[]} effort={null} note="" status="sending" sentKey="k"
    onEffort={() => {}} onNote={() => {}} onSend={() => {}} onTryAgain={() => {}} onBack={() => {}} />)).toJSON());
// Train's button stands in every state but "failed" (TrainToday.tsx: gray while it loads); its count stands in the masthead.
const train = async (state, today) => {
  const page = read((await render(<TrainMasthead rows={state === 'ready' ? mockWeek(today) : []} today="2026-05-02" state={state} />)).toJSON());
  page.ids.push('train-start');
  return page;
};

describe.each([
  ['the waits as they stand', (waits) => waits],
  ['the same two waits the other way round', (waits) => [...waits].reverse()],
])('%s', (_, order) => {
  it('are met on Train as it should be', async () => {
    expect(greenOver(order(waitsOf(step)), [await summary(), await train('ready', '2026-05-02T17:00:00Z')])).toBe(true);
  });
  it('are not met while the summary stays', async () => {
    expect(greenOver(order(waitsOf(step)), [await summary()])).toBe(false);
  });
  it('are not met on a Train that did not count the workout', async () => {
    expect(greenOver(order(waitsOf(step)), [await summary(), await train('ready', null)])).toBe(false);
  });
  it('are not met on a Train that still loads', async () => {
    expect(greenOver(order(waitsOf(step)), [await summary(), await train('loading')])).toBe(false);
  });
});
