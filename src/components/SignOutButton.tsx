/**
 * SIGN-OUT (owner, 12-31): the one way out, the same on coach Settings, You, client Settings and Profile. A full-width
 * button in outline with the log-out sign, alone at the foot of the page: the last thing there to press, never beside
 * "Delete my account". The page asks its own question after the tap; the button gives no tick, so that question's stands.
 */
import React from 'react';
import { StyleSheet, View } from 'react-native';
import { StyleCButton } from '../ui/layout/StyleCYouParts';

export function SignOutButton({ onPress }: { onPress: () => void }) {
  return (
    <View style={s.apart}>
      <StyleCButton look="outline" icon="log-out-outline" label="Sign out" tap={false} onPress={onPress} testID="sign-out" />
    </View>
  );
}

const s = StyleSheet.create({
  // A little more air than between two cards: it belongs to none of them.
  apart: { marginTop: 8 },
});
