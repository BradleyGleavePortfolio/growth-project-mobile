import React from 'react';
import { Pressable, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useNavigation, type NavigationProp, type ParamListBase } from '@react-navigation/native';
import { featureFlags } from '../../../config/featureFlags';
import { useTheme } from '../../../theme/ThemeProvider';
import { startClientTutorial } from '../../../tutorial/tutorialStore';
import { restartTour } from '../../../tour/tourStore';
import { StyleCRowIcon, styleCRow } from '../../../ui/layout/StyleCYouPage';

/**
 * The one way back to the tour, one row inside Support: the same words in every state and never dead (#203-E165). The
 * account forgets the skip and what was seen, and the tour starts from its first card on Home.
 */
export default function ClientTutorialSetting() {
  const { colors, semanticColors: sc } = useTheme();
  const navigation = useNavigation<NavigationProp<ParamListBase>>();
  if (!featureFlags.clientTutorial) return null;
  const label = 'Show the tips again';
  const onPress = () => {
    restartTour();
    startClientTutorial(null, { restart: true });
    navigation.getParent?.()?.navigate('Home', { screen: 'HomeMain', pop: true });
  };
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityHint="Roman shows you what each page is for"
      style={styleCRow.row}
      testID="tutorial-settings-button"
    >
      <StyleCRowIcon name="compass-outline" />
      <View style={{ flex: 1 }}><Text maxFontSizeMultiplier={2} style={[styleCRow.label, { color: sc.textPrimary }]}>{label}</Text></View>
      <Ionicons name="chevron-forward" size={20} color={colors.textMuted} />
    </Pressable>
  );
}
