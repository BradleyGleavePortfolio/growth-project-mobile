/**
 * COACH-HOURS-CHART-M: Your hours laid out by the phone's own engine (testSupport/phoneScreen.ts), on small phones and
 * with large text: no word is broken by letters, nothing leaves the page, the chart keeps its shape, and every button is
 * 44 or more. A browser shares out missing room in another way, so a picture alone does not hold this.
 */
import React from 'react';
import { Dimensions } from 'react-native';
import { render } from '@testing-library/react-native';
import { onPhone, type Part, type Placed } from '../../../testSupport/phoneScreen';

jest.mock('../../../services/sentry', () => ({ captureError: jest.fn() }));
jest.mock('../../../hooks/useCurrentUser', () => ({ useCurrentUser: () => ({ id: 'coach-1' }) }));
jest.mock('../../../hooks/useRefreshOnOpen', () => ({ useRefreshOnOpen: () => undefined }));
jest.mock('@react-navigation/native', () => ({ ...jest.requireActual('@react-navigation/native'), useNavigation: () => ({ navigate: jest.fn() }) }));
jest.mock('@tanstack/react-query', () => ({ ...jest.requireActual('@tanstack/react-query'), useQueryClient: () => ({}) }));
jest.mock('react-native-safe-area-context', () => require('react-native-safe-area-context/jest/mock').default);
const mockReads: Record<string, object> = {};
function mockRead(name: string) { return () => ({ dataUpdatedAt: Date.now() + 1000, isLoading: false, isError: false, error: null, refetch: () => undefined, ...mockReads[name] }); }
jest.mock('../../../hooks/useScheduling', () => ({ useCoachAvailability: mockRead('hours') }));
jest.mock('../../../hooks/useCalendar', () => ({
  ...jest.requireActual('../../../hooks/useCalendar'),
  useSchedulingTimezone: mockRead('zone'), useBookingOptions: mockRead('options'), useCoachAppointmentTypes: mockRead('types'), useMyAvailabilityOverrides: mockRead('off'),
}));

import CoachHoursScreen from '../CoachHoursScreen';

jest.setTimeout(300_000);
const win = (day_of_week: number, from: number, to: number) => ({ id: `${day_of_week}-${from}`, day_of_week, start_minute: from * 60, end_minute: to * 60 });
const DAYS = [1, 2, 3, 4, 5, 6, 0];
const TODAY = new Date().toISOString();
/** The widest of everything: every day off for an hour of it, the longest zone, the longest values. */
const FULL = {
  hours: { data: DAYS.flatMap((day) => [win(day, 0, 12), win(day, 12.5, 24)]) }, zone: { data: 'America/Argentina/ComodRivadavia' }, types: { data: [{ id: 'a' }, { id: 'b' }] },
  options: { data: { min_notice_minutes: 20159, booking_window_days: 365, buffer_after_minutes: 240, buffer_before_minutes: 0, daily_max_sessions: null, cancel_notice_hours: 168 } },
  off: { data: [0, 1, 2, 3, 4, 5, 6, 7].map((n) => ({ date: new Date(+new Date(TODAY) + n * 86_400_000).toISOString(), start_minute: 630, end_minute: 750, kind: 'block' })) },
};
const failed = { isError: true, error: { response: { status: 500, data: {} } } };
const PAGES: [string, object][] = [
  ['everything at its widest', FULL], ['hours to 11 PM', { ...FULL, hours: { data: [win(3, 10, 22)] } }], ['no hours', { ...FULL, hours: { data: [] } }],
  ['no active type', { ...FULL, types: { data: [] } }], ['all failed', { hours: failed, zone: failed, options: failed, types: failed, off: failed }],
];
const SIZES = [320, 375, 390].flatMap((width) => [1, 1.3, 2, 3.1].map((scale) => [width, scale] as const));

