/**
 * CHALLENGES-TAB-M: the parts every challenge page is made of. The days are the phone's own calendar days, the last one is
 * said in words, a number is read aloud once, and what the server did not send draws nothing.
 */
import React from 'react';
import { StyleSheet } from 'react-native';
import { render, screen } from '@testing-library/react-native';
import { forestPop as fp } from '../../../../theme/tokens';
import { ChallengeProgress, daysLeftWords, logWords, phaseOf, spanWords, weekWords } from '../ChallengeParts';

/** The phone's zone, as the machine reads it (process.env inside a suite is a copy). */
const zone = (tz?: string) => require('vm').runInThisContext(tz ? `process.env.TZ = '${tz}'` : 'delete process.env.TZ');
const before = process.env.TZ;
afterEach(() => zone(before));

const at = (iso: string) => Date.parse(iso);
const bar = () => StyleSheet.flatten(screen.getByTestId('challenge-bar-fill').props.style);

describe('how long it still runs', () => {
  const END = '2026-11-01T03:59:59.000Z'; // the last second of October 31 in New York

  it('counts the phone\'s own days, not the server\'s', () => {
    zone('America/New_York');
    expect(daysLeftWords(END, at('2026-10-17T16:00:00Z'))).toBe('14 days left');
    zone('Asia/Tokyo'); // the same moment is November 1 there, and October 18
    expect(daysLeftWords(END, at('2026-10-17T16:00:00Z'))).toBe('14 days left');
    expect(daysLeftWords(END, at('2026-10-17T14:00:00Z'))).toBe('15 days left');
  });
  it('reads "Ends today" on the last day, never "0 days left"', () => {
    zone('America/New_York');
    expect(daysLeftWords(END, at('2026-10-31T04:00:00Z'))).toBe('Ends today');
    expect(daysLeftWords(END, at('2026-11-01T03:00:00Z'))).toBe('Ends today');
    expect(daysLeftWords(END, at('2026-10-31T03:59:00Z'))).toBe('1 day left');
  });
  it('takes an end at midnight as the end of the day before', () => {
    zone('UTC');
    expect(daysLeftWords('2026-11-01T00:00:00.000Z', at('2026-10-31T20:00:00Z'))).toBe('Ends today');
  });
  it('knows what has not started, what runs and what is over', () => {
    const now = at('2026-10-17T16:00:00Z');
    const c = (starts_at: string | null, ends_at: string | null, status: 'active' | 'completed' = 'active') => phaseOf({ starts_at, ends_at, status }, now);
    expect(c('2026-11-01T00:00:00Z', null)).toBe('soon');
    expect(c('2026-10-01T00:00:00Z', END)).toBe('running');
    expect(c(null, null)).toBe('running');
    expect(c('2026-09-01T00:00:00Z', '2026-09-30T00:00:00Z')).toBe('over'); // a status nobody closed says "active" for good
    expect(c('2026-10-01T00:00:00Z', END, 'completed')).toBe('over');
  });
});

describe('its first and its last day are those of the coach who set it, on every phone', () => {
  // October 1 to 31, from 0:00 to 0:00 on the coach's clock, as the coach's form sends it.
  const COACHES = {
    'Los Angeles': ['2026-10-01T07:00:00.000Z', '2026-11-01T07:00:00.000Z'],
    Sydney: ['2026-09-30T14:00:00.000Z', '2026-10-31T13:00:00.000Z'], // over the change of the clock
  } as const;
  const PHONES = ['Pacific/Honolulu', 'America/Los_Angeles', 'America/New_York', 'Pacific/Kiritimati'];
  const pairs = PHONES.flatMap((phone) => (['Los Angeles', 'Sydney'] as const).map((coach) => [phone, coach] as const));

  it.each(pairs)('%s, a coach in %s: it opens and closes with the server, and says Oct 1 and Oct 31', (phone, coach) => {
    zone(phone);
    const [starts_at, ends_at] = COACHES[coach];
    const c = { status: 'active' as const, starts_at, ends_at };
    const said = (now: number) => [phaseOf(c, now), spanWords(c, now)];
    expect(said(at(starts_at) - 1)).toEqual(['soon', 'Starts Oct 1']);
    expect(said(at(starts_at))).toEqual(['running', 'Oct 1 to Oct 31']);
    expect(said(at(ends_at) - 1)).toEqual(['running', 'Oct 1 to Oct 31']);
    expect(said(at(ends_at))).toEqual(['over', 'Oct 1 to Oct 31']);
  });
  it.each([
    ['Auckland in summer, 13 hours ahead', '2026-12-31T11:00:00.000Z', '2027-01-31T11:00:00.000Z'],
    ['Honolulu', '2027-01-01T10:00:00.000Z', '2027-02-01T10:00:00.000Z'],
    ['Delhi, five and a half hours ahead', '2026-12-31T18:30:00.000Z', '2027-01-31T18:30:00.000Z'],
    ['London, an end written as its last second', '2027-01-01T00:00:00.000Z', '2027-01-31T23:59:59.000Z'],
  ])('a coach in %s: Jan 1 to Jan 31', (_coach, starts_at, ends_at) => {
    zone('America/Los_Angeles');
    expect(spanWords({ status: 'active', starts_at, ends_at }, at('2027-01-15T12:00:00Z'))).toBe('Jan 1 to Jan 31');
  });
  it('ended by the coach in the middle of a day: that day, on the phone\'s own clock', () => {
    zone('America/Los_Angeles');
    const c = { status: 'completed' as const, starts_at: '2026-10-01T07:00:00.000Z', ends_at: '2026-10-16T01:36:49.256Z' };
    expect(spanWords(c, at('2026-10-20T12:00:00Z'))).toBe('Oct 1 to Oct 15');
  });
});

