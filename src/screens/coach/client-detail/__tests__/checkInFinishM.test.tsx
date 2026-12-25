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
const MAYBE = 'Roman may have sent this already. Tap Send to check. It never goes out twice.';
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

describe.each(PLACES)('CHECKIN-FINISH-M, a long note: %s', (place, open) => {
  const onSheet = place === 'the reply sheet';

  it('has an arrow that points down while it is closed and up while it is open; a short note has none', async () => {
    const view = await open(LONG);
    const drawn = (of = view) => arrow(lay(of)).map((p) => p.part.props.testID);
    expect(drawn()).toEqual(['icon-chevron-down']);
    await fireEvent.press(view.getByText(LONG));
    expect(drawn()).toEqual(['icon-chevron-up']);
    await fireEvent.press(view.getByLabelText('Show less'));
    expect(drawn()).toEqual(['icon-chevron-down']);
    const short = await open(SHORT);
    expect(drawn(short)).toEqual([]);
    expect(short.queryByLabelText('Show less')).toBeNull();
  });

  it('opens by a tap anywhere, and once it is open only the arrow closes it', async () => {
    const view = await open(LONG);
    const all = `${LONG}\n${NUMBERS}`;
    expect(view.getByRole('button', { name: all, expanded: false })).toBeTruthy();
    expect(view.queryByRole('button', { name: 'Show less' })).toBeNull();
    await fireEvent.press(view.getAllByText(NUMBERS)[onSheet ? 0 : 1]); // the numbers are part of it
    expect(lines(view)).toBeUndefined();
    expect(view.queryByRole('button', { name: all })).toBeNull(); // text now, still said whole and once
    expect(view.getByLabelText(all)).toBeTruthy();
    await fireEvent.press(view.getByText(LONG));
    expect(lines(view)).toBeUndefined();
    await fireEvent.press(view.getByRole('button', { name: 'Show less', expanded: true }));
    expect(lines(view)).toBe(4);
  });

  // Android changes its mark only when the value is there: left out, the open note would go on being called collapsed.
  it('says to a screen reader that it is open, not only that it was closed', async () => {
    const view = await open(LONG);
    const note = () => view.getByLabelText(`${LONG}\n${NUMBERS}`).props.accessibilityState;
    expect(note()).toEqual({ expanded: false });
    await fireEvent.press(view.getByText(LONG));
    expect(note()).toEqual({ expanded: true });
    await fireEvent.press(view.getByLabelText('Show less'));
    expect(note()).toEqual({ expanded: false });
  });

  it.each([[320, 568], [360, 640], [390, 844]])('two quick taps at every height of the open note, %i wide: it stays open and nothing else hears them', async (width, height) => {
    hold(width, height);
    const view = await open(LONG);
    const wrong: string[] = [];
    await fireEvent.press(view.getByText(LONG));
    const start = lay(view);
    const [note] = text(start, LONG);
    const numbers = text(start, NUMBERS).find((p) => p.y >= note.y + note.height - 0.5) as Placed;
    const foot = onSheet ? (start.find((p) => p.part.props.accessibilityLabel === "Edit reply to Jordan's check-in") as Placed).y : Infinity;
    for (let y = note.y + 2; y < Math.min(numbers.y + numbers.height, foot); y += 7) {
      for (const x of [note.x + 4, note.x + note.width / 2, note.x + note.width - 8]) {
        await finger(view, x, y);
        await finger(view, x, y);
        if (!untouched(view, onSheet)) throw new Error(`something else heard a tap ${Math.round(y - note.y)} under the top of the note`);
        if (lines(view) !== undefined) { wrong.push(`closed at ${Math.round(y - note.y)}`); await fireEvent.press(view.getByText(LONG)); }
      }
    }
    expect(wrong).toEqual([]);
  });

  it.each([[320, 568, 1], [320, 568, 1.3], [360, 640, 1], [390, 844, 1], [390, 844, 2]])('the arrow is a button of 44 by 44 in the same place, open or closed, and the note keeps its width: %i by %i at %f', async (width, height, fontScale) => {
    hold(width, height, fontScale);
    const view = await open(LONG);
    const look = () => {
      const laid = lay(view);
      const [box, [icon], [note]] = [arrowBox(laid), arrow(laid), text(laid, LONG)];
      const [over, row] = [laid.find((p) => p.part.props.testID === 'checkin-draft-sheet'), laid.find((p) => (p.part.children ?? []).includes(box.part)) as Placed];
      const round = (n: number) => Math.round(n * 3) / 3;
      return {
        button: [box.width, box.height], iconAt: [round(row.x + row.width - icon.x - icon.width), round(icon.y - row.y)], noteToButton: round(box.x - note.x - note.width),
        noteWidth: round(note.width), rowWidth: round(row.width), top: round(box.y - (over?.y ?? 0)),
      };
    };
    const shut = look();
    expect(shut.button).toEqual([44, 44]);
    expect(shut.iconAt).toEqual([0, 0]); // drawn where it was: in the upper right corner of the row
    expect(shut.noteToButton).toBe(0); // no letter lies under it, for 5 points of the words' width (it was 18 and a gap of 8)
    expect(shut.rowWidth - shut.noteWidth).toBe(18 + 13);
    await fireEvent.press(view.getByText(LONG));
    expect(look()).toEqual(shut);
  });

  it('two quick taps on the arrow close the note and open it again', async () => {
    const view = await open(LONG);
    await fireEvent.press(view.getByText(LONG));
    const at = arrowBox(lay(view));
    for (const [dx, dy] of [[2, 2], [22, 22], [42, 42]]) {
      await finger(view, at.x + dx, at.y + dy);
      expect(lines(view)).toBe(4);
      await finger(view, at.x + dx, at.y + dy);
      expect(untouched(view, onSheet)).toBe(true);
      // On a sheet that is not full the top comes down when the note closes: the second tap then lands on the sheet's head.
      if (!onSheet) expect(lines(view)).toBeUndefined();
      if (lines(view) === 4) await fireEvent.press(view.getByText(LONG));
    }
  });
});

