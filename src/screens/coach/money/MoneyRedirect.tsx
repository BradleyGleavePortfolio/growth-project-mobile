/**
 * S-COACH-MOB-2 — the retired Earnings and Business metrics routes land
 * here and are replaced by TGP Money, so every old entry point (Settings,
 * Team profile, deep links, notifications) opens the live Money page and
 * nothing reachable calls the six routes that never shipped.
 */
import React, { useEffect } from "react";
import { useNavigation } from "@react-navigation/native";
import type { NativeStackNavigationProp } from "@react-navigation/native-stack";
import type { SettingsStackParamList } from "../../../navigation/CoachNavigator";
import { MoneyLoading } from "./moneyStyleC";

export default function MoneyRedirect() {
  const navigation =
    useNavigation<NativeStackNavigationProp<SettingsStackParamList>>();
  useEffect(() => {
    navigation.replace("CoachMoney");
  }, [navigation]);
  // Money's own first load, so no sand flashes before Money.
  return <MoneyLoading title="Money" label="Opening Money" testID="money-redirect" />;
}
