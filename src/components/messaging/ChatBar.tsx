/**
 * The bar of a chat with one person (COACH-CHAT-C-M), Style C: one deep forest row up behind the clock, with 24 pt lower
 * corners. From left to right: Back, the round monogram with the name and its small line (one button), and one place for
 * a sign such as the bell. The page hands in its own words and its own style (its margin and the room for the clock).
 * One family with ThreadHeader's deep tone, the bar of the community pages.
 */
import React, { useMemo } from 'react';
import { StyleSheet, Text, TouchableOpacity, View, type StyleProp, type ViewStyle } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import MonogramBadge from '../community/coach/MonogramBadge';
import { ForestStatusBar } from '../StatusBarBand';
import { useTheme } from '../../theme/ThemeProvider';
import { layout, radius, type SemanticTokens } from '../../theme/tokens';

export interface ChatBarProps {
  /** Whose chat it is, for their picture. */
  personId?: string;
  name: string;
  /** Two letters at most: the ring has room for no more. */
  letters: string;
  /** The small line under the name. */
  line: string;
  onBack: () => void;
  onOpen: () => void;
  /** What a screen reader says for the monogram, the name and the line together. */
  openLabel: string;
  /** Unset, its place stays free: the name does not move when the sign comes. */
  sign?: React.ReactNode;
  style: StyleProp<ViewStyle>;
  testID?: string;
}

// One element for good: a bar that is drawn anew does not ask for the clock again.
const CLOCK = <ForestStatusBar />;

export default function ChatBar({ personId, name, letters, line, onBack, onOpen, openLabel, sign, style, testID }: ChatBarProps): React.ReactElement {
  const { semanticColors: sc } = useTheme();
  const s = useMemo(() => makeStyles(sc), [sc]);
  return (
    <View style={[s.bar, style]} testID={testID}>
      {CLOCK}
      <TouchableOpacity onPress={onBack} accessibilityRole="button" accessibilityLabel="Go back" style={[s.place, s.first]}>
        <Ionicons name="chevron-back" size={24} color={sc.textOnAccent} />
      </TouchableOpacity>
      <TouchableOpacity onPress={onOpen} accessibilityRole="button" accessibilityLabel={openLabel} style={s.who}>
        <MonogramBadge personId={personId} name={name} tile={s.monogram}>
          <View style={s.monogram}>
            {/* The ring keeps its size, so its letters do: the name beside it is the text that grows. */}
            <Text style={s.letters} numberOfLines={1} maxFontSizeMultiplier={1}>{letters}</Text>
          </View>
        </MonogramBadge>
        <View style={s.words}>
          <Text style={s.name} numberOfLines={1}>{name}</Text>
          <Text style={s.line}>{line}</Text>
        </View>
      </TouchableOpacity>
      <View style={[s.place, s.last]}>{sign}</View>
    </View>
  );
}

// Back and the sign are 44 pt boxes around a small sign: each reaches 16 into the page's margin, so the signs stand on it.
const REACH = -16;

const makeStyles = (sc: SemanticTokens) => StyleSheet.create({
  bar: {
    flexDirection: 'row', alignItems: 'center', gap: 4, backgroundColor: sc.surface.masthead,
    borderBottomLeftRadius: radius.sheet, borderBottomRightRadius: radius.sheet,
  },
  place: { width: layout.touchMin, height: layout.touchMin, alignItems: 'center', justifyContent: 'center' },
  first: { marginLeft: REACH },
  last: { marginRight: REACH },
  who: { flex: 1, minWidth: 0, minHeight: layout.touchMin, flexDirection: 'row', alignItems: 'center', gap: 12 },
  monogram: {
    width: 40, height: 40, borderRadius: radius.chip, borderWidth: 1, borderColor: sc.surface.forestBandLine,
    backgroundColor: sc.surface.forestBand, alignItems: 'center', justifyContent: 'center',
  },
  letters: { fontFamily: 'CormorantGaramond_400Regular', fontSize: 20, lineHeight: 25, color: sc.textOnAccent },
  words: { flex: 1, minWidth: 0 },
  name: { fontFamily: 'Inter_600SemiBold', fontSize: 19, lineHeight: 24, color: sc.textOnAccent },
  line: { fontFamily: 'Inter_400Regular', fontSize: 13, lineHeight: 18, color: sc.textOnMastheadMuted },
});
