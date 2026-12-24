/**
 * CHECKIN-BOTH-M: a coach reads everything a client sent in a check-in, the note first and the numbers under it, on the
 * Timeline row and on Roman's reply sheet. The rows go through the real hook, as the server sends them; services/api is
 * mocked at its edge.
 */
import React from 'react';
import { act, fireEvent, render, renderHook, within } from '@testing-library/react-native';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';

const mockTimeline = jest.fn();
const mockCheckIns = jest.fn();
jest.mock('../../../../services/api', () => ({
  __esModule: true,
  default: { get: jest.fn(), post: jest.fn(() => new Promise(() => undefined)), patch: jest.fn() },
  coachApi: {
    getClientTimeline: (...a: unknown[]) => mockTimeline(...a),
    getClientCheckIns: (...a: unknown[]) => mockCheckIns(...a),
  },
}));
jest.mock('../../../../ui/layout/Screen', () => ({
  ...jest.requireActual('../../../../ui/layout/Screen'),
  useScreenInsets: () => ({ top: 47, bottom: 34, left: 0, right: 0 }),
}));
jest.mock('../../../../hooks/useNetworkStatus', () => ({
  useNetworkStatus: () => ({ isOnline: true, isInternetReachable: true }),
  isEffectivelyOnline: () => true,
}));
let mockWindow = { width: 390, height: 844, scale: 3, fontScale: 1 };
jest.mock('react-native/Libraries/Utilities/useWindowDimensions', () => ({ __esModule: true, default: () => mockWindow }));

import { useTheme } from '../../../../theme/ThemeProvider';
import { CheckInDraftSheet } from '../CheckInDraftSheet';
import { TimelineTab } from '../TimelineTab';
import { useClientDetailData } from '../useClientDetailData';

type Sent = { notes?: string | null; mood?: number | null; energy?: number | null; sleep_hours?: number | null };
type Json = { type: string; props: Record<string, unknown>; children: (Json | string)[] | null };

const NOTE = 'Knee sore after the long run.';
const NUMBERS = 'Mood 2/5 · Energy 3/5 · Sleep 7.5 h';
const SCORES = { mood: 2, energy: 3, sleep_hours: 7.5 };
const LONG = 'Slept badly and the knee aches. '.repeat(62).trim(); // near the server's 2,000 letters

const row = (sent: Sent) => ({ id: 'ci-1', coach_id: 'coach-1', date: '2026-11-06T00:00:00.000Z', soreness: 0, ...sent });
const wrap = (node: React.ReactNode) => <QueryClientProvider client={new QueryClient()}>{node}</QueryClientProvider>;

/** The Timeline as the client's file draws it from the server's answer. */
async function timeline(sent: Sent) {
  mockTimeline.mockResolvedValue({ data: { meals: [], workouts: [], weights: [], checkIns: [row(sent)] } });
  const { result } = await renderHook(() => useClientDetailData('client-1', useTheme().colors));
  await act(async () => { await result.current.loadTimeline(90); });
  return render(wrap(<TimelineTab events={result.current.timeline} onLoad={() => undefined} days={90} viewerId="coach-1" clientId="client-1" clientName="Jordan Reyes" />));
}
/** Roman's reply sheet, opened from the drafts list: it reads that day's check-in from the server. */
async function sheet(sent: Sent) {
  mockCheckIns.mockResolvedValue({ data: [row(sent)] });
  const view = await render(wrap(
    <CheckInDraftSheet clientId="client-1" clientName="Jordan Reyes" first="Jordan" checkInId="ci-1" day="2026-11-06" draft={{ draftId: 'd-1', body: 'Rest that knee today.' }} onClose={() => undefined} />,
  ));
  await view.findByTestId('checkin-draft-source');
  return view;
}
const PLACES = [['the Timeline row', timeline], ['the reply sheet', sheet]] as const;
type View = Awaited<ReturnType<typeof timeline>>;

