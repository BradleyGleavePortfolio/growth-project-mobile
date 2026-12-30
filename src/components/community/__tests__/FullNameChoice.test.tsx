/**
 * NAMES-OPT-IN (the owner, 12-30: "if they opt in + agree to show their name"): a client's one yes or no to showing the full
 * name to the coach's other clients. FullNameRow on Community home, FullNameAsk at the first visit to a space for all of the
 * coach's clients, over the real hook and the real reads; only HTTP, the person and the theme are stood in.
 */
import React from 'react';
import { act, fireEvent, render } from '@testing-library/react-native';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';

const mockGet = jest.fn();
const mockPut = jest.fn();
jest.mock('../../../services/api', () => ({
  __esModule: true,
  default: { get: (...a: unknown[]) => mockGet(...a), put: (...a: unknown[]) => mockPut(...a), post: jest.fn(), patch: jest.fn(), delete: jest.fn() },
}));
const mockTheme = () => {
  const tokens = jest.requireActual('../../../theme/tokens');
  return { colors: jest.requireActual('../../../constants/colors').default, tokens: tokens.default, semanticColors: tokens.lightTokens, colorScheme: 'light', isDark: false };
};
jest.mock('../../../theme/useTheme', () => ({ useTheme: () => mockTheme() }));
jest.mock('../../../theme/ThemeProvider', () => ({ useTheme: () => mockTheme() }));
jest.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ top: 0, bottom: 24, left: 0, right: 0 }) }));
jest.mock('../../../hooks/useCurrentUser', () => ({ useCurrentUser: () => ({ id: 'me', name: 'Margaret Ellison', role: 'student' }) }));

import { FullNameAsk, FullNameRow, FULL_NAME_COPY } from '../FullNameChoice';
import { allAnswered } from '../../../testSupport/answers';

type Choice = { on: boolean; asked: boolean; first_name: string; full_name: string; mark: string };
const NAMES = { first_name: 'Margaret', full_name: 'Margaret Ellison' };
const answer = (on: boolean, asked = true, mark = 'coach-1'): Choice => ({ on, asked, ...NAMES, mark });
const me = (choice?: unknown) => ({
  feature_flag_state: 'enabled', workspace_id: '00000001-0000-4000-8000-000000000000', membership: null,
  unread: { cohort_messages: 0, dm_messages: 0, mentions: 0 },
  flags: { community_api: true, community_dm: true, community_realtime: false, community_push: false, community_telemetry: false },
  ...(choice === undefined ? {} : { full_name_choice: choice }),
});
const refused = (status: number) => Object.assign(new Error(`HTTP ${status}`), { isAxiosError: true, response: { status, data: {} } });
const later = <T,>() => { let go!: (v: T) => void; let fail!: (e: unknown) => void; const p = new Promise<T>((a, b) => { go = a; fail = b; }); return { p, go, fail }; };

let qc: QueryClient;
let stands: unknown; // what GET /community/me says now
beforeEach(() => {
  qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  mockGet.mockReset().mockImplementation(async (url: string) => { if (url !== '/community/me') throw new Error(url); return { data: me(stands) }; });
  mockPut.mockReset().mockImplementation(async (_url: string, body: { show: boolean }) => { stands = answer(body.show); return { data: stands }; });
});
afterEach(() => qc.clear());
/** The save's own answer first (it is no query), then every read asked because of it. */
const settle = async () => { await act(async () => {}); await allAnswered(qc); };
const draw = async (page: React.ReactElement, choice?: unknown) => {
  stands = choice;
  const r = await render(<QueryClientProvider client={qc}>{page}</QueryClientProvider>);
  await settle();
  return r;
};

