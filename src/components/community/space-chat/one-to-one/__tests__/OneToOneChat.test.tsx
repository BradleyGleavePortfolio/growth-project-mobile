/**
 * DM-PARITY-KIT-BODY-M (owner 203-D67, #ALM-E56): the body the four 1:1 chats will share, copied once from the space chat
 * (CommunitySpaceChatScreen.tsx at phone main 2457a096). These cases hold it to the space's behaviour: the New messages
 * line, the opening place, the pill, read marks, a quote's jump, the hold sheet's rows, Copy, Report and Block through
 * the chat's place and transport, her rows on the phone (kept as Not sent once the chat closes), the spoken labels, and
 * no keyboard view or keyboard listener of its own (each 1:1 screen keeps its own, screenAreaCensus). Made-up people.
 */
import fs from 'fs';
import path from 'path';
import React from 'react';
import { AccessibilityInfo, FlatList, Platform, StyleSheet } from 'react-native';
import { act, fireEvent, render, waitFor, within } from '@testing-library/react-native';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import * as Clipboard from 'expo-clipboard';
import { HapticService } from '../../../../../ui/haptics/haptics.service';
import { voiceShades } from '../../../../../theme/tokens';

const mockDisk = new Map<string, string>();
jest.mock('../../../../../storage/mmkv', () => ({
  cacheStorage: {
    getString: () => undefined,
    getStringAsync: async (k: string) => mockDisk.get(k),
    set: async (k: string, v: string) => { mockDisk.set(k, v); },
    delete: async (k: string) => { mockDisk.delete(k); },
    getAllKeys: async () => [...mockDisk.keys()],
  },
}));
jest.mock('../../../../../theme/useTheme', () => {
  const { lightTokens } = jest.requireActual('../../../../../theme/tokens');
  return { useTheme: () => ({ colorScheme: 'light', semanticColors: lightTokens }) };
});
jest.mock('../../../../../config/featureFlags', () => ({ featureFlags: { communityVoiceNotes: true } }));
jest.mock('@react-navigation/native', () => ({ useNavigation: () => ({ navigate: jest.fn(), getState: () => ({ routeNames: [] }) }) }));
jest.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ top: 47, right: 0, bottom: 34, left: 0 }) }));
jest.mock('../../../../../hooks/useCurrentUser', () => ({ useCurrentUser: () => ({ id: 'me-1' }) }));
const mockNet: { isOnline: boolean; reachable: boolean | null } = { isOnline: true, reachable: null };
jest.mock('../../../../../hooks/useNetworkStatus', () => ({
  useNetworkStatus: () => ({ isOnline: mockNet.isOnline, isInternetReachable: mockNet.reachable }),
  isEffectivelyOnline: jest.requireActual('../../../../../hooks/useNetworkStatus').isEffectivelyOnline,
}));
jest.mock('../../../VoiceNotePlayer', () => {
  const { Text, View } = jest.requireActual('react-native');
  return (p: { testID: string; durationMs: number; trailing?: import('react').ReactNode; footer?: import('react').ReactNode }) => (
    <View><Text testID={p.testID}>{`player ${p.durationMs}`}</Text>{p.trailing}{p.footer}</View>
  );
});
jest.mock('../../../../../api/communityVoiceApi', () => ({ communityVoiceApi: { getOne: jest.fn(() => new Promise(() => undefined)) } }));
// Every SafetyMenu the body draws, with the props it was given: the row's ••• and the hold sheet's way in (ref).
const mockMenus: Array<Record<string, unknown>> = [];
const mockDoors: Array<{ id: string; to: string }> = [];
jest.mock('../../../SafetyMenu', () => {
  const ReactActual = jest.requireActual('react');
  const { Text } = jest.requireActual('react-native');
  function MockSafetyMenu(p: Record<string, unknown> & { testID: string; targetId: string; ref?: unknown }) {
    mockMenus.push(p);
    ReactActual.useImperativeHandle(p.ref, () => ({
      open: (to: string) => { mockDoors.push({ id: p.targetId, to }); return true; },
      block: () => { mockDoors.push({ id: p.targetId, to: 'block' }); return true; },
    }));
    return p.trigger === false ? null : <Text testID={p.testID}>menu</Text>;
  }
  return { __esModule: true, default: MockSafetyMenu };
});
jest.mock('expo-clipboard', () => ({ setStringAsync: jest.fn(async () => true) }));
const mockApi = { get: jest.fn(), post: jest.fn(), delete: jest.fn() };
jest.mock('../../../../../services/api', () => ({ __esModule: true, default: mockApi }));

/* eslint-disable @typescript-eslint/no-var-requires */
const OneToOneChat = require('../OneToOneChat').default as typeof import('../OneToOneChat').default;
const { spaceOutbox } = require('../../spaceChatOutbox') as typeof import('../../spaceChatOutbox');
/* eslint-enable @typescript-eslint/no-var-requires */
type Props = import('../OneToOneChat').OneToOneChatProps;

