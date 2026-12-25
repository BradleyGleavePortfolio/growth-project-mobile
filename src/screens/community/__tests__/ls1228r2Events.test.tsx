/**
 * LS lens, round 2 of growth-project-mobile#1228: the coach's Events page with its real hooks and its real client, against a
 * stand-in for the server's rules (growth-project-backend src/community/events/community-event-state-machine.ts:64-86 and
 * community-events.service.ts, update, attachReplay, reflect). Every step the page offers is taken, and what is sent is kept.
 */
import React from 'react';
import { Platform } from 'react-native';
import { act, fireEvent, render, type RenderResult } from '@testing-library/react-native';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';

jest.mock('../../../theme/useTheme', () => ({ useTheme: () => ({ colorScheme: 'light', semanticColors: jest.requireActual('../../../theme/tokens').lightTokens }) }));
jest.mock('@react-native-community/datetimepicker', () => ({ __esModule: true, default: () => null }));
jest.mock('react-native-safe-area-context', () => require('react-native-safe-area-context/jest/mock').default);
jest.mock('@react-navigation/native', () => ({ useNavigation: () => ({ navigate: jest.fn(), goBack: jest.fn() }), useFocusEffect: () => undefined }));
jest.mock('../../../hooks/useCurrentUser', () => ({ useCurrentUser: () => ({ id: '22222222-2222-4222-8222-222222222222', name: 'Sam' }) }));
jest.mock('../../../hooks/useCommunity', () => ({ useCommunityMe: () => ({ data: { workspace_id: '11111111-1111-4111-8111-111111111111' } }) }));
jest.mock('../../../utils/idempotency', () => ({ ...jest.requireActual('../../../utils/idempotency'), generateIdempotencyKey: () => 'key' }));

type Row = { id: string; state: string; external_url: string | null; reflected_at: string | null };
const mockServer = { rows: [] as Row[], sent: [] as unknown[][], refused: [] as string[], wait: null as Promise<void> | null };
jest.mock('../../../services/api', () => {
  const NEXT: Record<string, string[]> = { scheduled: ['tomorrow', 'live', 'replay'], tomorrow: ['live', 'replay'], live: ['replay'], replay: ['reflected'], reflected: [] };
  const no = (code: string) => { mockServer.refused.push(code); throw Object.assign(new Error('Request failed'), { isAxiosError: true, response: { status: 400, data: { code } } }); };
  const link = (url: string) => (url.startsWith('https://') ? url : no('invalid_link'));
  const one = (url: string) => mockServer.rows.find((r) => r.id === url.split('/')[3])!;
  const answer = (row: Row) => ({ data: { event: { ...row } } });
  return {
    __esModule: true,
    default: {
      get: async () => ({ data: { events: mockServer.rows.map((r) => ({ ...r })), next_before: null } }),
      patch: async (url: string, body: { state?: string; live_url?: string }) => {
        const row = one(url);
        mockServer.sent.push(['PATCH', row.id, body]);
        await mockServer.wait;
        if (body.state !== undefined && body.state !== row.state) {
          if (!NEXT[row.state].includes(body.state)) no('illegal_transition');
          if (body.state === 'replay' && !(body.live_url ?? row.external_url)) no('replay_requires_link');
          row.state = body.state;
          if (body.state === 'reflected') row.reflected_at = new Date().toISOString();
        }
        return answer(row);
      },
      post: async (url: string, body: { replay_url?: string }) => {
        const row = one(url);
        mockServer.sent.push([url.split('/')[4], row.id, body]);
        await mockServer.wait;
        if (url.endsWith('/replay')) {
          if (row.state !== 'replay' && !NEXT[row.state].includes('replay')) no('illegal_transition');
          row.external_url = link(body.replay_url!);
          row.state = 'replay';
        } else {
          if (!NEXT[row.state].includes('reflected')) no('illegal_transition');
          row.state = 'reflected'; row.reflected_at = new Date().toISOString();
        }
        return answer(row);
      },
    },
  };
});

import Here from '../CoachCommunityEventsScreen';
import Main from '../MainCoachCommunityEventsScreen';

