/**
 * COACH-BARS-C-M (owner #DYN-E31): the phone's own bar in the masthead's forest, for the coach pages that keep it.
 * `forestBar` are the bar's options (the program assign's bar, ProgramsStackNavigator); `forestBarLayout` gives the
 * strip behind the clock, which the app paints over every navigator (StatusBarBand), the same green while the page is
 * in front. A layout is called while the navigator draws, so it holds no hook itself: the band it returns has them.
 */
import React from 'react';
import type { NativeStackNavigationOptions } from '@react-navigation/native-stack';
import { mast, MastheadBand } from '../screens/client/workouts/workoutStyleC';
import { voiceFaces } from '../theme/tokens';

export const forestBar = {
  headerShadowVisible: false,
  headerStyle: { backgroundColor: mast.ground },
  headerTintColor: mast.ink,
  headerTitleStyle: { fontFamily: voiceFaces.semibold, fontSize: 17 },
} satisfies NativeStackNavigationOptions;

export function forestBarLayout({ children }: { children: React.ReactElement }): React.ReactElement {
  return (
    <>
      <MastheadBand color={mast.ground} />
      {children}
    </>
  );
}
