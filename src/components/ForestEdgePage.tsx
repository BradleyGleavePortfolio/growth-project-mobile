/** The round mark of the app's edges (EDGES-C-M), on the plain tokens, never the theme's. It holds no words. */
import React from 'react';
import { StyleSheet, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { colors, lightTokens as sc, radius } from '../theme/tokens';

type IconName = React.ComponentProps<typeof Ionicons>['name'];

/** The round mark in its gold ring (C_success, B_invite): an icon, or Roman's face. */
export function EdgeSeal({ icon, children }: { icon?: IconName; children?: React.ReactNode }) {
  return (
    <View style={s.seal} testID="edge-seal">
      {icon ? <Ionicons name={icon} size={34} color={sc.accentText} accessible={false} /> : children}
    </View>
  );
}

const SEAL = 76;
const s = StyleSheet.create({
  seal: {
    width: SEAL, height: SEAL, borderRadius: radius.chip, borderWidth: 2, borderColor: colors.romanAccent, backgroundColor: sc.bgSurface,
    alignSelf: 'center', alignItems: 'center', justifyContent: 'center', overflow: 'hidden',
  },
});
