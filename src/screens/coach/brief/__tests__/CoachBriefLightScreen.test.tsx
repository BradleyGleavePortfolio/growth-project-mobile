/**
 * CoachBriefLightScreen (Concept A, behind coachBriefGate): every state has a way out, every row opens the right
 * place, haptics fire only on the coach's own taps (once more when a retry fails again), the brief is marked read
 * once and announced once after a wait, and the reveal never lets a hidden row take a tap or upsets the native driver.
 */
import React from 'react';
import { AccessibilityInfo, Animated, BackHandler } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { act, fireEvent, render, waitFor } from '@testing-library/react-native';
import type { CoachBrief, CoachBriefActionItem } from '../../../../api/coachBriefApi';

jest.mock('../../../../config/featureFlags', () => ({
  featureFlags: { coachBrief: true, coachBriefGate: true, teamMode: false, romanChat: true },
}));
jest.mock('../../../../hooks/useCurrentUser', () => ({
  useCurrentUser: () => ({ id: 'c1', firstName: 'Jordan' }),
}));
jest.mock('../../../../services/commandCenterApi', () => ({ __USING_MOCK_DATA: false }));
let mockReduced = true;
jest.mock('../../../../hooks/useReducedMotion', () => ({ useReducedMotion: () => mockReduced }));
jest.mock('../../../../ui/haptics/haptics.service', () => ({
  HapticService: { softImpact: jest.fn(), error: jest.fn(), selection: jest.fn() },
}));

const mockNavigate = jest.fn();
const mockGoBack = jest.fn();
const mockTab = jest.fn();
jest.mock('@react-navigation/native', () => ({
  useNavigation: () => ({ navigate: mockNavigate, goBack: mockGoBack, canGoBack: () => true, getParent: () => ({ navigate: mockTab }) }),
  useIsFocused: () => true,
}));

const mockToday = jest.fn();
const mockRegenerate = jest.fn();
const mockMarkRead = jest.fn();
jest.mock('../../../../api/coachBriefApi', () => ({
  coachBriefApi: { today: () => mockToday(), regenerate: () => mockRegenerate(), markRead: (id: string) => mockMarkRead(id) },
  CoachBriefApiError: class CoachBriefApiError extends Error {
    kind: string;
    constructor(kind: string) {
      super(kind);
      this.kind = kind;
    }
  },
}));

import CoachBriefLightScreen, { needsOneScroll } from '../CoachBriefLightScreen';
import { briefOpenedKey } from '../briefOpened';
import { getTodayString } from '../../../../utils/date';
import { CoachBriefApiError } from '../../../../api/coachBriefApi';
import { HapticService } from '../../../../ui/haptics/haptics.service';

const BODY = '$1,240 came in from 4 payments since midnight. 3 messages are waiting for a reply.';
const NAMES = ['Sarah Lin', 'Dana Ortiz', 'Lee Park', 'Ana Silva', 'Ben Cole', 'Ivy Moss'];
const client = (type: string, n: number, name = NAMES[n]): CoachBriefActionItem => ({
  type, client_id: `${type}-${n}`, client_name: name, detail: `${type} ${n}`, priority: 1,
});
const six = (type: string) => NAMES.map((_, n) => client(type, n));
const az = (xs: CoachBriefActionItem[]) => [...xs].sort((a, b) => (a.client_name ?? '').localeCompare(b.client_name ?? ''));

function brief(items: CoachBriefActionItem[], over: Partial<CoachBrief> = {}): CoachBrief {
  return {
    id: 'b-1',
    brief_date: '2026-10-13',
    status: 'generated',
    summary: { date: '2026-10-13', brief_mode: 'solo_coach', narrative: `Good morning, Jordan. ${BODY}`, generated_by: 'ai', action_items: items },
    ...over,
  };
}
const pending = (): CoachBrief => ({ id: 'b-1', brief_date: '2026-10-13', status: 'pending', summary: null });
const rowLabels = (s: Awaited<ReturnType<typeof render>>) =>
  s.queryAllByTestId(/^brief-row-/).map((r) => r.props.accessibilityLabel as string);

