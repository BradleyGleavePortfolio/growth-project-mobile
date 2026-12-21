/**
 * FIX-1092-1 item (c) (m#1092 NAME-FALLBACK-M, AUDIT LO round 1 C2): messageCoachLabel names the client's coach by
 * the first word of the coach's saved name. When that saved name is an address (a Google or Apple sign-up with no
 * name), the client read "Message" and the address on the client Home header (both layouts), the You tab button,
 * Roman's crisis actions and the Train tab link. Through the shared helper it keeps its existing words,
 * "Message your coach"; a real name keeps its first word.
 */
import React from 'react';
import { render } from '@testing-library/react-native';

jest.mock('@react-navigation/native', () => ({
  useNavigation: () => ({ navigate: jest.fn() }),
  useFocusEffect: (cb: () => void) => {
    const R = require('react');
    R.useEffect(() => cb(), [cb]);
  },
}));
jest.mock('../../../hooks/useCurrentUser', () => ({ useCurrentUser: () => ({ id: 'u1', coach_id: 'k1' }) }));
jest.mock('../../../hooks/useClientUnreadCount', () => ({ useClientUnreadCount: () => 0 }));
jest.mock('../../../config/featureFlags', () => ({ featureFlags: { romanChat: false, c3StyleB: false } }));
const mockGet = jest.fn();
jest.mock('../../../services/api', () => ({ __esModule: true, default: { get: (u: string) => mockGet(u) } }));
jest.mock('../../../theme/ThemeProvider', () => ({
  useTheme: () => ({ semanticColors: new Proxy({}, { get: () => '#000000' }), colors: new Proxy({}, { get: () => '#000000' }) }),
}));
jest.mock('@expo/vector-icons', () => ({ Ionicons: () => null }));

import HomeHeaderActions, { messageCoachLabel } from '../HomeHeaderActions';

const ADDRESS = 'coach.sam@example.org';
const RELAY = 'x7k2q9@privaterelay.example.org';

describe('FIX-1092-1 (c): "Message" never names a coach saved as an address', () => {
  it.each([ADDRESS, RELAY, `  ${ADDRESS}  `])('a coach saved as "%s" gives "Message your coach"', (saved) => {
    expect(messageCoachLabel(saved)).toBe('Message your coach');
  });

  it('a real saved name keeps its first word; no name keeps "Message your coach"', () => {
    expect(messageCoachLabel('Sam Carter')).toBe('Message Sam');
    expect(messageCoachLabel('  Sam   Carter ')).toBe('Message Sam');
    expect(messageCoachLabel(null)).toBe('Message your coach');
    expect(messageCoachLabel(undefined)).toBe('Message your coach');
    expect(messageCoachLabel('  ')).toBe('Message your coach');
  });

  it('the client Home header: a coach saved as an address reads "Message your coach", with no address', async () => {
    mockGet.mockImplementation(async (u: string) =>
      u === '/v1/clients/me/coach' ? { data: { name: ADDRESS } } : { data: { total: 0 } },
    );
    const view = await render(<HomeHeaderActions />);
    expect(await view.findByText('Message your coach')).toBeTruthy();
    expect(view.queryByText(/@/)).toBeNull();
    expect(mockGet).toHaveBeenCalledWith('/v1/clients/me/coach');
  });

  it('control: the client Home header with a real saved name reads "Message Sam"', async () => {
    mockGet.mockImplementation(async (u: string) =>
      u === '/v1/clients/me/coach' ? { data: { name: 'Sam Carter' } } : { data: { total: 0 } },
    );
    const view = await render(<HomeHeaderActions />);
    expect(await view.findByText('Message Sam')).toBeTruthy();
  });
});
