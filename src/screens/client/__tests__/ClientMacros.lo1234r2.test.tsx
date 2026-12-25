// LO lens, round 2 on growth-project-mobile#1234: who is named over the number, for each kind of row the server can answer.
import React from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { render, screen } from '@testing-library/react-native';

let mockCoach: { id: string; name: string } | undefined = { id: 'c1', name: 'Sam Lee' };
let mockSetBy: string | undefined = 'c1'; // the coach who set the target
let mockId: string | null = 't1';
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

// The drawn tree as text; a prop object met twice (an animated value) is left out, so it can be searched.
const drawn = (tree: unknown) => { const seen = new WeakSet<object>(); return JSON.stringify(tree, (_k, v) => (v && typeof v === 'object' ? (seen.has(v) ? undefined : (seen.add(v), v)) : v)); };

beforeEach(async () => {
  await AsyncStorage.clear();
  __resetMacroDisplayStoreForTests();
  mockSetBy = 'c1';
  mockId = 't1';
});


it.each<[string, string | null, string | undefined, boolean]>([
  ['the coach\'s own number', '3f1c2f2e-0c1f-4f57-9f0e-2d4f1c9a7b10', 'c1', true],
  ['a number of the server, under the coach', 'auto-6f1c2f2e-0c1f-4f57-9f0e-2d4f1c9a7b10', 'c1', false],
  ['a number of the server, without a coach', 'auto-6f1c2f2e-0c1f-4f57-9f0e-2d4f1c9a7b10', undefined, false],
  ['the number of the profile, no row at all', null, undefined, false],
  ['a coach\'s own row whose id only holds the word', 'c-auto-1', 'c1', true],
])('%s', async (_name, id, by, named) => {
  mockId = id;
  mockSetBy = by;
  mockCoach = { id: 'c1', name: 'Sam Lee' };
  await render(<ClientMacrosScreen />);
  expect([!!screen.queryByText('Set by Sam'), !!screen.queryByText('Note from your coach')]).toEqual([named, named]);
  expect([!!screen.queryByText('Your target'), !!screen.queryByText('Target note')]).toEqual([!named, !named]);
  expect(/Sam/.test(drawn(screen.toJSON()))).toBe(named);
});
