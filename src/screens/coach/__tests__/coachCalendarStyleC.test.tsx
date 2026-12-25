/**
 * COACH-CALENDAR-C-M (owner #DYN-E31, K5 Style C C_requests): the Calendar tab's own page. What a coach would lose if
 * it broke: the page's name in every state, which side Confirm is on, who asks, a line for an empty section, and the
 * call link's Save button over the keyboard.
 */
import React from 'react';
import { Alert, DeviceEventEmitter, Dimensions, ScrollView, StyleSheet, View } from 'react-native';
import { act, cleanup, fireEvent, render, waitFor, within } from '@testing-library/react-native';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { CoachingSession } from '../../../api/schedulingApi';
import { lightTokens } from '../../../theme/tokens';

jest.mock('../../../services/sentry', () => ({ captureError: jest.fn(), setSentryUser: jest.fn() }));
jest.mock('@expo/vector-icons', () => ({
  Ionicons: ({ name }: { name: string }) => require('react').createElement(require('react-native').Text, { testID: `icon-${name}` }, name),
}));
// COACH-WEEK-M: this server has no week (404), so the page is the lists.
jest.mock('../../../hooks/useCoachCalendar', () => ({ calendarUnavailable: () => true, useCoachCalendar: () => ({ error: new Error('404') }) }));
jest.mock('../../../api/schedulingApi', () => ({
  ...jest.requireActual('../../../api/schedulingApi'),
  schedulingApi: {
    listMySessions: jest.fn(), approveSession: jest.fn(), declineSession: jest.fn(), attachManualVideoLink: jest.fn(),
    cancelSession: jest.fn(), completeSession: jest.fn(), markNoShow: jest.fn(),
  },
}));

import { schedulingApi } from '../../../api/schedulingApi';
import CoachBookingInboxScreen from '../CoachBookingInboxScreen';

const api = schedulingApi as jest.Mocked<typeof schedulingApi>;
const DAY = 24 * 60 * 60_000;
const iso = (ms: number) => new Date(Date.now() + ms).toISOString();
const session = (over: Partial<CoachingSession> = {}): CoachingSession => ({
  id: 'rq-1', coach_id: 'coach-1', client_id: 'client-1', session_type_id: 'st-1', status: 'requested', start_at: iso(DAY), end_at: iso(DAY + 30 * 60_000),
  title: 'Check-in call', coach_notes_md: null, client_recap_md: null, video_provider: 'manual', video_url: null, video_meeting_id: null, calendar_provider: 'stub',
  calendar_event_id: null, approved_at: null, ended_at: null, end_reason: null, created_at: '', updated_at: '', client_name: 'Nina Ortiz', ...over,
});
type Part = 'requests' | 'agenda' | 'ended';
const serve = (answers: Partial<Record<Part, CoachingSession[] | Error | 'waits'>>) =>
  api.listMySessions.mockImplementation((_limit, opts) => {
    const answer = answers[opts?.scope === 'past' ? 'ended' : opts?.status?.includes('requested') ? 'requests' : 'agenda'] ?? [];
    if (answer === 'waits') return new Promise(() => undefined);
    return answer instanceof Error ? Promise.reject(answer) : Promise.resolve(answer);
  });

const clients: QueryClient[] = [];
const mount = async () => {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity }, mutations: { retry: false } } });
  clients.push(qc);
  return render(<QueryClientProvider client={qc}><CoachBookingInboxScreen /></QueryClientProvider>);
};
type Rendered = Awaited<ReturnType<typeof mount>>;
type Host = { props: { style?: object }; parent: Host | null; children: (Host | string)[] };
const styleOf = (node: unknown) => StyleSheet.flatten((node as Host).props.style) as Record<string, unknown>;
/** The nearest part around `node` that has the white card's ground, border and corners. */
const cardOf = (node: unknown) => {
  let at = (node as Host).parent;
  while (at && styleOf(at)?.backgroundColor !== lightTokens.bgSurface) at = at.parent;
  expect(styleOf(at)).toMatchObject({ backgroundColor: lightTokens.bgSurface, borderColor: lightTokens.border, borderRadius: 16 });
  return at as unknown as Parameters<typeof within>[0];
};
const hidden = { includeHiddenElements: true };

