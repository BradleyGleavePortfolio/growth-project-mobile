/**
 * S-COACH-MOB-2 — Back row for the Money screens (the Settings stack hides
 * the native header, matching CoachSetupScreen).
 *
 * B-332-7 (Opus): Money opened from the Home card sits in the Settings tab
 * above the Settings root. `toHome` pops it and returns to the Home tab, so
 * Back leads where the coach came from and the Settings root stays below.
 */
import React from "react";
import { Text, TouchableOpacity } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useNavigation, type NavigationProp, type ParamListBase } from "@react-navigation/native";
import type { BottomTabNavigationProp } from "@react-navigation/bottom-tabs";
import type { CoachTabParamList } from "../../../navigation/CoachNavigator";
import { useTheme } from "../../../theme/ThemeProvider";
import { layout } from "../../../theme/tokens";
import { featureFlags } from "../../../config/featureFlags";

/** Nothing to go back to, or (COACHTABS) the Money tab's root with the six tabs: no Back there. */
export const moneyBackHidden = (navigation: Pick<NavigationProp<ParamListBase>, "canGoBack" | "getState">): boolean =>
  !navigation.canGoBack() || (featureFlags.coachTabsV2 && navigation.getState()?.index === 0);

export default function MoneyBack({
  testID,
  toHome = false,
  onGreen = false,
}: {
  testID?: string;
  toHome?: boolean;
  /** On a green top: the coach pages' light Back sign in place of the word. */
  onGreen?: boolean;
}) {
  const { colors, semanticColors } = useTheme();
  const navigation = useNavigation();
  if (moneyBackHidden(navigation)) return null;
  const onPress = () => {
    navigation.goBack();
    if (toHome) {
      navigation
        .getParent<BottomTabNavigationProp<CoachTabParamList>>()
        ?.navigate("CommandCenter");
    }
  };
  return (
    <TouchableOpacity
      onPress={onPress}
      style={{
        minHeight: layout.touchMin,
        justifyContent: "center",
        alignSelf: "flex-start",
        // The sign's arm stands on the page's side line, as in the shared Masthead's own Back.
        ...(onGreen ? { width: layout.touchMin, height: layout.touchMin, marginLeft: -10 } : null),
      }}
      accessibilityRole="button"
      accessibilityLabel={toHome ? "Back to Home" : "Go back"}
      testID={testID ?? "money-back"}
    >
      {onGreen ? (
        <Ionicons name="chevron-back" size={24} color={semanticColors.textOnAccent} />
      ) : (
        <Text
          style={{
            fontFamily: "Inter_600SemiBold",
            fontSize: 15,
            color: colors.primary,
          }}
        >
          Back
        </Text>
      )}
    </TouchableOpacity>
  );
}