describe.each(PLACES)('CHECKIN-FINISH-M, the numbers: %s', (place, open) => {
  const VALUES = ['Mood\u00A02/5\u00A0\u00B7', 'Energy\u00A03/5\u00A0\u00B7', 'Sleep\u00A07.5\u00A0h'];
  it.each([['under a note', LONG], ['alone', null]])('%s: the line can turn only between two values, and each value fits on one', async (_name, notes) => {
    const cut: string[] = [];
    for (const [width, height] of [[320, 568], [360, 640], [390, 844]]) {
      for (const fontScale of [1, 1.3, 2]) {
        hold(width, height, fontScale);
        const view = await open(notes);
        const laid = lay(view);
        const line = text(laid, NUMBERS)[place === 'the reply sheet' ? 0 : 1];
        expect(say(line.part).split(' ')).toEqual(VALUES);
        const each = VALUES.map((value) => ({ ...line.part, props: { ...line.part.props }, children: [value] }));
        const row = { type: 'View', props: { style: { flexDirection: 'row', alignItems: 'flex-start' } }, children: each } as unknown as Part;
        const wide = Math.max(...onPhone([row], { width: 9999, height: 999, fontScale }).slice(2).map((p) => p.width));
        const room = notes ? text(laid, LONG)[0].width : mockPhone.width;
        if (wide > room + 0.5) cut.push(`${width} at ${fontScale}: ${wide} in ${room}`);
        await view.unmount();
      }
    }
    expect(cut).toEqual([]);
  });

  it('a check-in with nothing in it keeps its words', async () => {
    expect((await open(null, { mood: null, energy: null, sleep_hours: null })).getByText('Check-in submitted').props.children).toBe('Check-in submitted');
  });
});

