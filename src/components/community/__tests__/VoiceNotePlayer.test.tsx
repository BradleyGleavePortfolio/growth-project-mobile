/**
 * VoiceNotePlayer — render + degradation tests. Pins:
 *   • a null url → disabled control labelled "Audio unavailable" (no broken
 *     play button);
 *   • no playback adapter bundled → disabled with the honest "not available on
 *     this build" label;
 *   • with an available port + url → play loads + plays via the injected port,
 *     and a second press pauses.
 */
import React from 'react';
import { act, render, fireEvent, waitFor } from '@testing-library/react-native';

jest.mock('../../../theme/useTheme', () => {
  const { lightTokens } = jest.requireActual('../../../theme/tokens');
  return {
    useTheme: () => ({ colorScheme: 'light', semanticColors: lightTokens }),
  };
});

// HapticPressable is replaced by a plain host element that keeps every prop
// (onPress included), so a test can deliver two taps inside one frame.
jest.mock('../../HapticPressable', () => {
  const ReactActual = jest.requireActual('react');
  return {
    __esModule: true,
    default: ({ children, ...props }: { children?: unknown }) =>
      ReactActual.createElement('HapticPressableHost', props, children),
  };
});

import VoiceNotePlayer from '../VoiceNotePlayer';
import type {
  VoicePlaybackPort,
  VoicePlaybackHandle,
} from '../voicePlaybackPort';

const URL = 'https://signed.example/audio.m4a';

function makePlayback(
  isAvailable = true,
): VoicePlaybackPort & { handle: jest.Mocked<VoicePlaybackHandle> } {
  const handle = {
    play: jest.fn().mockResolvedValue(undefined),
    pause: jest.fn().mockResolvedValue(undefined),
    seek: jest.fn().mockResolvedValue(undefined),
    unload: jest.fn().mockResolvedValue(undefined),
  } as jest.Mocked<VoicePlaybackHandle>;
  return {
    handle,
    isAvailable,
    load: jest.fn().mockResolvedValue(handle),
  };
}

describe('VoiceNotePlayer — degradation', () => {
  it('disables the control with "Audio unavailable" when url is null', async () => {
    const playback = makePlayback(true);
    const { getByTestId } = await render(
      <VoiceNotePlayer url={null} durationMs={4000} playback={playback} />,
    );
    const toggle = getByTestId('voice-player-toggle');
    expect(toggle.props.accessibilityState).toMatchObject({ disabled: true });
    expect(toggle.props.accessibilityLabel).toBe('Audio unavailable');
    expect(
      getByTestId('voice-player-duration', { includeHiddenElements: true }).props
        .children,
    ).toBe('—:—');
  });

  it('disables honestly when no playback adapter is bundled', async () => {
    const playback = makePlayback(false);
    const { getByTestId } = await render(
      <VoiceNotePlayer url={URL} durationMs={4000} playback={playback} />,
    );
    const toggle = getByTestId('voice-player-toggle');
    expect(toggle.props.accessibilityState).toMatchObject({ disabled: true });
    expect(toggle.props.accessibilityLabel).toBe(
      'Audio playback is not available on this build',
    );
  });
});

describe('VoiceNotePlayer — playback', () => {
  it('loads + plays on first press, pauses on the second', async () => {
    const playback = makePlayback(true);
    const { getByTestId } = await render(
      <VoiceNotePlayer url={URL} durationMs={4000} playback={playback} />,
    );
    const toggle = getByTestId('voice-player-toggle');
    expect(toggle.props.accessibilityLabel).toBe('Play voice note, 0:04');

    await fireEvent.press(toggle);
    await waitFor(() => expect(playback.load).toHaveBeenCalledWith(URL, expect.any(Object)));
    await waitFor(() => expect(playback.handle.play).toHaveBeenCalledTimes(1));
    await waitFor(() =>
      expect(getByTestId('voice-player-toggle').props.accessibilityLabel).toBe(
        'Pause voice note',
      ),
    );

    await fireEvent.press(getByTestId('voice-player-toggle'));
    await waitFor(() => expect(playback.handle.pause).toHaveBeenCalledTimes(1));
  });
});