beforeEach(() => jest.clearAllMocks());
afterEach(async () => {
  await cleanup();
  jest.restoreAllMocks();
  for (const qc of clients.splice(0)) qc.clear();
});

describe('the forest top with the page name, the same in every state', () => {
  const top = (r: Rendered) => {
    const title = r.getByRole('header', { name: 'Calendar' });
    expect(styleOf(title)).toMatchObject({ fontFamily: 'CormorantGaramond_400Regular', fontSize: 40, color: lightTokens.textOnAccent });
    // Right under the bar: no second clock height, and the foot is rounded onto the sand.
    expect(styleOf(title.parent)).toMatchObject({ backgroundColor: lightTokens.surface.masthead, paddingTop: 4, borderBottomLeftRadius: 24, borderBottomRightRadius: 24 });
    const page = r.getByTestId('coach-calendar');
    expect(StyleSheet.flatten(page.props.contentContainerStyle)).toMatchObject({ paddingHorizontal: 24 });
    expect(styleOf(r.getByTestId('coach-calendar-pull', hidden))).toMatchObject({ position: 'absolute', top: -1000, height: 1000, backgroundColor: lightTokens.surface.masthead });
    return page;
  };

  it('while it loads: the top and the pale cards, read as Loading; the page is not drawn anew when the answer is in', async () => {
    let answer: (rows: CoachingSession[]) => void = () => undefined;
    serve({});
    api.listMySessions.mockImplementationOnce(() => new Promise((done) => { answer = done; }));
    const r = await mount();
    const page = top(r);
    expect(r.getByLabelText('Loading')).toBeTruthy();
    await act(async () => answer([session()]));
    await waitFor(() => expect(r.getByText('Pending requests')).toBeTruthy());
    expect(r.queryByLabelText('Loading')).toBeNull();
    expect(top(r)).toBe(page);
  });

  it('when the requests did not load: the top stays and the error with Try again stands in a white card', async () => {
    serve({ requests: Object.assign(new Error('Network Error'), { isAxiosError: true, code: 'ERR_NETWORK' }) });
    const r = await mount();
    const error = await r.findByTestId('coach-requests-error');
    top(r);
    expect(within(cardOf(error)).getByTestId('coach-requests-error-retry')).toBeTruthy();
  });

  it('with sessions: the top once, then the three sections, each a header', async () => {
    serve({ requests: [session()] });
    const r = await mount();
    await r.findByText('Nina asks for a check-in call');
    top(r);
    for (const name of ['Pending requests', 'Upcoming sessions', 'Past sessions']) expect(r.getByRole('header', { name })).toBeTruthy();
  });
});

describe('a request', () => {
  it('is one white card: who asks, then Decline, then Confirm, equally wide', async () => {
    serve({ requests: [session()] });
    const r = await mount();
    const card = within(cardOf(await r.findByText('Nina asks for a check-in call')));
    // In reading order Decline comes first; nothing else in the card can be pressed.
    expect(card.getAllByRole('button').map((b) => b.props.accessibilityLabel)).toEqual(["Decline Nina's request", "Confirm Nina's request"]);
    const [decline, confirm] = card.getAllByRole('button').map(styleOf);
    expect(confirm.backgroundColor).toBe(lightTokens.accent);
    expect(decline).toMatchObject({ backgroundColor: 'transparent', borderColor: lightTokens.border });
    for (const button of [decline, confirm]) expect(button).toMatchObject({ flexGrow: 1, minHeight: 54, borderRadius: 12 });
    expect(decline.flexBasis).toBe(confirm.flexBasis);
  });

  it.each([['Nina Ortiz', 'N'], [' élodie', 'É'], [null, null], ['  ', null]])('from %p has the letter %p in its round, else a person, and a screen reader skips it', async (client_name, letter) => {
    serve({ requests: [session({ client_name })] });
    const r = await mount();
    await r.findByText(/ asks for a check-in call$/);
    const round = r.getByTestId('coach-who-rq-1', hidden);
    expect(r.queryByTestId('coach-who-rq-1')).toBeNull();
    expect(round.props.importantForAccessibility).toBe('no-hide-descendants');
    if (letter) expect(within(round).getByText(letter, hidden)).toBeTruthy();
    expect(within(round).queryAllByTestId('icon-person-outline', hidden)).toHaveLength(letter ? 0 : 1);
  });

  it('while it is being answered both its buttons are off, and only its own', async () => {
    serve({ requests: [session(), session({ id: 'rq-2', client_id: 'client-2', client_name: 'Ben Hale', title: 'Form review' })] });
    api.approveSession.mockReturnValue(new Promise(() => undefined));
    const r = await mount();
    await fireEvent.press(await r.findByLabelText("Confirm Nina's request"));
    const off = (label: string) => r.getByLabelText(label).props.accessibilityState?.disabled === true;
    await waitFor(() => expect([off("Decline Nina's request"), off("Confirm Nina's request")]).toEqual([true, true]));
    expect([off("Decline Ben's request"), off("Confirm Ben's request")]).toEqual([false, false]);
    await fireEvent.press(r.getByLabelText("Decline Nina's request"));
    expect(api.declineSession).not.toHaveBeenCalled();
  });

  it('Refresh sessions is a word of 44 beside the head and reads all three lists again', async () => {
    serve({});
    const r = await mount();
    const refresh = await r.findByRole('button', { name: 'Refresh sessions' });
    expect(styleOf(refresh)).toMatchObject({ minHeight: 44 });
    expect(styleOf(refresh).borderWidth).toBeUndefined();
    api.listMySessions.mockClear();
    await fireEvent.press(refresh);
    await waitFor(() => expect(api.listMySessions).toHaveBeenCalledTimes(3));
  });
});

