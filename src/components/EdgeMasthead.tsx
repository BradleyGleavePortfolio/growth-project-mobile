/**
 * The green top of the plan-needed, join-a-coach and plan-content pages (EDGES-C-M; MOCK-C5 style C, C_unlocks, C_locked
 * and C_empty). The masthead is the built plan pages' own (PlanMasthead); this file adds only what they share: the one
 * place of their green, the room under the clock, the stack's Back bar in the same green, and the ink of small words.
 */
import React, { createContext, useContext, useLayoutEffect } from 'react';
import { StyleSheet, View, useWindowDimensions } from 'react-native';
import { NavigationContext } from '@react-navigation/native';
import { colors, layout, lightTokens, radius, type SemanticTokens } from '../theme/tokens';
import { useScreenInsets } from '../ui/layout/Screen';
import { PlanMasthead as BonesMasthead } from '../screens/client/mealplan/planStyleC';
import { PlanMasthead } from '../screens/client/packageDetail/ClientPlanPresentation';
import { MastheadBand } from '../screens/client/workouts/workoutStyleC';

/** The green of these pages, their status bar and Back bar included. The one line to change for the other green. */
const GROUND = lightTokens.surface.masthead;
/** The masthead stays put over the page, so its words stop growing here; everything on the paper grows freely. */
const MAX_SCALE = 1.3;
/** Room a pinned footer needs, in points of the reader's own text size; with less, the actions follow the page. */
const PIN_MIN_HEIGHT = 600;

/** Body and small words on the light page (owner #168-13); the dark tokens keep their own. */
export const edgeInk = (sc: SemanticTokens): string => (sc.bgPrimary === lightTokens.bgPrimary ? colors.graphite : sc.textMuted);

export function useFooterPins(): boolean {
  const { height, fontScale } = useWindowDimensions();
  return height / Math.max(1, fontScale || 1) >= PIN_MIN_HEIGHT;
}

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
  /** null while the page has nothing to name yet: two still bars stand in for it (C_loading). */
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
    return <View testID="edge-masthead" style={[s.green, { paddingTop: top }]}><BonesMasthead title="" bones ground={GROUND} /><View style={s.paperTop} /></View>;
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
  // The paper's round top under the still bars, as PlanMasthead draws its own.
  paperTop: { height: 18, marginTop: -18, backgroundColor: colors.bone, borderTopLeftRadius: radius.sheet, borderTopRightRadius: radius.sheet },
});