/**
 * B-314-5: the loaded clip is keyed to its URL. A refreshed signed URL (queue
 * refetch after an expired link) must be the one that plays; the old clip is
 * released; a failed clip is dropped so Retry reloads; a load that resolves
 * after the URL changed is released, never adopted.
 */
describe('VoiceNotePlayer — signed URL lifecycle (B-314-5)', () => {
  function makeSequencedPlayback() {
    const handles: Array<jest.Mocked<VoicePlaybackHandle>> = [];
    const events: Array<{ onError?: (e: unknown) => void; onEnd?: () => void }> = [];
    const port: VoicePlaybackPort & { load: jest.Mock } = {
      isAvailable: true,
      load: jest.fn(async (_url: string, ev: { onError?: (e: unknown) => void }) => {
        const handle = {
          play: jest.fn().mockResolvedValue(undefined),
          pause: jest.fn().mockResolvedValue(undefined),
          seek: jest.fn().mockResolvedValue(undefined),
          unload: jest.fn().mockResolvedValue(undefined),
        } as jest.Mocked<VoicePlaybackHandle>;
        handles.push(handle);
        events.push(ev);
        return handle;
      }),
    };
    return { port, handles, events };
  }

  it('releases the old clip on a new URL and plays the new URL on the next press', async () => {
    const { port, handles } = makeSequencedPlayback();
    const { getByTestId, rerender } = await render(
      <VoiceNotePlayer url={URL} durationMs={5000} playback={port} />,
    );
    await fireEvent.press(getByTestId('voice-player-toggle'));
    await waitFor(() => expect(handles[0]?.play).toHaveBeenCalledTimes(1));
    expect(port.load).toHaveBeenLastCalledWith(URL, expect.any(Object));

    const FRESH = 'https://signed.example/audio.m4a?token=fresh';
    await rerender(<VoiceNotePlayer url={FRESH} durationMs={5000} playback={port} />);
    await waitFor(() => expect(handles[0].unload).toHaveBeenCalledTimes(1));
    // The control is reset, not stuck on "playing" the released clip.
    expect(getByTestId('voice-player-toggle').props.accessibilityLabel).toBe(
      'Play voice note, 0:05',
    );

    await fireEvent.press(getByTestId('voice-player-toggle'));
    await waitFor(() => expect(port.load).toHaveBeenCalledTimes(2));
    expect(port.load).toHaveBeenLastCalledWith(FRESH, expect.any(Object));
    await waitFor(() => expect(handles[1].play).toHaveBeenCalledTimes(1));
  });

  it('drops a failed clip so Retry reloads, and asks the parent for a fresh URL', async () => {
    const { port, handles, events } = makeSequencedPlayback();
    const onPlaybackError = jest.fn();
    const { getByTestId, findByTestId } = await render(
      <VoiceNotePlayer
        url={URL}
        durationMs={5000}
        playback={port}
        onPlaybackError={onPlaybackError}
      />,
    );
    await fireEvent.press(getByTestId('voice-player-toggle'));
    await waitFor(() => expect(handles[0]?.play).toHaveBeenCalled());
    // The native player reports the expired link.
    events[0].onError?.(new Error('403'));
    const error = await findByTestId('voice-player-error');
    expect(error.props.children).toBe('Could not play this voice note. Tap play to try again.');
    expect(handles[0].unload).toHaveBeenCalledTimes(1);
    expect(onPlaybackError).toHaveBeenCalledTimes(1);

    await fireEvent.press(getByTestId('voice-player-toggle'));
    await waitFor(() => expect(port.load).toHaveBeenCalledTimes(2));
    await waitFor(() => expect(handles[1].play).toHaveBeenCalledTimes(1));
  });

  it('releases a load that resolves after the URL changed', async () => {
    let resolveLoad: (h: VoicePlaybackHandle) => void = () => undefined;
    const late = {
      play: jest.fn().mockResolvedValue(undefined),
      pause: jest.fn().mockResolvedValue(undefined),
      seek: jest.fn().mockResolvedValue(undefined),
      unload: jest.fn().mockResolvedValue(undefined),
    } as jest.Mocked<VoicePlaybackHandle>;
    const port: VoicePlaybackPort = {
      isAvailable: true,
      load: jest.fn(() => new Promise<VoicePlaybackHandle>((r) => (resolveLoad = r))),
    };
    const { getByTestId, rerender } = await render(
      <VoiceNotePlayer url={URL} durationMs={5000} playback={port} />,
    );
    await fireEvent.press(getByTestId('voice-player-toggle'));
    await waitFor(() => expect(port.load).toHaveBeenCalledTimes(1));
    await rerender(<VoiceNotePlayer url={`${URL}?v=2`} durationMs={5000} playback={port} />);
    resolveLoad(late);
    await waitFor(() => expect(late.unload).toHaveBeenCalledTimes(1));
    expect(late.play).not.toHaveBeenCalled();
  });

  it('releases the clip on unmount', async () => {
    const { port, handles } = makeSequencedPlayback();
    const { getByTestId, unmount } = await render(
      <VoiceNotePlayer url={URL} durationMs={5000} playback={port} />,
    );
    await fireEvent.press(getByTestId('voice-player-toggle'));
    await waitFor(() => expect(handles[0]?.play).toHaveBeenCalled());
    await unmount();
    expect(handles[0].unload).toHaveBeenCalledTimes(1);
  });
});