it('a new coach finds three white cards with the three sentences', async () => {
  serve({});
  const r = await mount();
  await r.findByTestId('coach-ended-empty');
  const cards = ['No pending requests.', 'No confirmed sessions coming up.', 'No past sessions waiting for an outcome.'].map((words) => cardOf(r.getByText(words)));
  expect(new Set(cards).size).toBe(3);
});

const ENDED = session({ id: 'past-1', status: 'scheduled', start_at: iso(-DAY), end_at: iso(-DAY + 30 * 60_000) });
const COMING = session({ id: 's1', status: 'scheduled', video_url: 'https://call.example/nina' });

it('an ended session: Mark missed at the left, Mark done at the right', async () => {
  serve({ ended: [ENDED] });
  const r = await mount();
  const card = within(await r.findByTestId('coach-ended-past-1'));
  expect(card.getAllByRole('button').map((b) => b.props.testID)).toEqual(['coach-no-show-past-1', 'coach-complete-past-1']);
});

/** Pressed on a session: each of its buttons stays off until the answer is in, whichever of the two is on its way. */
describe('while a request of a session is on its way', () => {
  const waits = () => new Promise<never>(() => undefined);
  const off = (r: Rendered, id: string) => r.getByTestId(id).props.accessibilityState?.disabled === true;
  const press = async (id: string) => {
    jest.spyOn(Alert, 'alert').mockImplementation((_title, _words, buttons) => buttons?.find((b) => b.style === 'destructive')?.onPress?.());
    const r = await mount();
    await fireEvent.press(await r.findByTestId(id));
    return r;
  };

  it.each(['coach-complete-past-1', 'coach-no-show-past-1'])('%s: Mark missed and Mark done are off', async (id) => {
    serve({ ended: [ENDED] });
    api.completeSession.mockImplementation(waits);
    api.markNoShow.mockImplementation(waits);
    const r = await press(id);
    await waitFor(() => expect(off(r, 'coach-no-show-past-1')).toBe(true));
    expect(off(r, 'coach-complete-past-1')).toBe(true);
  });

  it.each(['coach-save-link-s1', 'coach-cancel-session-s1'])('%s: Save call link is off, and Cancel session is off', async (id) => {
    serve({ agenda: [COMING] });
    api.attachManualVideoLink.mockImplementation(waits);
    api.cancelSession.mockImplementation(waits);
    const r = await press(id);
    await waitFor(() => expect(off(r, 'coach-save-link-s1')).toBe(true));
    expect(off(r, 'coach-cancel-session-s1')).toBe(true);
  });
});

