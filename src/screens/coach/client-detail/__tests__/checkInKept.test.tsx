/**
 * CHECKIN-KEPT-M, the coach's side: in a client's file, on the Timeline, the coach's own questions and the client's answers
 * to them. The real tab over the file's real read, with the rows as the server sends them (CheckIn.answers); laid out by
 * the phone's own engine where the place matters. The numbers are the points of the order.
 */
import React, { useEffect } from 'react';
import { act, fireEvent, render, waitFor, within } from '@testing-library/react-native';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';

const mockTimeline = jest.fn();
const mockReview = jest.fn();
jest.mock('../../../../services/api', () => ({
  __esModule: true,
  default: { get: jest.fn(), post: jest.fn(() => new Promise(() => undefined)), patch: jest.fn() },
  coachApi: { getClientTimeline: (...a: unknown[]) => mockTimeline(...a), markCheckInReviewed: (...a: unknown[]) => mockReview(...a) },
}));
jest.mock('../../../../services/commandCenterApi', () => ({ commandCenterApi: {} }));
const mockPhone = { width: 390, height: 844, scale: 3, fontScale: 1 };
jest.mock('react-native/Libraries/Utilities/useWindowDimensions', () => ({ __esModule: true, default: () => ({ ...mockPhone }) }));
jest.mock('../../../../hooks/useNetworkStatus', () => ({ useNetworkStatus: () => ({}), isEffectivelyOnline: () => true }));
jest.mock('@expo/vector-icons', () => {
  const { View: Box } = jest.requireActual('react-native');
  return { Ionicons: ({ size, name }: { size: number; name: string }) => <Box testID={`icon-${name}`} style={{ width: size, height: size }} /> };
});

import { StyleSheet } from 'react-native';
import { onPhone, type Part } from '../../../../testSupport/phoneScreen';
import { layout, lightTokens } from '../../../../theme/tokens';
import { testColors } from '../../../client/wearables/recoveryTestColors';
import { TimelineTab } from '../TimelineTab';
import { checkInSubtitle, useClientDetailData } from '../useClientDetailData';

type Answer = { id: string; kind: string; text: string; value: unknown };
const own = (kind: string, text: string, value: unknown): Answer => ({ id: `q-${text}`, kind, text, value });
const asks = (...each: Answer[][]) => ({ asks: each.map((answers, i) => ({ id: `m${i}`, piece: `p${i}`, at: '2026-11-06T08:00:00.000Z', own: answers })) });
type Row = Record<string, unknown>;
const row = (extra: Row): Row => ({ id: 'it', coach_id: 'coach-1', date: '2026-11-06T00:00:00.000Z', reviewed_by_coach: false, mood: null, energy: null, sleep_hours: null, notes: null, answers: null, ...extra });
const [HARD, HUNGER, WALK, WEIGHT] = ['What was hard this week?', 'How hungry were you?', 'Did you walk every day?', 'What did you weigh today?'];
const FOUR = [own('words', HARD, 'Late dinners.'), own('scale', HUNGER, 4), own('yes_no', WALK, false), own('number', WEIGHT, 182.35)];

let loads: () => Promise<void>;
function File() {
  const { timeline, loadTimeline, markCheckInReviewed } = useClientDetailData('client-1', testColors, 'coach-1');
  loads = () => loadTimeline(90);
  useEffect(() => { void loadTimeline(90); }, [loadTimeline]);
  return <TimelineTab events={timeline} onLoad={() => undefined} days={90} viewerId="coach-1" onMarkReviewed={markCheckInReviewed} clientId="client-1" clientName="Maya Torres" />;
}
async function open(...rows: Row[]) {
  mockTimeline.mockResolvedValue({ data: { checkIns: rows } });
  const view = await render(<QueryClientProvider client={new QueryClient()}><File /></QueryClientProvider>);
  await waitFor(() => expect(view.getAllByText('Check-in')).toHaveLength(rows.length));
  return view;
}
type View_ = Awaited<ReturnType<typeof open>>;
type Node = { type: string; props: Record<string, unknown>; children: Array<Node | string> | null };
const say = (node: Node | string): string => (typeof node === 'string' ? node : (node.children ?? []).map(say).join('')).replace(/\u00A0/g, ' ');
const texts = (node: Node | string): string[] => (typeof node === 'string' ? [] : node.type === 'Text' ? [say(node)] : (node.children ?? []).flatMap(texts));
/** What stands between "Check-in" and the day, in order. */
const said = (view: View_) => { const lines = texts(view.toJSON() as unknown as Node); const from = lines.indexOf('Check-in') + 1; return lines.slice(from, lines.findIndex((l, i) => i >= from && /^(Nov \d+|Today|Yesterday|\d days ago)$/.test(l))); };
const styleOf = (view: View_, words: string) => StyleSheet.flatten(view.getByText(words).props.style) as { fontSize: number; color: string };

