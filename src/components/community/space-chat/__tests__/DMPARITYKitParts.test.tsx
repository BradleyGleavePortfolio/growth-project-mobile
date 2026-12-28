/**
 * DM-PARITY-KIT-PROPS-M (owner 203-D67, #ALM-E56): the kit's parts take optional props so the four 1:1 chats can share
 * them; unset, each is the space's part as it is (DMPARITYSpaceUnchanged and every space test hold that side).
 * - Composer: `draftKey` keeps a 1:1 draft apart from a space's of the same id; `maxLength` reaches the field.
 * - Mic: `target` reaches the record sheet ("Only {name} can hear this voice note.", VoicePrivacyCopy.tsx:46).
 * - SpaceVoiceNote: `source` loads the note and tells it heard, in place of the community routes.
 * - SafetyMenu: `place` picks the app's existing 1:1 words (owner item 7 interim: useThreadV2.ts:101, ContactView.tsx:78-80,
 *   ReportMessageSheet.tsx:159-161); `transport` reports and blocks; `refreshAfterBlock` replaces the community refresh.
 * - SpaceChatRow: `menu` draws a 1:1 chat's own ••• (a space's row has none, CHAT-LOOK-M); `edited` / `pinned` ("Edited", "Pinned", StyleBThread.tsx:131,
 *   :141-144) are drawn and spoken; `card` / `drafted` slots are drawn under the message and spoken; `voiceKey` keys the
 *   reported-voice fold. Made-up ids and links; the slot fixtures' words are test fixtures, not app words.
 */
import React from 'react';
import { Alert, Platform, Text, type AlertButton } from 'react-native';
import { act, fireEvent, render, waitFor, within } from '@testing-library/react-native';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';

jest.mock('../../../../theme/useTheme', () => {
  const { lightTokens } = jest.requireActual('../../../../theme/tokens');
  return { useTheme: () => ({ colorScheme: 'light', semanticColors: lightTokens }) };
});
jest.mock('../../../HapticPressable', () => {
  const ReactActual = jest.requireActual('react');
  const { Pressable } = jest.requireActual('react-native');
  return {
    __esModule: true,
    default: ({ children, onPress, testID, accessibilityLabel, accessibilityState, disabled }: {
      children?: React.ReactNode; onPress?: () => void; testID?: string; accessibilityLabel?: string;
      accessibilityState?: { disabled?: boolean }; disabled?: boolean;
    }) => ReactActual.createElement(Pressable, { onPress, testID, accessibilityLabel, accessibilityState, disabled }, children),
  };
});
const mockDrafts: Record<string, string> = {};
jest.mock('../../../../lib/chatDrafts', () => {
  const ReactActual = jest.requireActual('react');
  return {
    useChatDraft: (key: string) => {
      const [, bump] = ReactActual.useState(0);
      return [mockDrafts[key] ?? '', (v: string) => { mockDrafts[key] = v; bump((n: number) => n + 1); }];
    },
  };
});
jest.mock('../spaceChatOutbox', () => ({
  REJECTED_WORDS: { title: 'Not sent', message: 'Change it and send again.' },
  spaceOutbox: { discard: jest.fn() },
  useSpaceOutbox: () => [],
}));
jest.mock('../../../messaging/ReplyComposer', () => ({ ReplyComposer: () => null }));
jest.mock('../../VoiceRecordSheet', () => {
  const ReactActual = jest.requireActual('react');
  return { __esModule: true, default: (props: Record<string, unknown>) => ReactActual.createElement('VoiceRecordSheetHost', { ...props, testID: 'record-sheet' }) };
});
jest.mock('../../../../api/communityVoiceApi', () => ({ communityVoiceApi: { getOne: jest.fn(() => new Promise(() => undefined)) } }));
jest.mock('../spaceChatApi', () => ({ ...jest.requireActual('../spaceChatApi'), spaceChatApi: { markHeard: jest.fn() } }));
const mockReport = jest.fn();
const mockBlock = jest.fn();
jest.mock('../../../../api/communitySafetyApi', () => ({
  ...jest.requireActual('../../../../api/communitySafetyApi'),
  communitySafetyApi: { report: (...a: unknown[]) => mockReport(...a), block: (...a: unknown[]) => mockBlock(...a) },
}));
const mockDrop = jest.fn();
jest.mock('../../../../hooks/useCoachCommunity', () => ({
  ...jest.requireActual('../../../../hooks/useCoachCommunity'),
  dropAuthorFromCoachInbox: (...a: unknown[]) => mockDrop(...a),
}));