const A = '33333333-3333-4333-8333-333333333333';
const B = '44444444-4444-4444-8444-444444444444';
const MEET = 'https://zoom.us/j/5551234567';
const REC = 'https://example.com/recording';
const row = (id: string, state: string, external_url: string | null) => ({
  id, workspace_id: '11111111-1111-4111-8111-111111111111', cohort_id: null, created_by_user_id: '22222222-2222-4222-8222-222222222222', title: `Event ${id[0]}`, description: null, state,
  starts_at: '2026-12-20T18:00:00.000Z', ends_at: null, external_url, reflected_at: null, canceled: false,
  rsvp_counts: { going: 0, maybe: 0, declined: 0, attended: 0, missed: 0 }, viewer_rsvp_status: null, created_at: '2026-12-01T18:00:00.000Z', updated_at: '2026-12-01T18:00:00.000Z',
});
const settle = (ms = 40) => act(async () => { await new Promise((done) => setTimeout(done, ms)); });
const id = (name: string) => `coach-community-events-${name}`;
let client: QueryClient;
jest.setTimeout(30000);
async function open(Page: React.ComponentType = Here) {
  client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity }, mutations: { retry: false, gcTime: Infinity } } });
  const view = await render(<QueryClientProvider client={client}><Page /></QueryClientProvider>);
  await settle();
  return view;
}
const tap = async (view: RenderResult, testID: string) => { await fireEvent.press(view.getByTestId(testID)); await settle(); };
const type = async (view: RenderResult, text: string) => { await fireEvent.changeText(view.getByTestId(id('replay-input')), text); await settle(5); };
const box = (view: RenderResult) => view.getByTestId(id('replay-input')).props.value;
const error = (view: RenderResult) => view.queryByTestId(id('manage-error'))?.props.children ?? null;

const os = Platform.OS;
const as = (name: string) => Object.defineProperty(Platform, 'OS', { configurable: true, get: () => name });
beforeEach(() => Object.assign(mockServer, { rows: [], sent: [], refused: [], wait: null }));
afterEach(() => { as(os); });

/** The green button as long as there is one; where there is none, the box with a link. */
async function walk(view: RenderResult) {
  const seen: string[] = [];
  for (let i = 0; i < 6 && mockServer.rows[0].state !== 'reflected'; i += 1) {
    await tap(view, `coach-community-event-row-${A}`);
    const step = view.queryByTestId(id('advance'));
    if (step) { seen.push(step.props.accessibilityLabel); await tap(view, id('advance')); }
    else { seen.push('Attach replay'); await type(view, REC); await tap(view, id('attach-replay')); }
    expect(view.queryByTestId(id('manage-close'))).toBeNull(); // the window has closed with its answer
  }
  return seen;
}

describe.each(['ios', 'android'])('%s: every event can be brought to its end, and the server refuses no step the page offers', (name) => {
  it.each([
    ['scheduled', MEET, ['Advance to Tomorrow', 'Advance to Live now', 'Advance to Replay available', 'Advance to Recap posted']],
    ['scheduled', null, ['Advance to Tomorrow', 'Advance to Live now', 'Attach replay', 'Advance to Recap posted']],
    ['tomorrow', MEET, ['Advance to Live now', 'Advance to Replay available', 'Advance to Recap posted']],
    ['live', MEET, ['Advance to Replay available', 'Advance to Recap posted']],
    ['live', null, ['Attach replay', 'Advance to Recap posted']],
    ['replay', REC, ['Advance to Recap posted']],
  ])('from %s, link %s', async (state, link, steps) => {
    as(name);
    mockServer.rows = [row(A, state, link)];
    const view = await open();
    expect(await walk(view)).toEqual(steps);
    expect(mockServer.refused).toEqual([]);
    expect(mockServer.rows[0].state).toBe('reflected');
    await tap(view, `coach-community-event-row-${A}`);
    expect(['advance', 'replay-input', 'attach-replay', 'reflect'].filter((part) => view.queryByTestId(id(part)))).toEqual([]);
  });
});

it('Android: a live event with its own link is ended with "Reflect (close)" too, after its question', async () => {
  as('android');
  mockServer.rows = [row(A, 'live', MEET)];
  const view = await open();
  await tap(view, `coach-community-event-row-${A}`);
  expect(view.queryByTestId(id('reflect'))).toBeNull();
  await tap(view, id('advance'));
  await tap(view, `coach-community-event-row-${A}`);
  await tap(view, id('reflect')); await tap(view, id('reflect-confirm-action'));
  expect([mockServer.rows[0].state, mockServer.refused]).toEqual(['reflected', []]);
});

it('the same taps on main and here send the same, on an event that has its link and by the box on one that has none', async () => {
  const sent: unknown[] = [];
  for (const Page of [Main, Here]) {
    for (const [state, link] of [['scheduled', MEET], ['tomorrow', MEET], ['live', MEET], ['replay', REC]] as const) {
      Object.assign(mockServer, { rows: [row(A, state, link)], sent: [], refused: [] });
      const view = await open(Page); await walk(view); sent.push([Page === Main ? 'main' : 'here', state, mockServer.sent]); await view.unmount();
    }
    for (const state of ['scheduled', 'tomorrow', 'live', 'replay']) {
      Object.assign(mockServer, { rows: [row(A, state, null)], sent: [], refused: [] });
      const view = await open(Page); await tap(view, `coach-community-event-row-${A}`); await type(view, ` ${REC} `); await tap(view, id('attach-replay'));
      sent.push([Page === Main ? 'main' : 'here', `${state}, box`, mockServer.sent]); await view.unmount();
    }
  }
  const of = (where: string) => sent.filter((s) => (s as unknown[])[0] === where).map((s) => (s as unknown[]).slice(1));
  expect(of('here')).toEqual(of('main'));
  expect(of('here')).toHaveLength(8);
  expect(of('here')[2]).toEqual(['live', [['PATCH', A, { state: 'replay' }], ['PATCH', A, { state: 'reflected' }]]]);
  expect(of('here')[6]).toEqual(['live, box', [['replay', A, { replay_url: REC }]]]);
});

