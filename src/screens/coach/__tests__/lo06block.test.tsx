/**
 * COACH-CALENDAR-FIRST-M (K5 Style C, C_first): the three first steps as a coach sees and hears them, and as a phone lays
 * them out. When they stand on the Calendar page is in calendarFirstStepsWhen.test.tsx.
 */
import React from 'react';
import { Dimensions, StyleSheet, View } from 'react-native';
import { cleanup, fireEvent, render, within } from '@testing-library/react-native';

jest.mock('../CalendarFirstSteps', () => jest.requireActual('../CalendarFirstSteps.lo06'));
jest.mock('../../../services/sentry', () => ({ captureError: jest.fn() }));

import { onPhone, type Part, type Placed } from '../../../testSupport/phoneScreen';
import { layout, lightTokens } from '../../../theme/tokens';
import { CalendarFirstSteps } from '../CalendarFirstSteps';

jest.setTimeout(300_000);
const SENTENCE = 'Clients can\u2019t book you yet.';
const HOURS = 'Set the hours you take sessions. Your clients see open times inside them, in their own time.';
const RULES = { min_notice_minutes: 5, booking_window_days: 120 };
const onOpen = jest.fn();
type Props = React.ComponentProps<typeof CalendarFirstSteps>;
const draw = (over: Partial<Props> = {}) => render(<CalendarFirstSteps hours={false} type={false} rules={RULES} onOpen={onOpen} {...over} />);
type Rendered = Awaited<ReturnType<typeof draw>>;
const hidden = { includeHiddenElements: true };
const STEPS = ['hours', 'types', 'rules'] as const;
const row = (r: Rendered, step: (typeof STEPS)[number]) => r.getByTestId(`calendar-step-${step}`);
/** What stands in the round at the left of a row: "1", "2", "3", or "done" for the check mark; with * when the round is filled. */
const round = (r: Rendered, step: (typeof STEPS)[number]) => {
  const at = within(row(r, step)).getByTestId('calendar-step-round', hidden);
  const { backgroundColor, borderColor } = StyleSheet.flatten(at.props.style);
  const filled = backgroundColor === lightTokens.accent;
  expect(borderColor === lightTokens.accent).toBe(filled);
  const number = within(at).queryByText(/^[123]$/, hidden);
  if (number && filled) expect(StyleSheet.flatten(number.props.style).color).toBe(lightTokens.textOnAccent);
  return `${number ? number.props.children : 'done'}${filled ? '*' : ''}`;
};

beforeEach(() => jest.clearAllMocks());
afterEach(async () => { await cleanup(); });

it.each<[string, Partial<Props>, string[], boolean]>([
  ['no hours and no type', {}, ['1*', '2', '3'], true],
  ['a type but no hours', { type: true }, ['1*', 'done', '3'], true],
  ['hours but no type', { hours: true }, ['done', '2*', '3'], false],
  ['no hours, the types not read', { type: undefined }, ['1*', '2', '3'], true],
  ['no type, the hours not read: nothing is said about them', { hours: undefined }, ['1', '2', '3'], false],
])('%s: which step is next and which is done, and the hours are asked for only while there are none', async (_name, over, rounds, asks) => {
  const r = await draw(over);
  expect(r.getByRole('header', { name: SENTENCE })).toBeTruthy();
  expect(STEPS.map((step) => round(r, step))).toEqual(rounds);
  expect(r.queryAllByText(HOURS)).toHaveLength(asks ? 1 : 0);
  expect(r.queryAllByRole('button', { name: 'Set your hours' })).toHaveLength(asks ? 1 : 0);
});

it('a screen reader hears each row as one button with its words, and "done" only for a done step', async () => {
  const r = await draw({ hours: true });
  expect(r.getAllByRole('button').map((b) => b.props.accessibilityLabel)).toEqual([
    'Set your weekly hours, done', 'Add what clients can book, For example a 30 minute check-in call',
    'Check your booking rules, Now 5 minutes notice, up to 120 days ahead',
  ]);
});

it.each([
  [5, 120, 'Now 5 minutes notice, up to 120 days ahead'], [60, 30, 'Now 1 hour notice, up to 30 days ahead'], [1440, 1, 'Now 1 day notice, up to 1 day ahead'],
  [2880, 365, 'Now 2 days notice, up to 365 days ahead'], [90, 14, 'Now 90 minutes notice, up to 14 days ahead'],
])('the rules: %i minutes and %i days read "%s"', async (min_notice_minutes, booking_window_days, line) => {
  const r = await draw({ rules: { min_notice_minutes, booking_window_days } });
  expect(within(row(r, 'rules')).getByText(line)).toBeTruthy();
});