const words = (p: Part | string): string => (typeof p === 'string' ? p : (p.children ?? []).map(words).join(''));
const right = (p: Placed) => p.x + p.width;
const under = (p: Placed) => p.y + p.height;
const NEAR = 0.7; // two of the phone's own pixels: it rounds a text up and a box to the nearest
// A line turns after a "/" too, and never at a no-break space. The support address and the code of an error come from the sentence every calendar page shares.
const wordsOf = (line: string) => line.split(/[ \n]+|(?<=\/)/).filter((word) => word && !/^support@|^CAL-/.test(word));
async function lay(reads: object, width: number, fontScale: number) {
  for (const name of Object.keys(mockReads)) delete mockReads[name];
  Object.assign(mockReads, reads);
  const phone = { width, height: 844, scale: 3, fontScale };
  Dimensions.set({ window: phone, screen: phone });
  const view = await render(<CoachHoursScreen />);
  const all = onPhone([view.toJSON() as unknown as Part], phone);
  await view.unmount();
  const said = all.filter((p) => p.part.type === 'Text' && /[a-z0-9]/i.test(words(p.part)));
  // Every word on its own, as wide as it wants to be.
  const each = said.flatMap((p) => wordsOf(words(p.part)).map((word) => ({ p, word })));
  const alone = onPhone([{ type: 'View', props: { style: { width: 90_000, flexDirection: 'row', alignItems: 'flex-start' } }, children: each.map(({ p, word }) => ({ ...p.part, props: { ...p.part.props, style: [p.part.props.style, { flexBasis: 'auto', flexGrow: 0, flexShrink: 0, maxWidth: 9000 }] }, children: [word] })) } as Part], phone).filter((p) => p.part.type === 'Text');
  const broken = each.filter(({ p }, i) => alone[i].width > p.width + 0.5).map(({ word }) => word);
  const id = (testID: string) => all.filter((p) => p.part.props.testID === testID);
  return { all, said, broken, id, text: (line: string) => said.filter((p) => words(p.part) === line) };
}

describe.each(PAGES)('%s', (name, reads) => {
  it.each(SIZES)('%i wide, text at %d: every word whole and on the page, every button 44 or more', async (width, scale) => {
    const { all, said, broken, id } = await lay(reads, width, scale);
    expect(broken).toEqual([]);
    for (const p of said) expect([words(p.part), p.x >= 24, right(p) <= width - 24 + 0.5]).toEqual([words(p.part), true, true]);
    const buttons = all.filter((p) => p.part.props.accessibilityRole === 'button');
    expect(buttons.length).toBeGreaterThanOrEqual(4);
    for (const b of buttons) expect([b.part.props.accessibilityLabel, b.height >= 44, right(b) <= width - 24 + 0.5]).toEqual([b.part.props.accessibilityLabel, true, true]);
    if (name === 'all failed') return;
    // The chart: seven tracks 96 high, as wide as each other, 20 to 30, 8 or more between.
    const tracks = id('hours-track');
    expect(tracks.map((t) => [t.height, t.y])).toEqual(Array(7).fill([96, tracks[0].y]));
    expect(tracks[0].width).toBeGreaterThanOrEqual(20);
    expect(Math.max(...tracks.map((t) => t.width))).toBeLessThanOrEqual(30);
    tracks.slice(1).forEach((t, i) => expect(t.x - right(tracks[i])).toBeGreaterThanOrEqual(8 - 0.01));
    expect(right(tracks[6])).toBeLessThanOrEqual(width - 24 + 0.5);
  });
});

it.each(SIZES)('%i wide, text at %d: a time is one line beside its track, a letter one line under it, a value at the right of its name or under it', async (width, scale) => {
  const { all, id, text } = await lay(FULL, width, scale);
  const [track] = id('hours-track');
  const times = [...text('12 AM'), ...text('12 PM')];
  expect(times).toHaveLength(3);
  for (const t of times) expect([t.height <= 24, right(t) <= track.x - 8, t.y >= track.y - 0.5, under(t) <= under(track) + 0.5]).toEqual([true, true, true, true]);
  for (const [i, letter] of [...'MTWTFSS'].entries()) {
    const under7 = id('hours-track')[i];
    const l = text(letter).find((p) => p.x < right(under7) && right(p) > under7.x)!;
    expect([letter, l.height <= 24, l.y >= under(under7), l.x >= under7.x - NEAR, right(l) <= right(under7) + NEAR]).toEqual([letter, true, true, true, true]);
  }
  for (const [label, value] of [['Minimum notice', '20159 minutes'], ['Book up to', '365 days ahead'], ['Break after each session', '240 min'], ['Most sessions in a day', 'No limit']]) {
    const [n, v] = [text(label)[0], text(value)[0]];
    const row = all.find((p) => p.part.props.accessibilityLabel === `${label}: ${value}. Edit`)!;
    expect([label, row.height >= 52, v.x >= right(n) - NEAR || v.y >= under(n) - NEAR, Math.round(right(row) - right(v))]).toEqual([label, true, true, Math.round(right(row) - right(text('None')[0]))]);
  }
  // As drawn, a long name takes two lines beside its value for as long as the value has room there.
  if (width === 320 && scale === 1) expect(text('240 min')[0].y).toBeLessThan(under(text('Break after each session')[0]) - 1);
  // Side by side where they fit, one under the other where not.
  const [edit, add] = ['Edit hours', 'Add time off'].map((label) => all.find((p) => p.part.props.accessibilityLabel === label)!);
  expect(add.y === edit.y ? add.x - right(edit) : add.y - under(edit)).toBeGreaterThanOrEqual(8 - NEAR);
  if (scale === 1) expect(add.y).toBe(edit.y);
});
