import React, { useCallback } from 'react';
import { BackHandler, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect, useNavigation, type NavigationProp, type ParamListBase } from '@react-navigation/native';
import HapticPressable from '../../components/HapticPressable';
import { FitText } from '../../ui/text/FitText';
import { chatOpensSpaces, openSpaces } from '../../navigation/coachInbox';
import { coachInboxB, layout } from '../../theme/tokens';
import { inboxB } from './inboxStyleB';

/**
 * CLIENT-MESSAGES-ROW-M-2: the title of the list of client chats, on both lists. While the Messages tab opens the
 * community home (chatOpensSpaces), that home's own arrow stands at its left and leads there (openSpaces), and so does
 * Android's own Back while the list is in front. Else the title alone, as before.
 */
export function InboxTitle(): React.ReactElement {
  return chatOpensSpaces() ? <TitleWithBack /> : <Text style={inboxB.title}>Messages</Text>;
}

function TitleWithBack(): React.ReactElement {
  const navigation = useNavigation<NavigationProp<ParamListBase>>();
  useFocusEffect(
    useCallback(() => {
      const sub = BackHandler.addEventListener('hardwareBackPress', () => {
        openSpaces(navigation);
        return true;
      });
      return () => sub.remove();
    }, [navigation]),
  );
  return (
    <View style={styles.row}>
      <HapticPressable intent="light" onPress={() => openSpaces(navigation)} accessibilityRole="button" accessibilityLabel="Back" style={styles.back} testID="messages-back">
        <Ionicons name="arrow-back" size={24} color={coachInboxB.ink} />
      </HapticPressable>
      {/* Large text: the title takes a line of its own under the arrow, and shrinks only when the word is wider than that. */}
      <FitText room={(w) => w - 2 * layout.gutter} style={inboxB.title}>Messages</FitText>
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', maxWidth: '100%' },
  back: { width: layout.touchMin, height: layout.touchMin, justifyContent: 'center' },
});
