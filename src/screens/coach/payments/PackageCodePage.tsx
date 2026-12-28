/**
 * PACKAGE-SHARE-M: the QR code of one package, to hold up to somebody. A white page over everything: Close, the name, the
 * price, the code, Share. It asks no server: the page under it hands over the address, the same one that Share sends.
 */
import React from 'react';
import { Modal, ScrollView, StyleSheet, Text, TouchableOpacity, useWindowDimensions, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { StatusBar } from 'expo-status-bar';
import CodeQr from '../../../components/coach/CodeQr';
import { useTheme } from '../../../theme/ThemeProvider';
import { colors, layout, neutral, radius, typography } from '../../../theme/tokens';
import { PrimaryButton } from '../../../ui/buttons/PrimaryButton';
import { footerBottomPadding } from '../../../ui/layout/Screen';
import { useWindowInsets } from '../../../ui/layout/ScreenArea';
import { useSandSheet } from '../../client/active-workout/useSandSheet';

interface Props {
  name: string;
  /** In the words of the package's card. */
  price: string;
  url: string;
  /** The phone wants less motion. */
  still: boolean;
  onShare: () => void;
  onClose: () => void;
  /** False while it leaves; `onGone` is an iPhone's word that it is gone (useNextWindow). */
  visible?: boolean;
  onGone?: () => void;
}

const SIDE = 20;
const AROUND = 8;
/** As large as the phone allows, so that another phone reads it across a table. */
const codeSize = (width: number) => (width > 400 ? 320 : width > 380 ? 304 : Math.min(288, width - 2 * (SIDE + AROUND)));

export default function PackageCodePage({ name, price, url, still, onShare, onClose, visible: wanted = true, onGone }: Props) {
  const { semanticColors: sc } = useTheme();
  const { top, bottom } = useWindowInsets(); // a Modal draws from the window's top
  const { width } = useWindowDimensions();
  // Dark figures on white; the green page under it has its light ones back when this one goes. An Android window takes the
  // clock's colour of the page under it once, as it opens, so there the dark clock goes up a frame before the page.
  const { visible } = useSandSheet(wanted);
  return (
    <>
      {wanted ? <StatusBar style="dark" /> : null}
      <Modal visible={visible} onDismiss={onGone} animationType={still ? 'none' : 'slide'} presentationStyle="fullScreen" statusBarTranslucent
        backdropColor={sc.bgPrimary} onRequestClose={onClose} testID="package-code">
        <View style={[s.page, { backgroundColor: sc.bgPrimary, paddingTop: top, paddingBottom: footerBottomPadding(bottom) }]} testID="package-code-page">
          <TouchableOpacity onPress={onClose} style={s.close} accessibilityRole="button" accessibilityLabel="Close">
            <Ionicons name="close" size={24} color={sc.accent} />
          </TouchableOpacity>
          <ScrollView style={s.fill} contentContainerStyle={s.middle} alwaysBounceVertical={false}>
            <Text accessibilityRole="header" style={[s.name, { color: sc.textPrimary }]}>{name}</Text>
            <Text style={s.price}>{price}</Text>
            <View style={[s.box, { borderColor: sc.surface.sageLine }]}>
              <CodeQr value={url} size={codeSize(width)} label={`QR code for ${name}`} />
            </View>
          </ScrollView>
          <View style={s.foot}>
            <PrimaryButton label="Share" accessibilityLabel={`Share ${name}`} icon="share-outline" haptic={false} onPress={onShare} />
          </View>
        </View>
      </Modal>
    </>
  );
}

const s = StyleSheet.create({
  page: { flex: 1 },
  fill: { flex: 1 },
  close: { width: layout.touchMin, height: layout.touchMin, marginTop: 2, marginLeft: 8, alignItems: 'center', justifyContent: 'center' },
  middle: { flexGrow: 1, justifyContent: 'center', paddingHorizontal: SIDE, paddingTop: 6, paddingBottom: 28 },
  name: { ...typography.h3, fontSize: 31, lineHeight: 39, letterSpacing: 0.3, fontVariant: ['lining-nums'], textAlign: 'center' },
  price: { ...typography.body, fontSize: 18, lineHeight: 25, letterSpacing: 0, marginTop: 4, marginBottom: 26, fontVariant: ['tabular-nums'], textAlign: 'center', color: colors.charcoal },
  box: { alignSelf: 'center', padding: AROUND - 1, borderWidth: 1, borderRadius: radius.card, backgroundColor: neutral[0] },
  foot: { paddingHorizontal: SIDE, paddingTop: 16 },
});
