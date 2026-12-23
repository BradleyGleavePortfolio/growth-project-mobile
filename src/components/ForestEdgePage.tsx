/**
 * The calm forest page at the app's edges (EDGES-C-M; MOCK-C7 style B, B_welcome, B_loading and B_invite): the app did
 * not start, something went wrong, the app lock. A mark in a gold ring, a serif title, one line and one cream button.
 * It stands on its own: colours, sizes and faces are the plain tokens, never the theme's, so it still draws when the
 * theme or a provider is what failed; a face that did not load falls back to the phone's own. It holds no words.
 */
import React, { createContext, useContext, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { NavigationContext } from '@react-navigation/native';
import { MastheadBand } from '../screens/client/workouts/workoutStyleC';
import { colors, layout, lightTokens as sc, radius, spacing, typography } from '../theme/tokens';
import { footerBottomPadding, useScreenInsets } from '../ui/layout/Screen';
import { useStatusBarBandWhile } from './StatusBarBand';

/** The one place of these pages' green (the sign-in pages' own, as Welcome and Home). */
const GROUND = sc.surface.forestBand;

type IconName = React.ComponentProps<typeof Ionicons>['name'];

/** The round mark in its gold ring (C_success, B_invite): an icon, or Roman's face. */
export function EdgeSeal({ icon, children }: { icon?: IconName; children?: React.ReactNode }) {
  return (
    <View style={s.seal} testID="edge-seal">
      {icon ? <Ionicons name={icon} size={34} color={sc.accentText} accessible={false} /> : children}
    </View>
  );
}

function BandWhileShown({ color }: { color: string }) {
  useStatusBarBandWhile(color, true);
  return null;
}
const NoNavigator = createContext<unknown>(undefined);

/** The green behind the clock with light icons: while the page is in front in a navigator, else while it is there. */
function EdgeBand() {
  const inNavigator = useContext((NavigationContext ?? NoNavigator) as React.Context<unknown>) != null;
  return inNavigator ? <MastheadBand color={GROUND} /> : <BandWhileShown color={GROUND} />;
}

export interface ForestEdgePageProps {
  mark: React.ReactNode;
  title: string;
  titleTestID?: string;
  body?: string;
  action: { label: string; onPress: () => void; accessibilityLabel?: string; testID?: string; /** Looks the same, takes no press. */ busy?: boolean };
  testID?: string;
}

export function ForestEdgePage({ mark, title, titleTestID, body, action, testID }: ForestEdgePageProps): React.ReactElement {
  const insets = useScreenInsets();
  const window = useWindowDimensions();
  const [size, setSize] = useState<{ width: number; height: number } | null>(null);
  const height = size ? size.height : null;
  // An error boundary can also wrap one part of a page: short of the full width, or low, it is a card and the clock stays.
  const card = size !== null && (size.width < window.width - 1 || size.height < window.height * CARD_BELOW);
  // A tab bar under the page already clears the gesture bar.
  const bottom = height !== null && height < window.height - insets.bottom ? 0 : insets.bottom;
  const words = (
    <>
      {mark}
      <Text accessibilityRole="header" maxFontSizeMultiplier={1.4} style={s.title} testID={titleTestID}>{title}</Text>
      {body ? <Text style={s.body}>{body}</Text> : null}
    </>
  );
  return (
    <View testID={testID} onLayout={(e) => setSize(e.nativeEvent.layout)} style={[s.root, card ? s.card : [s.fill, { paddingTop: insets.top }]]}>
      {card ? <View style={s.words}>{words}</View> : (
        <>
          <EdgeBand />
          <ScrollView style={s.fill} contentContainerStyle={[s.words, s.centred]} showsVerticalScrollIndicator={false} alwaysBounceVertical={false}>{words}</ScrollView>
        </>
      )}
      <View style={card ? undefined : [s.foot, { paddingBottom: footerBottomPadding(bottom) }]}>
        <Pressable
          onPress={action.onPress} accessibilityRole="button" accessibilityLabel={action.accessibilityLabel ?? action.label}
          disabled={action.busy} accessibilityState={{ busy: !!action.busy, disabled: !!action.busy }}
          testID={action.testID} style={({ pressed }) => [s.button, pressed && s.pressed]}
        >
          <Text style={s.label} maxFontSizeMultiplier={1.6}>{action.label}</Text>
        </Pressable>
      </View>
    </View>
  );
}

const LINE = 300;
const CARD_BELOW = 0.6;
const SEAL = 76;
const s = StyleSheet.create({
  root: { backgroundColor: GROUND },
  card: { borderRadius: radius.sheet, padding: layout.gutter, gap: layout.gutter },
  fill: { flex: 1 },
  words: { alignItems: 'center', gap: spacing.md },
  centred: { flexGrow: 1, justifyContent: 'center', paddingHorizontal: layout.gutter, paddingVertical: layout.gutter },
  seal: {
    width: SEAL, height: SEAL, borderRadius: radius.chip, borderWidth: 2, borderColor: colors.romanAccent, backgroundColor: sc.bgSurface,
    alignSelf: 'center', alignItems: 'center', justifyContent: 'center', overflow: 'hidden',
  },
  title: { ...typography.h1, letterSpacing: 0, color: sc.textOnAccent, textAlign: 'center', marginTop: spacing.sm },
  // Short of the full width, so a two-line sentence breaks near its middle and not before its last word.
  body: { ...typography.body, color: sc.textOnAccent, textAlign: 'center', maxWidth: LINE },
  foot: { paddingHorizontal: layout.gutter, paddingTop: layout.footerTopGap },
  button: {
    alignSelf: 'stretch', minHeight: layout.buttonHeight, borderRadius: radius.button, paddingHorizontal: layout.gutter, paddingVertical: 12,
    alignItems: 'center', justifyContent: 'center', backgroundColor: sc.textOnAccent,
  },
  pressed: { opacity: 0.86 },
  label: { ...typography.bodyMd, lineHeight: 22, letterSpacing: 0.1, textAlign: 'center', color: GROUND },
});
