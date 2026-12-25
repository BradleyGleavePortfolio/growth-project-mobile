/**
 * LS lens, growth-project-mobile#1203 round 2, B1: the road of the workout can still end green on the page before.
 *
 * Its last step, "workout-sent" (WorkoutMain), waits only for "2 of 4 done". The ring of the workout's summary is spoken
 * in the same words, and it counts the workout from the press on "Send to Sam", while the save is still on its way. So the
 * wait is met by the page the step leaves: an app that never goes back to Train is green.
 * Seen on iOS: run 51731800416, where the app was made to stay on the summary, said "Every step was found".
 */
import React from 'react';
import { render } from '@testing-library/react-native';

jest.mock('@expo/vector-icons', () => ({ Ionicons: () => null }));
jest.mock('../../src/components/StatusBarBand', () => ({ useStatusBarBand: () => undefined }));
jest.mock('../../src/hooks/useWorkoutBuilder', () => {
  const day = (id, scheduled_for, completed_at = null, skipped_at = null) => ({ id, scheduled_for, completed_at, skipped_at });
  // The four workouts of the walk's week (src/screenshots/doing.ts): one left out, one done, today's and tomorrow's open.
  return { useMyWorkoutAssignments: () => ({ data: [day('a', '2026-04-27', null, '2026-05-02T17:00:00Z'), day('b', '2026-04-29', '2026-04-29T18:00:00Z'),
    day('today', '2026-05-02'), day('c', '2026-05-03')] }) };
});
jest.mock('../../src/hooks/useCalendar', () => ({ useMyCoaches: () => ({ data: [{ coach_id: 'k1', name: 'Sam Carter' }] }) }));
jest.mock('../../src/hooks/useReducedMotion', () => ({ useReducedMotion: () => true }));

import WorkoutSummaryC5 from '../../src/screens/client/active-workout/WorkoutSummaryC5';
import { TROUBLE, roadsOf } from '../ios-walk/roads';

const all = ['client', 'coach'].flatMap((who) => roadsOf(who)).flatMap((road) => road.steps);
const stepOf = (page) => all.find((step) => step.page === page);

/** Everything on a page that the walker can read: ids, spoken names, texts and what a box shows. */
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

/** After its last press: is every wait of the step met on this page, and does the page say no word of trouble? */
function greenOn(step, page) {
  const press = step.do.map((command) => 'tapOn' in command).lastIndexOf(true);
  const waits = step.do.slice(press + 1).flatMap((command) => (command.extendedWaitUntil ? [command.extendedWaitUntil.visible] : []));
  return waits.every((what) => met(what, page)) && !page.lines.some((line) => new RegExp(TROUBLE, 'i').test(line));
}

const summary = (more) => (
  <WorkoutSummaryC5 assignmentId="today" today="2026-05-02" minutes={0} sets={1} volume={1120} lines={[]} effort={null} note=""
    onEffort={() => {}} onNote={() => {}} onSend={() => {}} onTryAgain={() => {}} onBack={() => {}} {...more} />);

it('B1: the summary, still there after the press on "Send to Sam", does not count as the Train page', async () => {
  const before = read((await render(summary({ status: 'open', sentKey: null }))).toJSON());
  expect([before.ids.includes('workout-summary-c5'), greenOn(stepOf('workout-sent'), before)]).toEqual([true, false]);
  const sending = read((await render(summary({ status: 'sending', sentKey: 'k' }))).toJSON());
  expect([sending.ids.includes('workout-summary-c5'), greenOn(stepOf('workout-sent'), sending)]).toEqual([true, false]);
});
