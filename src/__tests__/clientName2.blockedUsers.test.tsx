/**
 * CLIENT-NAME-2-M: Settings > Blocked users. A name reaches this list three ways: from GET /users/blocks, from a block
 * made on this phone (a chat's contact page, or a person in Community), and from the copy the phone saved. Each can
 * hold an email address (the saved name of a Google or Apple sign-up). No row draws, speaks or asks about one: the
 * name the phone already had is kept, else the row reads "Blocked user", the screen's own words.
 */
import React from 'react';
import { Alert } from 'react-native';
import { act, fireEvent, render, screen } from '@testing-library/react-native';

jest.mock('@react-navigation/native', () => ({ useNavigation: () => ({ goBack: jest.fn() }), useFocusEffect: () => undefined }));
const mockDisk = new Map<string, string>();
jest.mock('../storage/mmkv', () => ({
  prefsStorage: { getString: (k: string) => mockDisk.get(k), getStringAsync: async (k: string) => mockDisk.get(k),
    set: async (k: string, v: string) => void mockDisk.set(k, v), delete: async (k: string) => void mockDisk.delete(k) },
}));
jest.mock('../services/api', () => ({ __esModule: true, default: { get: jest.fn(), post: jest.fn(), delete: jest.fn() } }));
jest.mock('../hooks/useCurrentUser', () => ({ useCurrentUser: () => ({ id: 'user-1' }) }));
jest.mock('../theme/ThemeProvider', () => {
  const colors = jest.requireActual('../constants/colors').default;
  const { lightTokens } = jest.requireActual('../theme/tokens');
  return { useTheme: () => ({ colors, semanticColors: lightTokens }) };
});

import api from '../services/api';
import { messagesModerationApi } from '../api/messagesApi';
import { communitySafetyApi } from '../api/communitySafetyApi';
import BlockedUsersScreen from '../screens/settings/BlockedUsersScreen';
import { persistKeyFor, useBlockedUsersStore } from '../store/blockedUsersStore';

const ADDRESS = 'kim.lee@example.org';
const RELAY = 'x7k2q9@privaterelay.example.org';
const AT = '2026-12-01T10:00:00.000Z';
const store = () => useBlockedUsersStore.getState();
const server = (displayName: string) =>
  jest.mocked(api.get).mockResolvedValue({ data: [{ blockedId: 'k1', displayName, blockedAt: AT }] });
const offline = () => jest.mocked(api.get).mockRejectedValue(new Error('Network Error'));

let asked: jest.SpyInstance;
beforeEach(async () => {
  asked = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
  await act(async () => { await store().reset(); });
  mockDisk.clear();
});
afterEach(() => asked.mockRestore());

/** The one row as a person meets it: the name, the letters, the button's spoken label and the question it asks. */
async function theRowReads(name: string, letters: string): Promise<void> {
  await render(<BlockedUsersScreen />);
  const unblock = await screen.findByLabelText(`Unblock ${name}`);
  expect(screen.getByText(name)).toBeTruthy();
  expect(screen.getByText(letters)).toBeTruthy();
  await fireEvent.press(unblock);
  expect(asked.mock.calls[0]?.[0]).toBe(`Unblock ${name}?`);
  expect(screen.queryByText(/@/)).toBeNull();
  expect(screen.queryByLabelText(/@/)).toBeNull();
}

it.each([ADDRESS, RELAY, '   '])('the server sends "%s": the row reads Blocked user', async (sent) => {
  server(sent);
  await theRowReads('Blocked user', 'BU');
});

it('the server sends an address: a real name the phone already had is kept', async () => {
  mockDisk.set(persistKeyFor('user-1')!, JSON.stringify([{ id: 'k1', displayName: 'Kim Lee', role: 'coach', blockedAt: AT }]));
  server(ADDRESS);
  await theRowReads('Kim Lee', 'KL');
});

it('offline, a list an older build saved with an address reads Blocked user', async () => {
  mockDisk.set(persistKeyFor('user-1')!, JSON.stringify([{ id: 'k1', displayName: ADDRESS, role: 'coach', blockedAt: AT }]));
  offline();
  await theRowReads('Blocked user', 'BU');
});

it('the server sends no name and the phone holds an address: the row reads Blocked user', async () => {
  await act(async () => { await store().hydrate('user-1'); });
  await act(async () => { useBlockedUsersStore.setState({ blocked: [{ id: 'k1', displayName: ADDRESS, blockedAt: AT }] }); });
  server('');
  await theRowReads('Blocked user', 'BU');
});

const BLOCKS: Array<[string, () => Promise<unknown>]> = [
  ["a chat's contact page", async () => { await messagesModerationApi.block('k1'); await store().block({ id: 'k1', displayName: ADDRESS, role: 'coach' }); }],
  ['a person in Community', async () => {
    useBlockedUsersStore.setState({ blocked: [{ id: 'k1', displayName: ADDRESS, blockedAt: AT }] });
    await communitySafetyApi.block('k1');
  }],
];
it.each(BLOCKS)('blocked from %s and then offline: the row reads Blocked user, and the phone saves no address', async (_from, block) => {
  jest.mocked(api.post).mockResolvedValue({ data: { blocked_user_id: 'k1', blocked: true } });
  await act(async () => { await store().hydrate('user-1'); });
  await act(async () => { await block(); });
  offline();
  await theRowReads('Blocked user', 'BU');
  expect(mockDisk.get(persistKeyFor('user-1')!)).toContain('k1');
  expect(mockDisk.get(persistKeyFor('user-1')!)).not.toContain('@');
});

it('blocked again from a page that holds an address: a real name the phone already had is kept', async () => {
  mockDisk.set(persistKeyFor('user-1')!, JSON.stringify([{ id: 'k1', displayName: 'Kim Lee', role: 'coach', blockedAt: AT }]));
  await act(async () => { await store().hydrate('user-1'); });
  await act(async () => { await store().block({ id: 'k1', displayName: ADDRESS, role: 'coach' }); });
  offline();
  await theRowReads('Kim Lee', 'KL');
});

it('t3: a real name from the server is drawn, spoken and asked about as before', async () => {
  server('Sam Carter');
  await theRowReads('Sam Carter', 'SC');
});

it('t3: a real name saved on the phone, or blocked from a chat, is kept as before', async () => {
  mockDisk.set(persistKeyFor('user-1')!, JSON.stringify([{ id: 'k0', displayName: 'Ana Ruiz', role: 'client', blockedAt: AT }]));
  await act(async () => { await store().hydrate('user-1'); });
  await act(async () => { await store().block({ id: 'k1', displayName: 'Sam Carter', role: 'coach' }); });
  expect(store().blocked.map((b) => b.displayName)).toEqual(['Ana Ruiz', 'Sam Carter']);
});
