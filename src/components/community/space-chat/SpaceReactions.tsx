/**
 * CHAT-REACTIONS-M (the owner's goal pictures client_3_chat and coach_4_chat, GOAL 9; the drawing S2_c04_react): what people
 * put on a message in a space, in words with a line icon, never an emoji.
 *   ReactionTags   under a message: "Strong 5"; one's own is sage with a forest edge. A tap adds or takes back one's own.
 *   ReactionTiles  the six on top of the hold sheet; the chosen ones are forest.
 * The server keeps a sign (communityApi's COMMUNITY_REACTION_BY_KIND); this table gives it its word and its lines. A sign the
 * app offered on posts before and that is not one of the six stands by its word alone; one this build does not know is
 * left out. A screen reader hears the tags in the message's own label (spokenReactions), so the tags are hidden from it.
 */
import React from 'react';
import { Pressable, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import { COMMUNITY_REACTION_BY_KIND } from '../../../api/communityApi';
import { colors, forestPop as fp, radius, spacing } from '../../../theme/tokens';
import type { SafetyHoldBinding } from '../SafetyHold';
import type { SpaceReaction } from './spaceChatApi';

type Kind = keyof typeof COMMUNITY_REACTION_BY_KIND;
/** The picked drawing's own lines (C6CHAT-S-V2: a 24 grid, round ends, no fill). */
const LINES: Partial<Record<Kind, string>> = {
  like: 'M7 11v9H4v-9zM7 11l4-7a2 2 0 0 1 2 2v4h5a2 2 0 0 1 2 2.3l-1.2 6A2 2 0 0 1 16.8 20H7',
  strength: 'M3 10v4M6 8v8M18 8v8M21 10v4M6 12h12',
  clap: 'M8 13l-2-2a1.4 1.4 0 0 1 2-2l4 4M9 10 7 8a1.4 1.4 0 0 1 2-2l4 4M11 8l-1-1a1.4 1.4 0 0 1 2-2l5 5c2 2 2 5 0 7s-5 2-7 0l-4-4a1.4 1.4 0 0 1 2-2',
  fire: 'M12 21a6 6 0 0 0 6-6c0-4-3-6-4-10-1.5 2-2 3.5-2 5-1-1-2-2-2-3.5C7.5 9 6 11.5 6 15a6 6 0 0 0 6 6z',
  love: 'M12 20s-7-4.4-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.6-7 10-7 10z',
  celebrate: 'M4 20l4-11 7 7zM14 4v2M18 6l-1.5 1.5M20 10h-2M13 9c1-1 2.5-1.5 4-1',
};
const WORDS: Record<Kind, string> = {
  like: 'Like', strength: 'Strong', clap: 'Clap', fire: 'Fire', love: 'Love', celebrate: 'Celebrate',
  family: 'Family', laugh: 'Laugh', wow: 'Wow', sad: 'Sad',
};
const ROWS: readonly (readonly Kind[])[] = [['like', 'strength', 'clap'], ['fire', 'love', 'celebrate']];
const KIND_OF = new Map(Object.entries(COMMUNITY_REACTION_BY_KIND).map(([kind, sign]) => [sign as string, kind as Kind]));

type Drawn = SpaceReaction & { kind: Kind; said: string };
const drawn = (reactions?: readonly SpaceReaction[] | null): Drawn[] => (reactions ?? []).flatMap((r) => {
  const kind = KIND_OF.get(r.emoji);
  return kind ? [{ ...r, kind, said: `${WORDS[kind]} ${r.count.toLocaleString('en-US')}` }] : [];
});

/** "Like 3, Strong 5, yours: Like"; '' when there is none. */
export function spokenReactions(reactions?: readonly SpaceReaction[] | null): string {
  const all = drawn(reactions);
  const mine = all.filter((r) => r.reacted_by_me).map((r) => WORDS[r.kind]);
  return [...all.map((r) => r.said), ...(mine.length ? [`yours: ${mine.join(', ')}`] : [])].join(', ');
}

function Glyph({ kind, size, color }: { kind: Kind; size: number; color: string }): React.ReactElement | null {
  return LINES[kind] ? (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none" testID={`reaction-glyph-${kind}`}>
      <Path d={LINES[kind]} stroke={color} strokeWidth={size < 20 ? 2 : 1.75} strokeLinecap="round" strokeLinejoin="round" />
    </Svg>
  ) : null;
}

/** `onPress` is left out where this person may only read them (a space they left); `hold` is the message's own, for a tag takes the touch from its row. */
export function ReactionTags({ id, reactions, onPress, hold }: {
  id: string; reactions?: readonly SpaceReaction[] | null; onPress?: (sign: string) => void; hold?: SafetyHoldBinding;
}): React.ReactElement | null {
  const all = drawn(reactions);
  if (!all.length) return null;
  return (
    <View style={s.tags} importantForAccessibility="no-hide-descendants" accessibilityElementsHidden testID={`space-chat-reactions-${id}`}>
      {all.map((r) => (
        <Pressable
          key={r.kind} {...hold} onPress={onPress ? () => onPress(r.emoji) : undefined} style={s.tap}
          accessibilityRole="button" accessibilityLabel={r.said} accessibilityState={{ selected: r.reacted_by_me }} testID={`space-chat-reaction-${id}-${r.kind}`}
        >
          <View style={[s.tag, r.reacted_by_me ? s.mine : null]} testID="reaction-tag">
            <Glyph kind={r.kind} size={16} color={fp.forest} />
            <Text style={[s.words, r.reacted_by_me ? s.mineWords : null]}>{r.said}</Text>
          </View>
        </Pressable>
      ))}
    </View>
  );
}

export function ReactionTiles({ reactions, onPick }: { reactions?: readonly SpaceReaction[] | null; onPick: (sign: string) => void }): React.ReactElement {
  const { width } = useWindowDimensions();
  const mine = new Set(drawn(reactions).filter((r) => r.reacted_by_me).map((r) => r.kind));
  // Larger letters grow until the longest word fills its tile, so none is ever cut or broken.
  const most = Math.max(1, ((width - 2 * EDGE - 2 * BETWEEN) / 3 - 2 * INSIDE) / LONGEST);
  return (
    <View style={s.tiles}>
      {ROWS.map((row) => (
        <View key={row[0]} style={s.tileRow} testID="reaction-tile-row">
          {row.map((kind) => {
            const on = mine.has(kind);
            return (
              <Pressable
                key={kind} onPress={() => onPick(COMMUNITY_REACTION_BY_KIND[kind])} style={[s.tile, on ? s.tileOn : null]}
                accessibilityRole="button" accessibilityLabel={WORDS[kind]} accessibilityState={{ selected: on }} testID={`space-chat-tile-${kind}`}
              >
                <Glyph kind={kind} size={22} color={on ? fp.onDeep : fp.forest} />
                <Text style={[s.words, { color: on ? fp.onDeep : fp.forest }]} numberOfLines={1} maxFontSizeMultiplier={most}>{WORDS[kind]}</Text>
              </Pressable>
            );
          })}
        </View>
      ))}
    </View>
  );
}

/** c04: 16 from the edge, 8 between, 4 inside; "Celebrate" at 13 / 600 is 61.5 wide. */
const EDGE = 16;
const BETWEEN = spacing.sm;
const INSIDE = spacing.xs;
const LONGEST = 61.5;
const s = StyleSheet.create({
  // GOAL 9 .rx: 2 under the words (the content keeps 4 between its parts), 6 between, a 44 tap area for each.
  tags: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: -2 },
  tap: { minHeight: 44, minWidth: 44, justifyContent: 'center' },
  // .rxc: 30 tall (18 of words), 10 inside with its edge, 12 corners; one's own has the thicker edge in the same size.
  tag: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 5, borderRadius: radius.button,
    borderWidth: 1, paddingHorizontal: 9, paddingVertical: 5, borderColor: fp.sageLine, backgroundColor: fp.surface,
  },
  mine: { borderWidth: 1.5, paddingHorizontal: 8.5, paddingVertical: 4.5, borderColor: fp.forest, backgroundColor: fp.sage },
  words: { fontFamily: 'Inter_600SemiBold', fontWeight: '600', fontSize: 13, lineHeight: 18, color: colors.charcoal },
  mineWords: { color: fp.forest },
  tiles: { gap: BETWEEN },
  tileRow: { flexDirection: 'row', gap: BETWEEN },
  tile: {
    flex: 1, minHeight: 64, alignItems: 'center', justifyContent: 'center', gap: 4, paddingHorizontal: INSIDE, paddingVertical: spacing.sm,
    borderRadius: radius.button, backgroundColor: fp.sage,
  },
  tileOn: { backgroundColor: fp.forest },
});
