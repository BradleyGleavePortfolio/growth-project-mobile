/**
 * COACH-CALENDAR-FIRST-M (K5 Style C, C_first): the three first steps as a coach sees and hears them, and as a phone lays
 * them out. When they stand on the Calendar page is in calendarFirstStepsWhen.test.tsx.
 */
import React from 'react';
import { Dimensions, StyleSheet, View } from 'react-native';
import { cleanup, fireEvent, render, within } from '@testing-library/react-native';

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

const words = (p: Part | string): string => (typeof p === 'string' ? p : (p.children ?? []).map(words).join(''));
const right = (p: Placed) => p.x + p.width;
const foot = (p: Placed) => p.y + p.height;
const holds = (outer: Placed, p: Placed) => p.x >= outer.x - 0.5 && right(p) <= right(outer) + 0.5 && p.y >= outer.y - 0.5 && foot(p) <= foot(outer) + 0.5;
const SIZES = [320, 360, 375, 390].flatMap((width) => [1, 1.3, 2].map((scale) => [width, scale] as const));


it.each(SIZES)('LS the line of step 1 at %i wide, text at %d, on the phone\u2019s own engine', async (width, fontScale) => {
  const phone = { width, height: 844, scale: 3, fontScale };
  Dimensions.set({ window: phone, screen: phone });
  const r = await render(
    <View style={{ paddingHorizontal: layout.gutter }}>
      <CalendarFirstSteps hours={false} type short rules={{ min_notice_minutes: 20159, booking_window_days: 365 }} onOpen={onOpen} />
    </View>);
  expect([round(r, 'hours'), round(r, 'types'), row(r, 'hours').props.accessibilityLabel]).toEqual(['1*', 'done', 'Set your weekly hours, Your hours are shorter than your sessions.']);
  const parts = onPhone([r.toJSON() as unknown as Part], phone);
  const byId = (id: string) => parts.filter((p) => p.part.props.testID === id);
  const rows = STEPS.map((step) => byId(`calendar-step-${step}`)[0]);
  const rounds = byId('calendar-step-round');
  const chevrons = byId('calendar-step-open');
  rows.forEach((at, i) => {
    expect(at.height).toBeGreaterThanOrEqual(56);
    if (i) expect(at.y).toBeGreaterThanOrEqual(foot(rows[i - 1]) - 0.5);
    const texts = parts.filter((p) => p.part.type === 'Text' && holds(at, p) && p.x > right(rounds[i]) && right(p) <= chevrons[i].x);
    expect(texts.length).toBe(2);
    expect(texts[1].y).toBeGreaterThanOrEqual(foot(texts[0]) - 0.5);
  });
  const line = parts.find((p) => p.part.type === 'Text' && words(p.part).startsWith('Your hours are'))!;
  console.log(`LS-LAYOUT ${width} ${fontScale} line ${Math.round(line.width)}x${Math.round(line.height)} row ${Math.round(rows[0].height)}`);
  for (const p of parts.filter((q) => q.part.type === 'Text' && words(q.part).includes(' '))) {
    for (const word of words(p.part).split(' ')) {
      const alone = onPhone([{ type: 'View', props: { style: { width: p.width } }, children: [{ ...p.part, children: [word] }] }], phone);
      const high = Number(StyleSheet.flatten(p.part.props.style as object as { lineHeight: number }).lineHeight) * Math.min(fontScale, Number(p.part.props.maxFontSizeMultiplier ?? Infinity));
      expect([word, alone.at(-1)!.height < 1.5 * high]).toEqual([word, true]);
    }
  }
});
