/**
 * The green top of the plan-needed, join-a-coach and plan-content pages (EDGES-C-M; MOCK-C5 style C, C_unlocks, C_locked
 * and C_empty). The masthead is the built plan pages' own (PlanMasthead); this file adds only what they share: the one
 * place of their green, the room under the clock, the stack's Back bar in the same green, and the ink of small words.
 */
import React, { createContext, useContext, useLayoutEffect } from 'react';
import { StyleSheet, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { NavigationContext } from '@react-navigation/native';
import { colors, gold, layout, lightTokens, radius, type SemanticTokens } from '../theme/tokens';
import { useScreenInsets } from '../ui/layout/Screen';
import { PlanMasthead } from '../screens/client/packageDetail/ClientPlanPresentation';
import { MastheadBand } from '../screens/client/workouts/workoutStyleC';

/** The green of these pages, their status bar and Back bar included. The one line to change for the other green. */
const GROUND = lightTokens.surface.masthead;
/** The masthead stays put over the page, so its words stop growing here; everything on the paper grows freely. */
const MAX_SCALE = 1.3;

/** Body and small words on the light page (owner #168-13); the dark tokens keep their own. */
export const edgeInk = (sc: SemanticTokens): string => (sc.bgPrimary === lightTokens.bgPrimary ? colors.graphite : sc.textMuted);

const UnderBackBar = createContext(false);
/** A stack's `screenLayout`: tells each page if the stack draws its own Back bar over it, which already clears the clock. */
export const backBarLayout = ({ options, children }: { options: { headerShown?: boolean }; children: React.ReactElement }): React.ReactElement => (
  <UnderBackBar.Provider value={options.headerShown !== false}>{children}</UnderBackBar.Provider>
);

type BarOptions = { setOptions?: (options: object) => void };
const NoNavigator = createContext<unknown>(undefined);

/** Under a stack's own Back bar: that bar wears the green while the page is there, then the stack's colours again. */
function useGreenBar(): boolean {
  const navigation = useContext((NavigationContext ?? NoNavigator) as React.Context<unknown>) as BarOptions | undefined;
  const under = useContext(UnderBackBar);
  useLayoutEffect(() => {
    if (!under || !navigation?.setOptions) return undefined;
    navigation.setOptions({ headerStyle: { backgroundColor: GROUND }, headerTintColor: lightTokens.textOnAccent });
    return () => navigation.setOptions?.({ headerStyle: { backgroundColor: colors.bone }, headerTintColor: colors.ink });
  }, [navigation, under]);
  return under;
}

export interface EdgeMastheadProps {
  /** null while the page has nothing to name yet: two still bars stand in for it (C_loading), beside Back. */
  title: string | null;
  /** The small line under the title. */
  sub?: string;
  coach?: string | null;
  onBack?: () => void;
  backTestID?: string;
}

export function EdgeMasthead({ title, sub, coach = null, onBack, backTestID }: EdgeMastheadProps): React.ReactElement {
  const insets = useScreenInsets();
  const top = useGreenBar() ? 0 : insets.top;
  if (title === null) {
    return (
      <View testID="edge-masthead" style={[s.green, s.sides, { paddingTop: top + 16 }]}>
        <MastheadBand color={GROUND} />
        <View style={s.still}>
          {onBack ? (
            <TouchableOpacity onPress={onBack} style={s.back} accessibilityRole="button" accessibilityLabel="Back" testID={backTestID}>
              <Ionicons name="chevron-back" size={24} color={lightTokens.textOnAccent} />
            </TouchableOpacity>
          ) : null}
          <View style={s.fill}><View style={s.bar} /><View style={[s.bar, s.barLow]} /></View>
        </View>
        <View style={s.paperTop} />
      </View>
    );
  }
  return (
    <View testID="edge-masthead" style={[s.green, s.sides, { paddingTop: top }]}>
      <MastheadBand color={GROUND} />
      <PlanMasthead title={title} price={sub} coach={coach} onBack={onBack} backTestID={backTestID} ground={GROUND} maxScale={MAX_SCALE} />
    </View>
  );
}

const s = StyleSheet.create({
  green: { backgroundColor: GROUND },
  sides: { paddingHorizontal: layout.gutter },
  // C_loading: Back where PlanMasthead has it, the two bars, the gold rule and the paper's round top.
  still: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingBottom: 12, borderBottomWidth: 1, borderColor: gold[500], marginBottom: 10 },
  back: { width: layout.touchMin, height: layout.touchMin, alignItems: 'center', justifyContent: 'center' },
  fill: { flex: 1 },
  bar: { height: 30, width: '70%', borderRadius: radius.button, backgroundColor: lightTokens.data.frameOnDark, opacity: 0.55 },
  barLow: { height: 16, width: '85%', marginTop: 14 },
  paperTop: { height: 18, marginHorizontal: -layout.gutter, backgroundColor: colors.bone, borderTopLeftRadius: radius.sheet, borderTopRightRadius: radius.sheet },
});