describe('CHECKIN-FINISH-M, what a Send says', () => {
  // ROMAN-REFUSED-M: a send without an answer may have gone and says so; "Not sent" is for an answer that turned it away.
  const REFUSED = Object.assign(new Error('HTTP 429'), { response: { status: 429, data: {} } });
  const sent = (answer: () => Promise<never>, words: string) => async (notes: string, reply?: string) => {
    mockPatch.mockImplementation(answer);
    const view = await sheet(notes, SCORES, reply);
    await fireEvent.press(view.getByLabelText('Send to Jordan'));
    await view.findByText(words);
    return view;
  };
  const failed = sent(() => Promise.reject(REFUSED), NOT_SENT);
  const lost = sent(() => Promise.reject(new Error('Network Error')), MAYBE);
  const lostOffline = async (notes: string, reply?: string) => {
    mockPhone.online = true;
    return sent(() => { mockPhone.online = false; return Promise.reject(new Error('Network Error')); }, `You\u2019re offline. ${MAYBE}`)(notes, reply);
  };
  const offline = async (notes: string, reply?: string) => { mockPhone.online = false; return sheet(notes, SCORES, reply); };
  const inScroll = (part: Part | string, words: string, inside = false): boolean => (typeof part === 'string' ? inside && part === words
    : (part.children ?? []).some((c) => inScroll(c, words, inside || /ScrollView/.test(part.type))));

  it.each([
    ['a send that failed', NOT_SENT, failed], ['no connection', OFFLINE, offline],
    ['a send that may have gone', MAYBE, lost], ['the same with no connection', `You\u2019re offline. ${MAYBE}`, lostOffline],
  ] as const)('%s: whole, right over Edit and Send, at every size', async (_name, words, open) => {
    const wrong: string[] = [];
    for (const [width, height, bottom] of [[320, 568, 0], [360, 640, 0], [360, 640, 48], [375, 667, 0], [390, 844, 34]]) {
      for (const fontScale of [1, 1.3, 2]) {
        hold(width, height, fontScale, bottom);
        const view = await open(LONG, 'Rest that knee today. '.repeat(20));
        const laid = lay(view);
        const by = (label: string) => laid.find((p) => p.part.props.accessibilityLabel === label) as Placed;
        const [banner] = text(laid, words);
        const [edit, send, later, card] = [by("Edit reply to Jordan's check-in") ?? by('Send to Jordan'), by('Send to Jordan'), by('Not now'), laid.find((p) => p.part.props.testID === 'checkin-draft-sheet') as Placed];
        const list = laid.filter((p) => /ScrollView/.test(p.part.type)).pop() as Placed;
        const end = height - bottom;
        const good = !inScroll(view.toJSON() as unknown as Part, words) && banner.y >= list.y + list.height - 0.5 && banner.y >= card.y && edit.y === send.y && edit.y - (banner.y + banner.height) <= 12 && edit.y >= banner.y + banner.height
          && list.height >= 88 && later.y + later.height <= end && send.y + send.height <= end && banner.x >= 0 && banner.x + banner.width <= width;
        if (!good) wrong.push(`${width} by ${height} (${bottom}) at ${fontScale}: list ${list.y} to ${list.y + list.height}, line ${banner.y} to ${banner.y + banner.height}, Send ${send.y}, Not now ends ${later.y + later.height} of ${end}`);
        await view.unmount();
      }
    }
    expect(wrong).toEqual([]);
  });

  it.each([['a send that failed', NOT_SENT, failed], ['no connection', OFFLINE, offline]] as const)('%s: its letters end at 200 percent', async (_name, words, open) => {
    const tall: number[] = [];
    for (const fontScale of [2, 3.1]) {
      hold(375, 667, fontScale);
      const view = await open(LONG);
      tall.push(Math.round(text(lay(view), words)[0].height));
      await view.unmount();
    }
    expect(tall[1]).toBe(tall[0]);
  });

  it('LS12 at usual text the head of the reply sheet stays pinned over the scrolling part', async () => {
    for (const [width, height, fontScale] of [[360, 640, 1], [375, 667, 1.3], [390, 844, 1.3]]) {
      hold(width, height, fontScale);
      const view = await sheet(LONG);
      expect(inScroll(view.toJSON() as unknown as Part, 'ROMAN')).toBe(false);
      await view.unmount();
    }
  });

  it('is read aloud when it comes, goes while the reply is edited, and is there again after a second refusal', async () => {
    const say = jest.spyOn(AccessibilityInfo, 'announceForAccessibility').mockClear().mockImplementation(() => undefined);
    const view = await failed(LONG);
    expect(say.mock.calls).toEqual([[NOT_SENT]]); // an iPhone knows no live line, so it is told
    expect(view.getByText(NOT_SENT).props.accessibilityLiveRegion).toBe('polite');
    await fireEvent.press(view.getByLabelText("Edit reply to Jordan's check-in"));
    expect(view.queryByText(NOT_SENT)).toBeNull();
    await fireEvent.press(view.getByText('Cancel'));
    expect(view.getByText(NOT_SENT)).toBeTruthy();
    let refuse!: (e: Error) => void;
    mockPatch.mockReturnValue(new Promise((_, no) => { refuse = no; }));
    await fireEvent.press(view.getByLabelText('Send to Jordan'));
    expect(view.queryByText(NOT_SENT)).toBeNull(); // not while it is on its way again
    await act(async () => refuse(REFUSED));
    expect(view.getByText(NOT_SENT)).toBeTruthy();
    expect(mockPatch).toHaveBeenCalledTimes(2);
    expect(say).toHaveBeenCalledTimes(3); // at each time it came
  });
});
