/**
 * CHAT-PIN-M (the owner's goal picture client_3_chat, 12-27; C6CHAT-S-V2 .pinbar): "Sam's notice stays on top until I have
 * read it." One line under the bar while the space has a pinned message: sage over a sage line, 44 at the least, the drawn
 * pin at 18, "Pinned" in 600 and the message's title (one without a title: its first words, "Photo" or "Voice note"). It
 * never wraps, so a long title ends in three dots and "Pinned" stays whole. A tap goes to the message.
 */
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import type { InfiniteData, InfiniteQueryObserverResult } from '@tanstack/react-query';
import { forestPop as fp, spacing } from '../../../theme/tokens';
import type { SpaceMessagePage, SpacePin } from './spaceChatApi';
import { firstLine, photoLine } from './SpaceReplyQuote';
import { failureLine, type SpaceFailure } from './useSpaceLeaveMute';

/** The coach's two words, in the hold sheet and among a screen reader's actions on the message. */
export const PIN = 'Pin to the top';
export const UNPIN = 'Unpin';

/** The picked drawing's own pin (a 24 grid, round ends, no fill); a reader never hears it, the word beside it says it. */
export function PinGlyph({ size, color = fp.forest }: { size: number; color?: string }): React.ReactElement {
  return (
    <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants" testID="pin-glyph">
      <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
        <Path d="M9 4h6l-1 5 3 3v2H7v-2l3-3zM12 14v6" stroke={color} strokeWidth={size < 16 ? 2 : 1.75} strokeLinecap="round" strokeLinejoin="round" />
      </Svg>
    </View>
  );
}

/** What the line calls the pinned message. */
export const pinWords = (pin: SpacePin): string => pin.title
  ?? (pin.kind === 'voice' ? 'Voice note' : pin.kind === 'image' ? photoLine(pin.excerpt) : firstLine(pin.excerpt));

/** `busy`: the older pages are being read on the way to the message. */
export default function PinnedLine({ pin, busy, onPress }: { pin: SpacePin; busy: boolean; onPress: () => void }): React.ReactElement {
  const words = pinWords(pin);
  return (
    <TouchableOpacity
      onPress={busy ? undefined : onPress} accessibilityRole="button" accessibilityLabel={words ? `Pinned: ${words}` : 'Pinned'}
      accessibilityState={{ busy }} style={s.line} testID="space-chat-pinned"
    >
      <View style={s.pin}>{busy ? <ActivityIndicator size="small" color={fp.forest} testID="space-chat-pinned-busy" /> : <PinGlyph size={18} />}</View>
      <Text style={s.words} numberOfLines={1} testID="space-chat-pinned-words">
        <Text style={s.strong}>Pinned</Text>{words ? ` · ${words}` : ''}
      </Text>
    </TouchableOpacity>
  );
}

/** As an opening from a push: at most 10 pages (300 rows) for each tap. */
const PAGES_A_TAP = 10;
type Pages = InfiniteQueryObserverResult<InfiniteData<SpaceMessagePage>>;
const holds = (data: InfiniteData<SpaceMessagePage> | undefined, id: string) => !!data?.pages.some((p) => p.messages.some((m) => m.id === id));

/**
 * The way to the pinned message: the older pages are read until it is there, then the page's own `jump` goes to it and
 * lights it. The person's own scroll ends it (`stop`); a page that cannot be read says so with Try again, which goes on
 * from there. Still not there after ten pages: `onFar`, the oldest row read so far, and the next tap reads on.
 */
export function useWayToPinned({ list, jump, onFar }: {
  list: Pick<Pages, 'data' | 'hasNextPage'> & { fetchNextPage: () => Promise<Pages> };
  jump: (id: string) => void;
  onFar: () => void;
}) {
  const [way, setWay] = useState<{ id: string; end: 'there' | 'far' | null } | null>(null);
  const [failure, setFailure] = useState<SpaceFailure | null>(null);
  const walk = useRef<object | null>(null);
  const stop = useCallback(() => { walk.current = null; setWay(null); }, []);
  useEffect(() => stop, [stop]);
  // Once the page has drawn what was read, and not before: both ways out look up a place in its rows.
  useEffect(() => {
    if (!way?.end) return;
    stop();
    if (way.end === 'there') jump(way.id);
    else onFar();
  }, [way, jump, onFar, stop]);
  const go = async (id: string): Promise<void> => {
    const mine = {};
    walk.current = mine;
    setFailure(null);
    let there = holds(list.data, id);
    let more = list.hasNextPage;
    setWay({ id, end: there ? 'there' : null });
    for (let n = 0; !there && more && n < PAGES_A_TAP; n += 1) {
      const read = await list.fetchNextPage();
      if (walk.current !== mine) return;
      if (read.isFetchNextPageError) {
        stop();
        setFailure({ message: failureLine(read.error), retry: () => { void go(id); } });
        return;
      }
      there = holds(read.data, id);
      more = read.hasNextPage;
    }
    if (there || more) setWay({ id, end: there ? 'there' : 'far' });
    else stop();
  };
  return { busy: !!way && !way.end, go, stop, failure, clearFailure: useCallback(() => setFailure(null), []) };
}

const s = StyleSheet.create({
  // GOAL 9: sage, 44 at the least, 10 and 16 inside, a pin of 18, words 14/19; the order's sage line below.
  line: {
    flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 44, paddingHorizontal: spacing.lg, paddingVertical: 10,
    backgroundColor: fp.sage, borderBottomWidth: 1, borderBottomColor: fp.sageLine,
  },
  pin: { width: 18, alignItems: 'center' },
  words: { flex: 1, fontFamily: 'Inter_400Regular', fontSize: 14, lineHeight: 19, color: fp.ink },
  strong: { fontFamily: 'Inter_600SemiBold', fontWeight: '600' },
});