const COACH = { id: 'coach-1', name: 'Sam Okafor', is_coach: true };
const ME = { id: 'me-1', name: 'Dana Reyes' };
const PEER = { id: 'u-2', name: 'Jo Bell' };
const msg = (id: string, at: string, who: { id: string; name: string; is_coach?: boolean }, extra: Record<string, unknown> = {}) => ({
  id, cohort_id: 'dm', sender_user_id: who.id, body: `body ${id}`, kind: 'text', created_at: at, updated_at: at,
  edited: false, deleted: false, parent_message_id: null, voice_note: null,
  sender: { id: who.id, name: who.name, avatar_url: null, is_coach: !!who.is_coach }, ...extra,
}) as unknown as Props['messages'][number];
const PAGE = () => [
  msg('m3', '2026-10-22T10:05:00.000Z', COACH),
  msg('m2', '2026-10-22T09:30:00.000Z', ME),
  msg('m1', '2026-10-22T08:00:00.000Z', COACH),
];
const READ = { last_read_at: '2026-10-22T09:00:00.000Z' };
const transport = { report: jest.fn(async () => ({})), block: jest.fn(async () => ({})) };
const list = (over: Partial<Props['list']> = {}): Props['list'] => ({ hasNextPage: false, isFetchingNextPage: false, pageCount: 1, fetchNextPage: jest.fn(), ...over });
const props = (over: Partial<Props> = {}): Props => ({
  chatKey: 'dm:t-1', messages: PAGE(), pending: { texts: [] }, viewer: { id: 'me-1', name: 'Dana Reyes', isCoach: false, coachId: 'coach-1' },
  onSend: jest.fn(), place: 'dm', transport, list: list(), readCursor: READ, readSettled: true, markRead: jest.fn(async () => true), ...over,
});
let qc: QueryClient;
const draw = async (over: Partial<Props> = {}) => {
  qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const given = props(over);
  const r = await render(<QueryClientProvider client={qc}><OneToOneChat {...given} /></QueryClientProvider>);
  const redraw = async (next: Partial<Props>) => { await r.rerender(<QueryClientProvider client={qc}><OneToOneChat {...given} {...next} /></QueryClientProvider>); };
  return Object.assign(r, { given, redraw });
};
type R = Awaited<ReturnType<typeof draw>>;
type Pair = { viewabilityConfig: object; onViewableItemsChanged: (info: unknown) => void };
const see = (r: R, ...keys: string[]) => act(async () => {
  (r.getByTestId('space-chat-list').props.viewabilityConfigCallbackPairs as Pair[])[0]
    .onViewableItemsChanged({ viewableItems: keys.map((key) => ({ key, isViewable: true, index: null })), changed: [] });
});
const keys = (r: R) => (r.getByTestId('space-chat-list').props.data as Array<{ key: string }>).map((i) => i.key);
const hold = async (r: R, id: string) => { await fireEvent(r.getByTestId(`space-chat-row-${id}`), 'longPress'); };
const bg = (r: R, id: string) => StyleSheet.flatten(r.getByTestId(`space-chat-row-${id}`).props.style).backgroundColor;
const realOS = Platform.OS;
const setOS = (os: string) => Object.defineProperty(Platform, 'OS', { configurable: true, get: () => os });

beforeEach(() => {
  setOS('android'); // the sheet runs its row at once (iOS waits for the Modal's onDismiss, SpaceMessageSheet's own tests)
  mockDisk.clear();
  mockMenus.length = 0;
  mockDoors.length = 0;
  mockNet.isOnline = true;
  mockNet.reachable = null;
  (Clipboard.setStringAsync as jest.Mock).mockClear();
  transport.report.mockClear();
  transport.block.mockClear();
  mockApi.get.mockReset().mockResolvedValue({ data: {} });
  mockApi.post.mockReset().mockResolvedValue({ data: {} });
});
afterEach(() => { setOS(realOS); qc?.clear(); });

describe('the stream (the space screen :150-174)', () => {
  it('the New messages line sits above the first row by the other person after the read line, and says "New messages"', async () => {
    const r = await draw();
    // Inverted: newest first. Her own m2 after the read line is not unread; the coach's m3 is.
    expect(keys(r)).toEqual(['m3', 'new-line', 'm2', 'm1', 'day-2026-10-22T08:00:00.000Z']);
    expect(r.getByTestId('space-chat-new-line').props.accessibilityLabel).toBe('New messages');
    expect(r.getByText('Thu, Oct 22')).toBeTruthy();
  });

  it('no read cursor (the chat has no read route): no New line, no pill and no read marks', async () => {
    const markRead = jest.fn(async () => true);
    const r = await draw({ readCursor: null, markRead });
    expect(keys(r)).not.toContain('new-line');
    await see(r, 'm3', 'm2');
    await r.redraw({ readCursor: null, markRead, messages: [msg('m4', '2026-10-22T10:30:00.000Z', COACH), ...PAGE()] });
    expect(r.queryByTestId('space-chat-pill')).toBeNull();
  });

  it('a day line between days, a time on every row', async () => {
    const r = await draw({ messages: [msg('m9', '2026-10-23T07:15:00.000Z', COACH), ...PAGE()] });
    expect(keys(r).filter((k) => k.startsWith('day-'))).toEqual(['day-2026-10-23T07:15:00.000Z', 'day-2026-10-22T08:00:00.000Z']);
    expect(r.getByText('Fri, Oct 23')).toBeTruthy();
    for (const id of ['m9', 'm3', 'm2', 'm1']) expect(within(r.getByTestId(`space-chat-row-${id}`)).getAllByText(/^\d{1,2}:\d{2} (am|pm)$/)).toHaveLength(1);
  });
});

