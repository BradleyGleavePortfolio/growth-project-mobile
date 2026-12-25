/**
 * LO lens, round 2 of growth-project-mobile#1228: the coach's Events page with its own hooks and its own client, against a
 * server that follows the rules of growth-project-backend src/community/events (community-event-state-machine.ts:64-86,
 * community-events.service.ts:337-480). Each step that is offered is taken; an event that is over can be ended; what belongs
 * to one event never stands in the window of the next.
 */
import React from 'react';
import { Platform } from 'react-native';
import { act, fireEvent, render, type RenderResult } from '@testing-library/react-native';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';

jest.mock('@expo/vector-icons', () => ({ Ionicons: () => null }));
jest.mock('../../../theme/useTheme', () => ({ useTheme: () => ({ colorScheme: 'light', semanticColors: jest.requireActual('../../../theme/tokens').lightTokens }) }));
jest.mock('@react-native-community/datetimepicker', () => ({ __esModule: true, default: () => null }));
jest.mock('react-native-safe-area-context', () => require('react-native-safe-area-context/jest/mock').default);
jest.mock('@react-navigation/native', () => ({ useNavigation: () => ({ navigate: jest.fn(), goBack: jest.fn() }), useFocusEffect: () => undefined }));
const mockWs = '11111111-1111-4111-8111-111111111111';
const mockCoach = '22222222-2222-4222-8222-222222222222';
jest.mock('../../../hooks/useCurrentUser', () => ({ useCurrentUser: () => ({ id: mockCoach, name: 'Sam' }) }));
jest.mock('../../../hooks/useCommunity', () => ({ useCommunityMe: () => ({ data: { workspace_id: mockWs } }) }));

type Row = { id: string; title: string; state: string; external_url: string | null; reflected_at: string | null };
const mockDb: { rows: Row[]; asked: string[]; refused: string[]; hold: Promise<void> | null } = { rows: [], asked: [], refused: [], hold: null };
const mockNext: Record<string, string[]> = { scheduled: ['tomorrow', 'live', 'replay'], tomorrow: ['live', 'replay'], live: ['replay'], replay: ['reflected'], reflected: [] };
const mockView = (r: Row) => ({
  id: r.id, workspace_id: mockWs, cohort_id: null, created_by_user_id: mockCoach, title: r.title, description: null, state: r.state,
  starts_at: '2026-12-20T18:00:00.000Z', ends_at: null, external_url: r.external_url, reflected_at: r.reflected_at, canceled: false,
  rsvp_counts: { going: 0, maybe: 0, declined: 0, attended: 0, missed: 0 }, viewer_rsvp_status: null,
  created_at: '2026-12-01T18:00:00.000Z', updated_at: '2026-12-01T18:00:00.000Z',
});
const mockRefuse = (code: string): never => {
  mockDb.refused.push(code);
  const { AxiosError } = jest.requireActual('axios');
  throw new AxiosError(code, 'ERR_BAD_REQUEST', undefined, undefined, { status: 400, data: { code } });
};
const mockRowOf = (url: string) => mockDb.rows.find((r) => url.includes(r.id)) as Row;
jest.mock('../../../services/api', () => ({
  __esModule: true,
  default: {
    get: async () => ({ data: { events: mockDb.rows.map(mockView), next_before: null } }),
    patch: async (url: string, body: { state: string }) => {
      const r = mockRowOf(url);
      mockDb.asked.push(`${r.title}: ${body.state}`);
      if (mockDb.hold) await mockDb.hold;
      if (body.state !== r.state) {
        if (!mockNext[r.state].includes(body.state)) mockRefuse('illegal_transition');
        if (body.state === 'replay' && !r.external_url) mockRefuse('replay_requires_link');
        r.state = body.state;
      }
      return { data: { event: mockView(r) } };
    },
    post: async (url: string, body: { replay_url?: string }) => {
      const r = mockRowOf(url);
      mockDb.asked.push(`${r.title}: ${url.split('/').pop()} ${body.replay_url ?? ''}`.trim());
      if (mockDb.hold) await mockDb.hold;
      if (url.endsWith('/replay')) {
        if (r.state !== 'replay' && !mockNext[r.state].includes('replay')) mockRefuse('illegal_transition');
        r.external_url = body.replay_url as string; r.state = 'replay';
      } else {
        if (!mockNext[r.state].includes('reflected')) mockRefuse('illegal_transition');
        r.state = 'reflected'; r.reflected_at = '2026-12-21T18:00:00.000Z';
      }
      return { data: { event: mockView(r) } };
    },
  },
}));

import CoachCommunityEventsScreen from '../CoachCommunityEventsScreen';

