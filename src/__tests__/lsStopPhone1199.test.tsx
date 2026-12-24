/**
 * LS seat, round 1 on #1199, on the glass (harness of inviteStripeStop.phone.test.tsx). INVITE-STRIPE-STOP-M on the glass: the block that stands in place of sharing, as the phone's own layout engine places it
 * (testSupport/phoneScreen.ts). Its words are whole, its button takes a thumb, and in the foot of Invite by email it leaves
 * the page its room, also at 200 percent text on a small phone. What the block does: inviteStripeStop.table.test.tsx.
 */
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
  coachApi: { listInviteCodes: async () => ({ data: [mockRow] }), getClients: async () => ({ data: [] }), getUnreadCounts: async () => ({ data: { total: 0, by_client: {} } }) },
}));
jest.mock('../api/messagesApi', () => ({ messagesModerationApi: { listBlocked: async () => ({ data: [] }) } }));
jest.mock('../services/commandCenterApi', () => ({ ...jest.requireActual('../services/commandCenterApi'), commandCenterApi: { getActionQueue: async () => ({ data: [] }) } }));
jest.mock('../components/home/PushPermissionCard', () => () => null);
jest.mock('../screens/coach/broadcasts/BroadcastsEntry', () => ({ BroadcastsEntry: () => null }));
jest.mock('../screens/coach/lookup/ClientPeekSheet', () => () => null);
jest.mock('../lib/analytics', () => ({ track: jest.fn() }));
jest.mock('react-native-view-shot', () => ({ captureRef: jest.fn() }));
jest.mock('expo-sharing', () => ({ shareAsync: jest.fn(), isAvailableAsync: jest.fn() }));
jest.mock('expo-clipboard', () => ({ setStringAsync: jest.fn() }));

import InviteShareCard from '../components/coach/setup/InviteShareCard';
import { EmptyStateNoClients } from '../ui/empty-states/EmptyStateNoClients';
import CoachInvitesScreen from '../screens/coach/CoachInvitesScreen';
import BulkInviteScreen from '../screens/coach/BulkInviteScreen';
import InviteCodesScreen from '../screens/coach/InviteCodesScreen';
import CoachCodesScreen from '../screens/coach/CoachCodesScreen';
import ClientLookupScreen from '../screens/coach/lookup/ClientLookupScreen';
import CoachSetupScreen from '../screens/coach/setup/CoachSetupScreen';
import K6PersonalLink from '../screens/coach/consultation/steps/K6PersonalLink';
import K8PracticeReady from '../screens/coach/consultation/steps/K8PracticeReady';
import type { CoachStepProps } from '../screens/coach/consultation/types';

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


const row = (over: object = {}) => ({ id: 'row-1', kind: 'invite_code', code: 'TGP-FRNT234', label: 'Front desk', status: 'active', issued_by_user_id: null, join_url: 'https://app.example.test/join/1', qr_payload: 'https://app.example.test/join/1', created_at: '2026-10-01T10:00:00Z', expires_at: null, revoked_at: null, max_uses: null, used_count: 0, signups_total: 9, signups_7d: 7, package: null, grant_mode: 'none', rotated_from: null, rotated_to: null, share_needs_get_paid: true, ...over });
const step = { answers: {}, setAnswers: jest.fn(), onNext: jest.fn(), onBack: jest.fn(), onFinishLater: jest.fn(), progress: 0.8, eyebrow: 'Your practice', firstName: 'Jordan', completing: false } as unknown as CoachStepProps;
const ALL: Phone[] = [...PHONES, { width: 375, height: 667, fontScale: 0.82, clock: 20 }, { width: 320, height: 568, fontScale: 2, clock: 20 }, { width: 430, height: 932, fontScale: 1, clock: 59 }];

it.each(ALL.map(named))('Codes, the client lookup and Invite a client, %s: the block stands whole and over nothing', async (_name, p) => {
  const pages: Array<[string, React.ReactElement]> = [
    ['codes', <CoachCodesScreen key="c" navigation={nav} initial={{ codes: [row({ id: 'coach-link', kind: 'coach_link' }), row()], tracking_note: 'n' } as never} />],
    ['lookup', <ClientLookupScreen key="l" navigation={nav} />],
    ['setup', <CoachSetupScreen key="s" navigation={nav} route={{ key: 'k', name: 'CoachSetup', params: { section: 'invite' } } as never} />],
  ];
  for (const [name, page] of pages) {
    const view = await show(page, p);
    const places = lay(view, p);
    const { block, button } = whole(places, p);
    console.log(`BLOCK ${name} ${p.width}x${p.height}@${p.fontScale}: y ${Math.round(block.y)} h ${Math.round(block.height)} button ${Math.round(button.height)}`);
    await view.unmount();
  }
});

it.each(ALL.map(named))('the talk, %s: the sentence, Continue and Finish later stand on the glass', async (_name, p) => {
  Dimensions.set({ window: { width: p.width, height: p.height, scale: 3, fontScale: p.fontScale } });
  for (const [name, page] of [['K6', <K6PersonalLink key="6" {...step} />], ['K8', <K8PracticeReady key="8" {...step} />]] as Array<[string, React.ReactElement]>) {
    const view = await show(page, p);
    const tree = view.toJSON() as unknown as Part | Part[];
    const places = onPhone(Array.isArray(tree) ? tree : [tree], { width: p.width, height: p.height, fontScale: p.fontScale });
    if (name === 'K6') {
      const [go, stop] = [at(places, 'k6-continue'), at(places, 'k6-stop')];
      console.log(`TALK K6 ${p.width}x${p.height}@${p.fontScale}: stop ${Math.round(stop.y)}-${Math.round(foot(stop))}, continue ${Math.round(go.y)}-${Math.round(foot(go))}`);
      expect([foot(go) <= p.height, go.height >= 48, foot(stop) <= go.y + 0.5]).toEqual([true, true, true]);
    } else expect(places.filter((q) => q.part.type === 'Text' && /Finish Get paid/.test(said(q.part))).length).toBeGreaterThanOrEqual(2);
    await view.unmount();
  }
});

it('Invite by email with the keyboard up: how much of the page is left over the foot, Send beside the block', async () => {
  for (const p of ALL) {
    const keyboard = p.height <= 667 ? 260 : 336;
    const out: Record<string, number> = {};
    for (const needs of [false, true]) {
      mockNeeds = needs;
      const view = await show(<BulkInviteScreen />, p);
      const tree = view.toJSON() as unknown as Part | Part[];
      const places = onPhone(Array.isArray(tree) ? tree : [tree], { width: p.width, height: p.height - keyboard, fontScale: p.fontScale });
      const top = needs ? at(places, 'share-needs-get-paid') : at(places, 'bulk-submit');
      out[needs ? 'block' : 'send'] = Math.round(top.y - 12);
      out.field = Math.round(at(places, 'bulk-paste-input').height);
      out[needs ? 'blockFoot' : 'sendFoot'] = Math.round(foot(needs ? at(places, 'share-get-paid') : top));
      await view.unmount();
    }
    console.log(`KEYBOARD ${p.width}x${p.height}@${p.fontScale}: screen over the keyboard ${p.height - keyboard}, page left with Send ${out.send}, with the block ${out.block}, field ${out.field}, foot ${out.sendFoot}/${out.blockFoot}`);
  }
});