describe('the opening place, the pill and read marks (the space screen :185-264)', () => {
  it('opens at the message asked for: older pages load until it is loaded, then the list scrolls to its row', async () => {
    const toIndex = jest.spyOn(FlatList.prototype, 'scrollToIndex').mockImplementation(() => undefined);
    try {
      const fetchNextPage = jest.fn();
      const r = await draw({ openAt: 'm0', list: list({ hasNextPage: true, fetchNextPage }) });
      await waitFor(() => expect(fetchNextPage).toHaveBeenCalledTimes(1));
      expect(toIndex).not.toHaveBeenCalled();
      const older = [...PAGE(), msg('m0', '2026-10-21T12:00:00.000Z', COACH)];
      await r.redraw({ openAt: 'm0', messages: older, list: list({ hasNextPage: false, pageCount: 2, fetchNextPage }) });
      await waitFor(() => expect(toIndex).toHaveBeenCalled());
      expect(toIndex).toHaveBeenLastCalledWith({ index: keys(r).indexOf('m0'), viewPosition: 0.5, animated: false });
    } finally {
      toIndex.mockRestore();
    }
  });

  it('opens at the New line once the read cursor answered, and marks nothing read until it is placed; then the newest row seen', async () => {
    const toIndex = jest.spyOn(FlatList.prototype, 'scrollToIndex').mockImplementation(() => undefined);
    try {
      const markRead = jest.fn(async () => true);
      const r = await draw({ readSettled: false, markRead });
      await act(async () => { await new Promise((res) => setTimeout(res, 50)); });
      expect(toIndex).not.toHaveBeenCalled();
      await r.redraw({ readSettled: true, markRead });
      await waitFor(() => expect(toIndex).toHaveBeenCalledWith({ index: keys(r).indexOf('new-line'), viewPosition: 0.5, animated: false }));
      await see(r, 'm2', 'm1');
      expect(markRead).not.toHaveBeenCalled();
      await see(r, 'm3', 'new-line', 'm2');
      await waitFor(() => expect(markRead).toHaveBeenCalledWith('m3'));
      expect(markRead).toHaveBeenCalledTimes(1);
    } finally {
      toIndex.mockRestore();
    }
  });

  it('no read marks while out of front or closed', async () => {
    const markRead = jest.fn(async () => true);
    const r = await draw({ readCursor: { last_read_at: '2026-10-22T11:00:00.000Z' }, markRead, focused: false });
    await see(r, 'm3', 'm2');
    await r.redraw({ readCursor: { last_read_at: '2026-10-22T11:00:00.000Z' }, markRead, focused: true, closed: true });
    await see(r, 'm3', 'm2');
    expect(markRead).not.toHaveBeenCalled();
  });

  it('the pill: the other person posts while she is scrolled up; a tap goes to the newest rows; a closed chat has none', async () => {
    const toOffset = jest.spyOn(FlatList.prototype, 'scrollToOffset');
    try {
      const r = await draw();
      await see(r, 'm2', 'm1');
      const more = [msg('m4', '2026-10-22T10:30:00.000Z', COACH), ...PAGE()];
      await r.redraw({ messages: more });
      const pill = await r.findByTestId('space-chat-pill');
      expect(pill.props.accessibilityLabel).toBe('New messages');
      toOffset.mockClear();
      await fireEvent.press(pill);
      expect(toOffset).toHaveBeenCalledWith({ offset: 0, animated: true });
      expect(r.queryByTestId('space-chat-pill')).toBeNull();
      await r.redraw({ messages: [msg('m5', '2026-10-22T10:40:00.000Z', COACH), ...more], closed: true });
      expect(r.queryByTestId('space-chat-pill')).toBeNull();
    } finally {
      toOffset.mockRestore();
    }
  });

  it('her own new row brings no pill', async () => {
    const r = await draw();
    await see(r, 'm2', 'm1');
    await r.redraw({ messages: [msg('m4', '2026-10-22T10:30:00.000Z', ME), ...PAGE()] });
    await act(async () => undefined);
    expect(r.queryByTestId('space-chat-pill')).toBeNull();
  });
});