import { communityVoiceApi } from '../../../../api/communityVoiceApi';
import { COMMUNITY_REPORT_CRISIS_LINE, COMMUNITY_REPORT_SENT_TITLE, communityReportSentMessage } from '../../../../api/communitySafetyApi';
import { describeVoiceAudience, type VoiceAudienceTarget } from '../../VoicePrivacyCopy';
import { markVoiceNoteReported, resetReportedVoiceNotes } from '../../VoiceReportedFold';
import type { VoicePlaybackEvents, VoicePlaybackPort } from '../../voicePlaybackPort';
import SafetyMenu from '../../SafetyMenu';
import { SPACE_MESSAGE_MAX, spaceChatApi } from '../spaceChatApi';
import SpaceChatComposer from '../SpaceChatComposer';
import SpaceChatMic from '../SpaceChatMic';
import SpaceChatRow, { spaceTime } from '../SpaceChatRow';
import SpaceVoiceNote from '../SpaceVoiceNote';

const wrap = (el: React.ReactElement, qc = new QueryClient({ defaultOptions: { queries: { retry: false } } })) => (
  <QueryClientProvider client={qc}>{el}</QueryClientProvider>
);

beforeEach(() => {
  for (const k of Object.keys(mockDrafts)) delete mockDrafts[k];
  resetReportedVoiceNotes();
});

describe('DM-PARITY KIT-PROPS: the composer', () => {
  it('draftKey keeps a 1:1 draft apart from the space draft of the same id; unset, the draft is space:<id>', async () => {
    const r = await render(<SpaceChatComposer cohortId="t-1" onSend={jest.fn()} />);
    await act(async () => fireEvent.changeText(r.getByTestId('space-chat-composer-field'), 'space words'));
    expect(mockDrafts['space:t-1']).toBe('space words');
    await r.rerender(<SpaceChatComposer cohortId="t-1" draftKey="dm:t-1" onSend={jest.fn()} />);
    expect(r.getByTestId('space-chat-composer-field').props.value).toBe('');
    await act(async () => fireEvent.changeText(r.getByTestId('space-chat-composer-field'), 'dm words'));
    expect(mockDrafts['dm:t-1']).toBe('dm words');
    expect(mockDrafts['space:t-1']).toBe('space words');
    await r.rerender(<SpaceChatComposer cohortId="t-1" onSend={jest.fn()} />);
    expect(r.getByTestId('space-chat-composer-field').props.value).toBe('space words');
    await r.unmount();
  });

  it('maxLength reaches the field; unset, the field takes the space max', async () => {
    const r = await render(<SpaceChatComposer cohortId="t-1" draftKey="cc:t-1" maxLength={2000} onSend={jest.fn()} />);
    expect(r.getByTestId('space-chat-composer-field').props.maxLength).toBe(2000);
    await r.rerender(<SpaceChatComposer cohortId="t-1" onSend={jest.fn()} />);
    expect(r.getByTestId('space-chat-composer-field').props.maxLength).toBe(SPACE_MESSAGE_MAX);
    await r.unmount();
  });
});

describe('DM-PARITY KIT-PROPS: the mic', () => {
  it('target reaches the record sheet, which then names the one person who can hear it', async () => {
    const dm: VoiceAudienceTarget = { kind: 'dm', recipientName: 'Sam' };
    const r = await render(<SpaceChatMic cohortName="Morning crew" userId="me-1" coach={false} onSend={jest.fn()} target={dm} />);
    await act(async () => fireEvent.press(r.getByTestId('space-chat-mic')));
    const sheet = r.getByTestId('record-sheet', { includeHiddenElements: true });
    expect(sheet.props.target).toEqual(dm);
    expect(describeVoiceAudience(sheet.props.target)).toBe('Only Sam can hear this voice note.');
    await r.unmount();
  });
});

