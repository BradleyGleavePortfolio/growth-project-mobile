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

const words = (p: Part | string): string => (typeof p === 'string' ? p : (p.children ?? []).map(words).join(''));
const right = (p: Placed) => p.x + p.width;
const foot = (p: Placed) => p.y + p.height;
const holds = (outer: Placed, p: Placed) => p.x >= outer.x - 0.5 && right(p) <= right(outer) + 0.5 && p.y >= outer.y - 0.5 && foot(p) <= foot(outer) + 0.5;
const SIZES = [320, 360, 375, 390].flatMap((width) => [1, 1.3, 2].map((scale) => [width, scale] as const));


afterEach(async () => { await cleanup(); });
const LINE = 'Your hours are shorter than your sessions.';
const seenAt: string[] = [];
it.each(SIZES)('LO round 1: %i wide, text at %d: the line of step 1 is whole, between the round and the chevron, no word broken, nothing over anything', async (width, fontScale) => {
  const phone = { width, height: 844, scale: 3, fontScale };
  Dimensions.set({ window: phone, screen: phone });
  const r = await render(
    <View style={{ paddingHorizontal: layout.gutter }}>
      <CalendarFirstSteps hours={false} type short rules={{ min_notice_minutes: 20159, booking_window_days: 365 }} onOpen={onOpen} />
    </View>);
  const parts = onPhone([r.toJSON() as unknown as Part], phone);
  const byId = (id: string) => parts.filter((p) => p.part.props.testID === id);
  const [card] = byId('calendar-first-steps');
  const rows = STEPS.map((step) => byId(`calendar-step-${step}`)[0]);
  const rounds = byId('calendar-step-round');
  const chevrons = byId('calendar-step-open');
  const line = parts.filter((p) => p.part.type === 'Text' && words(p.part) === LINE);
  const title = parts.find((p) => p.part.type === 'Text' && words(p.part) === 'Set your weekly hours')!;
  expect(line).toHaveLength(1);
  seenAt.push(`[${width} x ${fontScale} y ${line[0].y} foot ${foot(title)} x ${line[0].x} right ${right(line[0])} chevron ${chevrons[0].x} rowFoot ${foot(rows[0])} lineFoot ${foot(line[0])}]`);
  expect(holds(rows[0], line[0]) && line[0].x > right(rounds[0]) && right(line[0]) <= chevrons[0].x && line[0].y >= foot(title) - 1).toBe(true);
  rows.forEach((at, i) => { expect(at.height).toBeGreaterThanOrEqual(56); expect(at.y).toBeGreaterThanOrEqual(i ? foot(rows[i - 1]) - 0.5 : card.y); });
  expect(foot(rows[2])).toBeLessThanOrEqual(foot(card) + 0.5);
  const lh = 18 * fontScale;
  for (const word of LINE.split(' ')) {
    const alone = onPhone([{ type: 'View', props: { style: { width: line[0].width } }, children: [{ ...line[0].part, children: [word] }] }], phone);
    expect([word, alone.at(-1)!.height < 1.5 * lh]).toEqual([word, true]);
  }
  seenAt.push(`${width} x ${fontScale}: ${Math.round(line[0].height / lh)} lines, row ${Math.round(rows[0].height)}, under the title by ${(line[0].y - foot(title)).toFixed(2)}`);
});
it('LO round 1: how many lines', () => { process.stdout.write(`\nLINES ${seenAt.join(' | ')}\n`); });