describe('quotes, the hold sheet, Copy, Report and Block (the space screen :266-381, :614-634)', () => {
  const quoted = () => [
    msg('m4', '2026-10-22T10:30:00.000Z', ME, { parent_message_id: 'm1', parent: { id: 'm1', gone: false, kind: 'text', sender_name: 'Sam Okafor', snippet: 'body m1' } }),
    ...PAGE(),
  ];

  it('a quote scrolls to its message and lights it', async () => {
    const toIndex = jest.spyOn(FlatList.prototype, 'scrollToIndex').mockImplementation(() => undefined);
    try {
      const r = await draw({ messages: quoted() });
      toIndex.mockClear();
      await fireEvent.press(r.getByTestId('space-chat-quote-m4', { includeHiddenElements: true }));
      expect(toIndex).toHaveBeenCalledWith({ index: keys(r).indexOf('m1'), viewPosition: 0.5, animated: true });
      expect(bg(r, 'm1')).toBe(voiceShades.leafWash);
    } finally {
      toIndex.mockRestore();
    }
  });

  it('hold: the space sheet\'s rows (Reply, Copy, Report, Block {name}, Cancel), no thread rows, and the row lit; no Block on her coach', async () => {
    const r = await draw({ messages: [msg('m7', '2026-10-22T10:15:00.000Z', PEER), ...PAGE()] });
    await hold(r, 'm7');
    const sheet = r.getByTestId('space-chat-sheet');
    expect(within(sheet).getAllByRole('button').map((b) => b.props.accessibilityLabel))
      .toEqual(['Reply', 'Copy', 'Report this content', 'Block Jo Bell', 'Cancel']);
    expect(r.queryByTestId('space-chat-sheet-mute-thread')).toBeNull();
    expect(r.queryByTestId('space-chat-sheet-leave-thread')).toBeNull();
    expect(bg(r, 'm7')).toBe(voiceShades.leafWash);
    await fireEvent.press(r.getByTestId('space-chat-sheet-cancel'));
    // Her coach: Report, never Block (SafetyMenu's rule; the space sheet's heldCoach).
    await hold(r, 'm3');
    expect(within(r.getByTestId('space-chat-sheet')).getAllByRole('button').map((b) => b.props.accessibilityLabel))
      .toEqual(['Reply', 'Copy', 'Report this content', 'Cancel']);
  });

  it('Copy puts the text on the clipboard with a success tap', async () => {
    const done = jest.spyOn(HapticService, 'success');
    try {
      const r = await draw();
      await hold(r, 'm3');
      await fireEvent.press(r.getByTestId('space-chat-sheet-copy'));
      await waitFor(() => expect(Clipboard.setStringAsync).toHaveBeenCalledWith('body m3'));
      await waitFor(() => expect(done).toHaveBeenCalledTimes(1));
      expect(r.queryByTestId('space-chat-sheet')).toBeNull();
    } finally {
      done.mockRestore();
    }
  });

  it("KT-2: Report and Block from the sheet run the held row's SafetyMenu with the chat's place and transport, and a block goes to the chat (onBlocked)", async () => {
    const onBlocked = jest.fn();
    const r = await draw({ messages: [msg('m7', '2026-10-22T10:15:00.000Z', PEER), ...PAGE()], onBlocked, place: 'coach' });
    await hold(r, 'm7');
    await fireEvent.press(r.getByTestId('space-chat-sheet-report'));
    await waitFor(() => expect(mockDoors).toEqual([{ id: 'm7', to: 'reasons' }]));
    const door = mockMenus.filter((m) => m.trigger === false).pop();
    expect(door).toEqual(expect.objectContaining({ targetId: 'm7', place: 'coach', transport, onBlocked, authorUserId: 'u-2', authorName: 'Jo Bell' }));
    await hold(r, 'm7');
    await fireEvent.press(r.getByTestId('space-chat-sheet-block'));
    await waitFor(() => expect(mockDoors).toEqual([{ id: 'm7', to: 'reasons' }, { id: 'm7', to: 'block' }]));
  });

  it("the ••• on each row is SafetyMenu with the chat's place and transport; Delete only on her own row", async () => {
    const onDelete = jest.fn(async () => undefined);
    const r = await draw({ onDelete });
    expect(r.getByTestId('space-chat-menu-m3')).toBeTruthy();
    const mine = mockMenus.filter((m) => m.testID === 'space-chat-menu-m2').pop()!;
    const theirs = mockMenus.filter((m) => m.testID === 'space-chat-menu-m3').pop()!;
    expect(theirs).toEqual(expect.objectContaining({ place: 'dm', transport, onDelete: undefined, viewerUserId: 'me-1' }));
    expect(mine).toEqual(expect.objectContaining({ place: 'dm', transport }));
    await (mine.onDelete as () => Promise<void>)();
    expect(onDelete).toHaveBeenCalledWith(expect.objectContaining({ id: 'm2' }));
  });

  it('Reply: the text goes to onSend with the message it answers; no mic and no + in reply mode', async () => {
    const onSend = jest.fn();
    const r = await draw({ onSend, leading: <></>, trailing: <>{null}</> });
    expect(r.getByTestId('space-chat-composer')).toBeTruthy();
    await hold(r, 'm3');
    await fireEvent.press(r.getByTestId('space-chat-sheet-reply'));
    expect(r.getByLabelText('Cancel reply')).toBeTruthy();
    await fireEvent.changeText(r.getByTestId('space-chat-composer-field'), 'On it');
    await fireEvent.press(r.getByTestId('space-chat-composer-send'));
    expect(onSend).toHaveBeenCalledWith('On it', expect.objectContaining({ id: 'm3', authorLabel: 'Sam Okafor', body: 'body m3' }));
    expect(r.queryByLabelText('Cancel reply')).toBeNull();
  });

  it('canReply off: no Reply in the sheet or on the row', async () => {
    const r = await draw({ canReply: false });
    await hold(r, 'm3');
    expect(r.queryByTestId('space-chat-sheet-reply')).toBeNull();
    expect(r.getByTestId('space-chat-sheet-copy')).toBeTruthy();
  });
});

