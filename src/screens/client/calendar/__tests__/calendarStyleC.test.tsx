/**
 * BOOK-C-M: booking and the session page in the owner's picked look (planning/MOCKUP3/C4/style-c, C_book to C_missed).
 * The look only: calendarScreens.test.tsx holds what these pages do.
 */
import React from 'react';
import { readFileSync } from 'fs';
import { join } from 'path';
import { StyleSheet } from 'react-native';
import { NavigationContext } from '@react-navigation/native';
import { cleanup, fireEvent, render, waitFor, within } from '@testing-library/react-native';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { colors, gold, lightTokens, radius } from '../../../../theme/tokens';

jest.mock('../../../../services/sentry', () => ({ captureError: jest.fn() }));
jest.mock('../../../../api/schedulingApi', () => ({
  ...jest.requireActual('../../../../api/schedulingApi'),
  resolveClientTimezone: () => 'America/Los_Angeles',
  schedulingApi: {
    listMyCoaches: jest.fn(), listSessionTypes: jest.fn(), getOpenSlots: jest.fn(), listMySessions: jest.fn(),
    getSession: jest.fn(), requestSession: jest.fn(), rescheduleSession: jest.fn(), cancelSession: jest.fn(),
  },
}));
jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useNavigation: () => ({ navigate: jest.fn() }),
  useFocusEffect: (effect: () => void) => jest.requireActual('react').useEffect(effect, [effect]),
  usePreventRemove: jest.fn(),
}));
jest.mock('../../../../components/StatusBarBand', () => ({ useStatusBarBand: jest.fn() }));

import { schedulingApi } from '../../../../api/schedulingApi';
import { useStatusBarBand } from '../../../../components/StatusBarBand';
import CalendarBookScreen from '../CalendarBookScreen';
import CalendarSessionScreen from '../CalendarSessionScreen';

const api = schedulingApi as jest.Mocked<typeof schedulingApi>;
/** The Calendar's own green (operator, 12-22); the page names it once, in calendarStyleC GROUND. */
const GREEN = lightTokens.surface.masthead;
const COACH = { coach_id: 'coach-1', name: 'Sam', timezone: 'America/New_York' };
const TYPE = {
  id: 'st-1', coach_id: 'coach-1', name: 'Progress review', description: 'Bring your questions.', duration_minutes: 30,
  auto_approve: true, default_video_provider: 'manual', archived_at: null, created_at: '', updated_at: '',
};
const SLOT = { start_at: '2030-10-07T16:00:00.000Z', end_at: '2030-10-07T16:30:00.000Z' };
const LATER = { start_at: '2030-10-07T17:00:00.000Z', end_at: '2030-10-07T17:30:00.000Z' };
const session = (over: object = {}) => ({
  id: 'sess-1', coach_id: 'coach-1', client_id: 'c', session_type_id: 'st-1', status: 'scheduled', ...SLOT,
  title: 'Progress review', client_recap_md: null, video_url: null, cancellable: true, reschedulable: true, ...over,
});
const options = { setOptions: jest.fn(), navigate: jest.fn(), popTo: jest.fn(), goBack: jest.fn() };
const flat = (n: { props: { style?: unknown } }) => (StyleSheet.flatten(n.props.style as never) ?? {}) as Record<string, unknown>;

const clients: QueryClient[] = [];
afterEach(async () => {
  await cleanup();
  clients.splice(0).forEach((c) => c.clear());
});
beforeEach(() => {
  jest.clearAllMocks();
  api.listMyCoaches.mockResolvedValue([COACH] as never);
  api.listSessionTypes.mockResolvedValue([TYPE] as never);
  api.getOpenSlots.mockResolvedValue({ coach_id: 'coach-1', timezone: 'America/New_York', generated_at: '', slots: [SLOT, LATER] } as never);
  api.getSession.mockResolvedValue(session() as never);
});