describe('the row on Community home', () => {
  it.each([['an older server', undefined], ['nothing to choose', null], ['an answer not as agreed', { on: 'yes' }], ['an answer without its mark', { ...answer(false), mark: undefined }]])('%s: no row, and Community still loads', async (_what, choice) => {
    const r = await draw(<FullNameRow />, choice);
    expect(r.toJSON()).toBeNull();
    expect(qc.getQueryState(['community', 'me'])?.status).toBe('success');
  });

  it('off for a client who never answered: the switch is off and the row says which name others read', async () => {
    const r = await draw(<FullNameRow />, answer(false, false));
    expect(r.getByTestId('full-name-switch').props.value).toBe(false);
    expect(r.getByTestId('full-name-row-now')).toHaveTextContent('Other clients see “Margaret”.');
    expect(r.getByLabelText('Show my full name')).toBeTruthy();
  });

  it('a yes: the switch moves at once, the name changes only with the server\'s answer, one save for two taps, and the lists with names are read again', async () => {
    const r = await draw(<FullNameRow />, answer(false));
    qc.setQueryData(['community', 'space-members', 's'], { old: true });
    const wait = later<{ data: Choice }>();
    mockPut.mockReturnValueOnce(wait.p);
    await act(async () => { fireEvent.press(r.getByTestId('full-name-row-press')); });
    await act(async () => { fireEvent(r.getByTestId('full-name-switch'), 'valueChange', false); });
    expect(mockPut.mock.calls).toEqual([['/community/me/full-name', { show: true, mark: 'coach-1' }]]);
    expect(r.getByTestId('full-name-switch').props.value).toBe(true);
    expect(r.getByTestId('full-name-row-now')).toHaveTextContent('Other clients see “Margaret”.');
    await act(async () => { wait.go({ data: answer(true) }); });
    await settle();
    expect(r.getByTestId('full-name-row-now')).toHaveTextContent('Other clients see “Margaret Ellison” in spaces open to all of them.');
    expect(qc.getQueryState(['community', 'space-members', 's'])?.isInvalidated).toBe(true);
  });

  it('a no after a yes is saved the same way', async () => {
    const r = await draw(<FullNameRow />, answer(true));
    await act(async () => { fireEvent(r.getByTestId('full-name-switch'), 'valueChange', false); });
    await settle();
    expect(mockPut.mock.calls).toEqual([['/community/me/full-name', { show: false, mark: 'coach-1' }]]);
    expect(r.getByTestId('full-name-switch').props.value).toBe(false);
    expect(r.getByTestId('full-name-row-now')).toHaveTextContent('Other clients see “Margaret”.');
  });

  it.each([[true, 'Other clients see “Margaret Ellison” in spaces open to all of them.'], [false, 'Other clients see “Margaret”.']])(
    'a save that fails (it stood at %s): the switch goes back, the row says so, and the next tap tries again', async (stood, now) => {
      const r = await draw(<FullNameRow />, answer(stood));
      mockPut.mockRejectedValueOnce(refused(503));
      await act(async () => { fireEvent(r.getByTestId('full-name-switch'), 'valueChange', !stood); });
      await settle();
      expect(r.getByTestId('full-name-switch').props.value).toBe(stood);
      expect(r.getByTestId('full-name-row-now')).toHaveTextContent(now);
      expect(r.getByTestId('full-name-row-problem')).toHaveTextContent('Could not save your preference. Try again.');
      await act(async () => { fireEvent(r.getByTestId('full-name-switch'), 'valueChange', !stood); });
      await settle();
      expect(r.queryByTestId('full-name-row-problem')).toBeNull();
      expect(r.getByTestId('full-name-switch').props.value).toBe(!stood);
    });

  it('a save the server took and whose answer was lost: the server is asked, and nothing says it failed', async () => {
    const r = await draw(<FullNameRow />, answer(true));
    mockPut.mockImplementationOnce(async () => { stands = answer(false); throw refused(504); });
    await act(async () => { fireEvent(r.getByTestId('full-name-switch'), 'valueChange', false); });
    await settle();
    expect(r.getByTestId('full-name-switch').props.value).toBe(false);
    expect(r.queryByTestId('full-name-row-problem')).toBeNull();
  });
});

/** The coach changed on the server: the old answer is gone, and an answer to the old question is refused. */
const newCoach = () => {
  stands = answer(false, false, 'coach-2');
  mockPut.mockImplementation(async (_url: string, body: { show: boolean; mark: string }) => {
    if (body.mark !== 'coach-2') throw refused(404);
    stands = answer(body.show, true, body.mark);
    return { data: stands };
  });
};

it('the row, with another coach since: the tap counts for nobody, the switch goes back, and the next tap is about the new coach', async () => {
  const r = await draw(<FullNameRow />, answer(false));
  newCoach();
  await act(async () => { fireEvent(r.getByTestId('full-name-switch'), 'valueChange', true); });
  await settle();
  expect(r.getByTestId('full-name-switch').props.value).toBe(false);
  expect(r.getByTestId('full-name-row-now')).toHaveTextContent('Other clients see “Margaret”.');
  expect(r.getByTestId('full-name-row-problem')).toBeTruthy();
  await act(async () => { fireEvent(r.getByTestId('full-name-switch'), 'valueChange', true); });
  await settle();
  expect(mockPut.mock.calls.map((c) => c[1])).toEqual([{ show: true, mark: 'coach-1' }, { show: true, mark: 'coach-2' }]);
  expect(r.getByTestId('full-name-switch').props.value).toBe(true);
});