describe('B-314-8: one native player per control, never orphaned', () => {
  function heldPlayback() {
    const handles: Array<jest.Mocked<VoicePlaybackHandle>> = [];
    const resolvers: Array<() => void> = [];
    const port: VoicePlaybackPort = {
      isAvailable: true,
      load: jest.fn(
        () =>
          new Promise<VoicePlaybackHandle>((resolve) => {
            const handle = {
              play: jest.fn().mockResolvedValue(undefined),
              pause: jest.fn().mockResolvedValue(undefined),
              seek: jest.fn().mockResolvedValue(undefined),
              unload: jest.fn().mockResolvedValue(undefined),
            } as jest.Mocked<VoicePlaybackHandle>;
            handles.push(handle);
            resolvers.push(() => resolve(handle));
          }),
      ),
    };
    return { port, handles, resolvers };
  }

  const pressTwiceSynchronously = async (toggle: { props: { onPress?: () => void } }) => {
    // Two taps in the same frame: the second runs before React re-renders,
    // so only a synchronous ref (not state or the disabled prop) can stop it.
    await act(async () => {
      toggle.props.onPress?.();
      toggle.props.onPress?.();
    });
  };

  it('two taps before the load resolves create one player, play it once and release it on unmount', async () => {
    const { port, handles, resolvers } = heldPlayback();
    const screen = await render(<VoiceNotePlayer url={URL} durationMs={4000} playback={port} />);
    const toggle = screen.getByTestId('voice-player-toggle');
    await pressTwiceSynchronously(toggle);
    expect(port.load).toHaveBeenCalledTimes(1);
    await act(async () => {
      resolvers.forEach((r) => r());
    });
    expect(handles).toHaveLength(1);
    expect(handles[0].play).toHaveBeenCalledTimes(1);
    await screen.unmount();
    expect(handles[0].unload).toHaveBeenCalledTimes(1);
  });

  it('the control is disabled while loading and shows a spinner in the disc', async () => {
    const { port } = heldPlayback();
    const { getByTestId } = await render(
      <VoiceNotePlayer url={URL} durationMs={4000} playback={port} />,
    );
    await fireEvent.press(getByTestId('voice-player-toggle'));
    await waitFor(() =>
      expect(getByTestId('voice-player-toggle').props.accessibilityState).toMatchObject({
        disabled: true,
        busy: true,
      }),
    );
    expect(getByTestId('voice-player-loading')).toBeTruthy();
  });

  it('no spinner before the first tap', async () => {
    const { port } = heldPlayback();
    const { queryByTestId } = await render(<VoiceNotePlayer url={URL} durationMs={4000} playback={port} />);
    expect(queryByTestId('voice-player-loading')).toBeNull();
  });

  it('a URL change while loading releases the stale load; the new URL loads on the next tap', async () => {
    const { port, handles, resolvers } = heldPlayback();
    const screen = await render(<VoiceNotePlayer url={URL} durationMs={4000} playback={port} />);
    await pressTwiceSynchronously(screen.getByTestId('voice-player-toggle'));
    await screen.rerender(
      <VoiceNotePlayer url={`${URL}?fresh=1`} durationMs={4000} playback={port} />,
    );
    await act(async () => {
      resolvers[0]();
    });
    // The stale handle was released, never played.
    expect(handles[0].unload).toHaveBeenCalledTimes(1);
    expect(handles[0].play).not.toHaveBeenCalled();
    await pressTwiceSynchronously(screen.getByTestId('voice-player-toggle'));
    expect(port.load).toHaveBeenCalledTimes(2);
    expect(port.load).toHaveBeenLastCalledWith(`${URL}?fresh=1`, expect.any(Object));
    await act(async () => {
      resolvers[1]();
    });
    expect(handles[1].play).toHaveBeenCalledTimes(1);
    await screen.unmount();
    expect(handles[1].unload).toHaveBeenCalledTimes(1);
  });

  it('unmount while loading releases the handle when it arrives', async () => {
    const { port, handles, resolvers } = heldPlayback();
    const screen = await render(<VoiceNotePlayer url={URL} durationMs={4000} playback={port} />);
    await pressTwiceSynchronously(screen.getByTestId('voice-player-toggle'));
    await screen.unmount();
    await act(async () => {
      resolvers[0]();
    });
    expect(handles[0].unload).toHaveBeenCalledTimes(1);
    expect(handles[0].play).not.toHaveBeenCalled();
  });
});