beforeEach(() => {
  jest.clearAllMocks();
  Object.assign(mockPhone, { width: 390, height: 844, fontScale: 1 });
  mockReview.mockResolvedValue({ data: {} });
});

describe('17: the questions and the answers in the row of the check-in', () => {
  it('17: each question over its answer in the order asked, then in the same way what the client gave of the daily four', async () => {
    const view = await open(row({ answers: asks(FOUR), mood: 4, energy: 2, sleep_hours: 7, notes: 'Legs heavy.' }));
    expect(said(view)).toEqual([
      HARD, 'Late dinners.', HUNGER, '4 of 5', WALK, 'No', WEIGHT, '182.35',
      'Mood', 'Good', 'Energy', 'Low', 'Sleep', '7 h', 'A line for you', 'Legs heavy.',
    ]);
    const [question, answer] = [styleOf(view, HARD), styleOf(view, 'Late dinners.')];
    expect(question.fontSize).toBeLessThan(answer.fontSize);
    expect([question.color, answer.color]).toEqual([lightTokens.textMuted, lightTokens.textPrimary]);
    expect(view.getByLabelText(`${HUNGER}\n4 of 5`)).toBeTruthy(); // a screen reader hears the two as one
  });

  it('17: "Left empty" is for what was not answered, never for 0, No or 1; a daily one that was not given does not stand', async () => {
    const view = await open(row({ energy: 1, sleep_hours: 0, answers: asks([own('words', HARD, null), own('number', WEIGHT, 0), own('yes_no', WALK, false), own('scale', HUNGER, 1), own('yes_no', 'Slept in?', true)]) }));
    expect(said(view)).toEqual([HARD, 'Left empty', WEIGHT, '0', WALK, 'No', HUNGER, '1 of 5', 'Slept in?', 'Yes', 'Energy', 'Exhausted', 'Sleep', '0 h']);
  });

  it('17: two check-ins of one day one under the other, the daily four once at the end', async () => {
    const view = await open(row({ mood: 5, answers: asks([own('yes_no', WALK, true)], [], [own('scale', HUNGER, 2), own('words', WALK, 'Twice')]) }));
    expect(said(view)).toEqual([WALK, 'Yes', HUNGER, '2 of 5', WALK, 'Twice', 'Mood', 'Great']);
  });

  it.each<[string, unknown]>([['no answers', null], ['an older server', undefined], ['a check-in that asked nothing of its own', asks([])], ['an answer of another shape', { asks: 'x' }], ['another one', { asks: [null, { id: 'm' }, { id: 'm', own: [null, 3, { kind: 'words' }] }] }]])('17: %s: the row is the one of today', async (_name, answers) => {
    const as = await open(row({ mood: 4, energy: 3, sleep_hours: 7.5, notes: 'Knee sore' }));
    const today = JSON.stringify(as.toJSON());
    await as.unmount();
    const view = await open(row({ mood: 4, energy: 3, sleep_hours: 7.5, notes: 'Knee sore', answers }));
    expect(JSON.stringify(view.toJSON())).toBe(today);
    expect(said(view)).toEqual(['Knee sore', 'Mood 4/5 \u00B7 Energy 3/5 \u00B7 Sleep 7.5 h']);
  });

  it('17: a kind this app does not know stands as it was written, and what cannot be written is left out', async () => {
    const view = await open(row({ answers: asks([own('color', 'Which band?', 'Green'), own('photo', 'Your plate', { url: 'x' }), own('time', 'Minutes', 20), own('scale', HUNGER, 3)]) }));
    expect(said(view)).toEqual(['Which band?', 'Green', 'Minutes', '20', HUNGER, '3 of 5']);
  });

  it('17: long words stop at four lines, a tap opens them, the arrow alone closes them, and each answer opens by itself', async () => {
    const [long, other] = ['The late shifts are the hard part. '.repeat(20).trim(), 'More water helped me a lot this time. '.repeat(20).trim()];
    const view = await open(row({ answers: asks([own('words', HARD, long), own('words', 'And what helped?', other)]) }));
    const lines = () => [long, other].map((words) => view.getByText(words).props.numberOfLines as number | undefined);
    expect(lines()).toEqual([4, 4]);
    await fireEvent.press(view.getByText(long));
    expect(lines()).toEqual([undefined, 4]);
    await fireEvent.press(view.getByText(long));
    expect(lines()).toEqual([undefined, 4]);
    expect(view.getByLabelText(`${HARD}\n${long}`).props.accessibilityState).toEqual({ expanded: true });
    await fireEvent.press(view.getByLabelText('Show less'));
    expect(lines()).toEqual([4, 4]);
  });

  it.each([320, 375, 390].flatMap((width) => [1, 1.3, 2].map((fontScale) => [width, fontScale])))('17: %i wide with text at %f: a question of 200 letters and every answer stand inside the row, under each other', async (width, fontScale) => {
    Object.assign(mockPhone, { width, height: width < 375 ? 568 : 667, fontScale });
    const question = `${'Which part of the week was the hardest for you to keep up, and why? '.repeat(3)}`.slice(0, 200).trim();
    const view = await open(row({ answers: asks([own('words', question, 'Late dinners. '.repeat(40).trim()), own('scale', HUNGER, 4)]), sleep_hours: 7.5 }));
    // The page's own margin, as ClientDetailScreen puts it round every tab (REFINE-2-6: the tab has no second one).
    const page: Part = { type: 'View', props: { style: { paddingHorizontal: layout.gutter } }, children: [view.toJSON() as unknown as Part] };
    const laid = onPhone([page], { width, height: 3000, fontScale });
    const words = laid.filter((p) => p.part.type === 'Text' && [question, 'Late dinners. '.repeat(40).trim(), HUNGER, '4 of 5', 'Sleep', '7.5 h'].includes(say(p.part as never)));
    expect(words).toHaveLength(6);
    for (const [i, p] of words.entries()) {
      expect(p.x + p.width).toBeLessThanOrEqual(width - layout.gutter + 0.5);
      if (i) expect(p.y).toBeGreaterThanOrEqual(words[i - 1].y + words[i - 1].height - 0.5);
    }
  });

  it("17: Roman's reply sheet shows the same answers, and does not call them \"No written note\"", async () => {
    const view = await open(row({ mood: 4, answers: asks(FOUR) }));
    await fireEvent.press(view.getByText('Draft a reply'));
    const source = within(await view.findByTestId('checkin-draft-source'));
    expect([source.queryByText('No written note'), source.queryAllByText('Maya\u2019s check-in').length, source.queryAllByText('Late dinners.').length]).toEqual([null, 1, 1]);
  });
});