async function show(Page: React.ComponentType<never>, params: object | undefined) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity }, mutations: { retry: false } } });
  clients.push(qc);
  const Any = Page as unknown as React.ComponentType<Record<string, unknown>>;
  return render(
    <QueryClientProvider client={qc}>
      <NavigationContext.Provider value={options as never}>
        <Any navigation={options} route={{ key: 'k', name: 'n', params }} />
      </NavigationContext.Provider>
    </QueryClientProvider>,
  );
}
const book = (params: object = { coachId: 'coach-1', sessionTypeId: 'st-1' }) => show(CalendarBookScreen as never, params);
const open = (params: object | undefined = { sessionId: 'sess-1' }) => show(CalendarSessionScreen as never, params);
type View = Awaited<ReturnType<typeof show>>;
const masthead = async (r: View) => waitFor(() => r.getByTestId('calendar-masthead'));

describe('the forest masthead', () => {
  it('book: the green of the Calendar, a light serif title in the regular weight, and the paper page', async () => {
    const r = await book();
    await waitFor(() => r.getByTestId('calendar-type-card'));
    const top = await masthead(r);
    expect(flat(top).backgroundColor).toBe(GREEN);
    const title = within(top).getByRole('header');
    expect(flat(title)).toMatchObject({ fontFamily: 'CormorantGaramond_400Regular', color: lightTokens.textOnAccent });
    expect(flat(r.getByTestId('calendar-paper'))).toMatchObject({ backgroundColor: lightTokens.bgPrimary, borderTopLeftRadius: radius.sheet });
  });

  it('paints the native Back bar and the status bar in the same green, and gives the bar back when it closes', async () => {
    const r = await book();
    await masthead(r);
    expect(options.setOptions).toHaveBeenLastCalledWith({
      headerStyle: { backgroundColor: GREEN }, headerTintColor: lightTokens.textOnAccent,
    });
    expect(useStatusBarBand).toHaveBeenCalledWith(GREEN);
    await r.unmount();
    expect(options.setOptions).toHaveBeenLastCalledWith({ headerStyle: { backgroundColor: colors.bone }, headerTintColor: colors.ink });
  });

  it.each([
    ['book, loading', () => { api.getOpenSlots.mockReturnValue(new Promise(() => undefined)); return book(); }],
    ['book, offline', () => { api.getOpenSlots.mockRejectedValue(new Error('Network Error')); return book(); }],
    ['book, no times', () => { api.getOpenSlots.mockResolvedValue({ timezone: 'UTC', slots: [] } as never); return book(); }],
    ['book, welcome call already booked', () => {
      api.listMyCoaches.mockResolvedValue([{ ...COACH, welcome: { session_type_id: 'st-1', name: 'w', duration_minutes: 15,
        active_session_id: 's', active_session_status: 'scheduled', active_session_start_at: SLOT.start_at, completed_at: null } }] as never);
      return book({ welcome: true });
    }],
    ['session, loading', () => { api.getSession.mockReturnValue(new Promise(() => undefined)); return open(); }],
    ['session, failed', () => { api.getSession.mockRejectedValue(new Error('Network Error')); return open(); }],
    ['session, broken link', () => open({})],
  ])('stays in every state: %s', async (_name, start) => {
    const r = await start();
    expect(flat(await masthead(r)).backgroundColor).toBe(GREEN);
    expect(flat(r.getByTestId('calendar-paper')).backgroundColor).toBe(lightTokens.bgPrimary);
  });
});