describe('the question at the first visit to a space for all of the coach\'s clients', () => {
  const done = jest.fn();
  beforeEach(() => done.mockReset());

  it.each([['answered on any phone', answer(false)], ['answered yes', answer(true)], ['an older server', undefined], ['nothing to choose', null]])('%s: not asked', async (_what, choice) => {
    expect((await draw(<FullNameAsk onDone={done} />, choice)).toJSON()).toBeNull();
  });

  it('asks with the name others read now and the full name it would show', async () => {
    const r = await draw(<FullNameAsk onDone={done} />, answer(false, false));
    expect(r.getByTestId('full-name-ask-now').props.accessibilityLabel).toBe('Other clients see Margaret');
    expect(r.getByText(FULL_NAME_COPY.body('Margaret Ellison'))).toBeTruthy();
    expect(mockPut).not.toHaveBeenCalled();
  });

  it.each([
    ['Keep first name', (r: Awaited<ReturnType<typeof draw>>) => fireEvent.press(r.getByTestId('full-name-ask-keep'))],
    ['Android\'s Back', (r: Awaited<ReturnType<typeof draw>>) => fireEvent(r.getByTestId('full-name-ask-modal'), 'requestClose')],
    ['a tap outside', (r: Awaited<ReturnType<typeof draw>>) => fireEvent.press(r.getByTestId('full-name-ask-scrim', { includeHiddenElements: true }))],
  ])('%s keeps the first name, is remembered as the answer, and never waits for the server', async (_what, press) => {
    const r = await draw(<FullNameAsk onDone={done} />, answer(false, false));
    mockPut.mockReturnValueOnce(later().p);
    await act(async () => { press(r); });
    expect(done).toHaveBeenCalledTimes(1);
    expect(mockPut.mock.calls).toEqual([['/community/me/full-name', { show: false, mark: 'coach-1' }]]);
  });

  it('Show my full name waits for the server; a failure stays on the sheet with the reason, and the next tap can keep the first name', async () => {
    const r = await draw(<FullNameAsk onDone={done} />, answer(false, false));
    const wait = later<{ data: Choice }>();
    mockPut.mockReturnValueOnce(wait.p);
    await act(async () => { fireEvent.press(r.getByTestId('full-name-ask-show')); });
    expect(done).not.toHaveBeenCalled();
    await act(async () => { wait.fail(refused(500)); });
    await settle();
    expect(done).not.toHaveBeenCalled();
    expect(r.getByTestId('full-name-ask-problem')).toHaveTextContent('Could not save your preference. Try again.');
    await act(async () => { fireEvent.press(r.getByTestId('full-name-ask-show')); });
    await settle();
    expect(done).toHaveBeenCalledTimes(1);
    expect(mockPut.mock.calls.map((c) => c[1])).toEqual([{ show: true, mark: 'coach-1' }, { show: true, mark: 'coach-1' }]);
  });
});

describe('the question and a change of coach', () => {
  it.each([['a tap on Show my full name', async (r: Awaited<ReturnType<typeof draw>>) => { fireEvent.press(r.getByTestId('full-name-ask-show')); }], ['the next read', async () => { await qc.refetchQueries(); }]])(
    'the sheet is open, the coach changes, then %s: nothing is said for the new coach, and the sheet goes', async (_what, then) => {
      const r = await draw(<FullNameAsk onDone={() => {}} />, answer(false, false));
      expect(r.getByTestId('full-name-ask')).toBeTruthy();
      newCoach();
      await act(async () => { await then(r); });
      await settle();
      expect(r.toJSON()).toBeNull();
      expect(stands).toEqual(answer(false, false, 'coach-2'));
    });

  it('answered for an earlier coach: asked again at the next visit, and the answer is about the new coach', async () => {
    const before = await draw(<FullNameAsk onDone={() => {}} />, answer(true));
    expect(before.toJSON()).toBeNull();
    await before.unmount();
    newCoach();
    await act(async () => { await qc.refetchQueries({ type: 'all' }); });
    const r = await draw(<FullNameAsk onDone={() => {}} />, stands);
    await act(async () => { fireEvent.press(r.getByTestId('full-name-ask-keep')); });
    await settle();
    expect(mockPut.mock.calls).toEqual([['/community/me/full-name', { show: false, mark: 'coach-2' }]]);
  });
});

it('the words: no "we", "us" or "our", no exclamation mark', () => {
  const said = Object.values(FULL_NAME_COPY).map((w) => (typeof w === 'string' ? w : w('Margaret'))).join(' ');
  expect(said).not.toMatch(/\b(we|us|our)\b|!/i);
});
