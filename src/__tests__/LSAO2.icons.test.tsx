/** LS seat, growth-project-mobile#1236 round 1. Never merge. What the signs of the app look like when the phone's font loader never answers. */
jest.unmock('@expo/vector-icons');
let mockLoad: () => Promise<void> = async () => undefined;
const mockLoaded = new Set<string>();
jest.mock('expo-font', () => ({ isLoaded: (f: string) => mockLoaded.has(f), loadAsync: () => mockLoad() }));
import React from 'react';
import { act, render } from '@testing-library/react-native';
import { Ionicons } from '@expo/vector-icons';

const drawn = async () => { const r = await render(<Ionicons name="chevron-back" size={24} />); await act(async () => { await new Promise((go) => setTimeout(go, 50)); }); return JSON.stringify(r.toJSON()); };
it('SIGNS the back arrow, loader well and loader that never answers', async () => {
  const well = await drawn();
  mockLoad = () => new Promise(() => undefined);
  const never = await drawn();
  process.stderr.write(`SEEN| back arrow, loader well: ${well} | never: ${never}\n`);
  expect(never).toBe(well);
});
