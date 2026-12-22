/**
 * CLIENT-NAME-M (t1, t3): Your path names the client's coach ("Send to {coach}", the status lines and the hint) through
 * ClientPathCopilotScreen's useCoachFirstName, from GET /scheduling/my-coaches. The server can save a coach's email
 * address as the name (a Google or Apple sign-up with no name). An address is never drawn: the hook gives the page's
 * own no-name words, "your coach". A real name is unchanged. Made-up addresses on a reserved example domain.
 */
import React from 'react';
import { Text } from 'react-native';
import { render } from '@testing-library/react-native';

let mockCoaches: Array<{ coach_id: string; name: string }> | undefined;
jest.mock('../../../../services/api', () => ({ __esModule: true, default: { get: jest.fn(), post: jest.fn() } }));
jest.mock('../../../../services/secureStorage', () => ({ secureStorage: { getItem: jest.fn(async () => null) } }));
jest.mock('../../../../services/sentry', () => ({ captureError: jest.fn(), setSentryUser: jest.fn() }));
jest.mock('../../../../hooks/useCalendar', () => ({ useMyCoaches: () => ({ data: mockCoaches }) }));
jest.mock('@expo/vector-icons', () => ({ Ionicons: () => null }));

import { useCoachFirstName } from '../../ClientPathCopilotScreen';

const ADDRESS = 'coach.sam@example.org';
const RELAY = 'x7k2q9@privaterelay.example.org';
function Probe() {
  return <Text testID="coach">{useCoachFirstName()}</Text>;
}
const coachWord = async (name?: string) => {
  mockCoaches = name === undefined ? undefined : [{ coach_id: 'k1', name }];
  const view = await render(<Probe />);
  return view.getByTestId('coach').props.children as string;
};

describe('t1: Your path never names a coach address', () => {
  it.each([ADDRESS, RELAY, `  ${ADDRESS}`])('a coach saved as "%s" is "your coach"', async (name) => {
    expect(await coachWord(name)).toBe('your coach');
  });
});

describe('t3: a real coach name is unchanged', () => {
  it('names the first word; no coach read yet is "your coach"', async () => {
    expect(await coachWord('Sam Carter')).toBe('Sam');
    expect(await coachWord(undefined)).toBe('your coach');
  });
});
