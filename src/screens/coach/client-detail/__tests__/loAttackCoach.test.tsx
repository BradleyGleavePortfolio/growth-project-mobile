/**
 * CHECKIN-FINISH-M, the coach's side: a long note closes by its arrow alone, so a second quick tap marks no check-in
 * reviewed; the numbers never break inside a value; and what a Send says stands right over Edit and Send. The Timeline row
 * and Roman's reply sheet are laid out by the phone's own engine, and a finger presses what lies under it.
 */
import React from 'react';
import { AccessibilityInfo } from 'react-native';
import { act, fireEvent, render } from '@testing-library/react-native';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';

const mockPost = jest.fn();
const mockPatch = jest.fn();
jest.mock('../../../../services/api', () => ({
  __esModule: true,
  default: { get: jest.fn(), post: (...a: unknown[]) => mockPost(...a), patch: (...a: unknown[]) => mockPatch(...a) },
  coachApi: { getClientCheckIns: jest.fn(async () => ({ data: [] })) },
}));
const mockPhone = { width: 390, height: 844, scale: 3, fontScale: 1, bottom: 34, online: true };
jest.mock('react-native/Libraries/Utilities/useWindowDimensions', () => ({ __esModule: true, default: () => ({ ...mockPhone }) }));
jest.mock('../../../../ui/layout/Screen', () => ({
  ...jest.requireActual('../../../../ui/layout/Screen'),
  useScreenInsets: () => ({ top: 0, bottom: mockPhone.bottom, left: 0, right: 0 }),
}));
jest.mock('../../../../hooks/useNetworkStatus', () => ({ useNetworkStatus: () => ({}), isEffectivelyOnline: () => mockPhone.online }));
jest.mock('@expo/vector-icons', () => {
  const { View: Box } = jest.requireActual('react-native');
  return { Ionicons: ({ size, name }: { size: number; name: string }) => <Box testID={`icon-${name}`} style={{ width: size, height: size }} /> };
});

import { onPhone, type Part, type Placed } from '../../../../testSupport/phoneScreen';
import { CheckInDraftSheet } from '../CheckInDraftSheet';
import { TimelineTab } from '../TimelineTab';
import type { TimelineEvent } from '../types';
import { checkInDraftFields, checkInSubtitle } from '../useClientDetailData';

jest.setTimeout(300_000);
const SHORT = 'Knee sore after the long run.';
/** 485 letters, as in the two audits that found the second tap. */
const LONG = 'Slept badly and the knee aches, but the new warm up helps a lot. '.repeat(8).slice(0, 485);
const SCORES = { mood: 2, energy: 3, sleep_hours: 7.5 };
const NUMBERS = 'Mood 2/5 \u00B7 Energy 3/5 \u00B7 Sleep 7.5 h';
const NOT_SENT = 'Not sent to Jordan. Try again.';
const OFFLINE = 'You\u2019re offline. Your edits are still here. Connect before sending.';
type Row = { id: string; notes: string | null; mood?: number | null; energy?: number | null; sleep_hours?: number | null };
const event = (row: Row): TimelineEvent => ({
  id: `checkin_${row.id}`, type: 'checkin', title: 'Check-in', subtitle: checkInSubtitle(row), date: '2026-11-06T09:00:00', icon: 'chatbubble-ellipses', iconColor: '#1F3A2E',
  checkIn: { id: row.id, coachId: 'coach-1', reviewed: false }, checkInDraft: checkInDraftFields({ ...row, date: '2026-11-06T00:00:00.000Z' }),
} as TimelineEvent);

