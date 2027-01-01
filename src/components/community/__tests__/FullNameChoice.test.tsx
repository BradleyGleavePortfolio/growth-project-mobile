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
import { communityKeys } from '../../../hooks/useCommunity';
import { queryClient } from '../../../services/queryClient';
import { allAnswered, drawn } from '../../../testSupport/answers';

type Choice = { on: boolean; asked: boolean; first_name: string; full_name: string; mark: string };
const NAMES = { first_name: 'Margaret', full_name: 'Margaret Ellison' };
const answer = (on: boolean, asked = true, mark = 'coach-1'): Choice => ({ on, asked, ...NAMES, mark });
const me = (choice?: unknown) => ({
  feature_flag_state: 'enabled', workspace_id: '00000001-0000-4000-8000-000000000000', membership: null,
  unread: { cohort_messages: 0, dm_messages: 0, mentions: 0 },
  flags: { community_api: true, community_dm: true, community_realtime: false, community_push: false, community_telemetry: false },
  ...(choice === undefined ? {} : { full_name_choice: choice }),
});
const SOON = { timeout: 10_000 }; // the wait of a save, and of the look at the server after one that failed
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
    await drawn(qc);
    expect(mockPut.mock.calls).toEqual([['/community/me/full-name', { show: true, mark: 'coach-1' }, SOON]]);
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
    expect(mockPut.mock.calls).toEqual([['/community/me/full-name', { show: false, mark: 'coach-1' }, SOON]]);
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
    expect(mockPut.mock.calls).toEqual([['/community/me/full-name', { show: false, mark: 'coach-1' }, SOON]]);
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

type Drawn = Awaited<ReturnType<typeof draw>>;
const asks = (r: Drawn) => !!r.queryByTestId('full-name-ask', { includeHiddenElements: true });
const tapShow = (r: Drawn) => act(async () => { fireEvent.press(r.getByTestId('full-name-ask-show')); });
const turnRow = (r: Drawn, on: boolean) => act(async () => { fireEvent(r.getByTestId('full-name-switch', { includeHiddenElements: true }), 'valueChange', on); });
const problemOf = (r: Drawn) => r.queryByTestId('full-name-row-problem');
const sent = () => mockPut.mock.calls.map((c) => c[1].show);
/** Community home with a space for all clients over it, as the two stand in the app. */
function Pages() {
  const [asked, setAsked] = React.useState(false);
  return <><FullNameRow />{asked ? null : <FullNameAsk onDone={() => setAsked(true)} />}</>;
}

describe('a slow line', () => {
  it.each([
    ['Android\'s Back', (r: Drawn) => fireEvent(r.getByTestId('full-name-ask-modal'), 'requestClose')],
    ['a tap outside', (r: Drawn) => fireEvent.press(r.getByTestId('full-name-ask-scrim', { includeHiddenElements: true }))],
  ])('%s closes the sheet while a yes is on its way: the yes goes on, no "no" follows, and the row says what came of it', async (_what, press) => {
    const r = await draw(<Pages />, answer(false, false));
    const wait = later<{ data: Choice }>();
    mockPut.mockReturnValueOnce(wait.p);
    await tapShow(r);
    await act(async () => { press(r); });
    await drawn(qc);
    expect(asks(r)).toBe(false);
    expect(r.getByTestId('full-name-switch').props.value).toBe(true);
    await act(async () => { wait.fail(refused(500)); });
    await settle();
    expect(sent()).toEqual([true]);
    expect(problemOf(r)).toBeTruthy();
    expect(r.getByTestId('full-name-switch').props.value).toBe(false);
    await turnRow(r, true);
    await settle();
    expect(problemOf(r)).toBeNull();
    expect(r.getByTestId('full-name-row-now')).toHaveTextContent('Other clients see “Margaret Ellison” in spaces open to all of them.');
  });

  it('a save that failed looks at the server once, and no longer than the save itself', async () => {
    qc.setDefaultOptions({ queries: { retry: 2, retryDelay: 1 } });
    const r = await draw(<FullNameAsk onDone={() => {}} />, answer(false, false));
    mockGet.mockClear().mockRejectedValue(new Error('Network Error'));
    mockPut.mockRejectedValueOnce(new Error('Network Error'));
    await tapShow(r);
    await settle();
    expect(r.getByTestId('full-name-ask-problem')).toBeTruthy();
    expect(mockGet.mock.calls).toEqual([['/community/me', SOON]]);
  });

  it('"Keep first name" that never arrived says nothing: the first name stands as they wanted', async () => {
    const r = await draw(<Pages />, answer(false, false));
    mockPut.mockRejectedValueOnce(refused(503));
    await act(async () => { fireEvent.press(r.getByTestId('full-name-ask-keep')); });
    await settle();
    expect(sent()).toEqual([false]);
    expect(problemOf(r)).toBeNull();
  });

  it.each([['before the save', true, true], ['during the save', false, true], ['during a save whose own answer is lost', false, false]])('a read that left %s and answers last does not put the old answer back', async (_when, before, heard) => {
    const r = await draw(<FullNameRow />, answer(false));
    const read = later<{ data: unknown }>(); const save = later<{ data: Choice }>();
    mockGet.mockReturnValueOnce(read.p);
    mockPut.mockReturnValueOnce(save.p);
    const leaves = () => act(async () => { void qc.refetchQueries(); });
    if (before) await leaves();
    await turnRow(r, true);
    if (!before) await leaves();
    stands = answer(true);
    await act(async () => { if (heard) save.go({ data: answer(true) }); else save.fail(refused(504)); });
    await act(async () => { read.go({ data: me(answer(false)) }); });
    await settle();
    expect(r.getByTestId('full-name-switch').props.value).toBe(true);
    expect(r.getByTestId('full-name-row-now')).toHaveTextContent('Other clients see “Margaret Ellison” in spaces open to all of them.');
  });
});

