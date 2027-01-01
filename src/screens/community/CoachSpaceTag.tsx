/**
 * CoachSpaceTag (COACH-EDIT-LAYOUT-M): who sees a space, as the small tag under its name on Edit layout (Clients, Package,
 * Public), and the line signs of that page and its Move sheet. The coach's Home drops its tags (GOAL_coach.png); they stay
 * here, where the coach decides who sees what. A tag and a sign are never read out: the row they stand in says it.
 */
import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Svg, { Circle, Path } from 'react-native-svg';
import type { CoachCohort } from '../../api/coachCommunityApi';
import { brand, forestPop as fp } from '../../theme/tokens';

const ring = (cx: number, cy: number, r: number) => `M${cx - r} ${cy}a${r} ${r} 0 1 0 ${2 * r} 0a${r} ${r} 0 1 0-${2 * r} 0z`;
/** C6CHAT-S-V2's own paths: a 24 grid, round ends, no fill. */
const SIGNS = {
  hash: 'M5 9h14M5 15h14M10 4 8 20M16 4l-2 16',
  speaker: 'M4 10v4a1 1 0 0 0 1 1h2l5 4V5L7 9H5a1 1 0 0 0-1 1zM16 9a4 4 0 0 1 0 6',
  globe: `${ring(12, 12, 8.5)}M3.5 12h17M12 3.5c2.5 2.6 3.6 5.4 3.6 8.5S14.5 17.9 12 20.5C9.5 17.9 8.4 15.1 8.4 12S9.5 6.1 12 3.5z`,
  people: `${ring(9, 9, 3.2)}M3.5 19a5.5 5.5 0 0 1 11 0${ring(16.5, 9.5, 2.6)}M15.5 14.2A4.6 4.6 0 0 1 21 19`,
  box: 'M4 8l8-4 8 4v8l-8 4-8-4zM4 8l8 4 8-4M12 12v8',
  folder: 'M4 6h6l2 2h8v10H4z',
  layers: 'M12 4l8.5 4.5L12 13 3.5 8.5zM3.5 12.5l8.5 4.5 8.5-4.5M3.5 16l8.5 4.5 8.5-4.5',
  plus: 'M12 5v14M5 12h14',
  up: 'M12 19V5M6 11l6-6 6 6',
  down: 'M12 5v14M6 13l6 6 6-6',
  open: 'M5 9l7 7 7-7',
  shut: 'M9 5l7 7-7 7',
  more: '',
  grip: 'M9 6h.01M15 6h.01M9 12h.01M15 12h.01M9 18h.01M15 18h.01', // six dots: drawn 4.3 thick
} as const;
export type SignName = keyof typeof SIGNS;

export function Sign({ name, size = 20, color = fp.forest, weight = 1.75 }: { name: SignName; size?: number; color?: string; weight?: number }): React.ReactElement {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none" testID={`sign-${name}`} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      {name === 'more' ? [5.5, 12, 18.5].map((x) => <Circle key={x} cx={x} cy={12} r={2} fill={color} />)
        : <Path d={SIGNS[name]} stroke={color} strokeWidth={weight} strokeLinecap="round" strokeLinejoin="round" />}
    </Svg>
  );
}

type Tag = { label: string; sign: SignName; ground: object; ink: string; signInk: string };
const TAGS: Record<string, Tag> = {
  clients: { label: 'Clients', sign: 'people', ground: { backgroundColor: fp.surface, borderWidth: 1, paddingVertical: 2, borderColor: fp.sageLine }, ink: brand[500], signInk: brand[500] },
  package: { label: 'Package', sign: 'box', ground: { backgroundColor: fp.sage }, ink: fp.forest, signInk: fp.forest },
  public: { label: 'Public', sign: 'globe', ground: { backgroundColor: fp.deep }, ink: fp.onDeep, signInk: fp.leaf },
};

/** The tag of a space, or null for a visibility that has none. */
export const tagOf = (c: CoachCohort): Tag | null => (c.visibility ? TAGS[c.visibility] ?? null : null);

export function SpaceTag({ tag }: { tag: Tag }): React.ReactElement {
  return (
    <View style={[s.tag, tag.ground]} accessibilityElementsHidden importantForAccessibility="no-hide-descendants" testID="space-tag">
      <Sign name={tag.sign} size={13} color={tag.signInk} weight={2} />
      <Text style={[s.text, { color: tag.ink }]}>{tag.label}</Text>
    </View>
  );
}

const s = StyleSheet.create({
  tag: { minHeight: 22, borderRadius: 14, flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 8, paddingVertical: 3 },
  text: { fontFamily: 'Inter_600SemiBold', fontSize: 11.5, lineHeight: 16 },
});
