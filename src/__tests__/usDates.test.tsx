/**
 * @jest-environment ./src/__tests__/helpers/phoneZone.cjs
 * @jest-environment-options {"tz": "America/Los_Angeles"}
 *
 * US-UNITS-M, points 7 to 11: every date is read month first, and it is still the same day. usDates.newYork and
 * usDates.utc run the same cases in their zones.
 */
import * as fs from 'fs';
import * as path from 'path';
import React from 'react';
import { act, fireEvent, render } from '@testing-library/react-native';

jest.mock('../services/api', () => ({ __esModule: true, default: {}, coachApi: {}, logApi: {}, profileApi: {} }));
jest.mock('../services/sentry', () => ({ captureError: jest.fn(), captureMessage: jest.fn(), addBreadcrumb: jest.fn() }));

import { dateText, dateTimeText, formatDate } from '../utils/date';
import NotificationRow from '../components/NotificationRow';
import { refusedView } from '../components/workout/RefusedWorkoutCard';
import { changedThisWeek, dayMonth, monthYear } from '../screens/client/copilot/askWords';
import { describeChange, shortDay, statusLine, when } from '../screens/client/copilot/pathChangeWords';
import { changeLine, dayLabel, heroCaption } from '../screens/client/wearables/MetricDetailScreen';
import ActivityBars from '../screens/client/wearables/cards/ActivityBars';
import { inboxDateLine, inboxRowTime } from '../screens/community/CoachCommunityInboxScreen';
import { PathChangeDraftCard } from '../screens/coach/copilot/PathChangeDraftCard';
import type { PathChangeDraft } from '../api/copilotApi';
import { alertWhen } from '../utils/coach/needsYou';

const ZONE = new Intl.DateTimeFormat().resolvedOptions().timeZone;
/** 11:30 PM on Wednesday and 12:30 AM on Thursday, where the phone is. */
const LATE = new Date(2026, 9, 14, 23, 30);
const EARLY = new Date(2026, 9, 15, 0, 30);
/** Two weeks on: old enough for a list to name the day. */
const NOW = new Date(2026, 9, 29, 12);