describe('DM-PARITY KIT-PROPS: the voice note', () => {
  it('source loads the note and is told it was heard, in place of the community routes', async () => {
    const VOICE = { id: 'v-dm', duration_ms: 9_000, waveform_peaks: null };
    const source = {
      load: jest.fn(async (id: string) => ({ id, url: 'https://signed.example/v-dm.m4a', heard_at: null, duration_ms: 9_000 })),
      markHeard: jest.fn(async () => '2026-12-03T03:00:00.000Z'),
    };
    const handle = {
      play: jest.fn().mockResolvedValue(undefined),
      pause: jest.fn().mockResolvedValue(undefined),
      seek: jest.fn().mockResolvedValue(undefined),
      unload: jest.fn().mockResolvedValue(undefined),
    };
    let events: VoicePlaybackEvents | undefined;
    const port: VoicePlaybackPort = { isAvailable: true, load: jest.fn(async (_url: string, e: VoicePlaybackEvents) => { events = e; return handle; }) };
    const r = await render(wrap(
      <SpaceVoiceNote voice={VOICE} coach={false} mine={false} offline={false} playback={port}
        source={source as unknown as React.ComponentProps<typeof SpaceVoiceNote>['source']} />,
    ));
    await waitFor(() => expect(r.getByTestId('voice-player-toggle').props.accessibilityState.disabled).toBe(false));
    expect(source.load).toHaveBeenCalledWith('v-dm');
    await fireEvent.press(r.getByTestId('voice-player-toggle'));
    await waitFor(() => expect(port.load).toHaveBeenCalledWith('https://signed.example/v-dm.m4a', expect.anything()));
    await act(async () => { events?.onEnd?.(); });
    expect(source.markHeard).toHaveBeenCalledWith('v-dm');
    await waitFor(() => expect(r.getByTestId('space-chat-voice-played-v-dm')).toBeTruthy());
    expect(communityVoiceApi.getOne).not.toHaveBeenCalled();
    expect(spaceChatApi.markHeard).not.toHaveBeenCalled();
    await r.unmount();
  });
});

