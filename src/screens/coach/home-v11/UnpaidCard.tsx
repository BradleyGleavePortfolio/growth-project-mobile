/**
 * Right under "Needs you" while a client's unpaid plan waits for the coach's choice (sheet 93, panels 1 and 5): one card,
 * one button, with the client's name or the number of them. It goes with the choice or the payment and can not be closed.
 * Nobody waits, no signal, a refusal or a strange answer: nothing at all. No timer: read as the Home comes to the front and with a pull.
 */
import React, { useEffect } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useNavigation, type NavigationProp, type ParamListBase } from '@react-navigation/native';
import { useTheme } from '../../../theme/ThemeProvider';
import { forestPop, radius } from '../../../theme/tokens';
import { FitText } from '../../../ui/text/FitText';
import { HapticService } from '../../../ui/haptics/haptics.service';
import { useUnpaid, waitingOf, type UnpaidItem } from '../unpaid/unpaidData';
import { cardWords } from '../unpaid/unpaidWords';
import { SEMI, useCardStyles } from './HomeParts';

/** `focused`: the Home is in front. `pulled`: its own pull is on its way. */
export function UnpaidCard({ focused, pulled }: { focused: boolean; pulled: boolean }): React.ReactElement | null {
  const { items, failed, reload } = useUnpaid(focused);
  useEffect(() => { if (pulled) void reload(); }, [pulled, reload]);
  const waiting = failed ? [] : waitingOf(items);
  return waiting.length === 0 ? null : <Card waiting={waiting} />;
}

function Card({ waiting }: { waiting: readonly UnpaidItem[] }): React.ReactElement {
  const cs = useCardStyles();
  const ink = { color: useTheme().semanticColors.textPrimary };
  const navigation = useNavigation<NavigationProp<ParamListBase>>();
  const { title, line } = cardWords(waiting);
  const open = () => {
    void HapticService.softImpact();
    navigation.navigate('ClientsStack', { screen: 'UnpaidChoices', params: { from: 'home' }, initial: false });
  };
  return (
    <Pressable
      style={({ pressed }) => [cs.card, s.card, pressed && cs.pressed]} onPress={open}
      accessibilityRole="button" accessibilityLabel={`${title}. ${line}`} testID="home-unpaid"
    >
      <View style={s.box}>
        {waiting.length === 1 ? <Ionicons name="card-outline" size={30} color={forestPop.leaf} /> : <FitText style={s.number} room={52}>{String(waiting.length)}</FitText>}
      </View>
      <View style={s.grow}>
        <Text style={[cs.title, ink]}>{title}</Text>
        <Text style={[cs.body, s.line, ink]}>{line}</Text>
      </View>
      <Ionicons name="chevron-forward" size={20} color={cs.chevron.color} />
    </Pressable>
  );
}

// The measures of "Needs you" above it (CoachHomeV11 `needs`), so the two stand as a pair.
const s = StyleSheet.create({
  card: { flexDirection: 'row', alignItems: 'center', gap: 14, paddingVertical: 12, paddingHorizontal: 14 },
  box: { width: 64, height: 64, borderRadius: radius.card, backgroundColor: forestPop.deep, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 6 },
  number: { fontFamily: SEMI, fontSize: 28, lineHeight: 34, color: forestPop.leaf },
  grow: { flex: 1, minWidth: 0 },
  line: { fontSize: 14, lineHeight: 20 },
});