describe(`on a phone in ${ZONE}`, () => {
  it('7: the forms stand once in src/utils/date.ts', () => {
    expect(dateText(LATE, 'short')).toBe('Oct 14');
    expect(dateText(LATE, 'shortDay')).toBe('Wed, Oct 14');
    expect(dateText(LATE, 'long')).toBe('October 14');
    expect(dateText(LATE, 'longDay')).toBe('Wednesday, October 14');
    expect(dateText(LATE, 'full')).toBe('October 14, 2026');
    expect(dateTimeText(new Date(2026, 9, 14, 9, 5))).toBe('October 14 at 9:05 AM');
    expect(dateTimeText(new Date(2026, 9, 14, 21, 5))).toBe('October 14 at 9:05 PM');
  });

  it('7: a phone that writes a narrow space before AM shows a plain one', () => {
    const phone = jest.spyOn(Date.prototype, 'toLocaleTimeString').mockReturnValue('9:05\u202fAM');
    expect(dateTimeText(LATE)).toBe('October 14 at 9:05 AM');
    phone.mockRestore();
  });

  it('7 g, 8: the food day and the day plan name the plain day', () => {
    expect(formatDate('2026-10-14')).toBe('Wednesday, October 14');
    expect(formatDate('2026-11-01')).toBe('Sunday, November 1'); // the clocks go back
  });

  it('7, 8: a plain day short, for a weigh-in, and with its year, for the history of a program', () => {
    const days = ['2026-10-14', '2026-11-01', '2027-01-01'];
    expect(days.map((day) => formatDate(day, 'short'))).toEqual(['Oct 14', 'Nov 1', 'Jan 1']);
    expect(days.map((day) => formatDate(day, 'full'))).toEqual(['October 14, 2026', 'November 1, 2026', 'January 1, 2027']);
  });

  it('7 h, 8: the Copilot names the day in the zone of the client', () => {
    expect([LATE, EARLY].map((d) => shortDay(d))).toEqual(['Wed, Oct 14', 'Thu, Oct 15']);
    expect([LATE, EARLY].map((d) => when(d.toISOString(), NOW))).toEqual(['Wed, Oct 14', 'Thu, Oct 15']);
    expect(changedThisWeek(LATE.toISOString(), EARLY)).toBe('Wed');
    expect(dayMonth('2026-10-18')).toBe('Oct 18');
    expect([monthYear(LATE.toISOString()), monthYear(LATE.toISOString(), true)]).toEqual(['Oct 2026', 'October 2026']);
    expect(monthYear(new Date(2026, 8, 30, 23, 30).toISOString())).toBe('Sep 2026');
  });

  it('7 i: a workout not saved, on the card and in the spoken words', () => {
    const v = refusedView({ workout_name: 'Upper body B', date: '2026-10-10', duration_minutes: 48, exercises: [] });
    expect([v.date, v.longDate, v.meta]).toEqual(['Sat, Oct 10', 'Saturday, October 10', 'Sat, Oct 10 · 48 min · 0 sets']);
    expect(refusedView({ exercises: [] })).toMatchObject({ date: '', longDate: '' });
  });

  it('7 i: an alert in the list Needs you', () => {
    expect([LATE, EARLY].map((d) => alertWhen(d.toISOString(), NOW))).toEqual(['Wed, Oct 14', 'Thu, Oct 15']);
  });

  it("7 j: the coach's message list, shown short and spoken long", () => {
    expect([LATE, EARLY].map(inboxDateLine)).toEqual(['Wednesday, October 14', 'Thursday, October 15']);
    expect([LATE, EARLY].map((d) => inboxRowTime(d.toISOString(), NOW))).toEqual(['Oct 14', 'Oct 15']);
    expect([LATE, EARLY].map((d) => inboxRowTime(d.toISOString(), NOW, true))).toEqual(['October 14', 'October 15']);
    expect(inboxRowTime(LATE.toISOString(), EARLY, true)).toBe('Wednesday'); // within a week, as today
  });

  it('7 k, 8: Health keeps its day in UTC', async () => {
    const day = Date.UTC(2026, 9, 14);
    expect([dayLabel(day), dayLabel(day, true)]).toEqual(['Oct 14', 'Wed, Oct 14']);
    expect([dayLabel(day + 86_399_000), dayLabel(day + 86_400_000)]).toEqual(['Oct 14', 'Oct 15']);
    const points = [{ x: day - 6 * 86_400_000, y: 80 }, { x: day, y: 82 }];
    expect(heroCaption('latest', points)).toBe('Latest reading, Oct 14');
    expect(changeLine(points)).toBe('Up 3% from Oct 8 to Oct 14');
    const at = new Date(day).toISOString();
    const view = await render(<ActivityBars data={{ series: [{
      metric: 'STEPS', unit: 'count', provider_used: 'OURA', sample_count: 1,
      samples: [{ provider: 'OURA', value: 4000, start_at: at, end_at: new Date(day + 86_399_999).toISOString() }],
    }] } as never} />);
    expect(view.getByText('Wed, Oct 14')).toBeTruthy();
  });

  it('7 m: the old notification row, which no page shows today', async () => {
    const row = { id: 'n', kind: 'coach', read: true, title: 'T', body: 'B', createdAt: new Date(2026, 0, 5, 23, 30).toISOString() };
    const view = await render(<NotificationRow notification={row as never} onPress={jest.fn()} />);
    expect(view.getByText('Jan 5')).toBeTruthy();
  });

  // Fact o: the planned day of a workout is saved as midnight UTC, which is the evening before in the United States.
  const move = (from_at: string, to_at: string) => ({ kind: 'move_session' as const, assignment_id: 'a1', workout: 'Lower body B', from_at, to_at });

  it('9: a moved workout names the day it was planned for, for the client', () => {
    expect(describeChange(move('2026-10-22T00:00:00.000Z', '2026-10-23T00:00:00.000Z'))).toEqual({
      title: 'Move Lower body B', from: 'Thu, Oct 22', to: 'Fri, Oct 23', summary: 'Move Lower body B to Fri, Oct 23',
    });
    // Sent and answered are moments: they stay on the day of the client.
    const sent = { id: 's', status: 'pending', change: move('2026-10-22T00:00:00Z', '2026-10-23T00:00:00Z'), sent_at: LATE.toISOString(), decided_at: null };
    expect(statusLine(sent as never, 'Alex', NOW).meta).toBe('Sent Wed, Oct 14');
    // A moment that is not midnight UTC (a package that was bought) is the day it falls on where the client is.
    expect(describeChange(move(LATE.toISOString(), EARLY.toISOString()))).toMatchObject({ from: 'Wed, Oct 14', to: 'Thu, Oct 15' });
  });

  it('9: and for the coach, also after Later day, and the day that is sent is the day that is shown', async () => {
    const now = new Date(2026, 9, 21, 15).getTime();
    const draft: PathChangeDraft = { id: 'd1', clientId: 'c1', reason: '', sentAt: new Date(now).toISOString(), change: move('2026-10-22T00:00:00.000Z', '2026-10-23T00:00:00.000Z') };
    const decide = jest.fn(async () => undefined);
    const view = await render(<PathChangeDraftCard draft={draft} clientName="Maya Okafor" decide={decide} onDecided={jest.fn()} now={() => now} />);
    expect(view.getByLabelText('Now, Thu, Oct 22. Suggested, Fri, Oct 23.')).toBeTruthy();
    await fireEvent.press(view.getByTestId('path-draft-edit'));
    await fireEvent.press(view.getByTestId('path-draft-later'));
    expect(view.getByLabelText('Now, Thu, Oct 22. Suggested, Sat, Oct 24.')).toBeTruthy();
    await act(async () => { await fireEvent.press(view.getByTestId('path-draft-confirm')); });
    expect(decide).toHaveBeenCalledWith('d1', { decision: 'approved', payload: { to_at: '2026-10-24T00:00:00.000Z' } });
  });
});