describe('her rows on the phone, and a closed chat (the space screen :331-362, :432-436, :570-574)', () => {
  const waiting = { localId: 'l-1', key: 'l-1', cohortId: 'dm:t-1', body: 'Queued words', createdAt: '2026-10-22T10:10:00.000Z', state: 'waiting' as const };
  const failed = { ...waiting, localId: 'l-2', key: 'l-2', body: 'Failed words', createdAt: '2026-10-22T10:11:00.000Z', state: 'failed' as const };
  const photo = { id: 'p-1', userId: 'me-1', cohortId: 'dm:t-1', uri: 'file:///p.jpg', width: 800, height: 600, createdAt: '2026-10-22T10:12:00.000Z', state: 'failed' as const };

  it('her rows on the phone sit in the stream with their state, Try again and Delete', async () => {
    const retry = jest.spyOn(spaceOutbox, 'retry').mockImplementation(() => undefined);
    const discard = jest.spyOn(spaceOutbox, 'discard').mockImplementation(() => undefined);
    try {
      const r = await draw({ pending: { texts: [failed], photos: [photo] } });
      expect(keys(r).slice(0, 3)).toEqual(['p-1', 'l-2', 'm3']);
      expect(r.getByTestId('space-chat-failed-l-2').props.children).toBe('Not sent');
      await fireEvent.press(r.getByTestId('space-chat-retry-l-2'));
      expect(retry).toHaveBeenCalledWith('l-2');
      await fireEvent.press(r.getByTestId('space-chat-discard-l-2'));
      expect(discard).toHaveBeenCalledWith('l-2');
      expect(r.getByTestId('space-chat-photo-p-1', { includeHiddenElements: true })).toBeTruthy();
    } finally {
      retry.mockRestore();
      discard.mockRestore();
    }
  });

  it('KT-2: a closed chat draws no box, the closed bar in its place said once, and keeps her rows on the phone as Not sent', async () => {
    const announce = jest.spyOn(AccessibilityInfo, 'announceForAccessibility').mockImplementation(() => undefined);
    announce.mockClear(); // an earlier case's calls stay on the shared mock
    try {
      const r = await draw({ pending: { texts: [waiting, failed], photos: [photo] } });
      expect(r.getByTestId('space-chat-composer')).toBeTruthy();
      expect(r.getByTestId('space-chat-sending-l-1').props.children).toBe('Sending…');
      await r.redraw({ pending: { texts: [waiting, failed], photos: [photo] }, closed: true });
      expect(r.queryByTestId('space-chat-composer')).toBeNull();
      expect(r.queryByTestId('space-chat-composer-field')).toBeNull();
      expect(r.getByTestId('space-chat-no-access')).toBeTruthy();
      expect(r.getByText('This conversation is closed')).toBeTruthy();
      for (const id of ['l-1', 'l-2', 'p-1']) expect(r.getByTestId(`space-chat-failed-${id}`).props.children).toBe('Not sent');
      expect(r.getByTestId('space-chat-row-m3')).toBeTruthy();
      await r.redraw({ pending: { texts: [waiting, failed], photos: [photo] }, closed: true });
      expect(announce.mock.calls.filter(([w]) => w === 'This conversation is closed')).toHaveLength(1);
      await hold(r, 'm3');
      expect(r.queryByTestId('space-chat-sheet')).toBeNull();
    } finally {
      announce.mockRestore();
    }
  });

  // OPERATOR RULING 7427335938 (the B): closed, a server row gets a menu that draws nothing (never no menu at all, which
  // would bring the space's own SafetyMenu with place 'space'), and no hold.
  it("KT-2: closed, the other person's rows have no ••• and no SafetyMenu at all, and a hold neither buzzes nor opens the sheet", async () => {
    const buzz = jest.spyOn(HapticService, 'mediumImpact');
    try {
      const r = await draw({ closed: true });
      for (const id of ['m3', 'm1']) {
        expect(r.getByTestId(`space-chat-row-${id}`)).toBeTruthy();
        expect(r.queryByTestId(`space-chat-menu-${id}`)).toBeNull();
        expect(mockMenus.filter((m) => m.targetId === id)).toEqual([]);
        await hold(r, id);
      }
      expect(buzz).not.toHaveBeenCalled();
      expect(r.queryByTestId('space-chat-sheet')).toBeNull();
      expect(mockMenus.filter((m) => m.targetId === 'm3' || m.targetId === 'm1')).toEqual([]);
    } finally {
      buzz.mockRestore();
    }
  });

  it('spoken: a photo row says Photo, a voice row its note, a row on its way Sending…, a waiting row offline Waiting to send', async () => {
    mockNet.isOnline = false;
    mockNet.reachable = false;
    const voice = msg('m5', '2026-10-22T10:20:00.000Z', COACH, { kind: 'voice', body: null, voice_note: { id: 'v1', duration_ms: 42000, waveform_peaks: null, heard_at: null } });
    const pic = msg('m6', '2026-10-22T10:21:00.000Z', COACH, { kind: 'image', body: null, image: { url: 'https://x/p.jpg', width: 800, height: 600 } });
    const r = await draw({ messages: [pic, voice, ...PAGE()], pending: { texts: [waiting] } });
    const said = (id: string, label: RegExp | string) => expect(within(r.getByTestId(`space-chat-row-${id}`)).getByLabelText(label)).toBeTruthy();
    said('m6', /^Sam Okafor, Coach, \d{1,2}:\d{2} (am|pm)\. Photo$/);
    said('m5', /^Sam Okafor, Coach, \d{1,2}:\d{2} (am|pm)$/);
    expect(r.getByTestId('space-chat-photo-m6', { includeHiddenElements: true })).toBeTruthy();
    said('l-1', 'Dana Reyes, Waiting to send. Queued words');
    expect(r.getByTestId('space-chat-new-line').props.accessibilityLabel).toBe('New messages');
  });

  it('a send goes to onSend and the box empties; the box keeps the chat\'s own draft key', async () => {
    const onSend = jest.fn();
    const r = await draw({ onSend, draftKey: 'dm:ws:u-2' });
    await fireEvent.changeText(r.getByTestId('space-chat-composer-field'), 'Hello there');
    await fireEvent.press(r.getByTestId('space-chat-composer-send'));
    expect(onSend).toHaveBeenCalledWith('Hello there', undefined);
    expect(r.getByTestId('space-chat-composer-field').props.value).toBe('');
    expect(r.getByTestId('space-chat-composer-field').props.maxLength).toBe(4000);
  });

  it('no box until the server let her in (canPost), and no closed bar either', async () => {
    const r = await draw({ canPost: false });
    expect(r.queryByTestId('space-chat-composer')).toBeNull();
    expect(r.queryByTestId('space-chat-no-access')).toBeNull();
  });
});