it('on the lists a refused Save call link says why in its own card, also while the next link is being typed', async () => {
  serve({ agenda: [COMING, session({ id: 's2', status: 'scheduled', client_name: 'Omar Said' })] });
  let refuse: () => void = () => undefined;
  api.attachManualVideoLink.mockImplementation(() => new Promise((_, no) => { refuse = () => no(Object.assign(new Error('Network Error'), { isAxiosError: true, code: 'ERR_NETWORK' })); }));
  const r = await mount();
  await fireEvent.press(await r.findByTestId('coach-save-link-s1'));
  await fireEvent.changeText(r.getByTestId('coach-call-link-s2'), 'https://call.exa');
  await act(async () => refuse());
  const why = await r.findByText(/^The connection dropped before the app could save the call link/);
  expect(within(cardOf(why)).getByTestId('coach-save-link-s1')).toBeTruthy();
  expect(r.getByTestId('coach-call-link-s2').props.value).toBe('https://call.exa');
});

/** 99 pt: "Mark missed" in Inter 500 at 16 (the font file's own widths), the widest word on such a pair. */
it.each([
  ['a 360 phone', 360, 1, 'beside'], ['a 390 phone at 130 percent', 390, 1.3, 'beside'], ['a 320 phone', 320, 1, 'under'], ['a 320 phone at the largest text', 320, 3.1, 'under'],
])('on %s the two buttons of an ended session have room for their words, and go under each other when they need it', async (_name, width, fontScale, place) => {
  const before = Dimensions.get('window');
  Dimensions.set({ window: { ...before, width, fontScale } });
  serve({ ended: [session({ id: 'past-1', status: 'scheduled', start_at: iso(-DAY), end_at: iso(-DAY + 30 * 60_000) })] });
  const r = await mount();
  const { flexBasis, paddingHorizontal } = styleOf(await r.findByTestId('coach-complete-past-1')) as { flexBasis: number; paddingHorizontal: number };
  // Equally high as well: what is in each (its word, padding and line) stays inside the 54 both have at least.
  const high = (label: string) => {
    const [button, word] = [styleOf(r.getByLabelText(`Mark Check-in call ${label}`)), styleOf(r.getByText(`Mark ${label}`))] as Record<string, number>[];
    return word.lineHeight * Math.min(fontScale, 1.6) + 2 * (button.paddingVertical ?? 0) + 2 * (button.borderWidth ?? 0);
  };
  const heights = [high('missed'), high('done')];
  await act(async () => Dimensions.set({ window: before }));
  const [card, word] = [width - 2 * 24 - 2 * 16 - 2, 99 * Math.min(fontScale, 1.6)];
  expect(flexBasis - 2 * paddingHorizontal).toBeGreaterThanOrEqual(word);
  expect(flexBasis).toBeLessThanOrEqual(card);
  expect(2 * flexBasis + 10 <= card ? 'beside' : 'under').toBe(place);
  expect(Math.max(...heights)).toBeLessThanOrEqual(54);
});

it('the empty call link field shows its whole hint on a 375 phone, as before the wider margin', async () => {
  serve({ agenda: [session({ id: 's1', status: 'scheduled' })] });
  const r = await mount();
  const field = await r.findByTestId('coach-call-link-s1');
  const { fontSize, letterSpacing, paddingHorizontal, padding, borderWidth } = styleOf(field) as Record<string, number>;
  const hint = field.props.placeholder as string;
  // 19.07: the hint's width in Inter 400 at size 1, its letters added up from the font file.
  const words = 19.07 * fontSize + (letterSpacing ?? 0) * hint.length;
  expect(hint).toBe('https://your-call-link or +1 425 555 0100');
  expect(words).toBeLessThanOrEqual(375 - 2 * 24 - 2 * (16 + 1) - 2 * ((paddingHorizontal ?? padding) + borderWidth));
});

it('the inline errors stand in white cards under their heads, beside the requests that did load', async () => {
  const down = Object.assign(new Error('500'), { isAxiosError: true, response: { status: 500, data: {} } });
  serve({ requests: [session()], agenda: down, ended: down });
  const r = await mount();
  cardOf(await r.findByTestId('coach-agenda-error'));
  cardOf(await r.findByTestId('coach-ended-error'));
  expect(r.getByLabelText("Confirm Nina's request")).toBeTruthy();
});

/**
 * The phone brings the box in use over the keyboard, not the button under it. The row's place is what the phone would
 * measure on its own window, the 47 pt clock and the 44 pt bar counted.
 */