describe('VoiceNotePlayer — seek (B-LS848-3)', () => {
  it('a point picked before the clip loads is where Play starts; the reader steps 5 s; a tap on the bars seeks there', async () => {
    const playback = makePlayback(true);
    const { getByTestId } = await render(<VoiceNotePlayer url={URL} durationMs={10000} playback={playback} />);
    const seek = getByTestId('voice-player-seek');
    expect(seek.props).toMatchObject({ accessibilityRole: 'adjustable', style: { pointerEvents: 'box-only' } }); // a bar never takes the tap
    await act(async () => {
      fireEvent(seek, 'accessibilityAction', { nativeEvent: { actionName: 'increment' } });
    });
    expect(getByTestId('voice-player-seek').props.accessibilityValue).toEqual({ text: '0:05 of 0:10' });
    await fireEvent.press(getByTestId('voice-player-toggle'));
    await waitFor(() => expect(playback.handle.play).toHaveBeenCalledTimes(1));
    expect(playback.handle.seek).toHaveBeenCalledWith(5000);
    expect(playback.handle.seek.mock.invocationCallOrder[0]).toBeLessThan(playback.handle.play.mock.invocationCallOrder[0]);
    await act(async () => {
      fireEvent(getByTestId('voice-player-seek'), 'accessibilityAction', { nativeEvent: { actionName: 'increment' } });
    });
    expect(playback.handle.seek).toHaveBeenLastCalledWith(10000);
    await fireEvent(seek, 'layout', { nativeEvent: { layout: { width: 200 } } });
    for (const [x, ms] of [[80, 4000], [170, 8500]]) {
      await fireEvent.press(getByTestId('voice-player-seek'), { nativeEvent: { locationX: x } });
      expect(playback.handle.seek).toHaveBeenLastCalledWith(ms);
    }
  });
});