const SRC = path.join(__dirname, '..');
const read = (file: string) => fs.readFileSync(path.join(SRC, file), 'utf8');

it('10: the food day and the day plan read one function', () => {
  for (const file of ['components/log/FoodDayView.tsx', 'screens/client/ClientDailyMealPlanScreen.tsx']) {
    expect(read(file)).toMatch(/import \{[^}]*\bformatDate\b[^}]*\} from '(\.\.\/)+utils\/date'/);
    expect(read(file)).not.toMatch(/toLocaleDateString/);
  }
});

it('7: My report, the weigh-ins in a client\'s file and the history of a program write no bare day', () => {
  for (const file of ['screens/client/ReportScreen.tsx', 'screens/coach/client-detail/ProgressTab.tsx', 'screens/coach/programs/ProgramHistoryScreen.tsx']) {
    expect(read(file)).toMatch(/import \{[^}]*\bformatDate\b[^}]*\} from ['"](\.\.\/)+utils\/date['"]/);
    expect(read(file)).not.toMatch(/>\s*\{\w+\.(date|start_date)\b/);
  }
});

it('11: no file under src but a test holds en-GB', () => {
  const found: string[] = [];
  const walk = (dir: string) => fs.readdirSync(dir, { withFileTypes: true }).forEach((e) => {
    const at = path.join(dir, e.name);
    if (e.isDirectory()) { if (e.name !== '__tests__') walk(at); }
    else if (/\.(ts|tsx|js|json)$/.test(e.name) && !/\.test\./.test(e.name) && fs.readFileSync(at, 'utf8').includes('en-GB')) found.push(path.relative(SRC, at));
  });
  walk(SRC);
  expect(found).toEqual([]);
});