describe('18: a check-in with nothing but own answers', () => {
  it('18: has a row with Mark reviewed; Draft a reply stands only where it stood before', async () => {
    const view = await open(row({ answers: asks(FOUR) }), row({ id: 'two', date: '2026-11-05T00:00:00.000Z', answers: asks(FOUR), sleep_hours: 0 }));
    expect(view.getAllByText('Mark reviewed')).toHaveLength(2);
    expect(view.queryByTestId('timeline-checkin-draft-it')).toBeNull();
    expect(view.getByTestId('timeline-checkin-draft-two')).toBeTruthy();
  });

  it.each<[string, Row, string]>([
    ['three answers', { answers: asks([...FOUR.slice(1), own('words', HARD, null)]) }, 'Answered 3 questions'],
    ['one, and it is No', { answers: asks([own('yes_no', WALK, false)]) }, 'Answered 1 question'],
    ['two check-ins', { answers: asks([FOUR[0]], [FOUR[3]]) }, 'Answered 2 questions'],
    ['all left empty', { answers: asks([own('words', HARD, null)]) }, 'Check-in submitted'],
    ['a note stands before them', { notes: 'Knee sore', answers: asks(FOUR) }, 'Knee sore'],
    ['a number too', { sleep_hours: 0, answers: asks(FOUR) }, 'Sleep 0 h'],
  ])('18: in one line, %s: %s', (_name, sent, line) => {
    expect(checkInSubtitle(row(sent))).toBe(line);
  });
});

it('19: an answer that came after the tick stands as not reviewed again, as the server says', async () => {
  const view = await open(row({ answers: asks([own('yes_no', WALK, true), own('scale', HUNGER, null)]) }));
  await fireEvent.press(view.getByText('Mark reviewed'));
  await waitFor(() => expect(view.getByText('Reviewed')).toBeTruthy());
  expect(mockReview).toHaveBeenCalledWith('client-1', 'it');
  mockTimeline.mockResolvedValue({ data: { checkIns: [row({ reviewed_by_coach: false, answers: asks([own('yes_no', WALK, true), own('scale', HUNGER, 5)]) })] } });
  await act(async () => { await loads(); });
  expect([view.queryByText('Reviewed'), view.queryAllByText('Mark reviewed').length, said(view).slice(2, 4)]).toEqual([null, 1, [HUNGER, '5 of 5']]);
});