beforeEach(() => {
  jest.clearAllMocks();
  mockReduced = true;
  jest.spyOn(Date.prototype, 'getHours').mockReturnValue(8); // the greeting follows the hour on the phone
  mockMarkRead.mockResolvedValue(undefined);
});
// No fake timers (they can deadlock React 19 here): hold timers of one length instead, the 5 s polls or the 16 ms native end.
const realSetTimeout = global.setTimeout;
let held: Array<() => void> = [];
function hold(ms: number) {
  held = [];
  const fake = (cb: () => void, wait?: number) => {
    if (wait === ms) {
      held.push(cb);
      return 0;
    }
    return realSetTimeout(cb, wait);
  };
  Object.assign(global, { setTimeout: fake });
}
async function nextPoll() {
  await waitFor(() => expect(held).toHaveLength(1));
  await act(async () => {
    held.shift()?.();
  });
}
const DOTS = { includeHiddenElements: true };
afterEach(() => Object.assign(global, { setTimeout: realSetTimeout }));

describe('CoachBriefLightScreen: busy', () => {
  it('one of each kind: messages and weight, then Thank you, Roman', async () => {
    mockToday.mockResolvedValue(brief([client('checkin_missing', 2), client('weight_flag', 0, 'Maya Chen'), client('message_unread', 0)]));
    const s = await render(<CoachBriefLightScreen />);
    await waitFor(() => expect(s.getByText(BODY)).toBeTruthy());
    expect(s.getByText('Good morning, Jordan.').props.accessibilityRole).toBe('header');
    expect(s.getByText('Where would you like to start?')).toBeTruthy();
    expect(rowLabels(s)).toEqual(['Reply to Sarah', 'Review Maya\u2019s weight change', 'Thank you, Roman']);
    expect(s.getByTestId('brief-row-messages').props.accessibilityHint).toBe('Opens the screen for this item');
    expect(s.getByTestId('brief-row-out').props.accessibilityHint).toBe('Closes today\u2019s brief.');
    expect(s.getByTestId('brief-roman').props.accessibilityLabel).toMatch(/^Roman, \w+day, \w+ \d+$/);
    expect(mockMarkRead).toHaveBeenCalledTimes(1);
    expect(HapticService.softImpact).not.toHaveBeenCalled();

    await fireEvent.press(s.getByTestId('brief-row-messages'));
    expect(HapticService.softImpact).toHaveBeenCalledTimes(1);
    expect(mockGoBack).toHaveBeenCalledTimes(1);
    expect(mockTab).toHaveBeenCalledWith('ClientsStack', {
      screen: 'ClientMessages', params: { clientId: 'message_unread-0', clientName: 'Sarah Lin' }, initial: false,
    });
  });

  it('says the day and the hour its words were written, so the counts of the morning do not read as those of now', async () => {
    mockToday.mockResolvedValue(brief([], { generated_at: '2026-10-13T08:04:00' }));
    const s = await render(<CoachBriefLightScreen />);
    await waitFor(() => expect(s.getByText(BODY)).toBeTruthy());
    expect(s.getByText('Tuesday, October 13 \u00b7 8:04 AM', { includeHiddenElements: true })).toBeTruthy();
    expect(s.getByTestId('brief-roman').props.accessibilityLabel).toBe('Roman, Tuesday, October 13, 8:04 AM');
  });

  it('six weight changes: one "See weight logs" row that opens all six', async () => {
    mockToday.mockResolvedValue(brief(six('weight_flag')));
    const s = await render(<CoachBriefLightScreen />);
    await waitFor(() => expect(s.getByTestId('brief-row-weight')).toBeTruthy());
    expect(rowLabels(s)).toEqual(['See weight logs', 'Thank you, Roman']);
    expect(s.getByTestId('brief-row-weight').props.accessibilityHint).toBe('Opens the full list');
    await fireEvent.press(s.getByTestId('brief-row-weight'));
    expect(mockNavigate).toHaveBeenCalledWith('CoachBriefList', { kind: 'weight', items: az(six('weight_flag')) });
    expect(mockGoBack).not.toHaveBeenCalled();
  });

  it('head coach: "See payments" opens Money; no team row while Team Mode is off', async () => {
    mockToday.mockResolvedValue(brief([{ type: 'dunning_queue', detail: '1 failed payment', priority: 1 }, { type: 'team_performance', detail: 'x', priority: 3 }]));
    const s = await render(<CoachBriefLightScreen />);
    await waitFor(() => expect(rowLabels(s)).toEqual(['See payments', 'Thank you, Roman']));
    await fireEvent.press(s.getByTestId('brief-row-money'));
    expect(mockGoBack).toHaveBeenCalledTimes(1);
    expect(mockTab).toHaveBeenCalledWith('SettingsStack', { screen: 'CoachMoney', initial: false });
  });
});