describe('DM-PARITY KIT-PROPS: the SafetyMenu places', () => {
  let alert: jest.SpyInstance;
  const realOS = Platform.OS;
  beforeEach(() => {
    mockReport.mockReset().mockResolvedValue(undefined);
    mockBlock.mockReset().mockResolvedValue(undefined);
    mockDrop.mockReset();
    alert = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
    Object.defineProperty(Platform, 'OS', { configurable: true, get: () => 'android' });
  });
  afterEach(() => {
    alert.mockRestore();
    Object.defineProperty(Platform, 'OS', { configurable: true, get: () => realOS });
  });
  const said = () => alert.mock.calls.map(([title, body]) => [title, body]);
  const menu = async (props: Partial<React.ComponentProps<typeof SafetyMenu>> = {}) => {
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const invalidate = jest.spyOn(qc, 'invalidateQueries');
    const r = await render(wrap(
      <SafetyMenu targetType="message" targetId="m-1" authorUserId="u-sam" authorName="Sam" viewerUserId="u-me" testID="sm" {...props} />, qc,
    ));
    await fireEvent.press(r.getByTestId('sm'));
    return { r, invalidate };
  };
  const pressConfirm = async (text: string) => {
    const button = (alert.mock.calls[0][2] as AlertButton[]).find((b) => b.text === text);
    await act(async () => { await button?.onPress?.(); });
  };
  const deleteWords = async (place?: 'space' | 'dm' | 'coach') => {
    alert.mockClear();
    const { r } = await menu({ authorUserId: 'u-me', onDelete: async () => undefined, place });
    await fireEvent.press(r.getByTestId('sm-delete'));
    await r.unmount();
    return said();
  };
  const blockWords = async (place?: 'space' | 'dm' | 'coach') => {
    alert.mockClear();
    const { r } = await menu({ place });
    await fireEvent.press(r.getByTestId('sm-block'));
    await r.unmount();
    return said();
  };
  const reportWords = async (reason: string, place?: 'space' | 'dm' | 'coach') => {
    alert.mockClear();
    const { r } = await menu({ place });
    await fireEvent.press(r.getByTestId('sm-report'));
    await act(async () => { await fireEvent.press(r.getByTestId(`sm-reason-${reason}`)); });
    await r.unmount();
    return said();
  };
  const ONE_TO_ONE_DELETE = ['Delete for everyone?', 'The message is removed for both people in this conversation. This cannot be undone.'];
  const COACHING_REPORT_SENT = 'Reports are reviewed by the safety team within 24 hours. The user will not be told who reported them.';

  it.each(['dm', 'coach'] as const)('Delete in a %s place asks with the app\'s 1:1 delete words', async (place) => {
    expect(await deleteWords(place)).toEqual([ONE_TO_ONE_DELETE]);
  });

  it('Block in a coach place asks with the coaching chat\'s block words; in a dm place, with the community words', async () => {
    expect(await blockWords('coach')).toEqual([['Block Sam?', "They won't be able to message you, and you won't see their messages."]]);
    const space = await blockWords();
    expect(space[0][0]).toBe('Block Sam?');
    expect(await blockWords('dm')).toEqual(space);
  });

  it.each(['harassment', 'self_harm'])('Report sent after %s: the coaching sheet\'s sentence in a coach place, the community words in a dm place', async (reason) => {
    const lead = reason === 'self_harm' ? `${COMMUNITY_REPORT_CRISIS_LINE}\n\n` : '';
    expect(await reportWords(reason, 'coach')).toEqual([[COMMUNITY_REPORT_SENT_TITLE, `${lead}${COACHING_REPORT_SENT}`]]);
    expect(await reportWords(reason, 'dm')).toEqual([[COMMUNITY_REPORT_SENT_TITLE, communityReportSentMessage(reason)]]);
  });

  it('transport reports and blocks in place of the community routes', async () => {
    const transport = { report: jest.fn(async () => undefined), block: jest.fn(async () => undefined) };
    let { r } = await menu({ transport, place: 'coach' });
    await fireEvent.press(r.getByTestId('sm-report'));
    await act(async () => { await fireEvent.press(r.getByTestId('sm-reason-spam')); });
    expect(transport.report).toHaveBeenCalledWith({ target_type: 'message', target_id: 'm-1', reason: 'spam' });
    await r.unmount();
    alert.mockClear();
    ({ r } = await menu({ transport, place: 'coach' }));
    await fireEvent.press(r.getByTestId('sm-block'));
    await pressConfirm('Block');
    expect(transport.block).toHaveBeenCalledWith('u-sam');
    expect(mockReport).not.toHaveBeenCalled();
    expect(mockBlock).not.toHaveBeenCalled();
    await r.unmount();
  });

  it('refreshAfterBlock replaces the community refresh; onBlocked still follows it', async () => {
    const order: string[] = [];
    const refreshAfterBlock = jest.fn(async (id: string) => { order.push(`refresh ${id}`); });
    const onBlocked = jest.fn((id: string) => { order.push(`blocked ${id}`); });
    const { r, invalidate } = await menu({ refreshAfterBlock, onBlocked, place: 'dm' });
    await fireEvent.press(r.getByTestId('sm-block'));
    await pressConfirm('Block');
    expect(mockBlock).toHaveBeenCalledWith('u-sam');
    expect(order).toEqual(['refresh u-sam', 'blocked u-sam']);
    expect(invalidate).not.toHaveBeenCalledWith({ queryKey: ['community'] });
    expect(mockDrop).not.toHaveBeenCalled();
    await r.unmount();
  });
});