const MEETING = 'https://zoom.us/j/5551234567';
const RECORDING = 'https://youtu.be/recording1';
const A = '33333333-3333-4333-8333-333333333333', B = '44444444-4444-4444-8444-444444444444';
const row = (id: string, title: string, state: string, external_url: string | null): Row => ({ id, title, state, external_url, reflected_at: null });
const settle = () => act(async () => { for (let i = 0; i < 12; i += 1) await new Promise((r) => setTimeout(r, 0)); });
const P = 'coach-community-events-';
let qc: QueryClient;
const page = async () => {
  qc = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity }, mutations: { retry: false, gcTime: Infinity } } });
  const view = await render(<QueryClientProvider client={qc}><CoachCommunityEventsScreen /></QueryClientProvider>);
  await settle();
  return view;
};
const open = async (view: RenderResult, id = A) => { await fireEvent.press(view.getByTestId(`coach-community-event-row-${id}`)); await settle(); };
const tap = async (view: RenderResult, id: string) => { await fireEvent.press(view.getByTestId(P + id)); await settle(); };
const type = async (view: RenderResult, link: string) => { await fireEvent.changeText(view.getByTestId(`${P}replay-input`), link); };
const has = (view: RenderResult, id: string) => view.queryByTestId(P + id) !== null;
beforeEach(() => { Object.assign(mockDb, { rows: [], asked: [], refused: [], hold: null }); jest.replaceProperty(Platform, 'OS', 'android'); });
afterEach(() => { jest.restoreAllMocks(); qc.clear(); });

describe('an event that is over is ended', () => {
  it('J1 live, with the link it was scheduled with and no recording: two steps, none refused', async () => {
    mockDb.rows = [row(A, 'Q and A', 'live', MEETING)];
    const view = await page();
    await open(view); await tap(view, 'advance');
    expect(has(view, 'manage-close')).toBe(false);
    expect(view.getByText('Moved to Replay available.')).toBeTruthy();
    await open(view); await tap(view, 'reflect'); await tap(view, 'reflect-confirm-action');
    expect(mockDb).toMatchObject({ asked: ['Q and A: replay', 'Q and A: reflect'], refused: [], rows: [{ state: 'reflected', external_url: MEETING }] });
    await open(view);
    expect(view.getByText('This event is reflected and closed.')).toBeTruthy();
    expect(['advance', 'reflect', 'attach-replay'].filter((id) => has(view, id))).toEqual([]);
  });
  it.each([null, MEETING])('J2 live, its own link %s, with a recording: the recording is the replay, then the recap', async (own) => {
    mockDb.rows = [row(A, 'Q and A', 'live', own)];
    const view = await page();
    await open(view); await type(view, RECORDING); await tap(view, 'attach-replay');
    expect(view.getByText('Replay attached.')).toBeTruthy();
    await open(view);
    expect(view.getByTestId(`${P}replay-input`).props.value).toBe('');
    await tap(view, 'reflect'); await tap(view, 'reflect-confirm-action');
    expect(mockDb).toMatchObject({ refused: [], rows: [{ state: 'reflected', external_url: RECORDING }] });
  });
});

const EVERY = ['scheduled', 'tomorrow', 'live', 'replay', 'reflected'].flatMap((state) => [[state, null], [state, MEETING]] as [string, string | null][]);
it.each(EVERY.filter(([state, link]) => state !== 'replay' || link))('J3 %s, its own link %s: the server takes each step that stands there', async (state, link) => {
  for (const step of ['advance', 'attach-replay', 'reflect']) {
    Object.assign(mockDb, { rows: [row(A, 'Q and A', state, link)], asked: [] });
    const view = await page();
    await open(view);
    if (has(view, step)) {
      if (step === 'attach-replay') await type(view, RECORDING);
      await tap(view, step);
      if (step === 'reflect') await tap(view, 'reflect-confirm-action');
      expect(mockDb.asked).toHaveLength(1);
      expect(mockDb.refused).toEqual([]);
    }
    await view.unmount();
  }
});

describe('what belongs to one event, and the window of the next', () => {
  const two = async () => { mockDb.rows = [row(A, 'First', 'live', null), row(B, 'Second', 'live', null)]; return page(); };
  it.each(['Done', 'the Back key'])('J4 a link typed for the first and left by %s is never sent for the second', async (how) => {
    const view = await two();
    await open(view, A); await type(view, RECORDING);
    if (how === 'Done') await tap(view, 'manage-close');
    else { await act(async () => { view.getByTestId(`${P}manage-modal`).props.onRequestClose(); }); await settle(); }
    await open(view, B);
    expect(view.getByTestId(`${P}replay-input`).props.value).toBe('');
    await tap(view, 'attach-replay');
    expect(mockDb.asked).toEqual([]);
    expect(mockDb.rows[1]).toMatchObject({ state: 'live', external_url: null });
  });
  const late = async (then: (go: () => void, stop: (e: Error) => void) => void) => {
    const view = await two();
    let go: () => void = () => undefined, stop: (e: Error) => void = () => undefined;
    mockDb.hold = new Promise<void>((yes, no) => { go = yes; stop = no; });
    await open(view, A); await type(view, RECORDING); await tap(view, 'attach-replay');
    await tap(view, 'manage-close'); await open(view, B);
    await type(view, 'https://youtu.be/second');
    then(go, stop); await settle();
    return view;
  };
  it('J5 the first one is still on its way and then fails: its error is not said in the window of the second', async () => {
    const view = await late((_go, stop) => stop(new Error('offline')));
    expect({ window: has(view, 'manage-close'), error: has(view, 'manage-error') }).toEqual({ window: true, error: false });
  });
  it('J6 the first one is still on its way and then arrives: the window of the second stays, with its link', async () => {
    const view = await late((go) => go());
    expect(mockDb.rows.map((r) => r.state)).toEqual(['replay', 'live']);
    expect({ window: has(view, 'manage-close'), typed: view.queryByTestId(`${P}replay-input`)?.props.value }).toEqual({ window: true, typed: 'https://youtu.be/second' });
  });
});
