/** LS lens, growth-project-mobile#1187 round 1: the whole Calendar page with the first steps, laid out by the phone's own engine. */
import React from 'react';
import { Dimensions, StyleSheet } from 'react-native';
import { cleanup, render, waitFor } from '@testing-library/react-native';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';

jest.mock('../../../../services/sentry', () => ({ captureError: jest.fn(), setSentryUser: jest.fn() }));
jest.mock('../../../../hooks/useCurrentUser', () => ({ useCurrentUser: () => ({ id: 'coach-1', role: 'coach', name: 'Sam Doe' }) }));
jest.mock('../../../../api/schedulingApi', () => ({
  ...jest.requireActual('../../../../api/schedulingApi'),
  schedulingApi: { getCoachCalendar: jest.fn(), listMySessions: jest.fn(), getAvailability: jest.fn(), listSessionTypes: jest.fn(), getMyBookingOptions: jest.fn() },
}));

import { schedulingApi } from '../../../../api/schedulingApi';
import { onPhone, type Part, type Placed } from '../../../../testSupport/phoneScreen';
import CoachBookingInboxScreen from '../../CoachBookingInboxScreen';

jest.setTimeout(300_000);
const api = schedulingApi as jest.Mocked<typeof schedulingApi>;
const clients: QueryClient[] = [];
const NOW = new Date(2026, 9, 14, 9, 41);
const one = { id: 'late', client_id: 'late', coach_id: 'coach-1', status: 'scheduled', title: 'Check-in call', client_name: 'Nina Ortiz', video_url: null, meeting_link_status: 'pending',
  start_at: new Date(2026, 9, 14, 12).toISOString(), end_at: new Date(2026, 9, 14, 12, 30).toISOString() };
const STATES = { 'no hours, no type': [false, false], 'hours, no type': [true, false], 'no hours, no type, a session': [false, true], 'the lists': [false, false] } as const;
beforeEach(() => { jest.useFakeTimers({ now: NOW, advanceTimers: true }); });
afterEach(async () => { await cleanup(); for (const c of clients.splice(0)) c.clear(); jest.useRealTimers(); });

const words = (p: Part | string): string => (typeof p === 'string' ? p : (p.children ?? []).map(words).join('')).replace(/\u00A0/g, ' ');
const right = (p: Placed) => p.x + p.width;
const under = (p: Placed) => p.y + p.height;
const CASES = (Object.keys(STATES) as (keyof typeof STATES)[]).flatMap((state) => [320, 360, 375, 390].flatMap((width) => [1, 1.3, 2].map((scale) => [state, width, scale] as const)));
const told: string[] = [];
afterAll(() => { console.log(`PLACES\n${told.join('\n')}`); });

it.each(CASES)('%s, %i wide, text at %d', async (state, width, scale) => {
  const [hours, session] = STATES[state];
  api.getCoachCalendar.mockImplementation(async (from, to) => { if (state === 'the lists') throw Object.assign(new Error('404'), { isAxiosError: true, response: { status: 404, data: {} } }); return { from, to, sessions: session ? [one] : [], stretches: [], full_days: [] } as never; });
  api.listMySessions.mockImplementation(async () => []);
  api.getAvailability.mockImplementation(async () => (hours ? [{ id: 'w', session_type_id: null, day_of_week: 1, start_minute: 540, end_minute: 1020 }] : []) as never);
  api.listSessionTypes.mockImplementation(async () => []);
  api.getMyBookingOptions.mockImplementation(async () => ({ min_notice_minutes: 20159, booking_window_days: 365 }) as never);
  const size = { width, height: 844, scale: 3, fontScale: scale };
  Dimensions.set({ window: size, screen: size });
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity } } });
  clients.push(client);
  const view = await render(<QueryClientProvider client={client}><CoachBookingInboxScreen /></QueryClientProvider>);
  await waitFor(() => expect(view.getByTestId('calendar-first-steps')).toBeTruthy());
  await waitFor(() => expect(view.getByText(/notice/)).toBeTruthy());
  const parts = onPhone([view.toJSON() as unknown as Part], size);
  const id = (t: string) => parts.find((p) => p.part.props.testID === t)!;
  const texts = parts.filter((p) => p.part.type === 'Text' && words(p.part).trim() && !/^[\uE000-\uF8FF]$/.test(words(p.part)));
  const card = id('calendar-first-steps');
  expect([card.x, right(card)]).toEqual([24, width - 24]);
  const sentence = texts.find((p) => words(p.part).startsWith('Clients can'))!;
  expect(under(sentence)).toBeLessThan(card.y);
  for (const p of texts.filter((t) => t.y >= sentence.y)) {
    expect([words(p.part), p.x >= 24, right(p) <= width - 24 + 0.5]).toEqual([words(p.part), true, true]);
    const line = Number(StyleSheet.flatten(p.part.props.style as object as { lineHeight: number }).lineHeight) * Math.min(scale, Number(p.part.props.maxFontSizeMultiplier ?? Infinity));
    for (const word of words(p.part).split(/[ \n]/).filter(Boolean)) {
      const alone = onPhone([{ type: 'View', props: { style: { width: p.width } }, children: [{ ...p.part, children: [word] }] }], size);
      expect([word, alone.at(-1)!.height < 1.5 * line]).toEqual([word, true]);
    }
  }
  const rows = ['hours', 'types', 'rules'].map((s) => id(`calendar-step-${s}`));
  for (const b of rows) expect([b.height >= 56, b.x >= card.x, right(b) <= right(card)]).toEqual([true, true, true]);
  const button = parts.find((p) => p.part.props.testID === 'calendar-set-hours');
  expect(!!button).toBe(!hours);
  if (button) expect([button.y >= under(card), button.height >= 44, button.x, right(button)]).toEqual([true, true, 24, width - 24]);
  const under2 = id('calendar-today');
  if (session) expect(under2.y).toBeGreaterThan(under(button ?? card));
  told.push(`${state} | ${width} @${scale} | sentence ${Math.round(sentence.y)} | row 1 ${Math.round(rows[0].y)}-${Math.round(under(rows[0]))} | row 3 ends ${Math.round(under(rows[2]))} | button ${button ? `${Math.round(button.y)}-${Math.round(under(button))}` : 'none'}`);
});
