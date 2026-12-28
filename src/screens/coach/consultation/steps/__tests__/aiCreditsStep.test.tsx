/**
 * KC "Your AI credits." (CREDITBUILD-143, now CREDITS-CLEAR-M: roman_D1_credits and roman_D2_how) and the "AI credits"
 * row on K8, against the CoachStepProps contract and in the real flow. The page says the free amount of each month and
 * nothing about credits used (owner #ALM-E210); how credits work is one tap away; the pages appear only when the flow has
 * a head coach's pool.
 */
import React from 'react';
import { Dimensions, StyleSheet, View } from 'react-native';
import { fireEvent, render, waitFor, within } from '@testing-library/react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { SafeAreaInsetsContext } from 'react-native-safe-area-context';
import type { CoachStepProps } from '../../types';
import type { CoachCredits } from '../../../../../components/coach/credits/useCoachCredits';

jest.mock('../../../../../hooks/useCurrentUser', () => ({ useCurrentUser: () => ({ id: 'coach_kc' }) }));
const mockInviteLink = jest.fn();
jest.mock('../../../../../api/coachSetupApi', () => ({ coachSetupApi: { inviteLink: () => mockInviteLink() } }));
jest.mock('expo-clipboard', () => ({ setStringAsync: jest.fn() }));
jest.mock('../../../../../storage/mmkv', () => ({ prefsStorage: { set: jest.fn(async () => undefined) } }));
jest.mock('../../../../../services/sentry', () => ({ captureError: jest.fn(), setSentryUser: jest.fn() }));
jest.mock('../../../../../services/api', () => ({ __esModule: true, default: {} }));
jest.mock('@expo/vector-icons', () => {
  const { View: Box } = jest.requireActual('react-native');
  return { Ionicons: ({ size, name }: { size: number; name: string }) => <Box testID={`icon-${name}`} style={{ width: size, height: size }} /> };
});
jest.mock('../../../../../config/featureFlags', () => {
  const actual = jest.requireActual('../../../../../config/featureFlags');
  return { ...actual, featureFlags: { ...actual.featureFlags, coachRomanNoDailyLimit: true } }; // as in the store build
});

import KRMeetRoman from '../KRMeetRoman';
import KCAICredits from '../KCAICredits';
import K8PracticeReady from '../K8PracticeReady';
import CoachConsultationFlow from '../../CoachConsultationFlow';
import { STEP_COMPONENTS } from '../../registry';
import { draftKey } from '../../../../../lib/coachConsultation/draft';
import type { CoachConsultApi } from '../../../../../lib/coachConsultation/api';
import type { CoachAIBudgetResponse } from '../../../../../api/types/coachAIBudget';
import { onPhone, type Part, type Placed } from '../../../../../testSupport/phoneScreen';

const BUDGET: CoachAIBudgetResponse = {
  period_start: '2026-10-01T00:00:00.000Z',
  period_end: '2026-11-01T00:00:00.000Z',
  base_displayed_cents: 12500,
  pack_displayed_cents: 0,
  total_displayed_cents: 12500,
  used_displayed_cents: 0,
  remaining_displayed_cents: 12500,
  pct_used: 0,
  base_actual_cents: 4000,
  value_multiplier: '3.125',
  actual_used_cents: 0,
  pack_options_cents: [1000, 2500, 9900],
  custom_pack_bounds_cents: { min: 500, max: 50000 },
};
const SOLD: CoachCredits = { budget: BUDGET, packsSold: true };
const NOT_SOLD: CoachCredits = { budget: BUDGET, packsSold: false };

function props(over: Partial<CoachStepProps> = {}): CoachStepProps {
  return {
    answers: {},
    setAnswers: jest.fn(),
    onNext: jest.fn(),
    onBack: jest.fn(),
    onFinishLater: jest.fn(),
    progress: { chapter: 5, position: 2, count: 2, total: 5 },
    eyebrow: 'Your practice · 5 of 5',
    firstName: 'Jordan',
    completing: false,
    credits: SOLD,
    ...over,
  };
}