describe('CoachBriefLightScreen: quiet, preparing, failures', () => {
  it('quiet: the words and Thank you, Roman, which closes onto Home', async () => {
    mockToday.mockResolvedValue(brief([]));
    const s = await render(<CoachBriefLightScreen />);
    await waitFor(() => expect(s.getByText(BODY)).toBeTruthy());
    expect(s.queryByText('Where would you like to start?')).toBeNull();
    expect(rowLabels(s)).toEqual(['Thank you, Roman']);
    await fireEvent.press(s.getByTestId('brief-row-out'));
    expect(HapticService.softImpact).toHaveBeenCalledTimes(1);
    expect(mockGoBack).toHaveBeenCalledTimes(1);
    expect(mockTab).toHaveBeenCalledWith('ClientsStack', undefined);
  });

  it('preparing: checks every 5 s, then shows the brief and announces it once', async () => {
    hold(5_000);
    const announce = jest.spyOn(AccessibilityInfo, 'announceForAccessibility');
    mockToday.mockResolvedValueOnce(pending()).mockResolvedValueOnce(pending()).mockResolvedValue(brief([]));
    const s = await render(<CoachBriefLightScreen />);
    await waitFor(() => expect(s.getByText('Today\u2019s brief is still being prepared. It appears here in a moment.')).toBeTruthy());
    expect(s.getByText('Good morning, Jordan.')).toBeTruthy();
    expect(s.getByTestId('brief-dots', DOTS)).toBeTruthy();
    expect(rowLabels(s)).toEqual(['Continue']);
    await nextPoll();
    await nextPoll();
    await waitFor(() => expect(s.getByText(BODY)).toBeTruthy());
    expect(mockToday).toHaveBeenCalledTimes(3);
    expect(announce.mock.calls).toEqual([['Today\u2019s brief is ready.']]);
    expect(mockMarkRead).toHaveBeenCalledTimes(1);
  });

  it('preparing for over a minute: stops checking and offers Try again', async () => {
    hold(5_000);
    mockToday.mockResolvedValue(pending());
    const s = await render(<CoachBriefLightScreen />);
    await waitFor(() => expect(s.getByTestId('brief-dots', DOTS)).toBeTruthy());
    for (let i = 0; i < 12; i += 1) await nextPoll();
    await waitFor(() => expect(s.queryByTestId('brief-dots', DOTS)).toBeNull());
    expect(mockToday).toHaveBeenCalledTimes(12);
    expect(rowLabels(s)).toEqual(['Try again', 'Continue']);
  });

  it('could not load: Try again, and one error haptic only when it fails again', async () => {
    mockToday.mockRejectedValue(new Error('offline'));
    const s = await render(<CoachBriefLightScreen />);
    await waitFor(() => expect(s.getByText('Today\u2019s brief could not load. Check the connection, then try again.')).toBeTruthy());
    expect(rowLabels(s)).toEqual(['Try again', 'Continue']);
    expect(HapticService.error).not.toHaveBeenCalled();
    await fireEvent.press(s.getByTestId('brief-row-retry'));
    expect(HapticService.softImpact).toHaveBeenCalledTimes(1);
    await waitFor(() => expect(HapticService.error).toHaveBeenCalledTimes(1));
    expect(mockMarkRead).not.toHaveBeenCalled();
  });

  it('could not be prepared: Prepare again builds it', async () => {
    mockToday.mockResolvedValue(brief([], { status: 'failed', summary: null }));
    mockRegenerate.mockResolvedValue(brief([]));
    const s = await render(<CoachBriefLightScreen />);
    await waitFor(() => expect(s.getByText('Today\u2019s brief could not be prepared. Tap Prepare again to build it from the latest activity.')).toBeTruthy());
    expect(rowLabels(s)).toEqual(['Prepare again', 'Continue']);
    await fireEvent.press(s.getByTestId('brief-row-prepare'));
    await waitFor(() => expect(s.getByText(BODY)).toBeTruthy());
    expect(HapticService.error).not.toHaveBeenCalled();
  });

  it('prepared too often this hour: says so and keeps a way out', async () => {
    mockToday.mockResolvedValue(brief([], { status: 'failed', summary: null }));
    mockRegenerate.mockRejectedValue(new CoachBriefApiError('throttled', 'limit'));
    const s = await render(<CoachBriefLightScreen />);
    await waitFor(() => expect(s.getByTestId('brief-row-prepare')).toBeTruthy());
    await fireEvent.press(s.getByTestId('brief-row-prepare'));
    await waitFor(() => expect(s.getByText('Today\u2019s brief was prepared several times this hour. It can be prepared again within the hour.')).toBeTruthy());
    expect(rowLabels(s)).toEqual(['Try again', 'Continue']);
    expect(HapticService.error).toHaveBeenCalledTimes(1);
    await fireEvent.press(s.getByTestId('brief-row-out'));
    expect(mockTab).toHaveBeenCalledWith('ClientsStack', undefined);
  });
});