// LS-848 B4: the GOAL geometry — a 52 pt disc and a 48-bar, 34-high strip on the card; the review
// sheet (tone bare) draws 44-high bars with a playhead and no second duration under them.
describe('VoiceNotePlayer — GOAL geometry (FR-848R4)', () => {
  const { StyleSheet } = jest.requireActual('react-native');
  it('the feed card has a 52 pt disc, 48 bars 34 high and the duration under the bars', async () => {
    const { getByTestId, getAllByTestId } = await render(
      <VoiceNotePlayer url={URL} durationMs={42_000} peaks={[0.2, 0.9, 0.4]} playback={makePlayback(true)} />,
    );
    const disc = StyleSheet.flatten(getByTestId('voice-player-toggle').props.style);
    expect([disc.width, disc.height]).toEqual([52, 52]);
    const strip = getAllByTestId('voice-waveform', { includeHiddenElements: true })[0];
    expect(StyleSheet.flatten(strip.props.style)).toMatchObject({ height: 34, gap: 2 });
    expect(strip.props.children[0]).toHaveLength(48);
    const duration = getByTestId('voice-player-duration', { includeHiddenElements: true });
    expect(StyleSheet.flatten(duration.props.style)).toMatchObject({ fontSize: 14, fontWeight: '600' });
    // GOAL .bcard: the card's subtle shadow (0 2px 8px at 5%).
    expect(StyleSheet.flatten(getByTestId('voice-player').props.style)).toMatchObject({ shadowOpacity: 0.05, shadowRadius: 4 });
  });

  it('the review sheet (bare) shows a playhead and no duration under the bars', async () => {
    const { queryByTestId, getByTestId } = await render(
      <VoiceNotePlayer url={URL} durationMs={42_000} peaks={[0.2, 0.9]} tone="bare" playback={makePlayback(true)} />,
    );
    expect(getByTestId('voice-waveform-playhead', { includeHiddenElements: true })).toBeTruthy();
    expect(queryByTestId('voice-player-duration', { includeHiddenElements: true })).toBeNull();
    const strip = getByTestId('voice-waveform', { includeHiddenElements: true });
    expect(StyleSheet.flatten(strip.props.style)).toMatchObject({ height: 44, gap: 3 });
  });

  // Opus R5-B1: the review sheet's bare player sits flush; every padding edge of its root is 0.
  it('the bare player root has no padding on any edge and no border', async () => {
    const { getByTestId } = await render(
      <VoiceNotePlayer url={URL} durationMs={42_000} peaks={[0.2, 0.9]} tone="bare" playback={makePlayback(true)} />,
    );
    const root = StyleSheet.flatten(getByTestId('voice-player').props.style);
    for (const edge of ['paddingTop', 'paddingRight', 'paddingBottom', 'paddingLeft'] as const) {
      expect(root[edge] ?? root.padding ?? 0).toBe(0);
    }
    expect(root.borderWidth).toBe(0);
  });
});

// LO-848R4 B4: the duration and the retry line are Inter (GOAL), not the system face.
describe('VoiceNotePlayer — loaded faces (LO-848R4 B4)', () => {
  const { StyleSheet } = jest.requireActual('react-native');
  it('every line on the card names a loaded Inter face', async () => {
    const { container } = await render(
      <VoiceNotePlayer url={URL} durationMs={42_000} peaks={[0.2, 0.9]} playback={makePlayback(true)} />,
    );
    const texts = container.queryAll((n) => n.type === 'Text');
    expect(texts.length).toBeGreaterThan(0);
    for (const t of texts) expect(String(StyleSheet.flatten(t.props.style)?.fontFamily)).toMatch(/^(Inter_|ionicons$)/); // ionicons: icon glyphs
  });
});