describe('book', () => {
  it('the session type is a card: gold left edge, forest outline and a check when chosen, the words of the coach', async () => {
    const r = await book();
    const card = await waitFor(() => r.getByTestId('calendar-type-card'));
    expect(flat(within(card).getByTestId('gold-edge')).backgroundColor).toBe(gold[500]);
    expect(flat(within(card).getByTestId('gold-card-body'))).toMatchObject({ borderColor: lightTokens.accent, borderWidth: 2, borderTopRightRadius: radius.card });
    expect(within(card).getByText('Progress review')).toBeTruthy();
    expect(within(card).getByText('Bring your questions.')).toBeTruthy();
  });

  it('a time is an outlined forest button of 44 points or more; the chosen one is filled', async () => {
    const r = await book();
    const slot = await waitFor(() => r.getByTestId(`calendar-slot-${SLOT.start_at}`));
    expect(flat(slot)).toMatchObject({ borderWidth: 1, borderColor: lightTokens.accent, borderRadius: radius.button, minHeight: 44, backgroundColor: lightTokens.bgSurface });
    await fireEvent.press(slot);
    expect(flat(r.getByTestId(`calendar-slot-${SLOT.start_at}`)).backgroundColor).toBe(lightTokens.accent);
    expect(flat(r.getByTestId(`calendar-slot-${LATER.start_at}`)).backgroundColor).toBe(lightTokens.bgSurface);
  });

  it('the chosen time opens a pinned sheet with a gold top; the times stay on the page', async () => {
    const r = await book();
    await fireEvent.press(await waitFor(() => r.getByTestId(`calendar-slot-${SLOT.start_at}`)));
    const sheet = within(r.getByTestId('calendar-book-footer')).getByTestId('calendar-confirm');
    expect(flat(sheet)).toMatchObject({ borderTopColor: gold[500], borderTopLeftRadius: radius.sheet });
    expect(within(sheet).getByText('Monday, October 7')).toBeTruthy();
    expect(within(sheet).getByText('9:00 AM to 9:30 AM')).toBeTruthy();
    expect(within(sheet).getByTestId('calendar-submit')).toBeTruthy();
    // At the largest text the day and time stop growing, so the button stays in view.
    expect(within(sheet).getByText('Monday, October 7').props.maxFontSizeMultiplier).toBe(1.3);
    expect(r.getByTestId(`calendar-slot-${LATER.start_at}`)).toBeTruthy();
  });

  it('booked is a full page: the gold ring on the green, the session on a gold-edged card, one filled button', async () => {
    api.requestSession.mockResolvedValue(session() as never);
    const r = await book();
    await fireEvent.press(await waitFor(() => r.getByTestId(`calendar-slot-${SLOT.start_at}`)));
    await fireEvent.press(r.getByTestId('calendar-submit'));
    await waitFor(() => r.getByTestId('calendar-book-done'));
    const top = r.getByTestId('calendar-masthead');
    expect(flat(within(top).getByTestId('calendar-ring', { includeHiddenElements: true })).borderColor).toBe(gold[500]);
    expect(within(top).getByText('Booked')).toBeTruthy();
    expect(within(r.getByTestId('calendar-book-done')).getByText('Progress review')).toBeTruthy();
    const foot = within(r.getByTestId('calendar-book-footer'));
    expect(flat(foot.getByTestId('calendar-book-finish')).backgroundColor).toBe(lightTokens.accent);
    expect(flat(foot.getByTestId('calendar-add-phone'))).toMatchObject({ borderWidth: 1, borderColor: lightTokens.accent });
  });
});

describe('session', () => {
  it('the coach, the title and the status sit on the green', async () => {
    const r = await open();
    await waitFor(() => r.getByTestId('calendar-session-status'));
    const top = within(r.getByTestId('calendar-masthead'));
    expect(top.getByText('With Sam')).toBeTruthy();
    expect(top.getByText('Progress review')).toBeTruthy();
    expect(flat(top.getByTestId('calendar-session-status')).color).toBe(lightTokens.textOnAccent);
  });

  it('every action row has its icon and a thin line', async () => {
    const r = await open();
    await waitFor(() => r.getByTestId('calendar-cancel'));
    for (const id of ['calendar-add-phone', 'calendar-reschedule', 'calendar-session-message', 'calendar-cancel']) {
      expect(flat(r.getByTestId(id))).toMatchObject({ borderBottomWidth: StyleSheet.hairlineWidth });
      expect(within(r.getByTestId(id)).getByTestId('row-icon', { includeHiddenElements: true })).toBeTruthy();
    }
  });

  it('inside the join window the time stands on a gold-edged card', async () => {
    const now = Date.now();
    api.getSession.mockResolvedValue(session({ video_url: 'https://meet.example/room',
      start_at: new Date(now + 5 * 60_000).toISOString(), end_at: new Date(now + 35 * 60_000).toISOString() }) as never);
    const r = await open();
    await waitFor(() => r.getByTestId('calendar-join'));
    expect(within(r.getByTestId('calendar-when-card')).getByTestId('calendar-time-hero')).toBeTruthy();
  });
});

it('the pages take every colour from the theme', () => {
  for (const file of ['CalendarBookScreen.tsx', 'CalendarSessionScreen.tsx', 'calendarStyleC.tsx']) {
    expect(readFileSync(join(__dirname, '..', file), 'utf8')).not.toMatch(/#[0-9A-Fa-f]{6}\b|rgba?\(/);
  }
});