describe('two pages, two phones, two people', () => {
  it('a no from the sheet and a yes from the row at once: one after the other, and the last one stands', async () => {
    const r = await draw(<Pages />, answer(false, false));
    const no = later<{ data: Choice }>();
    mockPut.mockReturnValueOnce(no.p);
    await act(async () => {
      fireEvent.press(r.getByTestId('full-name-ask-keep'));
      fireEvent(r.getByTestId('full-name-switch', { includeHiddenElements: true }), 'valueChange', true);
    });
    expect(sent()).toEqual([false]);
    await act(async () => { no.go({ data: answer(false) }); });
    await settle();
    expect(sent()).toEqual([false, true]);
    expect(r.getByTestId('full-name-switch').props.value).toBe(true);
    expect(stands).toEqual(answer(true));
  });

  it('kept in one space, then another space before the server has answered: not asked twice', async () => {
    const r = await draw(<FullNameAsk key="one" onDone={() => {}} />, answer(false, false));
    const wait = later<{ data: Choice }>();
    mockPut.mockReturnValueOnce(wait.p);
    await act(async () => { fireEvent.press(r.getByTestId('full-name-ask-keep')); });
    await r.rerender(<QueryClientProvider client={qc}><FullNameAsk key="two" onDone={() => {}} /></QueryClientProvider>);
    await settle();
    expect(asks(r)).toBe(false);
    await act(async () => { wait.go({ data: answer(false) }); });
    await settle();
    expect(asks(r)).toBe(false);
    expect(sent()).toEqual([false]);
  });

  it.each([
    ['answered yes on another phone: not asked', answer(true), false],
    ['still not answered: asked', answer(false, false), true],
    ['another coach since: asked about that one', answer(false, false, 'coach-2'), true],
    ['no answer from the server: not asked on this visit', null, false],
  ])('the last read is from before this visit, %s', async (_what, now, asked) => {
    qc.setQueryData(['community', 'me'], me(answer(false, false)), { updatedAt: Date.now() - 1000 });
    const read = later<{ data: unknown }>();
    mockGet.mockReturnValueOnce(read.p);
    const r = await render(<QueryClientProvider client={qc}><FullNameAsk onDone={() => {}} /></QueryClientProvider>);
    await act(async () => {});
    expect(asks(r)).toBe(false);
    await act(async () => { if (now) read.go({ data: me(now) }); else read.fail(new Error('Network Error')); });
    await settle();
    expect(asks(r)).toBe(asked);
    expect(sent()).toEqual([]);
  });

  it.each([['taken', true], ['refused', false]])('signed out while a yes is on its way, and it is %s: the next person on this phone sees nothing of it', async (_what, taken) => {
    const mine = qc;
    qc = queryClient; // the app's own: what it does with a late save is part of this
    try {
      const r = await draw(<FullNameRow />, answer(false));
      const wait = later<{ data: Choice }>();
      mockPut.mockReturnValueOnce(wait.p);
      await turnRow(r, true);
      await r.unmount();
      queryClient.clear();
      const theirs = { ...answer(false), first_name: 'Theo', full_name: 'Theo Park', mark: 'theirs' };
      const next = await draw(<FullNameRow />, theirs);
      await act(async () => { if (taken) wait.go({ data: answer(true) }); else wait.fail(refused(503)); });
      await settle();
      expect(next.getByTestId('full-name-row-now')).toHaveTextContent('Other clients see “Theo”.');
      expect(next.getByTestId('full-name-switch').props.value).toBe(false);
      expect(problemOf(next)).toBeNull();
      await next.unmount();
    } finally { queryClient.clear(); qc = mine; }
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
    expect(mockPut.mock.calls).toEqual([['/community/me/full-name', { show: false, mark: 'coach-2' }, SOON]]);
  });
});

it('the save stands under the key that every read of the community begins with', async () => {
  const r = await draw(<FullNameRow />, answer(false));
  await turnRow(r, true);
  await settle();
  expect(qc.getMutationCache().getAll().map((save) => save.options.mutationKey)).toEqual([[...communityKeys.all, 'full-name-save']]);
});

it('the words: no "we", "us" or "our", no exclamation mark', () => {
  const said = Object.values(FULL_NAME_COPY).map((w) => (typeof w === 'string' ? w : w('Margaret'))).join(' ');
  expect(said).not.toMatch(/\b(we|us|our)\b|!/i);
});