const reviewed = jest.fn();
const closed = jest.fn();
const wrap = (node: React.ReactNode) => render(<QueryClientProvider client={new QueryClient()}>{node}</QueryClientProvider>);
const timeline = (notes: string | null, scores: Partial<Row> = SCORES) => wrap(
  <TimelineTab events={[{ id: 'before', notes: SHORT, ...SCORES }, { id: 'it', notes, ...scores }, { id: 'after', notes: SHORT, ...SCORES }].map(event)}
    onLoad={() => undefined} days={90} viewerId="coach-1" onMarkReviewed={async (id) => { reviewed(id); }} clientId="client-1" clientName="Jordan Reyes" />,
);
const sheetNode = (notes: string | null, scores: Partial<Row> = SCORES, reply = 'Rest that knee today.') => (
  <CheckInDraftSheet clientId="client-1" clientName="Jordan Reyes" first="Jordan" checkInId="it" day="2026-11-06" source={checkInDraftFields({ id: 'it', notes, ...scores, date: '2026-11-06' })}
    draft={{ draftId: 'd-1', body: reply }} onClose={closed} />
);
const sheet = (notes: string | null, scores?: Partial<Row>, reply?: string) => wrap(sheetNode(notes, scores, reply));
const PLACES = [['the Timeline row', timeline], ['the reply sheet', sheet]] as const;
type View_ = Awaited<ReturnType<typeof timeline>>;

const hold = (width: number, height: number, fontScale = 1, bottom = 0) => Object.assign(mockPhone, { width, height, fontScale, bottom });
/** Every part of the page where the phone puts it. The Timeline is a long page, the sheet stands on the glass. */
const lay = (view: View_) => {
  const long = view.queryByTestId('checkin-draft-sheet') === null;
  return onPhone((view.container.children as unknown as Part[]), { width: mockPhone.width, height: long ? 3000 : mockPhone.height, fontScale: mockPhone.fontScale });
};
const say = (part: Part | string): string => (typeof part === 'string' ? part : (part.children ?? []).map(say).join(''));
const text = (laid: Placed[], words: string) => laid.filter((p) => p.part.type === 'Text' && say(p.part).replace(/\u00A0/g, ' ') === words);
const arrow = (laid: Placed[]) => laid.filter((p) => /^icon-chevron-(up|down)$/.test(String(p.part.props.testID)));
/** The arrow of the long note and the part a finger can press around it. */
const arrowBox = (laid: Placed[]) => {
  const [icon] = arrow(laid);
  return laid.slice(0, laid.indexOf(icon)).reverse().find((p) => (p.part.children ?? []).includes(icon.part)) as Placed;
};
/** A finger on the glass: the last part drawn at that point hears it, or the first one around it that listens. */
async function finger(view: View_, x: number, y: number) {
  const under = lay(view).filter((p) => x >= p.x && x < p.x + p.width && y >= p.y && y < p.y + p.height).pop();
  if (under) await act(async () => { await fireEvent.press(under.part as never); });
}
const lines = (view: View_) => view.getByText(LONG).props.numberOfLines as number | undefined;
/** Only the check-in's own two answers may have been asked for: neither a review, nor a draft, nor a send. */
const untouched = (view: View_, onSheet: boolean) => reviewed.mock.calls.length === 0 && mockPost.mock.calls.length === 0 && mockPatch.mock.calls.length === 0 && closed.mock.calls.length === 0
  && (view.queryByTestId('checkin-draft-sheet') !== null) === onSheet;

beforeEach(() => {
  jest.clearAllMocks();
  mockPost.mockImplementation(() => new Promise(() => undefined));
  mockPatch.mockImplementation(() => new Promise(() => undefined));
  hold(390, 844);
  mockPhone.online = true;
});


