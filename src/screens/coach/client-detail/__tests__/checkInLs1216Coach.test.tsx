/** Seat LS, growth-project-mobile#1216, round 1: the coach's side, attacked. The set-up is the one of checkInFinishM.test.tsx. */
import React from 'react';
import { View } from 'react-native';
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

/** The client's file as it stands on the phone: the Timeline between the page's side edges (24 on each side), 24 under it. */
const file = (letters: number, last: boolean) => {
  const long = 'Slept badly and the knee aches, but the new warm up helps a lot. '.repeat(10).slice(0, letters);
  const rows = [{ id: 'first', notes: SHORT, ...SCORES }, { id: 'before', notes: SHORT, ...SCORES }, { id: 'it', notes: long, ...SCORES }, ...(last ? [] : [{ id: 'after', notes: SHORT, ...SCORES }])];
  return { long, node: (
    <View style={{ paddingHorizontal: 24, paddingBottom: 24 }}>
      <TimelineTab events={rows.map(event)} onLoad={() => undefined} days={90} viewerId="coach-1" onMarkReviewed={async (id) => { reviewed(id); }} clientId="client-1" clientName="Jordan Reyes" />
    </View>
  ) };
};

it.each([[360, false], [360, true], [390, false], [390, true]])('LS10 two quick taps on the arrow at the end of the Timeline, %i wide (the last row: %s): nothing else hears the second', async (width, last) => {
  hold(width, 844);
  const glass = 560; // what the file shows between its tabs and "Message"
  const heard: string[] = [];
  for (let letters = 220; letters <= 500; letters += 40) { // the client's box ends at 500
    mockPost.mockClear();
    reviewed.mockClear();
    const { long, node } = file(letters, last);
    const view = await wrap(node);
    await fireEvent.press(view.getByText(long));
    const end = (laid: Placed[]) => Math.max(...laid.map((p) => (p.part.props.testID || p.part.type === 'Text' ? p.y + p.height : 0))) + 16 + 20 + 24;
    const open = lay(view);
    const at = arrowBox(open);
    const scroll = Math.max(0, end(open) - glass);
    const [x, y] = [at.x + 22, at.y + 22];
    if (y < scroll + 60) { await view.unmount(); continue; } // the arrow is not on the glass
    await finger(view, x, y);
    const shut = lay(view);
    const now = Math.min(scroll, Math.max(0, end(shut) - glass)); // the phone never stands past the end of a page
    await finger(view, x, y - scroll + now);
    const sheetUp = view.queryByTestId('checkin-draft-sheet') !== null;
    if (reviewed.mock.calls.length || mockPost.mock.calls.length || sheetUp) heard.push(`${letters} letters, the page went down by ${Math.round(scroll - now)}: ${sheetUp ? 'a reply sheet opened' : 'a review'}, asked Roman ${mockPost.mock.calls.length} times`);
    await view.unmount();
  }
  expect(heard).toEqual([]);
});

it('LS11 the reply sheet on a tall phone: two quick taps on the arrow do not close the sheet', async () => {
  hold(430, 932, 1, 34);
  const out: string[] = [];
  for (const letters of [300, 400, 500]) {
    closed.mockClear();
    const long = 'Slept badly and the knee aches, but the new warm up helps a lot. '.repeat(10).slice(0, letters);
    const view = await sheet(long);
    await fireEvent.press(view.getByText(long));
    const at = arrowBox(lay(view));
    await finger(view, at.x + 22, at.y + 22);
    await finger(view, at.x + 22, at.y + 22);
    if (closed.mock.calls.length) out.push(`${letters}: closed`);
    await view.unmount();
  }
  expect(out).toEqual([]);
});

it('LS12 at usual text the head of the reply sheet stays pinned over the scrolling part', async () => {
  for (const [width, height, fontScale] of [[360, 640, 1], [375, 667, 1.3], [390, 844, 1.3]]) {
    hold(width, height, fontScale);
    const view = await sheet(LONG);
    const inPage = (part: Part | string, inside = false): boolean => (typeof part === 'string' ? inside && part === 'ROMAN' : (part.children ?? []).some((c) => inPage(c, inside || /ScrollView/.test(part.type))));
    expect(inPage(view.toJSON() as unknown as Part)).toBe(false);
    await view.unmount();
  }
});
