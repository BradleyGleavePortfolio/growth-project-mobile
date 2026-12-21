/**
 * CLIENT-NAME-M (t1, t3): the workout summary names the client's coach from GET /scheduling/my-coaches. The server can
 * save a coach's email address as the name (a Google or Apple sign-up with no name). An address is never drawn: the
 * summary keeps its own no-name words ("Send to your coach", "Note for your coach"). A real name is unchanged.
 * Made-up addresses on a reserved example domain.
 */
import React from 'react';
import { render } from '@testing-library/react-native';

let mockCoaches: Array<{ coach_id: string; name: string }> = [];
jest.mock('@expo/vector-icons', () => ({ Ionicons: () => null }));
jest.mock('../../../../components/StatusBarBand', () => ({ useStatusBarBand: () => undefined }));
jest.mock('../../../../hooks/useWorkoutBuilder', () => ({ useMyWorkoutAssignments: () => ({ data: undefined }) }));
jest.mock('../../../../hooks/useCalendar', () => ({ useMyCoaches: () => ({ data: mockCoaches }) }));
jest.mock('../../../../hooks/useReducedMotion', () => ({ useReducedMotion: () => false }));

import WorkoutSummaryC5, { type WorkoutSummaryC5Props } from '../WorkoutSummaryC5';

const ADDRESS = 'coach.sam@example.org';
const RELAY = 'x7k2q9@privaterelay.example.org';
const props = (status: WorkoutSummaryC5Props['status']): WorkoutSummaryC5Props => ({
  assignmentId: 'asg-today', today: '2026-12-21', minutes: 52, sets: 16, volume: 9730, lines: [],
  effort: null, note: '', onEffort: () => undefined, onNote: () => undefined,
  status, sentKey: null, onSend: () => undefined, onTryAgain: () => undefined, onBack: () => undefined,
});
const show = async (name: string, status: WorkoutSummaryC5Props['status'] = 'open') => {
  mockCoaches = [{ coach_id: 'k1', name }];
  return render(<WorkoutSummaryC5 {...props(status)} />);
};

describe('t1: the workout summary never names a coach address', () => {
  it.each([ADDRESS, RELAY, ` ${ADDRESS} `])('a coach saved as "%s" reads "your coach"', async (name) => {
    const view = await show(name);
    expect(view.getByText('Send to your coach')).toBeTruthy();
    expect(view.getByTestId('coach-note').props.placeholder).toBe('Note for your coach');
    expect(JSON.stringify(view.toJSON())).not.toMatch(/@|coach\.sam|x7k2q9/);
  });

  it('not sent: the card says "your coach", never the address', async () => {
    const view = await show(ADDRESS, 'notSent');
    expect(view.getByText('Not sent to your coach yet')).toBeTruthy();
    expect(JSON.stringify(view.toJSON())).not.toMatch(/@/);
  });
});

describe('t3: a real coach name is unchanged', () => {
  it('names the first word of the saved name', async () => {
    const view = await show('Sam Carter');
    expect(view.getByText('Send to Sam')).toBeTruthy();
    expect(view.getByTestId('coach-note').props.placeholder).toBe('Note for Sam');
  });
});