// LO-848R4 B6-B8: the disc sits on the bars' row (GOAL .brow) with the time under the bars
// (GOAL .bfoot, 64 in); the review strip is 34 bars 4 pt wide, 3 apart, packed from the left
// (235 pt); `disabled` greys the disc while the viewer's own note sends or waits.
describe('VoiceNotePlayer — GOAL rows, review strip and held disc (FR-848R5)', () => {
  const { StyleSheet } = jest.requireActual('react-native');
  const flat = (n: { props: { style?: unknown } }) => StyleSheet.flatten(n.props.style);

  it('puts the disc and the bars on one centred row and the time under the bars', async () => {
    const { getByTestId } = await render(
      <VoiceNotePlayer url={URL} durationMs={42_000} peaks={[0.2, 0.9]} playback={makePlayback(true)} />,
    );
    const toggle = getByTestId('voice-player-toggle');
    const seek = getByTestId('voice-player-seek');
    const row = toggle.parent!;
    expect(row).toBe(seek.parent);
    expect(flat(row)).toMatchObject({ flexDirection: 'row', alignItems: 'center', gap: 12 });
    const foot = getByTestId('voice-player-duration', { includeHiddenElements: true }).parent!;
    expect(foot).not.toBe(row);
    expect(flat(foot)).toMatchObject({ marginTop: 6, paddingLeft: 64, justifyContent: 'space-between' });
  });

  it('draws the review strip as 34 bars, 4 pt wide, 3 apart, from the left; a tap past its end is the end', async () => {
    const playback = makePlayback(true);
    const { getByTestId } = await render(
      <VoiceNotePlayer url={URL} durationMs={42_000} peaks={[0.2, 0.9, 0.5]} tone="bare" playback={playback} />,
    );
    const strip = getByTestId('voice-waveform', { includeHiddenElements: true });
    expect(flat(strip)).toMatchObject({ height: 44, gap: 3, justifyContent: 'flex-start' });
    expect(flat(strip).flex).toBeUndefined(); // packed from the left, not stretched
    const bars = strip.props.children[0];
    expect(bars).toHaveLength(34);
    for (const bar of bars) {
      const st = StyleSheet.flatten(bar.props.style);
      expect(st).toMatchObject({ width: 4 });
      // no flex shorthand: react-native-web reads `flex: 0` as `0 1 0%` and drops the width
      expect(st.flex).toBeUndefined();
    }
    const seek = getByTestId('voice-player-seek');
    await fireEvent(seek, 'layout', { nativeEvent: { layout: { width: 300 } } });
    await fireEvent.press(seek, { nativeEvent: { locationX: 117.5 } });
    expect(getByTestId('voice-player-seek').props.accessibilityValue).toEqual({ text: '0:21 of 0:42' });
    await fireEvent.press(seek, { nativeEvent: { locationX: 290 } });
    await fireEvent.press(getByTestId('voice-player-toggle'));
    await waitFor(() => expect(playback.handle.play).toHaveBeenCalled());
    // 117.5 of the 235 pt strip is the middle; 290 is past the end, so the end.
    expect(playback.handle.seek).toHaveBeenCalledWith(42_000);
  });

  it('a held note has a grey disc that does not play, but keeps its Play label', async () => {
    const playback = makePlayback(true);
    const { getByTestId } = await render(
      <VoiceNotePlayer url={URL} durationMs={42_000} peaks={[0.2]} disabled playback={playback} />,
    );
    const toggle = getByTestId('voice-player-toggle');
    expect(flat(toggle)).toMatchObject({ backgroundColor: '#E2E6E1' });
    expect(toggle.props.accessibilityLabel).toBe('Play voice note, 0:42');
    expect(toggle.props.accessibilityState).toMatchObject({ disabled: true });
    await fireEvent.press(toggle);
    await act(async () => undefined);
    expect(playback.load).not.toHaveBeenCalled();
  });
});
