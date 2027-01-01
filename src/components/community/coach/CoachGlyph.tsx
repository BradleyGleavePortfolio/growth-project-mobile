/**
 * CoachGlyph (COACH-COMMUNITY-HOME-M): the coach pages' own line icons beside SpaceGlyph's, from the same picked drawing
 * (C6CHAT-S-V2, the paths of the goal pictures): a 24 grid, round ends, no fill. A reader never hears one; the row says it.
 */
import React from 'react';
import Svg, { Path } from 'react-native-svg';
import SpaceGlyph, { type GlyphName } from '../SpaceGlyph';

const MORE = {
  plus: 'M12 5v14M5 12h14',
  mail: 'M5.5 5.5h13a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2h-13a2 2 0 0 1-2-2v-9a2 2 0 0 1 2-2zM4 7l8 6 8-6',
  calendar: 'M6 5h12a2 2 0 0 1 2 2v11a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2zM4 10h16M8 3v4M16 3v4',
  layers: 'M12 4l8.5 4.5L12 13 3.5 8.5zM3.5 12.5L12 17l8.5-4.5M3.5 16l8.5 4.5 8.5-4.5',
  edit: 'M4 20h4L19 9l-4-4L4 16zM13.5 6.5l4 4',
  gear: 'M9 12a3 3 0 1 0 6 0a3 3 0 1 0-6 0zM12 3v2.5M12 18.5V21M3 12h2.5M18.5 12H21M5.6 5.6l1.8 1.8M16.6 16.6l1.8 1.8M5.6 18.4l1.8-1.8M16.6 7.4l1.8-1.8',
  minus: 'M5 12h14',
  // COACH-CHALLENGE-START-M: a challenge, and the coach's words over it.
  trophy: 'M8 4h8v6a4 4 0 0 1-8 0zM8 6H4.5v1.5A3.5 3.5 0 0 0 8 11M16 6h3.5v1.5A3.5 3.5 0 0 1 16 11M12 14v3.5M8.5 20h7M10 20c0-1.5.8-2.5 2-2.5s2 1 2 2.5',
  words: 'M5 5h14v10H9l-4 4zM9 9h6M9 12h4',
  link: 'M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1',
} as const;
export type CoachGlyphName = GlyphName | keyof typeof MORE;
const isMore = (name: CoachGlyphName): name is keyof typeof MORE => name in MORE;

export default function CoachGlyph({ name, size = 20, color, weight = 1.75 }: { name: CoachGlyphName; size?: number; color: string; weight?: number }): React.ReactElement {
  if (!isMore(name)) return <SpaceGlyph name={name} size={size} color={color} weight={weight} />;
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none" testID={`glyph-${name}`} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <Path d={MORE[name]} stroke={color} strokeWidth={weight} strokeLinecap="round" strokeLinejoin="round" />
    </Svg>
  );
}
