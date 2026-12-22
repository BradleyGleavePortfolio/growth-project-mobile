/**
 * AUDIT-06-125 U2: the coach client Timeline read `mood_rating` (not a CheckIn
 * field), so every check-in said "Mood: undefined/5".
 */
jest.mock('../../../../services/api', () => ({ coachApi: {} }));

import { checkInSubtitle } from '../useClientDetailData';

describe('checkInSubtitle', () => {
  it('shows the client note when there is one', () => {
    expect(checkInSubtitle({ notes: 'Knee sore', mood: 2 })).toBe('Knee sore\nMood 2/5');
  });

  it('shows the real scores from a server check-in row', () => {
    expect(checkInSubtitle({ notes: null, mood: 4, energy: 3, sleep_hours: 7.5 })).toBe(
      'Mood 4/5 · Energy 3/5 · Sleep 7.5 h',
    );
  });

  it('never prints undefined', () => {
    expect(checkInSubtitle({})).toBe('Check-in submitted');
  });

  // CHECKIN-BOTH-M: the note first, the numbers under it, and nothing for what the client did not send.
  it.each([
    ['a note and every number', { notes: 'Knee sore', mood: 2, energy: 3, sleep_hours: 7.5 }, 'Knee sore\nMood 2/5 · Energy 3/5 · Sleep 7.5 h'],
    ['a note and only sleep', { notes: 'Knee sore', mood: null, energy: null, sleep_hours: 6 }, 'Knee sore\nSleep 6 h'],
    ['only a note', { notes: 'Knee sore', mood: null, energy: null, sleep_hours: null }, 'Knee sore'],
    ['a blank note and a number', { notes: ' \n ', energy: 4 }, 'Energy 4/5'],
    ['only a blank note', { notes: '  ' }, 'Check-in submitted'],
  ])('%s', (_name, sent, line) => {
    expect(checkInSubtitle(sent)).toBe(line);
  });
});
