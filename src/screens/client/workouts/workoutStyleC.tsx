/**
 * C1 Style C v2 parts for the client workout screens (STYLE-WORKOUTS-M): the exercise library, an exercise's page,
 * the assigned workout and the past-workout edit; also read by STYLE-LOGGING-M's three screens (the list of assigned
 * workouts, the routine builder, the coach's program assign) and the program assign's route bar
 * (ProgramsStackNavigator). The numbers are read from the
 * picked drawings at 2x (planning/MOCKUP3/C1/style-c-v2/C2_*_ios390_100.png; for the library, the nearest picked
 * drawing K3 style-c/C_picker_ios390_100.png). Colours come from the theme only; these parts hold no words.
 * WORKOUT-C-M: WorkoutBar and WorkoutMasthead, the green top with Back of a planned workout, Your workouts and Your weeks;
 * since WORKOUT-C-2-M of the coach's guidelines too, and the bar alone of the live workout.
 */
import React from 'react';
import { StyleSheet, Text, useWindowDimensions, View, type StyleProp, type TextStyle } from 'react-native';
import type { SemanticTokens } from '../../../theme/tokens';
import { layout, lightTokens, radius, spacing, typography } from '../../../theme/tokens';
import { useScreenInsets } from '../../../ui/layout/Screen';
import { StyleCBackRow, StyleCMastheadView, StyleCMastText } from '../../../ui/layout/StyleCPage';

/**
 * The library's masthead roles (K3 C_picker on C1 v2 tokens). They are the same in both schemes (darkTokens keeps
 * lightTokens' surface.masthead, surface.forestBand, data.leaf, data.frameOnDark, textOnAccent and
 * textOnMastheadMuted), so they come from lightTokens, as planStyleC's masthead does.
 */
export const mast = {
  ground: lightTokens.surface.masthead,
  field: lightTokens.surface.forestBand,
  line: lightTokens.data.frameOnDark,
  chosen: lightTokens.data.leaf,
  ink: lightTokens.textOnAccent,
  muted: lightTokens.textOnMastheadMuted,
} as const;

/** Sizes read from the frames (pixel rows at 2x in each comment). */
export const wsc = {
  /** C2_today cols 48-103, rows 890-945: the block letter chip. */
  letterChip: 28,
  /** C2_today cols 48-51: the chip's moss line (1.5 pt, as TrainDay draws it). */
  letterLine: 1.5,
  /** C2_today cols 104-132: chip to name. */
  letterGap: 14,
  /** C2_adjusted cols 128-133: the forest edge of a coach-changed row. */
  changedEdge: 3,
  /** K3 C_picker rows 204-295: the search field on the masthead. */
  searchHeight: 46,
  /** K3 C_picker rows 331-392: the drawn pill inside its 44 pt target. */
  pillHeight: 32,
} as const;

/**
 * A section head as C2_detail draws "YOUR HISTORY" (rows 868-891): the eyebrow, 4 pt, then a full-width hairline;
 * the first value sits 12 pt under the rule and the section starts 18 pt under the one before.
 */
export function sectionHead(sc: SemanticTokens): TextStyle {
  return {
    ...typography.eyebrow,
    color: sc.textMuted,
    paddingBottom: spacing.xs,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: sc.border,
    marginTop: layout.sectionPadY,
    marginBottom: spacing.md,
  };
}

/**
 * The coach's words in Cormorant italic once the face has loaded (TrainToday loads it the same way); the roman serif
 * until then. The font module is required lazily, as planStyleC does, so a screen test that does not stub expo-font
 * still mounts.
 */
type FontsHook = (map: Record<string, unknown>) => [boolean, Error | null];
let fontsHook: FontsHook | null = null;
type ItalicFace = 'CormorantGaramond_400Regular_Italic' | 'CormorantGaramond_500Medium_Italic';
const italicFaces: Partial<Record<ItalicFace, unknown>> = {};
try {
  // eslint-disable-next-line @typescript-eslint/no-var-requires
  fontsHook = require('@expo-google-fonts/cormorant-garamond/useFonts').useFonts;
  // eslint-disable-next-line @typescript-eslint/no-var-requires
  Object.assign(italicFaces, require('@expo-google-fonts/cormorant-garamond/400Regular_Italic'), require('@expo-google-fonts/cormorant-garamond/500Medium_Italic'));
} catch {
  fontsHook = null;
}
const noFonts: FontsHook = () => [false, null];
const useItalicFace: FontsHook = fontsHook ?? noFonts;

const italic = StyleSheet.create({
  CormorantGaramond_400Regular_Italic: { fontFamily: 'CormorantGaramond_400Regular_Italic', fontWeight: '400' },
  CormorantGaramond_500Medium_Italic: { fontFamily: 'CormorantGaramond_500Medium_Italic', fontWeight: '500' },
});
/** `face`: the "Line by line" workout pages draw the 500, every other page the 400. One page asks for one of them. */
export function useCoachItalic(face: ItalicFace = 'CormorantGaramond_400Regular_Italic'): StyleProp<TextStyle> {
  const [loaded] = useItalicFace({ [face]: italicFaces[face] });
  return loaded ? italic[face] : null;
}

