/** LO lens, round 1 on growth-project-mobile#1199 @ c94cb6a0: the foot of Invite by email over the phone's keyboard. */
import React from 'react';
import { Dimensions, ScrollView, View } from 'react-native';
import { act, fireEvent, render, waitFor, type RenderResult } from '@testing-library/react-native';
import { NavigationContext } from '@react-navigation/native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { onPhone, type Part, type Placed } from '../testSupport/phoneScreen';

jest.mock('@expo/vector-icons', () => {
  const R = jest.requireActual('react');
  const { View: V } = jest.requireActual('react-native');
  const Ionicons = ({ name, size }: { name: string; size: number }) => R.createElement(V, { testID: `icon-${name}`, style: { width: size, height: size } });
  Ionicons.glyphMap = {};
  return { Ionicons };
});
jest.mock('../components/StatusBarBand', () => ({ ForestStatusBar: () => null, useStatusBarBand: () => undefined }));
jest.mock('../components/roman/RomanAvatar', () => {
  const R = jest.requireActual('react');
  const { View: V } = jest.requireActual('react-native');
  return ({ size }: { size: number }) => R.createElement(V, { style: { width: size, height: size } });
});
jest.mock('../services/sentry', () => ({ captureError: jest.fn(), setSentryUser: jest.fn() }));
jest.mock('../utils/haptics', () => ({ mediumTap: jest.fn(), successTap: jest.fn(), warningTap: jest.fn() }));
jest.mock('../ui/haptics/haptics.service', () => ({ HapticService: { softImpact: jest.fn(), selection: jest.fn(), success: jest.fn(), error: jest.fn() } }));
jest.mock('expo-document-picker', () => ({ getDocumentAsync: jest.fn() }));
jest.mock('../hooks/useCurrentUser', () => ({ useCurrentUser: () => ({ id: 'coach-1', role: 'coach' }) }));
let mockNeeds = true;
const mockPost = jest.fn();
const mockRow = { id: 'i1', code: 'TGP-FRNT234', client_email: 'amy@example.org', created_at: '2026-12-20T10:00:00Z', expires_at: null, max_uses: null, used_count: 0, revoked: false };
jest.mock('../services/api', () => ({
  __esModule: true,
  default: {
    // share_needs_get_paid as growth-project-backend#1383 answers it (src/invite-codes/invite-codes.controller.ts, linkAnswer).
    get: async (url: string) => ({ data: url === '/coaches/me/invite-link' ? { code: 'TGP-LNKK234', url: 'https://app.example.test/join/TGP-LNKK234', share_needs_get_paid: mockNeeds } : [mockRow, { ...mockRow, id: 'i2', accepted_at: '2026-12-21T10:00:00Z' }] }),
    post: (...a: unknown[]) => mockPost(...a),
  },
  coachApi: { listInviteCodes: async () => ({ data: [mockRow] }) },
}));

import InviteShareCard from '../components/coach/setup/InviteShareCard';
import { EmptyStateNoClients } from '../ui/empty-states/EmptyStateNoClients';
import CoachInvitesScreen from '../screens/coach/CoachInvitesScreen';
import BulkInviteScreen from '../screens/coach/BulkInviteScreen';
import InviteCodesScreen from '../screens/coach/InviteCodesScreen';

jest.setTimeout(300000);
type Phone = { width: number; height: number; fontScale: number; clock: number };
const TAB_BAR = 60;
const PHONES: Phone[] = [
  ...[1, 1.3, 2].flatMap((fontScale) => [{ width: 375, height: 667, fontScale, clock: 20 }, { width: 390, height: 844, fontScale, clock: 47 }]),
  { width: 320, height: 568, fontScale: 1, clock: 20 }, { width: 320, height: 568, fontScale: 1.3, clock: 20 }, { width: 360, height: 640, fontScale: 2, clock: 24 },
];
const named = (p: Phone): [string, Phone] => [`${p.width} by ${p.height}, text at ${p.fontScale * 100} percent`, p];
const realWindow = Dimensions.get('window');
const listeners: Record<string, Array<() => void>> = { focus: [], blur: [] };
const nav = {
  navigate: jest.fn(), goBack: jest.fn(), dispatch: jest.fn(), canGoBack: () => true, isFocused: () => true, getState: () => ({ type: 'stack', routes: [], routeNames: [] }), getParent: () => undefined,
  addListener: (name: string, run: () => void) => { listeners[name]?.push(run); return () => { listeners[name] = listeners[name]?.filter((l) => l !== run); }; },
} as never;
const fire = (name: 'focus' | 'blur') => act(async () => { [...listeners[name]].forEach((run) => run()); });

