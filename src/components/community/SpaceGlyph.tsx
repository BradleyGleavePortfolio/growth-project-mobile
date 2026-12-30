/**
 * SpaceGlyph (CLIENT-COMMUNITY-HOME-M): the line icons of the community's home, one each, as the picked drawing has them
 * (C6CHAT-S-V2, the paths of the goal picture): a 24 grid, round ends, no fill. A reader never hears one; the row says it.
 */
import React from 'react';
import Svg, { Path } from 'react-native-svg';

const ring = (cx: number, cy: number, r: number) => `M${cx - r} ${cy}a${r} ${r} 0 1 0 ${2 * r} 0a${r} ${r} 0 1 0-${2 * r} 0z`;

const PATHS = {
  hash: 'M5 9h14M5 15h14M10 4 8 20M16 4l-2 16',
  speaker: 'M4 10v4a1 1 0 0 0 1 1h2l5 4V5L7 9H5a1 1 0 0 0-1 1zM16 9a4 4 0 0 1 0 6',
  globe: `${ring(12, 12, 8.5)}M3.5 12h17M12 3.5c2.5 2.6 3.6 5.4 3.6 8.5S14.5 17.9 12 20.5C9.5 17.9 8.4 15.1 8.4 12S9.5 6.1 12 3.5z`,
  bars: 'M4 20h16M7 16.5v-4M12 16.5v-11M17 16.5V9',
  flag: 'M6 21V4M6 4h11l-2 4 2 4H6',
  chat: 'M4 6a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H9l-5 4z',
  people: `${ring(9, 9, 3.2)}M3.5 19a5.5 5.5 0 0 1 11 0${ring(16.5, 9.5, 2.6)}M15.5 14.2A4.6 4.6 0 0 1 21 19`,
  person: `${ring(12, 8.5, 3.7)}M5 20a7 7 0 0 1 14 0`,
  book: 'M12 6.5C10 5 7 4.7 4 5v13c3-.3 6 0 8 1.5 2-1.5 5-1.8 8-1.5V5c-3-.3-6 0-8 1.5zM12 6.5v13',
  home: 'M4 11 12 4l8 7v9h-5v-6H9v6H4z',
  shield: 'M12 3.5 5 6v5.5c0 4.3 3 7.7 7 9 4-1.3 7-4.7 7-9V6z',
  search: `${ring(11, 11, 6.5)}M16 16l4.5 4.5`,
  lock: 'M7 11h10a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2zM8 11V8a4 4 0 0 1 8 0v3',
  bellOff: 'M9 18a3 3 0 0 0 6 0M6 15V11a6 6 0 0 1 9.5-4.9M18 11v4l1.5 2H8M4 4l16 16',
  down: 'M5 9l7 7 7-7',
  right: 'M9 5l7 7-7 7',
} as const;
export type GlyphName = keyof typeof PATHS;

export default function SpaceGlyph({ name, size = 20, color, weight = 1.75 }: { name: GlyphName; size?: number; color: string; weight?: number }): React.ReactElement {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none" testID={`glyph-${name}`} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <Path d={PATHS[name]} stroke={color} strokeWidth={weight} strokeLinecap="round" strokeLinejoin="round" />
    </Svg>
  );
}