/**
 * The phone's status-bar inset in the masthead's ground while the screen is focused (LO-927 B1): the app's
 * StatusBarBand otherwise paints bone over the top of a forest bar. The band needs a navigator, so it mounts only
 * inside one (every app route is); a screen test without a NavigationContainer still mounts.
 */
const NoNavigator = React.createContext<unknown>(null);
let NavigatorContext: React.Context<unknown> = NoNavigator;
let bandHook: ((color: string) => void) | null = null;
try {
  // eslint-disable-next-line @typescript-eslint/no-var-requires
  const nav = require('@react-navigation/native');
  if (nav?.NavigationContext && typeof nav.useFocusEffect === 'function') {
    NavigatorContext = nav.NavigationContext;
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    bandHook = require('../../../components/StatusBarBand').useStatusBarBand;
  }
} catch {
  bandHook = null;
}
function Band({ color }: { color: string }) {
  bandHook?.(color);
  return null;
}
export function MastheadBand({ color }: { color: string }) {
  const navigation = React.useContext(NavigatorContext);
  return navigation && bandHook ? <Band color={color} /> : null;
}

/** The one place the green of the pages behind Train is chosen: the Train tab's own. */
const GROUND = mast.ground;
const DECOR = { pointerEvents: 'none', accessibilityElementsHidden: true, importantForAccessibility: 'no-hide-descendants' } as const;

/**
 * The `header` of the Screen of a page behind Train: Back on the green from the very top edge. It stays while the page
 * scrolls. `foot`: nothing follows it on the green (a workout that did not load), so it ends in the round foot itself.
 * `backLabel` and `trailing` are the live workout's: what its Back says, and its clock at the right. No green follows that
 * bar, so none lies behind its page either: with the foot of a rest over a small phone's page it would come out under it.
 */
export function WorkoutBar({ onBack, foot = false, backLabel, trailing }: {
  onBack: () => void; foot?: boolean; backLabel?: string; trailing?: React.ReactNode;
}) {
  const inset = useScreenInsets().top;
  const pull = useWindowDimensions().height * 0.3;
  return (
    <View testID="workout-bar" style={[top.bar, foot && top.foot]}>
      <MastheadBand color={GROUND} />
      {/* The inset, green while the page slides in and the status bar is not its own yet. */}
      <View {...DECOR} testID="workout-inset" style={[top.inset, { height: inset }]} />
      {/* Lies behind the page: a pull shows more green and the spinner on it, never the page colour. Taller than any pull,
          and far from the foot of the page, where a bounce shows the page colour. */}
      {foot || trailing ? null : <View {...DECOR} testID="workout-pull" style={[top.pull, { height: pull }]} />}
      <StyleCBackRow onBack={onBack} backLabel={backLabel} trailing={trailing} />
    </View>
  );
}

/** The words under that bar: the eyebrow, the serif title, one small line; it scrolls with the page and ends in the Train masthead's round foot. */
export function WorkoutMasthead({ eyebrow, title, line, loading, children }: {
  eyebrow?: string; title?: string; line?: React.ReactNode; loading?: boolean; children?: React.ReactNode;
}) {
  return (
    <View testID="workout-masthead" style={top.mast}>
      <StyleCMastheadView compact foot="round" title={title} loading={loading} style={top.ground}
        above={eyebrow ? <Text maxFontSizeMultiplier={1.3} style={top.eyebrow}>{eyebrow}</Text> : null}>
        {line ? <StyleCMastText kind="muted" style={top.line}>{line}</StyleCMastText> : null}
        {children}
      </StyleCMastheadView>
    </View>
  );
}

/** contentStyle of that Screen: the page colour, so the green behind it shows on a pull only. */
export const workoutContent = (sc: SemanticTokens) => ({ backgroundColor: sc.bgPrimary, paddingHorizontal: layout.gutter });

const top = StyleSheet.create({
  // The Back row starts at the status bar's lower edge, over Screen's own gap; the chevron lines up with the title.
  bar: { marginTop: -layout.statusBarGap, paddingHorizontal: layout.gutter - 7, backgroundColor: GROUND },
  foot: { paddingBottom: spacing.xl, borderBottomLeftRadius: radius.sheet, borderBottomRightRadius: radius.sheet },
  inset: { position: 'absolute', left: 0, right: 0, bottom: '100%', backgroundColor: GROUND },
  pull: { position: 'absolute', left: 0, right: 0, top: '100%', backgroundColor: GROUND },
  ground: { backgroundColor: GROUND },
  // Edge to edge inside the page's gutter.
  mast: { marginHorizontal: -layout.gutter, marginBottom: spacing.sm },
  eyebrow: { ...typography.eyebrow, color: mast.muted, marginBottom: 6 },
  line: { fontVariant: ['tabular-nums'] },
});