describe('the week of a space', () => {
  beforeEach(() => zone('America/New_York'));
  const START = '2026-10-05T04:00:00.000Z', END = '2026-11-30T05:00:00.000Z'; // eight weeks, over the change of the clock

  it('says which week of how many', () => {
    expect(weekWords(START, END, at('2026-10-05T12:00:00Z'))).toBe('Week 1 of 8');
    expect(weekWords(START, END, at('2026-10-17T16:00:00Z'))).toBe('Week 2 of 8');
    expect(weekWords(START, END, at('2026-11-29T22:00:00Z'))).toBe('Week 8 of 8');
  });
  it('makes up no week: a day missing, before the start, after the end', () => {
    const now = at('2026-10-17T16:00:00Z');
    expect(weekWords(undefined, END, now)).toBeNull();
    expect(weekWords(START, null, now)).toBeNull();
    expect(weekWords(START, 'soon', now)).toBeNull();
    expect(weekWords(START, END, at('2026-10-04T16:00:00Z'))).toBeNull();
    expect(weekWords(START, END, at('2026-12-01T16:00:00Z'))).toBeNull();
  });
});

describe('the number and its pieces', () => {
  it('7 of 12 sessions: twelve pieces, seven filled, and one spoken line', async () => {
    await render(<ChallengeProgress value={7} target={12} unit="sessions" />);
    const done = screen.getAllByTestId('challenge-piece-done');
    const open = screen.getAllByTestId('challenge-piece-open');
    expect([done.length, open.length]).toEqual([7, 5]);
    expect(StyleSheet.flatten(done[0].props.style)).toMatchObject({ height: 10, borderRadius: 3, backgroundColor: fp.forest });
    expect(StyleSheet.flatten(open[0].props.style).backgroundColor).toBe(fp.sageLine);
    expect(StyleSheet.flatten(screen.getByText('7').props.style)).toMatchObject({ fontFamily: 'CormorantGaramond_500Medium', fontSize: 58 });
    expect(screen.getByText('of 12 sessions')).toBeTruthy();
    expect(screen.getAllByLabelText('7 of 12 sessions')).toHaveLength(1);
    expect(screen.queryByTestId('challenge-bar-fill')).toBeNull();
  });
  it('minutes are one bar, filled as far as the person is', async () => {
    await render(<ChallengeProgress value={75} target={300} unit="minutes" />);
    expect(bar().width).toBe('25%');
    expect(screen.queryByTestId('challenge-piece-done')).toBeNull();
    expect(screen.getByLabelText('75 of 300 minutes')).toBeTruthy();
  });
  it('10 km is one bar too, and 31 is the most pieces there are', async () => {
    const km = await render(<ChallengeProgress value={2.5} target={10} unit="km" />);
    expect(bar().width).toBe('25%');
    expect(screen.getByLabelText('2.5 of 10 km')).toBeTruthy();
    await km.rerender(<ChallengeProgress value={31} target={31} unit="days" />);
    expect(screen.getAllByTestId('challenge-piece-done')).toHaveLength(31);
    await km.rerender(<ChallengeProgress value={1} target={32} unit="days" />);
    expect(screen.queryByTestId('challenge-piece-done')).toBeNull();
  });
  it('more than the goal keeps its true number and fills no more than all of it', async () => {
    const more = await render(<ChallengeProgress value={14} target={12} unit="sessions" />);
    expect(screen.getAllByTestId('challenge-piece-done')).toHaveLength(12);
    expect(screen.getByLabelText('14 of 12 sessions')).toBeTruthy();
    await more.rerender(<ChallengeProgress value={400} target={300} unit="minutes" />);
    expect(bar().width).toBe('100%');
  });
  it('at nought the bar is empty, also on a deep card, whose filled part has a line of its own', async () => {
    await render(<ChallengeProgress deep people value={0} target={24} unit="joined" />);
    expect(screen.getByText('of 24 joined')).toBeTruthy();
    expect(bar().borderWidth).toBeUndefined();
    await screen.rerender(<ChallengeProgress deep people value={18} target={24} unit="joined" />);
    expect(bar()).toMatchObject({ width: '75%', borderWidth: 1 });
  });
  it('without a goal there is a number and no bar', async () => {
    await render(<ChallengeProgress value={1200} target={null} unit="steps" />);
    expect(screen.getByLabelText('1,200 steps')).toBeTruthy();
    expect(screen.queryByTestId('challenge-bar-fill')).toBeNull();
    expect(screen.queryByText(/of/)).toBeNull();
  });
  it('the button speaks of a session only when sessions are counted', () => {
    expect(logWords('sessions')).toBe('Log a session');
    expect(logWords('Session')).toBe('Log a session');
    expect(logWords('minutes')).toBe('Log progress');
    expect(logWords(null)).toBe('Log progress');
  });
});
