/**
 * DM-PARITY-KIT-PROPS-M (owner 203-D67, #ALM-E56; DM-PARITY rule 1): space chat does not change. Written at main
 * a69f83f5 and snapshotted there, before the kit took its optional props: the space rows (text, coach text, photo,
 * voice, and the pending rows: waiting offline and Not sent) and the SafetyMenu's space alerts (Delete, Block, Report
 * sent, the self-harm Report sent) exactly as main draws and says them. Space passes none of the new props, so every
 * tree and every word here must stay as it is: this file and its snapshot are never edited by the row.
 * CHAT-LOOK-M: the owner's own change to the space (the goal pictures approved 12-27), so the row trees were read again
 * after it; the SafetyMenu's words below did not change.
 * The rows carry an unreadable date (main draws no time for one), so the trees do not depend on the clock's zone.
 */
import React from 'react';
import { Alert, Platform, type AlertButton } from 'react-native';
import { act, fireEvent, render } from '@testing-library/react-native';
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
    default: ({ children, onPress, testID }: { children?: React.ReactNode; onPress?: () => void; testID?: string }) =>
      ReactActual.createElement(Pressable, { onPress, testID }, children),
  };
});
jest.mock('../../../../api/communityVoiceApi', () => ({ communityVoiceApi: { getOne: jest.fn(() => new Promise(() => undefined)) } }));
jest.mock('../spaceChatApi', () => ({ ...jest.requireActual('../spaceChatApi'), spaceChatApi: { markHeard: jest.fn() } }));
const mockReport = jest.fn();
const mockBlock = jest.fn();
jest.mock('../../../../api/communitySafetyApi', () => ({
  ...jest.requireActual('../../../../api/communitySafetyApi'),
  communitySafetyApi: { report: (...a: unknown[]) => mockReport(...a), block: (...a: unknown[]) => mockBlock(...a) },
}));

import SpaceChatRow from '../SpaceChatRow';
import SafetyMenu from '../../SafetyMenu';

const NO_TIME = 'not-a-time';
const BASE = { name: 'Ana', isCoach: false, createdAt: NO_TIME, authorId: 'u-ana', viewerUserId: 'u-me', viewerCoachId: 'u-coach', offline: false };
const MINE = { ...BASE, name: 'Me', authorId: 'u-me' };
const noop = () => undefined;
const ROWS: [string, React.ComponentProps<typeof SpaceChatRow>][] = [
  ['text', { ...BASE, id: 'm-text', body: 'Morning all' }],
  ['coach text', { ...BASE, id: 'm-coach', name: 'Coach Lee', isCoach: true, authorId: 'u-coach', body: 'Nice work' }],
  ['my own text', { ...MINE, id: 'm-own', body: 'Thanks', onDelete: async () => undefined }],
  ['photo', { ...BASE, id: 'm-photo', body: 'Lunch', image: { url: 'https://signed.example/p.jpg', width: 1600, height: 900 } }],
  ['voice', { ...BASE, id: 'm-voice', body: null, voice: { id: 'v-1', duration_ms: 12_000, waveform_peaks: [0.2, 0.5] } }],
  ['pending, waiting offline', { ...MINE, id: 'l-wait', body: 'On my way', state: 'waiting', offline: true }],
  ['pending, Not sent', { ...MINE, id: 'l-fail', body: 'Try me', state: 'failed', onRetry: noop, onDiscard: noop }],
];
const wrap = (el: React.ReactElement, qc = new QueryClient({ defaultOptions: { queries: { retry: false } } })) => (
  <QueryClientProvider client={qc}>{el}</QueryClientProvider>
);

describe('DM-PARITY space unchanged: the rows as main draws them', () => {
  it.each(ROWS)('the %s row', async (_name, props) => {
    const r = await render(wrap(<SpaceChatRow {...props} />));
    expect(r.toJSON()).toMatchSnapshot();
    await r.unmount();
  });
});

describe('DM-PARITY space unchanged: the SafetyMenu space words', () => {
  let alert: jest.SpyInstance;
  const realOS = Platform.OS;
  beforeEach(() => {
    mockReport.mockReset().mockResolvedValue(undefined);
    mockBlock.mockReset().mockResolvedValue(undefined);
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

  it('Delete asks with the community words', async () => {
    const { r } = await menu({ authorUserId: 'u-me', onDelete: async () => undefined });
    await fireEvent.press(r.getByTestId('sm-delete'));
    expect(said()).toMatchSnapshot();
    await r.unmount();
  });

  it('Block asks with the community words, blocks, then refreshes every community list before onBlocked', async () => {
    const onBlocked = jest.fn();
    const { r, invalidate } = await menu({ onBlocked });
    await fireEvent.press(r.getByTestId('sm-block'));
    expect(said()).toMatchSnapshot();
    const button = (alert.mock.calls[0][2] as AlertButton[]).find((b) => b.text === 'Block');
    await act(async () => { await button?.onPress?.(); });
    expect(mockBlock).toHaveBeenCalledWith('u-sam');
    expect(invalidate).toHaveBeenCalledWith({ queryKey: ['community'] });
    expect(onBlocked).toHaveBeenCalledWith('u-sam');
    expect(invalidate.mock.invocationCallOrder[0]).toBeLessThan(onBlocked.mock.invocationCallOrder[0]);
    await r.unmount();
  });

  it.each(['harassment', 'self_harm'])('Report sent after %s says the community words', async (reason) => {
    const { r } = await menu();
    await fireEvent.press(r.getByTestId('sm-report'));
    await act(async () => { await fireEvent.press(r.getByTestId(`sm-reason-${reason}`)); });
    expect(mockReport).toHaveBeenCalledWith({ target_type: 'message', target_id: 'm-1', reason });
    expect(said()).toMatchSnapshot();
    await r.unmount();
  });
});
