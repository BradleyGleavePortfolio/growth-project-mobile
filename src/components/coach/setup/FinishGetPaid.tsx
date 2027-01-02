/**
 * INVITE-STRIPE-STOP-M: what stands in place of sharing until Get paid is finished, drawn as on the page of a package
 * (CoachPackageEditScreen, ALM-D119 Option 1). The button opens Get paid over the page, so Back shows the page again.
 * A member of a team, whom Get paid refuses, is sent to Invite codes instead, and there reads who has to act (COACH-WORDS-M).
 */
import React, { useRef } from "react";
import {
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
  type StyleProp,
  type TextStyle,
  type ViewStyle,
} from "react-native";
import { Ionicons } from "@expo/vector-icons";
import {
  StackActions,
  type NavigationProp,
  type ParamListBase,
} from "@react-navigation/native";
import {
  FINISH_GET_PAID,
  HEAD_COACH_GET_PAID,
  INVITE_WITH_A_CODE,
} from "../../../lib/coachSetup/connectCopy";
import { useTeamMember } from "../../../lib/coachSetup/shareStop";
import { useComeBack } from "../../../hooks/useComeBack";
import { useTheme } from "../../../theme/ThemeProvider";
import { colors, layout, radius, typography } from "../../../theme/tokens";

interface Props {
  /** The page's own: its stack holds the route CoachSetup. */
  navigation: object | undefined;
  style?: StyleProp<ViewStyle>;
  sentenceStyle?: StyleProp<TextStyle>;
  /** On the Codes page itself. */
  onCodes?: boolean;
}

export default function FinishGetPaid({
  navigation,
  style,
  sentenceStyle,
  onCodes = false,
}: Props) {
  const { semanticColors: sc } = useTheme();
  const member = useTeamMember();
  const gone = useRef(false); // Get paid was opened from here and the coach is not back yet
  useComeBack(navigation, () => {
    gone.current = false;
  });
  const open = () => {
    const page = navigation as NavigationProp<ParamListBase> | undefined;
    if (gone.current || page?.isFocused?.() === false) return; // a second quick tap: Get paid is open already
    gone.current = page?.isFocused !== undefined;
    if (member)
      return page?.navigate("ClientsStack", {
        screen: "InviteCodes",
        initial: false,
        pop: true, // the Codes page the member came from, not a second one
      });
    const params = { section: "get_paid" };
    // With the older tabs the inbox stands in no stack: there it opens over the client list.
    if (page?.getState()?.type === "tab")
      page.navigate("ClientsStack", {
        screen: "CoachSetup",
        params,
        initial: false,
      });
    else page?.dispatch(StackActions.push("CoachSetup", params));
  };
  const label = member ? "Invite codes" : "Get paid";
  return (
    <View style={[styles.block, style]} testID="share-needs-get-paid">
      <Text style={[styles.sentence, sentenceStyle]}>
        {!member
          ? FINISH_GET_PAID
          : onCodes
            ? HEAD_COACH_GET_PAID
            : INVITE_WITH_A_CODE}
      </Text>
      {member && onCodes ? null : (
        <TouchableOpacity
          style={[styles.button, { borderColor: sc.accent }]}
          onPress={open}
          accessibilityRole="button"
          accessibilityLabel={label}
          testID={member ? "share-codes" : "share-get-paid"}
        >
          <Ionicons
            name={member ? "key-outline" : "card-outline"}
            size={20}
            color={sc.accent}
          />
          <Text style={[styles.label, { color: sc.accent }]}>{label}</Text>
        </TouchableOpacity>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  block: { gap: 12 },
  sentence: { ...typography.bodySmall, color: colors.graphite },
  button: {
    minHeight: layout.buttonHeight,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 10,
    paddingVertical: 12,
    paddingHorizontal: 20,
    borderWidth: 1,
    borderRadius: radius.button,
  },
  label: {
    ...typography.bodyMd,
    lineHeight: 22,
    flexShrink: 1,
    textAlign: "center",
  },
});