// BRIEF-OPENS: a real phone clears an event when its handler returns, and draws the page after that.
describe('CoachBriefLightScreen: measured by a phone', () => {
  it('opens when a size arrives while another one waits to be drawn', async () => {
    mockToday.mockResolvedValue(brief([]));
    const s = await render(<CoachBriefLightScreen />);
    await waitFor(() => expect(s.getByText(BODY)).toBeTruthy());
    const measure = (id: string, height: number) => {
      const e: { nativeEvent: object | null } = { nativeEvent: { layout: { x: 0, y: 0, width: 360, height } } };
      s.getByTestId(id).props.onLayout(e);
      e.nativeEvent = null;
    };
    await act(async () => {
      s.getByTestId('brief-words').props.onContentSizeChange(360, 700);
      measure('brief-words', 300);
      measure('brief-page', 640);
      s.getByTestId('brief-rows').props.onContentSizeChange(360, 100);
    });
    expect(s.getByTestId('brief-more')).toBeTruthy();
    expect(s.getByTestId('brief-page').props.scrollEnabled).toBe(true);
    expect(rowLabels(s)).toEqual(['Thank you, Roman']);
  });
});

describe('CoachBriefLightScreen: once a day by itself (BriefOpensItself)', () => {
  it('opens with the words it was given, asks the server nothing, and shows the next day\u2019s when they come', async () => {
    const s = await render(<CoachBriefLightScreen route={{ params: { brief: brief([]) } }} />);
    expect(s.getByText(BODY)).toBeTruthy();
    expect(mockMarkRead).toHaveBeenCalledWith('b-1');
    const next = brief([], { id: 'b-2', summary: { ...brief([]).summary!, narrative: 'Good morning, Jordan. A new day.' } });
    await s.rerender(<CoachBriefLightScreen route={{ params: { brief: next } }} />);
    expect(s.getByText('A new day.')).toBeTruthy();
    expect(mockToday).not.toHaveBeenCalled();
  });

  it.each([['07:00', true], ['03:00', false]])('opened from the card at %s, the day is saved: %s', async (time, saved) => {
    await AsyncStorage.clear();
    const hours = jest.spyOn(Date.prototype, 'getHours').mockReturnValue(Number(time.slice(0, 2)));
    mockToday.mockResolvedValue(brief([]));
    const s = await render(<CoachBriefLightScreen />);
    await waitFor(() => expect(s.getByText(BODY)).toBeTruthy());
    expect(await AsyncStorage.getItem(briefOpenedKey('c1'))).toBe(saved ? getTodayString() : null);
    hours.mockRestore();
  });

  it('the phone\u2019s own Back leaves to the landing tab, as Thank you, Roman does', async () => {
    const add = jest.spyOn(BackHandler, 'addEventListener');
    await render(<CoachBriefLightScreen route={{ params: { brief: brief([]) } }} />);
    const [event, back] = add.mock.calls[add.mock.calls.length - 1];
    expect(event).toBe('hardwareBackPress');
    await act(async () => expect(back()).toBe(true));
    expect(mockGoBack).toHaveBeenCalledTimes(1);
    expect(mockTab).toHaveBeenCalledWith('ClientsStack', undefined);
    add.mockRestore();
  });
});

