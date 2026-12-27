/**
 * SpaceSign (CHAT-LOOK-M): what stands before a space's name in its chat, its first line, Space info and the line where only
 * the coach posts: the loudspeaker for Announcements, the globe for a space open to all, the hash for the rest. The two
 * lines are the picked drawing's own (C6CHAT-S-V2: a 24 grid, round ends, no fill), as the space list draws them. A reader
 * never hears one; the name beside it says the space.
 */
import React from 'react';
import { View } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import { HashGlyph } from './SpaceChatRow';

const PATHS = {
  speaker: 'M4 10v4a1 1 0 0 0 1 1h2l5 4V5L7 9H5a1 1 0 0 0-1 1zM16 9a4 4 0 0 1 0 6',
  globe: 'M3.5 12a8.5 8.5 0 1 0 17 0a8.5 8.5 0 1 0-17 0zM3.5 12h17M12 3.5c2.5 2.6 3.6 5.4 3.6 8.5S14.5 17.9 12 20.5C9.5 17.9 8.4 15.1 8.4 12S9.5 6.1 12 3.5z',
} as const;

export default function SpaceSign({ kind, visibility, color, size = 18 }: { kind?: string; visibility?: unknown; color: string; size?: number }): React.ReactElement {
  const drawn = kind === 'announcement' ? 'speaker' : visibility === 'public' ? 'globe' : null;
  return (
    <View style={{ width: size }} accessibilityElementsHidden importantForAccessibility="no-hide-descendants" testID="space-chat-sign">
      {drawn ? (
        <Svg width={size} height={size} viewBox="0 0 24 24" fill="none" testID={`glyph-${drawn}`}>
          <Path d={PATHS[drawn]} stroke={color} strokeWidth={size < 20 ? 2 : 1.75} strokeLinecap="round" strokeLinejoin="round" />
        </Svg>
      ) : <HashGlyph color={color} />}
    </View>
  );
}