it('rules that were not read leave their line out; rules that are not offered leave the row out', async () => {
  const r = await draw({ rules: undefined });
  expect(within(row(r, 'rules')).getByText('Check your booking rules')).toBeTruthy();
  expect(r.queryByText(/notice/)).toBeNull();
  await r.rerender(<CalendarFirstSteps hours={false} type={false} rules={null} onOpen={onOpen} />);
  expect(r.queryByTestId('calendar-step-rules')).toBeNull();
  expect(row(r, 'types')).toBeTruthy();
});

it('each row opens its own page, and the button opens the page of row 1', async () => {
  const r = await draw();
  for (const step of STEPS) await fireEvent.press(row(r, step));
  await fireEvent.press(r.getByRole('button', { name: 'Set your hours' }));
  expect(onOpen.mock.calls.map(([step]) => step)).toEqual(['hours', 'types', 'rules', 'hours']);
});

const words = (p: Part | string): string => (typeof p === 'string' ? p : (p.children ?? []).map(words).join(''));
const right = (p: Placed) => p.x + p.width;
const foot = (p: Placed) => p.y + p.height;
const holds = (outer: Placed, p: Placed) => p.x >= outer.x - 0.5 && right(p) <= right(outer) + 0.5 && p.y >= outer.y - 0.5 && foot(p) <= foot(outer) + 0.5;
const SIZES = [320, 360, 375, 390].flatMap((width) => [1, 1.3, 2].map((scale) => [width, scale] as const));

it.each(SIZES)('%i wide, text at %d, on the phone\u2019s own engine: whole rows of 56 or more, rounds of 28, chevrons in one line, no word broken', async (width, fontScale) => {
  const phone = { width, height: 844, scale: 3, fontScale };
  Dimensions.set({ window: phone, screen: phone });
  for (const hours of [false, true]) {
    const r = await render(
      <View style={{ paddingHorizontal: layout.gutter }}>
        <CalendarFirstSteps hours={hours} type={false} rules={{ min_notice_minutes: 20159, booking_window_days: 365 }} onOpen={onOpen} />
      </View>);
    const parts = onPhone([r.toJSON() as unknown as Part], phone);
    const byId = (id: string) => parts.filter((p) => p.part.props.testID === id);
    const [card] = byId('calendar-first-steps');
    expect([card.x, card.width]).toEqual([layout.gutter, width - 2 * layout.gutter]);
    const rows = STEPS.map((step) => byId(`calendar-step-${step}`)[0]);
    const rounds = byId('calendar-step-round');
    const chevrons = byId('calendar-step-open');
    expect([rounds.length, chevrons.length]).toEqual([3, 3]);
    rows.forEach((at, i) => {
      expect(at.height).toBeGreaterThanOrEqual(56);
      expect(at.y).toBeGreaterThanOrEqual(i ? foot(rows[i - 1]) - 0.5 : card.y);
      expect([rounds[i].width, rounds[i].height, rounds[i].x]).toEqual([28, 28, rounds[0].x]);
      expect(chevrons[i].width).toBe(chevrons[0].width);
      expect(right(chevrons[i])).toBeCloseTo(right(rows[0]), 1);
      const texts = parts.filter((p) => p.part.type === 'Text' && holds(at, p) && p.x > right(rounds[i]) && right(p) <= chevrons[i].x);
      expect(texts.length).toBe(i ? 2 : 1); // every word of the row is between the round and the chevron
      expect(holds(rounds[i], parts.find((p) => p.part.type === 'Text' && holds(rounds[i], p))!)).toBe(true);
    });
    expect(foot(rows[2])).toBeLessThanOrEqual(foot(card) + 0.5);
    // A word too long for its line would be broken by letters: the text would then be higher with that word alone.
    for (const p of parts.filter((q) => q.part.type === 'Text' && words(q.part).includes(' '))) {
      for (const word of words(p.part).split(' ')) {
        const alone = onPhone([{ type: 'View', props: { style: { width: p.width } }, children: [{ ...p.part, children: [word] }] }], phone);
        const line = Number(StyleSheet.flatten(p.part.props.style as object as { lineHeight: number }).lineHeight) * Math.min(fontScale, Number(p.part.props.maxFontSizeMultiplier ?? Infinity));
        expect([word, alone.at(-1)!.height < 1.5 * line]).toEqual([word, true]);
      }
    }
    // As drawn: at 390 the example stands on one line, no word of it alone on a second.
    const example = parts.find((p) => p.part.type === 'Text' && words(p.part).startsWith('For example'));
    if (width === 390 && fontScale === 1) expect(Math.round(example!.height)).toBe(18);
    const button = parts.find((p) => p.part.props.accessibilityLabel === 'Set your hours');
    if (hours) expect(button).toBeUndefined();
    else expect([button!.x, button!.width, button!.height >= 54, button!.y >= foot(card)]).toEqual([card.x, card.width, true, true]);
    await cleanup();
  }
});