describe('CoachBriefLightScreen: reveal', () => {
  it('rows take no tap while hidden; a tap anywhere completes the reveal', async () => {
    hold(16);
    mockReduced = false;
    const nativeDriverErrors = jest.spyOn(console, 'error');
    mockToday.mockResolvedValue(brief([client('message_unread', 0)]));
    const s = await render(<CoachBriefLightScreen />);
    await waitFor(() => expect(s.getByTestId('brief-row-messages')).toBeTruthy());
    await fireEvent.press(s.getByTestId('brief-row-messages'));
    expect(mockTab).not.toHaveBeenCalled();
    await fireEvent(s.getByTestId('brief-light'), 'touchStart');
    await fireEvent.press(s.getByTestId('brief-row-messages'));
    expect(mockTab).toHaveBeenCalledTimes(1);
    expect(nativeDriverErrors).not.toHaveBeenCalled();
  });
});

// ROMAN-EXTRAS-M (Style A, folded rows): a brief from a server that sends the check-in and new-client rows.
describe('CoachBriefLightScreen: folded rows', () => {
  const at = (mins: number) => new Date(Date.UTC(2026, 9, 21, 9, 0) - mins * 60_000).toISOString();
  const review = (n: number): CoachBriefActionItem => ({
    type: 'checkin_review', client_id: `r-${n}`, client_name: `Rev${n} Lee`, detail: 'Check-in needs review', priority: 2, occurred_at: at(n * 10),
  });
  const reviews = (n: number) => Array.from({ length: n }, (_, i) => review(i)).reverse();
  const extras = (items: CoachBriefActionItem[]): CoachBrief => {
    const b = brief(items);
    return { ...b, summary: b.summary && { ...b.summary, brief_context: { checkins_to_review: 5 } } };
  };

  it('every kind gets a row; a list row shows its count and folds open to the newest three and See all', async () => {
    mockToday.mockResolvedValue(extras([...six('message_unread'), ...reviews(5), client('client_joined', 0, 'Lena Park')]));
    const s = await render(<CoachBriefLightScreen />);
    await waitFor(() => expect(s.getByTestId('brief-row-checkins')).toBeTruthy());
    expect(rowLabels(s)).toEqual(['See messages, 6', 'See check-ins, 5', 'Say hello to Lena', 'Thank you, Roman']);
    const row = () => s.getByTestId('brief-row-checkins');
    expect(row().props.accessibilityHint).toBe('Shows the newest three');
    expect(row().props.accessibilityState).toEqual({ expanded: false });
    expect(s.queryByTestId('brief-fold-checkins')).toBeNull();

    await fireEvent.press(row());
    expect(HapticService.selection).toHaveBeenCalledTimes(1);
    expect(row().props.accessibilityState).toEqual({ expanded: true });
    expect(row().props.accessibilityHint).toBeUndefined();
    expect(s.queryAllByTestId(/^brief-fold-checkin_review-/).map((r) => r.props.accessibilityLabel)).toEqual([
      'Rev0 Lee, Check-in needs review',
      'Rev1 Lee, Check-in needs review',
      'Rev2 Lee, Check-in needs review',
    ]);
    const all = s.getByTestId('brief-all-checkins');
    expect(all.props.accessibilityLabel).toBe('See all 5');
    expect(all.props.accessibilityHint).toBe('Opens the full list');
    await fireEvent.press(all);
    expect(mockNavigate).toHaveBeenCalledWith('CoachBriefList', { kind: 'checkins', items: reviews(5).reverse() });

    await fireEvent.press(s.getByTestId('brief-fold-checkin_review-r-1'));
    expect(mockGoBack).toHaveBeenCalledTimes(1);
    expect(mockTab).toHaveBeenCalledWith('ClientsStack', {
      screen: 'ClientDetail',
      params: { clientId: 'r-1', clientName: 'Rev1 Lee', initialTab: 'timeline' },
      initial: false,
    });
    expect(HapticService.softImpact).toHaveBeenCalledTimes(2);
  });

  it('one fold at a time; tapping the open row folds it again', async () => {
    mockToday.mockResolvedValue(extras([...six('message_unread'), ...reviews(4)]));
    const s = await render(<CoachBriefLightScreen />);
    await waitFor(() => expect(s.getByTestId('brief-row-messages')).toBeTruthy());
    await fireEvent.press(s.getByTestId('brief-row-checkins'));
    expect(s.getByTestId('brief-fold-checkins')).toBeTruthy();
    await fireEvent.press(s.getByTestId('brief-row-messages'));
    expect(s.queryByTestId('brief-fold-checkins')).toBeNull();
    expect(s.getByTestId('brief-all-messages').props.accessibilityLabel).toBe('See all 6');
    await fireEvent.press(s.getByTestId('brief-row-messages'));
    expect(s.queryByTestId('brief-fold-messages')).toBeNull();
    expect(HapticService.selection).toHaveBeenCalledTimes(3);
    expect(mockNavigate).not.toHaveBeenCalled();
  });

  it('a single client keeps its direct row', async () => {
    mockToday.mockResolvedValue(extras([review(0)]));
    const s = await render(<CoachBriefLightScreen />);
    await waitFor(() => expect(s.getByTestId('brief-row-checkins')).toBeTruthy());
    expect(rowLabels(s)).toEqual(['Check on Rev0', 'Thank you, Roman']);
    expect(s.getByTestId('brief-row-checkins').props.accessibilityState?.expanded).toBeUndefined();
  });

  it('no clients leaves only Thank you, Roman', async () => {
    mockToday.mockResolvedValue(extras([]));
    const z = await render(<CoachBriefLightScreen />);
    await waitFor(() => expect(z.getByText(BODY)).toBeTruthy());
    expect(rowLabels(z)).toEqual(['Thank you, Roman']);
    expect(z.queryByText('Where would you like to start?')).toBeNull();
  });

  it('an older brief (no brief_context) keeps today\u2019s two rows, no counts, opening the list', async () => {
    mockToday.mockResolvedValue(brief([...six('message_unread'), ...reviews(5), client('client_joined', 0, 'Lena Park')]));
    const s = await render(<CoachBriefLightScreen />);
    await waitFor(() => expect(s.getByTestId('brief-row-messages')).toBeTruthy());
    expect(rowLabels(s)).toEqual(['See messages', 'See check-ins', 'Thank you, Roman']);
    await fireEvent.press(s.getByTestId('brief-row-checkins'));
    expect(s.queryByTestId('brief-fold-checkins')).toBeNull();
    expect(mockNavigate).toHaveBeenCalledWith('CoachBriefList', { kind: 'checkins', items: reviews(5).reverse() });
  });
});