const LISTED = Array.from({ length: 24 }, (_, i) => `Line ${i + 1} of my day`).join('\n');
describe.each(PLACES)('LO attacks: %s', (place, open) => {
  const onSheet = place === 'the reply sheet';
  it.each([[320, 568], [375, 667], [390, 844], [430, 932]])('two quick taps at every height of the CLOSED note, %i wide: it opens and nothing else hears them', async (width, height) => {
    hold(width, height);
    const bad: string[] = [];
    for (const note of [LONG, LISTED]) {
      const view = await open(note);
      const isOpen = () => view.getByText(note).props.numberOfLines === undefined;
      const start = lay(view);
      const [n] = text(start, note);
      for (let y = n.y + 2; y < n.y + n.height + 14; y += 9) for (const x of [n.x + 6, n.x + n.width - 6, n.x + n.width + 20]) {
        await finger(view, x, y); await finger(view, x, y);
        if (!untouched(view, onSheet)) throw new Error(`${width}: something else heard ${Math.round(y - n.y)} down, ${Math.round(x - n.x)} in`);
        if (!isOpen() && x < n.x + n.width) bad.push(`${width} shut again ${Math.round(y - n.y)}`);
        if (isOpen()) await fireEvent.press(view.getByLabelText('Show less'));
      }
      await view.unmount();
    }
    expect(bad).toEqual([]);
  });
  it('the open note as Android is told of it', async () => {
    const view = await open(LONG);
    const state = () => view.getByLabelText(`${LONG}\n${NUMBERS}`).props.accessibilityState;
    const before = { ...state() };
    await fireEvent.press(view.getByText(LONG));
    console.error(`\u25CF STATE ${place}: closed ${JSON.stringify(before)}, open ${JSON.stringify(state())} role ${String(view.getByLabelText(`${LONG}\n${NUMBERS}`).props.accessibilityRole)}`);
  });
});
it('MEASURE two quick taps on the arrow of the reply sheet that has no draft (offline, tall phones)', async () => {
  const out: string[] = [];
  for (const [width, height] of [[375, 667], [390, 844], [402, 874], [430, 932], [440, 956]]) for (const [name, note] of [['485 letters', LONG], ['24 lines', LISTED]]) {
    hold(width, height, 1, 34);
    mockPhone.online = false;
    const view = await wrap(<CheckInDraftSheet clientId="client-1" clientName="Jordan Reyes" first="Jordan" checkInId="it" day="2026-11-06" source={checkInDraftFields({ id: 'it', notes: note, ...SCORES, date: '2026-11-06' })} onClose={closed} />);
    await fireEvent.press(view.getByText(note));
    closed.mockClear();
    const at = arrowBox(lay(view));
    const before = lay(view).find((p) => p.part.props.testID === 'checkin-draft-sheet')!.y;
    await finger(view, at.x + 22, at.y + 22);
    const after = lay(view).find((p) => p.part.props.testID === 'checkin-draft-sheet')!.y;
    await finger(view, at.x + 22, at.y + 22);
    out.push(`${width}x${height}, ${name}: sheet top ${Math.round(before)} then ${Math.round(after)}, arrow at ${Math.round(at.y + 22)}: ${closed.mock.calls.length ? 'the second tap CLOSES the sheet' : 'sheet stays'}`);
    await view.unmount();
  }
  console.error(out.map((o) => `\u25CF ${o}`).join('\n'));
});
it('MEASURE the banner at the largest text', async () => {
  const out: string[] = [];
  mockPatch.mockRejectedValue(new Error('Network Error'));
  for (const [width, height, bottom] of [[320, 568, 0], [375, 667, 0], [390, 844, 34], [430, 932, 34]]) for (const fontScale of [2, 3.1]) {
    hold(width, height, fontScale, bottom);
    const view = await sheet(LONG, SCORES, 'Rest that knee today. '.repeat(20));
    await fireEvent.press(view.getByLabelText('Send to Jordan'));
    await view.findByText(NOT_SENT);
    const laid = lay(view);
    const [b] = text(laid, NOT_SENT); const later = laid.find((p) => p.part.props.accessibilityLabel === 'Not now')!;
    const list = laid.filter((p) => /ScrollView/.test(p.part.type)).pop()!;
    out.push(`${width}x${height} @${fontScale}: list ${Math.round(list.height)}, line ${Math.round(b.y)}-${Math.round(b.y + b.height)}, Not now ends ${Math.round(later.y + later.height)} of ${height - bottom}`);
    await view.unmount();
  }
  console.error(out.map((o) => `\u25CF ${o}`).join('\n'));
});
