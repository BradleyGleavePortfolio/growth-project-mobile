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
function mockRead(name: string) { return () => ({ dataUpdatedAt: Date.now() + 1000, isLoading: false, isError: false, error: null, ...mockReads[name] }); }
jest.mock('../../../hooks/useScheduling', () => ({ useCoachAvailability: mockRead('hours') }));
jest.mock('../../../hooks/useCalendar', () => ({
  ...jest.requireActual('../../../hooks/useCalendar'),
  useUpdateBookingOptions: () => ({ isPending: false, mutate: jest.fn() }), useSchedulingTimezone: mockRead('zone'), useBookingOptions: mockRead('options'), useCoachAppointmentTypes: mockRead('types'), useMyAvailabilityOverrides: mockRead('off'),
}));

import CoachHoursScreen from '../CoachHoursScreen';
import CoachBookingOptionsScreen from '../CoachBookingOptionsScreen';
import { StyleSheet } from 'react-native';

jest.setTimeout(300_000);
const win = (day_of_week: number, from: number, to: number) => ({ id: `${day_of_week}-${from}`, day_of_week, start_minute: from * 60, end_minute: to * 60 });
const DAYS = [1, 2, 3, 4, 5, 6, 0];
/** The widest of everything: the longest zone, the longest values. */
const FULL = {
  hours: { data: DAYS.flatMap((day) => [win(day, 0, 12), win(day, 12.5, 24)]) }, zone: { data: 'America/Argentina/ComodRivadavia' }, types: { data: [{ id: 'a' }, { id: 'b' }] },
  options: { data: { min_notice_minutes: 20159, booking_window_days: 365, buffer_after_minutes: 240, buffer_before_minutes: 0, daily_max_sessions: null } },
  off: { data: [{ date: new Date(Date.now() + 5 * 86_400_000).toISOString(), start_minute: null, end_minute: null, kind: 'block' }] },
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
// A line turns after a "/" too. The support address and the code of an error come from the sentence every calendar page shares.
const wordsOf = (line: string) => line.split(/\s+|(?<=\/)/).filter((word) => word && !/^support@|^CAL-/.test(word));
async function lay(reads: object, width: number, fontScale: number, what: React.ReactElement = <CoachHoursScreen />) {
  for (const name of Object.keys(mockReads)) delete mockReads[name];
  Object.assign(mockReads, reads);
  const phone = { width, height: 844, scale: 3, fontScale };
  Dimensions.set({ window: phone, screen: phone });
  const view = await render(what);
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


const TWO = { ...FULL, zone: { data: 'America/New_York' } };
const pressable = (p: Placed) => p.part.props.accessibilityRole === 'button' || typeof p.part.props.onChangeText === 'function' || p.part.type === 'TextInput' || p.part.type === 'RCTSwitch';

it.each(SIZES)('Booking options, %i wide, text at %d: the new names are whole, each field at the right of its name or under it, 44 or more', async (width, scale) => {
  const { all, said, broken, text } = await lay({ ...FULL, options: { data: { min_notice_minutes: 20159, booking_window_days: 365, buffer_after_minutes: 240, buffer_before_minutes: 240, daily_max_sessions: 50 } } }, width, scale, <CoachBookingOptionsScreen />);
  expect(broken.filter((w) => !(scale === 3.1 && /^(Booking|options|appointment)$/.test(w)))).toEqual([]); // the shared top's own title at the largest text, as on main
  for (const name of ['Book up to (days ahead)', 'Break after each session (minutes)', 'Break before (minutes)', 'Most sessions in a day']) expect([name, text(name).length]).toEqual([name, 1]);
  for (const p of said) expect([words(p.part), p.x >= 24, right(p) <= width - 24 + 0.5]).toEqual([words(p.part), true, true]);
  const fields = all.filter((p) => /^booking-options-(notice|window|buffer-after|buffer-before|daily-max)$/.test(String(p.part.props.testID)));
  expect(fields.length).toBe(5);
  const order = fields.map((f) => [f.y, f.part.props.testID] as const).sort((a, b) => a[0] - b[0]).map(([, id]) => id);
  expect(order).toEqual(['booking-options-notice', 'booking-options-window', 'booking-options-buffer-after', 'booking-options-buffer-before', 'booking-options-daily-max']);
  for (const f of fields) expect([f.part.props.testID, f.height >= 44, right(f) <= width - 24 + 0.5]).toEqual([f.part.props.testID, true, true]);
  for (const b of all.filter(pressable).filter((p) => p.part.props.accessibilityRole === 'button')) expect(b.height).toBeGreaterThanOrEqual(44);
});

it.each([
  ['nine to five', [1, 2, 3, 4, 5].map((d) => [d, 9, 17])], ['three a day', [1, 3].flatMap((d) => [[d, 6, 9], [d, 11.5, 13], [d, 17, 21.5]])],
  ['a full day', [[6, 0, 24], [1, 0, 0.5]]], ['half hours at both ends', [[2, 0, 0.5], [2, 1, 1.5], [2, 23.5, 24], [2, 22.5, 23], [2, 12, 12.5]]],
  ['touching and equal', [[4, 9, 12], [4, 12, 15], [4, 9, 12], [5, 9, 10]]], ['one half hour on a Sunday', [[0, 12, 12.5]]],
] as [string, number[][]][])('the picture as the engine lays it: %s', async (name, rows) => {
  const { all, id, said } = await lay({ ...TWO, hours: { data: rows.map(([d, a, b]) => win(d, a, b)) } }, 390, 1);
  const tracks = id('hours-track');
  const green = all.filter((p) => { const st = StyleSheet.flatten(p.part.props.style as never) as { backgroundColor?: string; position?: string } | undefined; return st?.position === 'absolute' && st.backgroundColor === '#A3C46C'; });
  const colours = new Set(all.map((p) => (StyleSheet.flatten(p.part.props.style as never) as { position?: string; backgroundColor?: string } | undefined)).filter((st) => st?.position === 'absolute').map((st) => st!.backgroundColor));
  const abs = all.filter((p) => { const st = StyleSheet.flatten(p.part.props.style as never) as { position?: string; borderRadius?: number } | undefined; return st?.position === 'absolute' && st.borderRadius !== undefined; });
  const line = tracks.map((t, i) => `${'MTWTFSS'[i]}[${abs.filter((b) => Math.abs(b.x - t.x) < 0.5).map((b) => `${(b.y - t.y).toFixed(1)}-${(under(b) - t.y).toFixed(1)}`).join(' ')}]`).join(' ');
  for (const b of abs) { const t = tracks.find((q) => Math.abs(q.x - b.x) < 0.5)!; expect([!!t, b.y >= t.y - 0.34, under(b) <= under(t) + 0.34, Math.abs(b.width - t.width) < 0.5]).toEqual([true, true, true, true]); }
  const times = said.filter((p) => /^\d+ [AP]M$/.test(words(p.part))).map((p) => `${words(p.part)}@${(p.y - tracks[0].y).toFixed(1)}-${(under(p) - tracks[0].y).toFixed(1)}`);
  // eslint-disable-next-line no-console
  console.warn(`REPORT ${name}: ${line} times ${times.join(', ')} colours ${[...colours].join(',')} ${green.length}`);
});