describe('the call link and its Save button end above the keyboard', () => {
  const up = (screenY: number) => act(async () => {
    DeviceEventEmitter.emit('keyboardDidShow', { endCoordinates: { screenX: 0, screenY, width: 390, height: 300 }, duration: 0, easing: 'keyboard' });
  });
  afterEach(() => act(async () => { DeviceEventEmitter.emit('keyboardDidHide', { endCoordinates: { screenX: 0, screenY: 844, width: 390, height: 0 } }); }));

  it.each([
    ['390 by 844, the row half under it', 508, 440, 300 + 440 + 120 + 12 - 508],
    ['375 by 667, the row half under it', 407, 330, 300 + 330 + 120 + 12 - 407],
    ['a row already over it stays', 508, 200, null],
  ])('%s', async (_name, keyboardTop, pageY, to) => {
    serve({ agenda: [session({ id: 's1', status: 'scheduled' })] });
    const r = await mount();
    const field = await r.findByTestId('coach-call-link-s1');
    jest.spyOn(View.prototype, 'measure').mockImplementation((answer) => answer(0, 0, 308, 120, 41, pageY));
    const scrollTo = jest.spyOn(ScrollView.prototype, 'scrollTo').mockImplementation(() => undefined);
    await fireEvent.scroll(r.getByTestId('coach-calendar'), { nativeEvent: { contentOffset: { x: 0, y: 300 } } });
    await up(keyboardTop); // the keyboard of another page or box: nothing here is in use
    expect(scrollTo).not.toHaveBeenCalled();
    await fireEvent(field, 'focus');
    expect(scrollTo.mock.calls).toEqual(to === null ? [] : [[expect.objectContaining({ y: to })]]);
  });

  /** The row half under a keyboard at 508, its field in use; `scrolled` hears only what the page does from then on. */
  const underKeyboard = async () => {
    serve({ agenda: [COMING] });
    const r = await mount();
    const field = await r.findByTestId('coach-call-link-s1');
    jest.spyOn(View.prototype, 'measure').mockImplementation((answer) => answer(0, 0, 308, 120, 41, 440));
    const scrolled = jest.spyOn(ScrollView.prototype, 'scrollTo').mockImplementation(() => undefined);
    await fireEvent(field, 'focus');
    await up(508);
    expect(scrolled).toHaveBeenCalledTimes(1);
    scrolled.mockClear();
    return { r, field, scrolled };
  };

  it('once Android has made room for the keyboard the page is laid out anew, and the row is brought again', async () => {
    const { r, scrolled } = await underKeyboard();
    await fireEvent(r.getByTestId('coach-calendar'), 'layout', { nativeEvent: { layout: { x: 0, y: 0, width: 390, height: 417 } } });
    expect(scrolled.mock.calls).toEqual([[expect.objectContaining({ y: 440 + 120 + 12 - 508 })]]);
  });

  it('after the field is left a keyboard that comes up moves nothing', async () => {
    const { field, scrolled } = await underKeyboard();
    await fireEvent(field, 'blur');
    await up(508);
    expect(scrolled).not.toHaveBeenCalled();
  });

  it('the answer to Save comes over it as well, and with the keyboard down nothing moves', async () => {
    serve({ agenda: [session({ id: 's1', status: 'scheduled' })] });
    const r = await mount();
    const field = await r.findByTestId('coach-call-link-s1');
    // The row (field and Save) is 120 high; the block with the answer under it is 240.
    const measured: unknown[] = [];
    jest.spyOn(View.prototype, 'measure').mockImplementation(function (this: unknown, answer) { measured.push(this); answer(0, 0, 308, this === measured[0] ? 120 : 240, 41, 330); });
    const scrollTo = jest.spyOn(ScrollView.prototype, 'scrollTo').mockImplementation(() => undefined);
    await fireEvent(field, 'focus');
    expect(scrollTo).not.toHaveBeenCalled();
    await up(508);
    scrollTo.mockClear();
    await fireEvent.changeText(field, 'http://unsafe.example');
    await fireEvent.press(r.getByTestId('coach-save-link-s1'));
    await fireEvent(r.getByText(/Enter a complete https/), 'layout', { nativeEvent: { layout: { x: 0, y: 190, width: 308, height: 44 } } });
    expect(scrollTo).toHaveBeenCalledWith(expect.objectContaining({ y: 330 + 240 + 12 - 508 }));
  });
});
