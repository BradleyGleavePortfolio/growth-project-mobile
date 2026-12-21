/**
 * CLIENT-NAME-M (t1, t3): the client's daily targets name the coach who set them, from GET /v1/clients/me/coach. The
 * server can save a coach's email address as the name (a Google or Apple sign-up with no name). An address is never
 * drawn: the masthead keeps its own no-name words ("Your target") and the note card "Target note". A real name is
 * unchanged. Mounted with the mocks of ClientMacrosScreen.macroMode.test.tsx. Made-up addresses on a reserved example
 * domain.
 */
import React from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { render, screen } from '@testing-library/react-native';

let mockCoach = { id: 'c1', name: 'Sam Lee' };
jest.mock('@tanstack/react-query', () => ({ useQuery: () => ({ data: mockCoach }) }));
jest.mock('../../../hooks/useApi', () => ({
  useTodayLog: () => ({ data: { total_calories: 600 }, isError: false, isLoading: false, refetch: jest.fn() }),
}));
const TARGET = {
  id: 't1', client_id: 'u1', coach_id: 'c1', calories_kcal: 1789, protein_g: 150, carbs_g: 185, fats_g: 50, fiber_g: 25,
  notes: 'Keep protein high on lifting days.', effective_from: '2026-12-01T00:00:00Z', created_at: '2026-12-01T00:00:00Z', archived_at: null,
};
jest.mock('../../../hooks/useMacros', () => ({
  useCurrentMacrosForSelf: () => ({ data: TARGET, isLoading: false, isError: false, refetch: jest.fn(), isRefetching: false }),
}));
jest.mock('../../../hooks/useCurrentUser', () => ({ useCurrentUser: () => ({ id: 'u1', email: 'client.lee@example.org' }) }));

import ClientMacrosScreen from '../ClientMacrosScreen';
import { __resetMacroDisplayStoreForTests } from '../../../macros/macroDisplayStore';

const ADDRESS = 'coach.sam@example.org';
// The drawn tree as text; a prop object met twice (an animated value) is left out, so it can be searched.
const drawn = (tree: unknown) => { const seen = new WeakSet<object>(); return JSON.stringify(tree, (_k, v) => (v && typeof v === 'object' ? (seen.has(v) ? undefined : (seen.add(v), v)) : v)); };
const RELAY = 'x7k2q9@privaterelay.example.org';

beforeEach(async () => {
  await AsyncStorage.clear();
  __resetMacroDisplayStoreForTests();
});

describe('t1: the daily targets never name a coach address', () => {
  it.each([ADDRESS, RELAY])('a coach saved as "%s": "Your target" and "Target note"', async (name) => {
    mockCoach = { id: 'c1', name };
    await render(<ClientMacrosScreen />);
    expect(screen.getByText('Your target')).toBeTruthy();
    expect(screen.getByText('Target note')).toBeTruthy();
    expect(screen.queryByText(/^Set by/)).toBeNull();
    expect(drawn(screen.toJSON())).not.toMatch(/coach\.sam|x7k2q9/);
  });
});

describe('t3: a real coach name is unchanged', () => {
  it('"Set by Sam" and "Note from your coach"', async () => {
    mockCoach = { id: 'c1', name: 'Sam Lee' };
    await render(<ClientMacrosScreen />);
    expect(screen.getByText('Set by Sam')).toBeTruthy();
    expect(screen.getByText('Note from your coach')).toBeTruthy();
  });
});