beforeEach(() => {
  jest.clearAllMocks();
  mockInviteLink.mockResolvedValue({ code: 'GP-RS7K2Q', url: 'https://app.trygrowthproject.com/join/GP-RS7K2Q' });
});

const pool = (over: Partial<CoachAIBudgetResponse>, packsSold = true): CoachCredits => ({ budget: { ...BUDGET, ...over }, packsSold });
type Ui = Awaited<ReturnType<typeof render>>;
/** Everything the page writes, in the order it stands there. */
const words = (ui: Ui): string[] => {
  const out: string[] = [];
  const walk = (node: unknown) => {
    if (typeof node === 'string') out.push(node);
    else if (node && typeof node === 'object') ((node as { children?: unknown[] }).children ?? []).forEach(walk);
  };
  ui.container.children.forEach(walk);
  return out;
};
const PAGE = ['Finish later', 'Your practice · 5 of 5', 'Your AI credits.', '$125', 'Free for you, every\u00a0month.', 'They come back on Nov 1.', 'How credits work', 'Continue'];

describe('KC Your AI credits', () => {
  it('says the free amount, that it comes every month and when, and one Continue', async () => {
    const p = props();
    const ui = await render(<KCAICredits {...p} />);
    expect(words(ui)).toEqual(PAGE);
    expect(ui.getByTestId('coach-step-KC')).toBeTruthy();
    expect(ui.getByRole('header')).toHaveTextContent('Your AI credits.');
    expect(ui.getByTestId('kc-free').props.accessibilityLabel).toBe(`$125. ${PAGE[4]} ${PAGE[5]}`);
    expect(ui.getAllByRole('button').map((b) => b.props.accessibilityLabel)).toEqual(['Back', 'Finish later', 'How credits work', 'Continue']);
    await fireEvent.press(ui.getByTestId('kc-continue'));
    await fireEvent.press(ui.getByTestId('coach-consult-topbar-back'));
    await fireEvent.press(ui.getByTestId('coach-consult-finish-later'));
    expect([p.onNext, p.onBack, p.onFinishLater].map((f) => (f as jest.Mock).mock.calls.length)).toEqual([1, 1, 1]);
  });

  it.each<[string, Partial<CoachAIBudgetResponse>]>([
    ['nothing used', {}],
    ['42 dollars used', { used_displayed_cents: 4200, remaining_displayed_cents: 8300, pct_used: 33.6 }],
    ['all of it used', { used_displayed_cents: 12500, remaining_displayed_cents: 0, pct_used: 100 }],
    ['credit bought on top', { pack_displayed_cents: 2500, total_displayed_cents: 15000, used_displayed_cents: 4200, remaining_displayed_cents: 10800, pct_used: 28 }],
  ])('"why would is say 42 dolalrs used when there in account creation, ever?" (owner #ALM-E210): with %s the page reads the same', async (_name, over) => {
    const ui = await render(<KCAICredits {...props({ credits: pool(over) })} />);
    expect(words(ui)).toEqual(PAGE);
    expect(words(ui).join(' ')).not.toMatch(/used|usage|left|\//i);
    // The one bar of the page is the setup's own.
    expect(ui.getAllByRole('progressbar').map((b) => b.props.testID)).toEqual(['coach-consult-progress']);
  });

  it("another amount from the server stands on the page and in the sheet; nothing is typed in", async () => {
    const ui = await render(<KCAICredits {...props({ credits: pool({ base_displayed_cents: 6250, total_displayed_cents: 8750 }) })} />);
    expect(ui.getByTestId('kc-amount')).toHaveTextContent('$62.50');
    await fireEvent.press(ui.getByTestId('kc-how'));
    expect(ui.getByText('The full $62.50 is there again on the first. What is left of the free part does not carry over.')).toBeTruthy();
    expect(words(ui).join(' ')).not.toMatch(/125|87/);
  });

  it('leaves the day out when it cannot be read', async () => {
    const ui = await render(<KCAICredits {...props({ credits: pool({ period_end: 'soon' }) })} />);
    expect(words(ui)).toEqual(PAGE.filter((line) => !line.startsWith('They come back')));
    expect(ui.getByTestId('kc-free').props.accessibilityLabel).toBe(`$125. ${PAGE[4]}`);
  });

  it("Roman's old line, the dark card and buying are gone from the page, on a build that sells packs too", async () => {
    const ui = await render(<KCAICredits {...props()} />);
    expect(ui.queryByText(/Ask me as often/)).toBeNull();
    expect(ui.queryByLabelText(/^Roman says/)).toBeNull();
    expect(ui.queryByTestId('credit-card')).toBeNull();
    expect(ui.queryByText(/buy/i)).toBeNull();
  });
});

describe('How credits work', () => {
  const ROWS = ['Every month', 'What uses them', 'If they run out'];
  const label = (ui: Ui, key: string) => ui.getByTestId(`credit-rows-${key}`).props.accessibilityLabel;

  it('is one tap away: four rows, the free part first, the others word for word', async () => {
    const ui = await render(<KCAICredits {...props()} />);
    for (const row of [...ROWS, 'Adding more']) expect(ui.queryByText(row)).toBeNull();
    expect(ui.queryByTestId('credit-rows')).toBeNull();
    await fireEvent.press(ui.getByTestId('kc-how'));
    const sheet = within(ui.getByTestId('how-credits-work'));
    expect(sheet.getByRole('header')).toHaveTextContent('How credits work');
    expect(sheet.getByTestId('credit-rows').children.map((row) => (row as { props: { testID: string } }).props.testID)).toEqual(['month', 'uses', 'runOut', 'add'].map((key) => `credit-rows-${key}`));
    expect(label(ui, 'month')).toBe('Every month. The full $125 is there again on the first. What is left of the free part does not carry over.');
    expect(label(ui, 'uses')).toBe('What uses them. Roman and AI features, for you and your clients.');
    expect(label(ui, 'runOut')).toBe('If they run out. Roman and AI features pause for you and your clients until they renew. Everything else keeps working.');
    expect(label(ui, 'add')).toBe('Adding more. Tap Buy more credits on your Money page. Credit you buy and do not use carries over.');
    expect(sheet.getAllByRole('button').map((b) => b.props.accessibilityLabel)).toEqual(['Close']); // nothing to buy here
  });

  it('says where to find them, and nothing about buying, where packs are not sold', async () => {
    const ui = await render(<KCAICredits {...props({ credits: NOT_SOLD })} />);
    await fireEvent.press(ui.getByTestId('kc-how'));
    expect(label(ui, 'find')).toBe('Where to find them. Always on your Money page.');
    expect(ui.queryByText('Adding more')).toBeNull();
    expect(words(ui).join(' ')).not.toMatch(/buy/i);
  });

  it('a hairline stands between the rows and none over the first', async () => {
    const ui = await render(<KCAICredits {...props()} />);
    await fireEvent.press(ui.getByTestId('kc-how'));
    const over = ['month', 'uses', 'runOut', 'add'].map((key) => StyleSheet.flatten(ui.getByTestId(`credit-rows-${key}`).props.style).borderTopWidth ?? 0);
    expect(over).toEqual([0, StyleSheet.hairlineWidth, StyleSheet.hairlineWidth, StyleSheet.hairlineWidth]);
  });

  it.each<[string, (ui: Ui) => unknown]>([
    ['Close', (ui) => fireEvent.press(ui.getByTestId('how-credits-work-close'))],
    ['a tap on the dim page', (ui) => fireEvent.press(ui.getByTestId('how-credits-work-scrim', { includeHiddenElements: true }))],
    ["Android's Back", (ui) => fireEvent(ui.getByTestId('how-credits-work'), 'requestClose')],
  ])('%s closes it, and the page is still there', async (_name, close) => {
    const p = props();
    const ui = await render(<KCAICredits {...p} />);
    await fireEvent.press(ui.getByTestId('kc-how'));
    await close(ui);
    expect(ui.queryByTestId('how-credits-work')).toBeNull();
    expect(words(ui)).toEqual(PAGE);
    expect(p.onNext).not.toHaveBeenCalled();
    expect(p.onBack).not.toHaveBeenCalled();
  });
});

describe('on a phone', () => {
  const PIXEL = 0.4; // the phone puts every edge on a whole pixel, three to a point
  const foot = (p: Placed) => p.y + p.height;
  type Phone = { width: number; height: number; top: number; bottom: number; text: number };
  async function open({ width, height, top, bottom, text }: Phone, credits = SOLD) {
    const window = { width, height, scale: 3, fontScale: text };
    Dimensions.set({ window, screen: window });
    const ui = await render(<SafeAreaInsetsContext.Provider value={{ top, bottom, left: 0, right: 0 }}><View style={{ flex: 1 }}><KCAICredits {...props({ credits })} /></View></SafeAreaInsetsContext.Provider>);
    const by = (id: string) => onPhone(ui.container.children as unknown as Part[], { width, height, fontScale: text }).find((p) => p.part.props.testID === id) as Placed;
    return { ui, by };
  }
  const PHONES: [string, Phone][] = [1, 1.3].flatMap((text) => ([
    [`412 by 915, text ${text}`, { width: 412, height: 915, top: 24, bottom: 24, text }],
    [`393 by 852, text ${text}`, { width: 393, height: 852, top: 59, bottom: 34, text }],
    [`360 by 780, text ${text}`, { width: 360, height: 780, top: 24, bottom: 24, text }],
    [`440 by 956, text ${text}`, { width: 440, height: 956, top: 62, bottom: 34, text }],
  ] as [string, Phone][]));

  it.each(PHONES)('%s: the block stands in the middle of the room that is left, whole, over Continue', async (_name, phone) => {
    const { by } = await open(phone);
    const [free, how, go, title] = ['kc-free', 'kc-how', 'kc-continue', 'kc-title'].map(by);
    expect(free.y).toBeGreaterThan(foot(title));
    expect(foot(how)).toBeLessThanOrEqual(go.y - 12);
    expect(how.height).toBeGreaterThanOrEqual(44 - PIXEL);
    expect(by('kc-amount').height).toBeGreaterThanOrEqual(124 * 1.25 * Math.min(phone.text, 1.1) - 1); // the foot of the dollar sign
    const [room, amount] = [by('kc-room'), by('kc-amount')];
    expect(room.y).toBeGreaterThanOrEqual(foot(title) - PIXEL);
    // 15 of the number's line are taken out of the room over it.
    expect(Math.abs(amount.y + 15 - room.y - (foot(room) - foot(how)))).toBeLessThan(2);
  });

  it('a longer amount stays on one line and gets smaller', async () => {
    const phone = { width: 360, height: 780, top: 24, bottom: 24, text: 1.3 };
    const size = async (cents: number) => { const { ui } = await open(phone, pool({ base_displayed_cents: cents })); return [ui.getByTestId('kc-amount').props.numberOfLines, StyleSheet.flatten(ui.getByTestId('kc-amount').props.style).fontSize]; };
    expect(await size(12500)).toEqual([1, 124]);
    const [lines, small] = await size(1234550);
    expect(lines).toBe(1);
    expect(small).toBeLessThan(90);
  });

  it.each(PHONES)('%s: the sheet keeps Close in sight and clears the bar at the foot', async (_name, phone) => {
    const { ui, by } = await open(phone);
    await fireEvent.press(ui.getByTestId('kc-how'));
    const [sheet, close, rows] = ['how-credits-work', 'how-credits-work-close', 'credit-rows'].map(by);
    expect(Math.abs(foot(sheet) - phone.height)).toBeLessThan(PIXEL);
    expect(sheet.y).toBeGreaterThanOrEqual(phone.height * 0.08 - 1);
    expect(close.height).toBeGreaterThanOrEqual(44 - PIXEL);
    expect(close.y).toBeGreaterThanOrEqual(sheet.y);
    expect(foot(rows)).toBeLessThanOrEqual(phone.height - Math.max(phone.bottom, 16) + PIXEL);
  });
});

describe('K8 AI credits row', () => {
  it('adds "AI credits" after the link for a head coach with a pool', async () => {
    const ui = await render(<K8PracticeReady {...props({ progress: null, eyebrow: 'Your practice', answers: { display_name: 'Jordan Reyes' } })} />);
    expect(ui.getByTestId('k8-credits')).toBeTruthy();
    expect(ui.getByText('AI credits')).toBeTruthy();
    expect(ui.getByText('$125 every month, on your Money page.')).toBeTruthy();
  });

  it('leaves it out without a pool', async () => {
    const ui = await render(<K8PracticeReady {...props({ progress: null, credits: null, answers: { display_name: 'Jordan Reyes' } })} />);
    expect(ui.queryByTestId('k8-credits')).toBeNull();
    expect(ui.queryByText('AI credits')).toBeNull();
  });
});

describe('KC in the flow', () => {
  const steps = { ...STEP_COMPONENTS, KR: KRMeetRoman, KC: KCAICredits };
  async function fromK6(credits: CoachCredits | null) {
    await AsyncStorage.setItem(
      draftKey('kc1'),
      JSON.stringify({ v: 1, step: 'K6', updatedAt: '2026-10-13T20:00:00.000Z', answers: { display_name: 'Jordan Reyes', clients_today: 'none' } }),
    );
    const api: jest.Mocked<CoachConsultApi> = {
      load: jest.fn().mockResolvedValue(null),
      saveDraft: jest.fn().mockResolvedValue('saved'),
      complete: jest.fn().mockResolvedValue(undefined),
    };
    const ui = await render(
      <CoachConsultationFlow userId="kc1" user={{ name: 'Jordan Reyes' }} api={api} onComplete={jest.fn()} steps={steps} credits={credits} />,
    );
    await waitFor(() => expect(ui.getByTestId('k6-later')).toBeTruthy());
    await fireEvent.press(ui.getByTestId('k6-later'));
    return { ui, api };
  }

  it('goes K6, KR, KC, K8 for a head coach; back from K8 returns to KC, KR and K6', async () => {
    const { ui } = await fromK6(SOLD);
    expect(ui.getByTestId('coach-step-KR')).toBeTruthy();
    await fireEvent.press(ui.getByTestId('kr-continue'));
    expect(ui.getByTestId('coach-step-KC')).toBeTruthy();
    expect(ui.getByText('Your practice · 5 of 5')).toBeTruthy();
    await fireEvent.press(ui.getByTestId('kc-continue'));
    expect(ui.getByTestId('coach-step-K8')).toBeTruthy();
    expect(ui.getByText('$125 every month, on your Money page.')).toBeTruthy();
    await fireEvent.press(ui.getByTestId('coach-consult-topbar-back'));
    expect(ui.getByTestId('coach-step-KC')).toBeTruthy();
    await fireEvent.press(ui.getByTestId('coach-consult-topbar-back'));
    expect(ui.getByTestId('coach-step-KR')).toBeTruthy();
    await fireEvent.press(ui.getByTestId('coach-consult-topbar-back'));
    expect(ui.getByTestId('coach-step-K6')).toBeTruthy();
  });

  it('pauses on KC through Finish later', async () => {
    const { ui, api } = await fromK6(SOLD);
    await fireEvent.press(ui.getByTestId('kr-continue'));
    await fireEvent.press(ui.getByTestId('coach-consult-finish-later'));
    await waitFor(() => expect(api.saveDraft).toHaveBeenCalledWith(expect.objectContaining({ display_name: 'Jordan Reyes' }), 'KC'));
  });

  it('goes straight from K6 to K8, with no Roman page and no credits row, without a pool (a member of a team, credits that did not load)', async () => {
    const { ui } = await fromK6(null);
    expect(ui.queryByTestId('coach-step-KR')).toBeNull();
    expect(ui.queryByTestId('coach-step-KC')).toBeNull();
    expect(ui.getByTestId('coach-step-K8')).toBeTruthy();
    expect(ui.queryByTestId('k8-credits')).toBeNull();
  });
});
