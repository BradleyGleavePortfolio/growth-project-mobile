/**
 * PUBLIC-SPACE-JOIN-M p4 (S2_p4_join, word for word): a stranger's Join on a public space's preview. Create account
 * opens today's sign-up, Sign in today's sign-in; either holds the link with its Join until sign-in, so the account
 * that signs in lands back in the same space and joins it once (pushTapRouter.holdPublicSpaceJoin: memory only, that
 * account only). A transparent page of the auth stack, never a <Modal>.
 */
import React, { useCallback, useEffect, useRef } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { dropPublicSpaceJoin, holdPublicSpaceJoin } from '../../../services/pushTapRouter';
import { colors, forestPop } from '../../../theme/tokens';
import { useDeepBandWhileFocused } from './PublicSpaceParts';

interface Props {
  navigation: { navigate(name: string, params?: object): void; goBack(): void; addListener(type: 'beforeRemove' | 'focus', cb: () => void): () => void };
  route: { params: { token: string; name: string } };
}

export default function PublicSpaceJoinSheet({ navigation, route }: Props): React.ReactElement {
  const insets = useSafeAreaInsets();
  useDeepBandWhileFocused();
  const { token, name } = route.params;
  // FIX-1072-1 (F2): the held Join lives on the straight path only. p4 removed, or p4 shown again after sign-up or
  // sign-in was left, drops it; sign-in unmounts the auth stack with no event, so an unmount never drops it (c5).
  const left = useRef(false);
  const go = useCallback((screen: 'CreateAccount' | 'Login') => {
    holdPublicSpaceJoin(token);
    left.current = true;
    navigation.navigate(screen);
  }, [navigation, token]);
  useEffect(() => {
    const offRemove = navigation.addListener('beforeRemove', () => dropPublicSpaceJoin(token));
    const offFocus = navigation.addListener('focus', () => {
      if (left.current) dropPublicSpaceJoin(token);
      left.current = false;
    });
    return () => { offRemove(); offFocus(); };
  }, [navigation, token]);
  return (
    <View style={styles.backdrop}>
      <Pressable style={styles.dismiss} onPress={() => navigation.goBack()} accessibilityRole="button" accessibilityLabel="Close" testID="public-space-join-close" />
      <View style={[styles.sheet, { paddingBottom: Math.max(insets.bottom, 16) + 8 }]} accessibilityViewIsModal>
        <View style={styles.grabber} />
        <Text style={styles.title} accessibilityRole="header">{`Join ${name}`}</Text>
        <Text style={styles.line}>Make a free TGP account to join, or sign in.</Text>
        <Pressable onPress={() => go('CreateAccount')} accessibilityRole="button" style={({ pressed }) => [styles.primary, pressed && styles.pressed]} testID="public-space-join-create">
          <Text style={styles.primaryText}>Create account</Text>
        </Pressable>
        <Pressable onPress={() => go('Login')} accessibilityRole="button" style={({ pressed }) => [styles.secondary, pressed && styles.pressed]} testID="public-space-join-signin">
          <Text style={styles.secondaryText}>Sign in</Text>
        </Pressable>
        <Text style={styles.after}>After that you land back here, in the space.</Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, justifyContent: 'flex-end', backgroundColor: 'rgba(26, 26, 24, 0.45)' },
  dismiss: { flex: 1 },
  sheet: { backgroundColor: forestPop.surface, borderTopLeftRadius: 24, borderTopRightRadius: 24, paddingHorizontal: 20, paddingTop: 10, gap: 12 },
  grabber: { alignSelf: 'center', width: 40, height: 5, borderRadius: 3, backgroundColor: colors.stone, marginBottom: 6 },
  title: { color: colors.ink, fontFamily: 'Inter_600SemiBold', fontSize: 21 },
  line: { color: forestPop.n700, fontFamily: 'Inter_400Regular', fontSize: 15, marginTop: -6 },
  primary: { minHeight: 52, borderRadius: 12, backgroundColor: forestPop.forest, alignItems: 'center', justifyContent: 'center', marginTop: 4 },
  primaryText: { color: forestPop.onDeep, fontFamily: 'Inter_600SemiBold', fontSize: 17 },
  secondary: { minHeight: 52, borderRadius: 12, borderWidth: 1.5, borderColor: forestPop.forest, alignItems: 'center', justifyContent: 'center' },
  secondaryText: { color: forestPop.forest, fontFamily: 'Inter_600SemiBold', fontSize: 17 },
  pressed: { opacity: 0.85 },
  after: { color: forestPop.n700, fontFamily: 'Inter_400Regular', fontSize: 14, textAlign: 'center' },
});