// REFINE-2-4: a small phone or large letters. Words and rows that do not fit together are one page that scrolls.
describe('CoachBriefLightScreen: one scroll when words and rows do not fit together', () => {
  it('the rule: words, the 18 between, and rows against the room; nothing is decided before all three are measured', () => {
    expect(needsOneScroll(640, 300, 322)).toBe(false);
    expect(needsOneScroll(640, 300, 323)).toBe(false); // a hair, as the phone rounds
    expect(needsOneScroll(640, 300, 324)).toBe(true);
    expect([needsOneScroll(0, 300, 900), needsOneScroll(640, 0, 900), needsOneScroll(640, 900, 0)]).toEqual([false, false, false]);
  });

  const items = [...six('message_unread'), client('weight_flag', 0, 'Maya Chen')];
  const show = async (rows: number) => {
    const b = brief(items);
    mockToday.mockResolvedValue({ ...b, summary: b.summary && { ...b.summary, brief_context: { checkins_to_review: 0 } } });
    const s = await render(<CoachBriefLightScreen />);
    await waitFor(() => expect(s.getByTestId('brief-row-messages')).toBeTruthy());
    const measure = async (to: number) => {
      await fireEvent(s.getByTestId('brief-page'), 'layout', { nativeEvent: { layout: { x: 0, y: 0, width: 360, height: 640 } } });
      await fireEvent(s.getByTestId('brief-words'), 'contentSizeChange', 360, 300);
      await fireEvent(s.getByTestId('brief-rows'), 'contentSizeChange', 360, to);
    };
    await measure(rows);
    const scrolls = () => ['brief-page', 'brief-words', 'brief-rows'].map((id) => s.getByTestId(id).props.scrollEnabled !== false);
    return { s, measure, scrolls };
  };

  it('too much for the phone: the page scrolls whole, and goes on so while a group is open', async () => {
    const { s, measure, scrolls } = await show(700);
    expect(scrolls()).toEqual([true, false, false]);
    await fireEvent.press(s.getByTestId('brief-row-messages'));
    expect(s.getByTestId('brief-fold-messages')).toBeTruthy();
    await measure(900);
    expect(scrolls()).toEqual([true, false, false]);
    await fireEvent.press(s.getByTestId('brief-row-messages'));
    expect(s.queryByTestId('brief-fold-messages')).toBeNull();
    expect(scrolls()).toEqual([true, false, false]);
    expect(s.getByTestId('brief-row-out')).toBeTruthy();
  });

  it('words that scroll over the light at the foot can be read: the light goes down with the one scroll, else it stays', async () => {
    // No phone here to move it: the last thing asked of the light, which alone goes to 0.2.
    const timing = jest.spyOn(Animated, 'timing');
    const asked = () => timing.mock.calls.filter(([, how]) => how.toValue === 0.2).map(([value]) => value);
    const fits = await show(300);
    expect(asked()).toEqual([]);
    await fits.s.unmount();
    const small = await show(700);
    expect(asked()).toHaveLength(1);
    await small.measure(300);
    expect(timing.mock.calls.filter(([value]) => value === asked()[0]).map(([, how]) => how.toValue)).toEqual([1, 0.2, 1]);
    timing.mockRestore();
  });

  it('it fits: the page itself never scrolls, a group that opens scrolls in the rows as before', async () => {
    const { s, measure, scrolls } = await show(300);
    expect(scrolls()).toEqual([false, true, true]);
    await fireEvent.press(s.getByTestId('brief-row-messages'));
    await measure(500);
    expect(scrolls()).toEqual([false, true, true]);
  });
});