/** Every text in a view, in order (an icon's glyph is no word). A space that may not break is a space. */
const words = (view: Pick<View, 'getAllByText'>) => view.getAllByText(/./).map((t) => t.props.children as string).filter((w) => typeof w === 'string').map((w) => w.replace(/\u00A0/g, ' '));
/** What the page draws of the check-in: under the row's title and over its day, or under the head of the sheet's box. */
const sentWords = (view: View) => {
  const box = view.queryByTestId('checkin-draft-source');
  if (box) return words(within(box)).slice(1);
  const all = words(view);
  return all.slice(all.indexOf('Check-in') + 1, all.findIndex((w) => /^(Today|Yesterday|\d days ago|[A-Z][a-z]{2} \d+)$/.test(w)));
};
/** What a screen reader stops at, in order: an accessible element by its label, else each text on its own. */
function stops(view: View): string[] {
  const text = (n: Json | string): string => (typeof n === 'string' ? n : (n.children ?? []).map(text).join(''));
  const walk = (n: Json | string): string[] => {
    if (typeof n === 'string') return [];
    if (n.props.accessible === true) return [String(n.props.accessibilityLabel ?? text(n))];
    return n.type === 'Text' ? [text(n)] : (n.children ?? []).flatMap(walk);
  };
  const tree = view.toJSON() as unknown as Json | Json[];
  return (Array.isArray(tree) ? tree : [tree]).flatMap(walk);
}

beforeEach(() => { mockWindow = { width: 390, height: 844, scale: 3, fontScale: 1 }; });

describe.each(PLACES)('CHECKIN-BOTH-M: %s', (_place, open) => {
  it('shows the note first and the numbers under it', async () => {
    expect(sentWords(await open({ notes: NOTE, ...SCORES }))).toEqual([NOTE, NUMBERS]);
  });

  it.each<[string, Sent, string[]]>([
    ['no note', { notes: null, ...SCORES }, [NUMBERS]],
    ['only a note', { notes: NOTE, mood: null, energy: null, sleep_hours: null }, [NOTE]],
    ['a note and one number', { notes: NOTE, energy: 4 }, [NOTE, 'Energy 4/5']],
    ['one number', { notes: null, sleep_hours: 7 }, ['Sleep 7 h']],
    ['a blank note', { notes: ' \n ', mood: 4 }, ['Mood 4/5']],
    ['nothing in it', {}, ['Check-in submitted']],
    ['an emoji and line breaks', { notes: 'Tired \u{1F634}\n\nLegs fine', mood: 3 }, ['Tired \u{1F634}\n\nLegs fine', 'Mood 3/5']],
  ])('%s: only what the client sent', async (_name, sent, want) => {
    expect(sentWords(await open(sent))).toEqual(want);
  });

  it('a screen reader says the note and then the numbers, once', async () => {
    const said = stops(await open({ notes: NOTE, ...SCORES }));
    expect(said.filter((s) => s.includes(NOTE) || s.includes('Mood'))).toEqual([`${NOTE}\n${NUMBERS}`]);
  });

  it('a long note stops at four lines with the numbers under it; a tap opens all of it, its arrow closes it', async () => {
    const view = await open({ notes: LONG, ...SCORES });
    const lines = () => view.getByText(LONG).props.numberOfLines;
    const button = (expanded: boolean) => view.queryByRole('button', { name: `${LONG}\n${NUMBERS}`, expanded });
    expect(sentWords(view)).toEqual([LONG, NUMBERS]);
    expect(lines()).toBe(4);
    expect(view.getByText(NUMBERS).props.numberOfLines).toBeUndefined();
    expect(button(false)).toBeTruthy();
    await fireEvent.press(view.getByText(LONG));
    expect(lines()).toBeUndefined();
    expect(button(true)).toBeNull(); // CHECKIN-FINISH-M: the open note is text, only its arrow is a button
    expect(sentWords(view)).toEqual([LONG, NUMBERS]);
    await fireEvent.press(view.getByRole('button', { name: 'Show less', expanded: true }));
    expect(lines()).toBe(4);
    expect(button(false)).toBeTruthy();
  });

  it('a short note is whole and is no button', async () => {
    const view = await open({ notes: NOTE, ...SCORES });
    expect(view.getByText(NOTE).props.numberOfLines).toBeUndefined();
    expect(view.queryByRole('button', { name: `${NOTE}\n${NUMBERS}` })).toBeNull();
  });

  it.each([
    ['170 letters at 100 percent text: whole', 'ab '.repeat(57).trim(), 1, undefined],
    ['170 letters at 130 percent text: four lines', 'ab '.repeat(57).trim(), 1.3, 4],
    ['six short lines: four of them', 'one\ntwo\nthree\nfour\nfive\nsix', 1, 4],
  ])('%s', async (_name, notes, fontScale, lines) => {
    mockWindow = { ...mockWindow, width: 320, fontScale };
    expect((await open({ notes, ...SCORES })).getByText(notes).props.numberOfLines).toBe(lines);
  });
});
