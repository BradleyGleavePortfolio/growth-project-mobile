/**
 * CLIENT-NAME-M (t1, t3): the client's daily targets name the coach who set them, from GET /v1/clients/me/coach. The
 * server can save a coach's email address as the name (a Google or Apple sign-up with no name). An address is never
 * drawn: the masthead keeps its own no-name words ("Your target"). The note card's heading holds no name, so it follows
 * who set the target (FIX-1095-1 c): the client's own coach is "Note from your coach" whatever the saved name, and
 * another coach's target keeps "Target note". A real name is unchanged. Mounted with the mocks of
 * ClientMacrosScreen.macroMode.test.tsx. Made-up addresses on a reserved example domain.
 */
import React from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { render, screen } from '@testing-library/react-native';

let mockCoach: { id: string; name: string } | undefined = { id: 'c1', name: 'Sam Lee' };
let mockSetBy: string | undefined = 'c1'; // the coach who set the target
let mockId = 't1';
jest.mock('@tanstack/react-query', () => ({ useQuery: () => ({ data: mockCoach }) }));
jest.mock('../../../hooks/useApi', () => ({
  useTodayLog: () => ({ data: { total_calories: 600 }, isError: false, isLoading: false, refetch: jest.fn() }),
}));
const TARGET = {
  id: 't1', client_id: 'u1', coach_id: 'c1', calories_kcal: 1789, protein_g: 150, carbs_g: 185, fats_g: 50, fiber_g: 25,
  notes: 'Keep protein high on lifting days.', effective_from: '2026-12-01T00:00:00Z', created_at: '2026-12-01T00:00:00Z', archived_at: null,
};
jest.mock('../../../hooks/useMacros', () => ({
  useCurrentMacrosForSelf: () => ({ data: { ...TARGET, id: mockId, coach_id: mockSetBy }, isLoading: false, isError: false, refetch: jest.fn(), isRefetching: false }),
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
  mockSetBy = 'c1';
  mockId = 't1';
});

describe('t1: the daily targets never name a coach address', () => {
  it.each([ADDRESS, RELAY, ''])('the own coach saved as "%s": "Your target" and "Note from your coach"', async (name) => {
    mockCoach = { id: 'c1', name };
    await render(<ClientMacrosScreen />);
    expect(screen.getByText('Your target')).toBeTruthy();
    expect(screen.getByText('Note from your coach')).toBeTruthy();
    expect(screen.queryByText('Target note')).toBeNull();
    expect(screen.queryByText(/^Set by/)).toBeNull();
    expect(drawn(screen.toJSON())).not.toMatch(/coach\.sam|x7k2q9/);
  });
});

describe('t3: a target the own coach did not set, or a coach not known yet', () => {
  it.each<[string, string | undefined, { id: string; name: string } | undefined]>([
    ['another coach\'s target, the own coach saved as an address', 'c2', { id: 'c1', name: ADDRESS }],
    ['another coach\'s target, the own coach with a real name', 'c2', { id: 'c1', name: 'Sam Lee' }],
    ['the own coach not read yet', 'c1', undefined],
    ['a target with no coach, the own coach not read', undefined, undefined],
  ])('%s: "Your target" and "Target note"', async (_what, setBy, coach) => {
    mockSetBy = setBy;
    mockCoach = coach;
    await render(<ClientMacrosScreen />);
    expect(screen.getByText('Your target')).toBeTruthy();
    expect(screen.getByText('Target note')).toBeTruthy();
    expect(screen.queryByText('Note from your coach')).toBeNull();
    expect(drawn(screen.toJSON())).not.toMatch(/coach\.sam|Sam/);
  });
});

// growth-project-backend#1410: the server writes its own number under the coach's id, and the id of that row begins with auto-.
it('a number the server worked out: "Your target" and "Target note", never the coach', async () => {
  mockId = 'auto-6f1c2f2e-0c1f-4f57-9f0e-2d4f1c9a7b10';
  mockCoach = { id: 'c1', name: 'Sam Lee' };
  await render(<ClientMacrosScreen />);
  expect(screen.getByText('Your target')).toBeTruthy();
  expect(screen.getByText('Target note')).toBeTruthy();
  expect(screen.queryByText('Note from your coach')).toBeNull();
  expect(drawn(screen.toJSON())).not.toMatch(/Sam/);
});

describe('t3: a real coach name is unchanged', () => {
  it('"Set by Sam" and "Note from your coach"', async () => {
    mockCoach = { id: 'c1', name: 'Sam Lee' };
    await render(<ClientMacrosScreen />);
    expect(screen.getByText('Set by Sam')).toBeTruthy();
    expect(screen.getByText('Note from your coach')).toBeTruthy();
  });
});