async function show(page: React.ReactElement, p: Phone): Promise<RenderResult> {
  Dimensions.set({ window: { width: p.width, height: p.height, scale: 3, fontScale: p.fontScale } });
  const view = await render(
    <SafeAreaProvider initialMetrics={{ frame: { x: 0, y: 0, width: p.width, height: p.height }, insets: { top: p.clock, bottom: 0, left: 0, right: 0 } }}>
      <NavigationContext.Provider value={nav}>{page}</NavigationContext.Provider>
    </SafeAreaProvider>,
  );
  await act(async () => undefined);
  return view;
}
const lay = (view: RenderResult, p: Phone) => {
  const tree = view.toJSON() as unknown as Part | Part[];
  return onPhone(Array.isArray(tree) ? tree : [tree], { width: p.width, height: p.height - TAB_BAR, fontScale: p.fontScale });
};
const at = (places: Placed[], id: string) => places.find((q) => q.part.props.testID === id)!;
const said = (part: Part | string): string => (typeof part === 'string' ? part : (part.children ?? []).map(said).join(''));
const word = (places: Placed[], text: string) => places.find((q) => q.part.type === 'Text' && said(q.part) === text)!;
const foot = (q: Placed) => q.y + q.height;
/** The block: inside the page's gutters, a button of 48 or more, and its one word whole on one line. */
function whole(places: Placed[], p: Phone) {
  const [block, button, sentence, label] = [at(places, 'share-needs-get-paid'), at(places, 'share-get-paid'), word(places, 'Finish Get paid setup to share your link.'), word(places, 'Get paid')];
  for (const q of [block, button, sentence]) expect([q.x >= 20 - 0.5, q.x + q.width <= p.width - 20 + 0.5]).toEqual([true, true]);
  expect(button.height).toBeGreaterThanOrEqual(48);
  expect(sentence.y).toBeGreaterThanOrEqual(block.y - 0.5);
  expect(foot(sentence)).toBeLessThanOrEqual(button.y + 0.5);
  expect(label.x).toBeGreaterThanOrEqual(button.x);
  expect(label.x + label.width).toBeLessThanOrEqual(button.x + button.width);
  expect(Math.round(label.height)).toBeLessThanOrEqual(Math.ceil(22 * p.fontScale) + 1);
  return { block, button, sentence };
}

beforeEach(() => { mockNeeds = true; mockPost.mockReset(); jest.spyOn(console, 'error').mockImplementation(() => undefined); });
afterEach(() => { jest.restoreAllMocks(); Dimensions.set({ window: realWindow }); });


// The foot rises with the keyboard (Screen, keyboardAware), so the page ends at the keyboard's top. 260 and 301: an iPhone's own, with its row of words.
const KEYS: Record<number, number> = { 568: 253, 640: 270, 667: 260, 844: 336 };
it.each(PHONES.map(named))('typing addresses, %s: over the foot two and a half lines of the box can be seen', async (_name, p) => {
  const rooms: Record<string, number> = {};
  for (const needs of [false, true]) {
    mockNeeds = needs;
    const view = await show(<BulkInviteScreen />, p);
    const tree = view.toJSON() as unknown as Part | Part[];
    const places = onPhone(Array.isArray(tree) ? tree : [tree], { width: p.width, height: p.height - KEYS[p.height], fontScale: p.fontScale });
    const top = needs ? at(places, 'share-needs-get-paid') : at(places, 'bulk-submit');
    rooms[needs ? 'stop' : 'ready'] = Math.round(top.y - 12 - p.clock);
    await view.unmount();
  }
  const line = 24 * p.fontScale;
  expect({ ...rooms, lines: rooms.stop / line >= 2.5 }).toEqual({ ...rooms, lines: true });
  process.stdout.write(`ROOM ${p.width}x${p.height}@${p.fontScale} ready ${rooms.ready} stop ${rooms.stop} line ${line}\n`);
});