it('a link typed for one event is never sent for the next, nor for a third, and an own link goes to its own event', async () => {
  const C = '55555555-5555-4555-8555-555555555555';
  mockServer.rows = [row(A, 'live', null), row(B, 'live', MEET), row(C, 'scheduled', null)];
  const view = await open();
  await tap(view, `coach-community-event-row-${A}`); await type(view, REC); await tap(view, id('manage-close'));
  for (const next of [B, C]) {
    await tap(view, `coach-community-event-row-${next}`);
    expect([box(view), error(view)]).toEqual(['', null]);
    await tap(view, id('attach-replay'));
    expect(mockServer.sent).toEqual([]);
    await tap(view, id('manage-close'));
  }
  await tap(view, `coach-community-event-row-${B}`); await type(view, 'https://example.com/b'); await tap(view, id('attach-replay'));
  expect(mockServer.sent).toEqual([['replay', B, { replay_url: 'https://example.com/b' }]]);
  await tap(view, `coach-community-event-row-${A}`);
  expect(box(view)).toBe('');
});

it('a refused link and its error stay with their event when it opens again, and are gone on the next one', async () => {
  mockServer.rows = [row(A, 'live', null), row(B, 'live', null)];
  const view = await open();
  await tap(view, `coach-community-event-row-${A}`); await type(view, 'zoom'); await tap(view, id('attach-replay'));
  expect(mockServer.refused).toEqual(['invalid_link']);
  expect([box(view), typeof error(view)]).toEqual(['zoom', 'string']);
  await tap(view, id('manage-close')); await tap(view, `coach-community-event-row-${A}`);
  expect([box(view), typeof error(view)]).toEqual(['zoom', 'string']);
  await tap(view, id('manage-close')); await tap(view, `coach-community-event-row-${B}`);
  expect([box(view), error(view)]).toEqual(['', null]);
});

it('a list that is read again under the open window, with the event further on, takes nothing that is typed', async () => {
  mockServer.rows = [row(A, 'tomorrow', MEET)];
  const view = await open();
  await tap(view, `coach-community-event-row-${A}`); await type(view, REC);
  mockServer.rows[0].state = 'live';
  await act(async () => { await client.invalidateQueries(); }); await settle();
  expect(view.queryAllByText('Live now', { includeHiddenElements: true }).length).toBeGreaterThan(0); // the row behind the window has moved on
  expect(box(view)).toBe(REC);
  await tap(view, id('attach-replay'));
  expect([mockServer.rows[0].state, mockServer.rows[0].external_url, mockServer.refused]).toEqual(['replay', REC, []]);
});

it('NOTE: a link is typed on a live event with its own link, and the green button is tapped: what goes out', async () => {
  mockServer.rows = [row(A, 'live', MEET)];
  const view = await open();
  await tap(view, `coach-community-event-row-${A}`); await type(view, REC); await tap(view, id('advance'));
  expect(mockServer.sent).toEqual([['PATCH', A, { state: 'replay' }]]);
  expect(mockServer.rows[0].external_url).toBe(MEET); // the meeting's link, not what was typed
  await tap(view, `coach-community-event-row-${A}`);
  expect(box(view)).toBe(REC); // still there, and the server still takes it
  await tap(view, id('attach-replay'));
  expect([mockServer.rows[0].external_url, mockServer.refused]).toEqual([REC, []]);
});

it('LATE: a refusal that comes in when the next event is open says nothing there', async () => {
  let go: () => void = () => undefined;
  mockServer.rows = [row(A, 'live', null), row(B, 'live', null)];
  const view = await open();
  await tap(view, `coach-community-event-row-${A}`); await type(view, 'zoom');
  mockServer.wait = new Promise((done) => { go = done; });
  await tap(view, id('attach-replay')); await tap(view, id('manage-close')); await tap(view, `coach-community-event-row-${B}`);
  expect([box(view), error(view)]).toEqual(['', null]);
  await act(async () => { go(); }); await settle();
  expect(error(view)).toBeNull();
});
