/** LO: the renamed rules of Booking options in the phone's own engine. */
import React from 'react';
import { Dimensions } from 'react-native';
import { render } from '@testing-library/react-native';
import { onPhone, type Part, type Placed } from '../../../testSupport/phoneScreen';
jest.mock('../../../services/sentry', () => ({ captureError: jest.fn() }));
jest.mock('react-native-safe-area-context', () => require('react-native-safe-area-context/jest/mock').default);
const mockOptions = { coach_id: 'c', min_notice_minutes: 720, booking_window_days: 60, buffer_after_minutes: 15, buffer_before_minutes: 0, daily_max_sessions: 8 };
jest.mock('../../../hooks/useCalendar', () => ({ ...jest.requireActual('../../../hooks/useCalendar'), useBookingOptions: () => ({ data: mockOptions, isLoading: false, isError: false }), useUpdateBookingOptions: () => ({ isPending: false, mutate: jest.fn() }) }));
import CoachBookingOptionsScreen from '../CoachBookingOptionsScreen';
jest.setTimeout(300_000);
const words = (p: Part | string): string => (typeof p === 'string' ? p : (p.children ?? []).map(words).join(''));
const right = (p: Placed) => p.x + p.width;
it.each([320, 375, 390].flatMap((w) => [1, 1.3, 2, 3.1].map((f) => [w, f] as const)))('%i wide at %d', async (width, fontScale) => {
  const phone = { width, height: 844, scale: 3, fontScale };
  Dimensions.set({ window: phone, screen: phone });
  const view = await render(<CoachBookingOptionsScreen />);
  const all = onPhone([view.toJSON() as unknown as Part], phone);
  const names = ['Minimum notice', 'Book up to (days ahead)', 'Break after each session (minutes)', 'Break before (minutes)', 'Most sessions in a day'];
  const out = names.map((n) => { const p = all.find((x) => x.part.type === 'Text' && words(x.part) === n)!; return [n, Math.round(p.x), Math.round(right(p)), Math.round(p.height)]; });
  const boxes = all.filter((p) => p.part.type === 'TextInput').map((p) => [Math.round(p.x), Math.round(right(p)), Math.round(p.height)]);
  console.log('LOOPT', width, fontScale, JSON.stringify(out), JSON.stringify(boxes));
  for (const [, x, r] of out) expect([(x as number) >= 24, (r as number) <= width - 24]).toEqual([true, true]);
  for (const [x, r, h] of boxes) expect([x >= 24, r <= width - 24, h >= 44]).toEqual([true, true, true]);
});