describe('DM-PARITY KIT-PROPS: the row', () => {
  const AT = '2026-12-02T18:03:00.000Z';
  const BASE = { id: 'm-1', name: 'Ana', isCoach: false, createdAt: AT, authorId: 'u-ana', viewerUserId: 'u-me', viewerCoachId: 'u-coach', offline: false, body: 'Morning all' };

  it('menu draws at the row\'s right and hears whose row it is, what to show, and how to mark it reported', async () => {
    const menu = jest.fn(({ testID }: { testID: string }) => <Text testID={testID}>fixture menu</Text>);
    const r = await render(wrap(<SpaceChatRow {...BASE} menu={menu} />));
    expect(r.getByTestId('space-chat-menu-m-1').props.children).toBe('fixture menu');
    expect(r.queryByLabelText('Report or block Ana')).toBeNull();
    expect(menu).toHaveBeenLastCalledWith(expect.objectContaining({
      isOwn: false, reported: false, onReported: expect.any(Function), context: { name: 'Ana', detail: 'Morning all' }, testID: 'space-chat-menu-m-1',
    }));
    await r.rerender(wrap(<SpaceChatRow {...BASE} authorId="u-me" menu={menu} />));
    expect(menu).toHaveBeenLastCalledWith(expect.objectContaining({ isOwn: true }));
    await r.unmount();
  });

  it('CHAT-LOOK-M (the owner, 12-27: no dots on a message): with no menu the row draws none; what it is handed is its screen reader actions', async () => {
    const r = await render(wrap(<SpaceChatRow {...BASE} onReport={jest.fn()} onBlock={jest.fn()} />));
    expect(r.queryByLabelText('Report or block Ana')).toBeNull();
    expect(r.queryByTestId('space-chat-menu-m-1')).toBeNull();
    expect(r.getByLabelText(/^Ana, /).props.accessibilityActions.map((a: { label: string }) => a.label)).toEqual(['Report this content', 'Block Ana']);
    await r.unmount();
  });

  it('edited and pinned draw "Pinned" and "Edited" by the time, and the row says them', async () => {
    const r = await render(wrap(<SpaceChatRow {...BASE} edited pinned />));
    expect(r.getByText('Pinned')).toBeTruthy();
    expect(r.getByText('Edited')).toBeTruthy();
    expect(r.getByLabelText(`Ana, ${spaceTime(AT)}. Morning all. Edited. Pinned.`)).toBeTruthy();
    await r.unmount();
  });

  it('card and drafted slots draw under the message and are said after it', async () => {
    const r = await render(wrap(
      <SpaceChatRow {...BASE}
        card={{ node: <Text testID="fixture-card">fixture card</Text>, spoken: 'fixture card' }}
        drafted={{ node: <Text testID="fixture-drafted">fixture drafted</Text>, spoken: 'fixture drafted' }} />,
    ));
    const content = within(r.getByTestId('space-chat-content-m-1'));
    expect(content.getByTestId('fixture-card')).toBeTruthy();
    expect(content.getByTestId('fixture-drafted')).toBeTruthy();
    expect(r.getByLabelText(`Ana, ${spaceTime(AT)}. Morning all. fixture card. fixture drafted`)).toBeTruthy();
    await r.unmount();
  });

  it('voiceKey keys the reported-voice fold, so a coaching row folds by its message id', async () => {
    const voice = { id: 'v-1', duration_ms: 12_000, waveform_peaks: [0.2, 0.5] };
    await act(async () => { markVoiceNoteReported('msg-9'); });
    const r = await render(wrap(<SpaceChatRow {...BASE} id="msg-9" body={null} voice={voice} voiceKey="msg-9" />));
    expect(r.getByTestId('space-chat-reported-msg-9')).toBeTruthy();
    await r.rerender(wrap(<SpaceChatRow {...BASE} id="msg-9" body={null} voice={voice} />));
    expect(r.queryByTestId('space-chat-reported-msg-9')).toBeNull();
    await r.unmount();
  });
});
