/**
 * COACH-MEAL-PHOTO-M (DM-PARITY, owner 203-D67 / 203-D8): the space photo box is shared, not copied. SpaceChatRow's box
 * (LS-938R2 B2) is lifted as is into the exported SpacePhoto, which the coach's food review also draws for a client's
 * meal photo.
 * 1. Space unchanged (DM-PARITY rule 1b): a space text row, photo rows (signed and not), a voice row and pending rows
 *    draw the same trees as on mobile main 990e3cc1 (the snapshot file was written at main, before the lift).
 *    CHAT-LOOK-M: read again after the owner's own change to the space's rows (the goal pictures approved 12-27).
 * 2. SpacePhoto is that box: the picture at its own shape (kept between 1:2 and 2:1), the empty frame for a link the
 *    server could not sign, hidden from screen readers; an onError handler reaches the picture only when one is given.
 */
import React from 'react';
import { StyleSheet } from 'react-native';
import { render } from '@testing-library/react-native';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';

jest.mock('../../../../theme/useTheme', () => {
  const { lightTokens } = jest.requireActual('../../../../theme/tokens');
  return { useTheme: () => ({ colorScheme: 'light', semanticColors: lightTokens }) };
});
jest.mock('../../../HapticPressable', () => {
  const ReactActual = jest.requireActual('react');
  return {
    __esModule: true,
    default: ({ children, ...props }: { children?: unknown }) => ReactActual.createElement('HapticPressableHost', props, children),
  };
});
jest.mock('../../../../api/communityVoiceApi', () => ({ communityVoiceApi: { getOne: jest.fn() } }));
jest.mock('../spaceChatApi', () => ({ spaceChatApi: { markHeard: jest.fn() } }));

import SpaceChatRow, { SpacePhoto } from '../SpaceChatRow';

type Json = { type: string; props: Record<string, unknown>; children: (Json | string)[] | null };
const H = { includeHiddenElements: true } as const;
const BASE = { id: 'm-1', name: 'Ana', isCoach: false, createdAt: '2026-11-05T18:00:00Z', authorId: 'u-ana', offline: false };
const URL = 'https://signed.example/meal.jpg';
const VOICE = { id: 'v-1', duration_ms: 12_000, waveform_peaks: [0.2, 0.5] };
const noop = () => undefined;
const wrap = (el: React.ReactElement) => (
  <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>{el}</QueryClientProvider>
);
const flat = (style: unknown) => (StyleSheet.flatten(style as object) ?? {}) as { aspectRatio?: number };
/** The host node with this testID in a rendered tree. */
function find(node: Json | (Json | string)[] | string | null, testID: string): Json | null {
  if (!node || typeof node === 'string') return null;
  if (Array.isArray(node)) return node.reduce<Json | null>((hit, n) => hit ?? find(n, testID), null);
  if (node.props.testID === testID) return node;
  return find(node.children, testID);
}

// The row's clock reads the device's zone; one fixed time keeps the trees the same on every machine.
beforeEach(() => { jest.spyOn(Date.prototype, 'toLocaleTimeString').mockReturnValue('6:00 PM'); });
afterEach(() => { jest.restoreAllMocks(); });

describe('space unchanged: SpaceChatRow draws as on main 990e3cc1', () => {
  it.each([
    ['a text row', { body: 'Hello' }],
    ['a signed wide photo with a caption', { body: 'Morning walk', image: { url: 'https://signed.example/p.jpg', width: 1600, height: 900 } }],
    ['a signed very tall photo, no caption', { body: null, image: { url: 'https://signed.example/t.jpg', width: 400, height: 2000 } }],
    ['a photo the server could not sign', { body: 'Done', image: null }],
    ['her voice note sending', { body: null, voice: VOICE, localUri: 'file:///v-1.m4a', viewerUserId: 'u-ana', state: 'sending' as const, progress: 0.5 }],
    ['her text not sent', { body: 'Queued', viewerUserId: 'u-ana', state: 'failed' as const, onRetry: noop, onDiscard: noop }],
    ['her text waiting offline', { body: 'Queued', viewerUserId: 'u-ana', state: 'waiting' as const, offline: true }],
  ])('%s', async (_name, props) => {
    const r = await render(wrap(<SpaceChatRow {...BASE} {...props} />));
    expect(r.toJSON()).toMatchSnapshot();
    await r.unmount();
  });
});

describe('SpacePhoto: the space photo box, shared', () => {
  it.each([
    ['a portrait photo (3:4)', 900, 1200, 0.75],
    ['a very wide photo, kept at 2:1', 4000, 1000, 2],
    ['a very tall photo, kept at 1:2', 400, 2000, 0.5],
  ])('%s draws the picture at its shape', async (_name, width, height, shape) => {
    const r = await render(<SpacePhoto image={{ url: URL, width, height }} testID="box" imageTestID="pic" />);
    expect(flat(r.getByTestId('box', H).props.style).aspectRatio).toBeCloseTo(shape);
    expect(r.getByTestId('pic', H).props.source).toEqual({ uri: URL });
  });

  it('a link the server could not sign keeps the empty frame at 4:3, with no picture', async () => {
    const r = await render(<SpacePhoto image={null} testID="box" imageTestID="pic" />);
    expect(flat(r.getByTestId('box', H).props.style).aspectRatio).toBeCloseTo(4 / 3);
    expect(r.queryByTestId('pic', H)).toBeNull();
    const signedButNull = await render(<SpacePhoto image={{ url: null, width: 900, height: 1200 }} testID="box2" imageTestID="pic2" />);
    expect(flat(signedButNull.getByTestId('box2', H).props.style).aspectRatio).toBeCloseTo(0.75);
    expect(signedButNull.queryByTestId('pic2', H)).toBeNull();
  });

  it('the box is hidden from screen readers (its host says what it is)', async () => {
    const r = await render(<SpacePhoto image={{ url: URL, width: 900, height: 1200 }} testID="box" imageTestID="pic" />);
    const box = r.getByTestId('box', H);
    expect(box.props.importantForAccessibility).toBe('no-hide-descendants');
    expect(box.props.accessibilityElementsHidden).toBe(true);
  });

  it('an onError handler reaches the picture only when one is given', async () => {
    const onError = jest.fn();
    const withIt = await render(<SpacePhoto image={{ url: URL, width: 900, height: 1200 }} testID="box" imageTestID="pic" onError={onError} />);
    expect(withIt.getByTestId('pic', H).props.onError).toBe(onError);
    const without = await render(<SpacePhoto image={{ url: URL, width: 900, height: 1200 }} testID="box2" imageTestID="pic2" />);
    expect('onError' in without.getByTestId('pic2', H).props).toBe(false);
  });

  it.each([
    ['signed', { url: 'https://signed.example/p.jpg', width: 1600, height: 900 }],
    ['not signed', null],
  ])('the space row draws exactly SpacePhoto (%s): one part, not a copy', async (_name, image) => {
    const row = await render(wrap(<SpaceChatRow {...BASE} body="Morning walk" image={image} />));
    const fromRow = find(row.toJSON() as Json, 'space-chat-photo-m-1');
    const alone = await render(<SpacePhoto image={image} testID="space-chat-photo-m-1" imageTestID="space-chat-photo-image-m-1" />);
    expect(fromRow).not.toBeNull();
    expect(fromRow).toEqual(alone.toJSON());
    await row.unmount();
  });
});