describe('no keyboard view of its own (rule 2: each 1:1 screen keeps its KeyboardAvoidingView and offset)', () => {
  const read = (f: string) => fs.readFileSync(path.join(__dirname, '..', f), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:'"`])\/\/.*$/gm, '$1');
  it.each(['OneToOneChat.tsx', 'useOneToOneStream.ts'])('%s draws no KeyboardAvoidingView and listens to no keyboard event', (f) => {
    const text = read(f);
    expect(text).not.toMatch(/KeyboardAvoidingView/);
    expect(text).not.toMatch(/Keyboard\.addListener|keyboardWillShow|keyboardDidShow|useKeyboard/);
  });
});

// LO-1066 B1 (B-TEST, review only; agent 203, LO lens): OPERATOR RULING 7427335938 took a closed chat's hold and ••• off
// its server rows, so nothing dead is offered there. The row's spoken Copy action is the same class: closed, it must copy
// what it says, or not be offered at all.
describe('LO-1066 B1 (B-TEST): a closed chat offers no Copy that does nothing', () => {
  it("closed: a row's Copy action (VoiceOver, TalkBack) copies its text, or the row offers none", async () => {
    const r = await draw({ closed: true });
    const who = within(r.getByTestId('space-chat-row-m3')).getByLabelText(/body m3$/);
    const offered = ((who.props.accessibilityActions ?? []) as Array<{ name: string }>).map((a) => a.name);
    if (!offered.includes('copy')) return;
    await fireEvent(who, 'accessibilityAction', { nativeEvent: { actionName: 'copy' } });
    await waitFor(() => expect(Clipboard.setStringAsync).toHaveBeenCalledWith('body m3'));
  });
});

// LO-1066 B2 (B-TEST, review only; agent 203, LO lens): the space screen mounts its chat once per space
// (CommunitySpaceChatScreen.tsx:111-117 at 2457a096, FIX-945R4 LS-945 B1: "Another space is a new mount of everything
// below, as a fresh open"), and a push tap keeps the chat route already in front (pushTapRouter.ts:438-440). The body
// takes the chat's key, so another chat handed to it is a fresh open: no reply, sheet, place or read mark of the last one.
describe('LO-1066 B2 (B-TEST): another chat handed to the body is a fresh open', () => {
  it("a new chatKey starts over: the last chat's reply mode goes, and the new chat's newest row seen is marked read", async () => {
    const toIndex = jest.spyOn(FlatList.prototype, 'scrollToIndex').mockImplementation(() => undefined);
    try {
      const markRead = jest.fn(async () => true);
      const r = await draw({ markRead });
      await see(r, 'm3', 'new-line', 'm2');
      await waitFor(() => expect(markRead).toHaveBeenCalledWith('m3'));
      await hold(r, 'm3');
      await fireEvent.press(r.getByTestId('space-chat-sheet-reply'));
      expect(r.getByLabelText('Cancel reply')).toBeTruthy();
      // A push for another chat: the screen hands the body that chat (its key, rows and read cursor).
      const other = [msg('n2', '2026-10-22T09:40:00.000Z', PEER), msg('n1', '2026-10-22T08:30:00.000Z', ME)];
      await r.redraw({ chatKey: 'dm:t-2', messages: other, readCursor: { last_read_at: '2026-10-22T09:00:00.000Z' }, markRead });
      expect(r.queryByLabelText('Cancel reply')).toBeNull();
      await see(r, 'n2', 'new-line', 'n1');
      await waitFor(() => expect(markRead).toHaveBeenCalledWith('n2'));
    } finally {
      toIndex.mockRestore();
    }
  });
});

// FIX-KBM-1 (OPERATOR RULING 7441886972, class-first): each class the round-1 B came from, one table each.
describe('FIX-KBM-1 class (a): another chat handed to the body starts every piece of per-chat state over (B1)', () => {
  // The next chat, as a push tap hands it to the open screen (pushTapRouter.ts:438-440 keeps the route, swaps params).
  const NEXT_READ = { last_read_at: '2026-10-22T09:00:00.000Z' };
  const next = (newest = msg('n2', '2026-10-22T09:40:00.000Z', PEER)) => ({
    chatKey: 'dm:t-2', draftKey: 'dm:ws:t-2', messages: [newest, msg('n1', '2026-10-22T08:30:00.000Z', ME)], readCursor: NEXT_READ,
  });
  const rows: Array<[string, (r: R, toIndex: jest.SpyInstance, markRead: jest.Mock) => Promise<void>, (r: R, toIndex: jest.SpyInstance, markRead: jest.Mock) => Promise<void>]> = [
    ['reply mode (the last chat\'s quoted words and parent id)', async (r) => {
      await hold(r, 'm3');
      await fireEvent.press(r.getByTestId('space-chat-sheet-reply'));
      expect(r.getByLabelText('Cancel reply')).toBeTruthy();
    }, async (r) => {
      expect(r.queryByLabelText('Cancel reply')).toBeNull();
      expect(r.queryByText(/body m3/, { includeHiddenElements: true })).toBeNull();
    }],
    ['the read mark (a ref: the newest time marked)', async (r, _t, markRead) => {
      await see(r, 'm3', 'new-line', 'm2');
      await waitFor(() => expect(markRead).toHaveBeenCalledWith('m3'));
    }, async (r, _t, markRead) => {
      await see(r, 'n2', 'new-line', 'n1');
      await waitFor(() => expect(markRead).toHaveBeenCalledWith('n2'));
    }],
    ['the opening place (a ref: this visit), at the new chat\'s New line', async (r, toIndex) => {
      await waitFor(() => expect(toIndex).toHaveBeenCalledWith({ index: keys(r).indexOf('new-line'), viewPosition: 0.5, animated: false }));
      toIndex.mockClear();
    }, async (r, toIndex) => {
      await waitFor(() => expect(toIndex).toHaveBeenCalledWith({ index: keys(r).indexOf('new-line'), viewPosition: 0.5, animated: false }));
      expect(keys(r)).toEqual(['n2', 'new-line', 'n1', 'day-2026-10-22T08:30:00.000Z']);
    }],
    ['the pill (a ref: the newest row before), so a newer chat brings none on its own', async (r) => {
      await see(r, 'm2', 'm1');
    }, async (r) => {
      await act(async () => undefined);
      expect(r.queryByTestId('space-chat-pill')).toBeNull();
    }],
    ['the held sheet', async (r) => {
      await hold(r, 'm3');
      expect(r.getByTestId('space-chat-sheet')).toBeTruthy();
    }, async (r) => {
      expect(r.queryByTestId('space-chat-sheet')).toBeNull();
    }],
    ['the box (its draft and outbox key are the new chat\'s)', async (r) => {
      await fireEvent.changeText(r.getByTestId('space-chat-composer-field'), 'Half a thought');
    }, async (r) => {
      expect(r.getByTestId('space-chat-composer-field').props.value).toBe('');
    }],
  ];
  it.each(rows)('a new chatKey starts over: %s', async (_name, before, after) => {
    const toIndex = jest.spyOn(FlatList.prototype, 'scrollToIndex').mockImplementation(() => undefined);
    try {
      const markRead = jest.fn(async () => true);
      const r = await draw({ markRead, draftKey: 'dm:ws:t-1' });
      await before(r, toIndex, markRead);
      // The pill row: the next chat's newest row is newer than this chat's, by the other person, while m3 was never seen.
      const newest = _name.startsWith('the pill') ? msg('n9', '2026-10-22T11:00:00.000Z', PEER) : undefined;
      await r.redraw({ ...next(newest), markRead });
      await after(r, toIndex, markRead);
    } finally {
      toIndex.mockRestore();
    }
  });
});

describe('FIX-KBM-1 class (b): every way a message leaves the chat takes its words with it, as a space does (useSpaceChat.ts:120-137, B2)', () => {
  const JO = (extra: Record<string, unknown> = {}) => msg('m7', '2026-10-22T10:15:00.000Z', PEER, extra);
  const BEFORE = () => [JO(), ...PAGE()];
  const [m3, m2, m1] = PAGE();
  const targetOf = (id: string) => {
    const m = BEFORE().find((x) => x.id === id)!;
    return { id, authorLabel: m.sender?.name ?? '', body: `body ${id}`, authorId: m.sender_user_id, at: m.created_at };
  };
  // Her reply to that message, still on the phone (Not sent), with the words it was written against.
  const replyOnPhone = (id: string) => ({ localId: 'l-1', key: 'l-1', cohortId: 'dm:t-1', body: 'On it', createdAt: '2026-10-22T10:20:00.000Z', state: 'failed' as const, reply: targetOf(id) });
  const more = list({ hasNextPage: true, pageCount: 1 });
  const LEAVES = 'reply mode on it ends, a reply on the phone keeps none of its words, and its 1:1 outbox row forgets them';
  const ways: Array<{ way: string; id: string; after: Props['messages']; list: Props['list']; herDelete?: boolean; stays?: boolean }> = [
    { way: 'her delete for both (her row leaves; older rows still to load)', id: 'm2', after: [JO(), m3, m1], list: more, herDelete: true },
    { way: "the other person's delete for both (his row comes back deleted)", id: 'm7', after: [JO({ deleted: true, body: null }), ...PAGE()], list: more },
    { way: 'a moderation hide (the coach removes it: it comes back removed)', id: 'm7', after: [JO({ deleted: true, body: null, removed_by: { role: 'coach', user_id: 'coach-1', name: 'Sam Okafor' } }), ...PAGE()], list: more },
    { way: 'a moderation hide (left out, and the server quotes it as gone)', id: 'm1',
      after: [msg('m8', '2026-10-22T10:25:00.000Z', PEER, { parent_message_id: 'm1', parent: { id: 'm1', gone: true } }), JO(), m3, m2], list: more },
    { way: 'a whole re-read without it (the whole chat loaded)', id: 'm1', after: [JO(), m3, m2], list: list() },
    { way: 'control: a message older than the rows loaded, with older rows still to load', id: 'm1', after: [JO(), m3, m2], list: more, stays: true },
  ];
  it.each(ways.map((w) => ({ ...w, then: w.stays ? 'it is not gone for that alone: reply mode, the quote\'s words and the outbox row stay' : LEAVES })))('$way: $then', async (w) => {
    const forget = jest.spyOn(spaceOutbox, 'forget');
    try {
      const onDelete = jest.fn(async () => undefined);
      const pending = { texts: [replyOnPhone(w.id)] };
      const r = await draw({ messages: BEFORE(), pending, onDelete, canPost: true });
      const quoteRow = () => within(r.getByTestId('space-chat-row-l-1'));
      expect(quoteRow().getByText(`body ${w.id}`, { includeHiddenElements: true })).toBeTruthy();
      await hold(r, w.id);
      await fireEvent.press(r.getByTestId('space-chat-sheet-reply'));
      expect(r.getByLabelText('Cancel reply')).toBeTruthy();
      if (w.herDelete) {
        await (mockMenus.filter((m) => m.testID === `space-chat-menu-${w.id}`).pop()!.onDelete as () => Promise<void>)();
        expect(onDelete).toHaveBeenCalledWith(expect.objectContaining({ id: w.id }));
      }
      forget.mockClear();
      await r.redraw({ messages: w.after, list: w.list, pending, onDelete, canPost: true });
      await act(async () => undefined);
      const row = (cohortId: string) => ({ ...replyOnPhone(w.id), cohortId });
      const forgot = (cohortId: string) => forget.mock.calls.some(([f]) => f(row(cohortId)));
      if (w.stays) {
        expect(r.getByLabelText('Cancel reply')).toBeTruthy();
        expect(quoteRow().getByText(`body ${w.id}`, { includeHiddenElements: true })).toBeTruthy();
        expect(forgot('dm:t-1')).toBe(false);
        return;
      }
      await waitFor(() => expect(r.queryByLabelText('Cancel reply')).toBeNull());
      expect(quoteRow().getByText('Message removed', { includeHiddenElements: true })).toBeTruthy();
      expect(quoteRow().queryByText(`body ${w.id}`, { includeHiddenElements: true })).toBeNull();
      expect(forgot('dm:t-1')).toBe(true);
      expect(forgot('dm:t-9')).toBe(false); // another chat's row is not this chat's to forget
    } finally {
      forget.mockRestore();
    }
  });
});

describe('FIX-KBM-1 class (c): closed, no row offers an action the server will refuse or that does nothing (B3, B4)', () => {
  const waiting = { localId: 'l-1', key: 'l-1', cohortId: 'dm:t-1', body: 'Queued words', createdAt: '2026-10-22T10:10:00.000Z', state: 'waiting' as const };
  const refused = { ...waiting, localId: 'l-2', key: 'l-2', body: 'Refused words', createdAt: '2026-10-22T10:11:00.000Z', state: 'failed' as const, reason: 'closed' as const };
  const photo = { id: 'p-1', userId: 'me-1', cohortId: 'dm:t-1', uri: 'file:///p.jpg', width: 800, height: 600, createdAt: '2026-10-22T10:12:00.000Z', state: 'failed' as const };
  // Server rows: the other person's (m3, m1), hers (m2), and hers answering m1 (m4, its quote goes to m1).
  const rows = () => [
    msg('m4', '2026-10-22T10:30:00.000Z', ME, { parent_message_id: 'm1', parent: { id: 'm1', gone: false, kind: 'text', sender_name: 'Sam Okafor', snippet: 'body m1' } }),
    ...PAGE(),
  ];
  const SERVER = ['m4', 'm3', 'm2', 'm1'];
  const ON_PHONE = ['l-1', 'l-2', 'p-1'];
  const spokenActions = (r: R, id: string) => {
    const who = within(r.getByTestId(`space-chat-row-${id}`)).getByLabelText(new RegExp(`body ${id}$`));
    return ((who.props.accessibilityActions ?? []) as Array<{ name: string }>).map((a) => a.name);
  };
  const closedChat = () => draw({ closed: true, messages: rows(), pending: { texts: [waiting, refused], photos: [photo] }, onDelete: jest.fn(async () => undefined) });
  const actions: Array<[string, (r: R) => Promise<void>]> = [
    ['Try again on her text and photo rows (the server refuses it while closed)', async (r) => {
      for (const id of ON_PHONE) expect(r.queryByTestId(`space-chat-retry-${id}`)).toBeNull();
      expect(r.queryByLabelText('Try again')).toBeNull();
    }],
    ['the spoken Copy on any server row (it copies nothing while closed)', async (r) => {
      for (const id of SERVER) expect(spokenActions(r, id)).not.toContain('copy');
    }],
    ['the spoken Reply on any server row (no box to reply in)', async (r) => {
      for (const id of SERVER) expect(spokenActions(r, id)).not.toContain('reply');
    }],
    ['the hold and its sheet on any server row', async (r) => {
      const buzz = jest.spyOn(HapticService, 'mediumImpact');
      try {
        for (const id of SERVER) await hold(r, id);
        expect(buzz).not.toHaveBeenCalled();
        expect(r.queryByTestId('space-chat-sheet')).toBeNull();
      } finally {
        buzz.mockRestore();
      }
    }],
    ['the ••• on any server row (Report, Block, Delete for both)', async (r) => {
      for (const id of SERVER) expect(r.queryByTestId(`space-chat-menu-${id}`)).toBeNull();
    }],
    ['kept: Not sent and Delete on her own rows still on the phone, and Delete works', async (r) => {
      const discard = jest.spyOn(spaceOutbox, 'discard').mockImplementation(() => undefined);
      try {
        for (const id of ON_PHONE) {
          expect(r.getByTestId(`space-chat-failed-${id}`).props.children).toBe('Not sent');
          expect(r.getByTestId(`space-chat-discard-${id}`)).toBeTruthy();
          expect(r.getByTestId(`space-chat-local-menu-${id}`)).toBeTruthy();
        }
        await fireEvent.press(r.getByTestId('space-chat-discard-l-2'));
        expect(discard).toHaveBeenCalledWith('l-2');
      } finally {
        discard.mockRestore();
      }
    }],
    ['kept: Go to message on a quote (it only moves the list, and lights the row)', async (r) => {
      const toIndex = jest.spyOn(FlatList.prototype, 'scrollToIndex').mockImplementation(() => undefined);
      try {
        expect(spokenActions(r, 'm4')).toContain('quote');
        const who = within(r.getByTestId('space-chat-row-m4')).getByLabelText(/body m4$/);
        await fireEvent(who, 'accessibilityAction', { nativeEvent: { actionName: 'quote' } });
        expect(bg(r, 'm1')).toBe(voiceShades.leafWash);
      } finally {
        toIndex.mockRestore();
      }
    }],
  ];
  it.each(actions)('closed: %s', async (_name, check) => {
    const r = await closedChat();
    expect(r.getByTestId('space-chat-no-access')).toBeTruthy();
    await check(r);
  });
});
