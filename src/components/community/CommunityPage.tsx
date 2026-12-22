/**
 * COMMUNITY-C-M: one page of the client's Community stack, as #1132 built Messages, New message and Classroom: the shared
 * deep bar with the page's title and Back (communityBack), the status band in the same green while the page is in front,
 * and the page below. Every state of a page returns this same element, so the bar stays in place from one to the next.
 */
import React from 'react';
import { StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useNavigation, type NavigationProp, type ParamListBase } from '@react-navigation/native';
import ThreadHeader from './ThreadHeader';
import { ForestStatusBar } from '../StatusBarBand';
import { communityBack } from '../../screens/community/communityBack';
import { useTheme } from '../../theme/useTheme';
import { forestPop as fp } from '../../theme/tokens';

export default function CommunityPage({ title, headerTestID, testID, children }: {
  title: string;
  headerTestID: string;
  testID?: string;
  children: React.ReactNode;
}): React.ReactElement {
  const navigation = useNavigation<NavigationProp<ParamListBase>>();
  const { semanticColors } = useTheme();
  return (
    <SafeAreaView style={[styles.flex, { backgroundColor: fp.deep }]} edges={['top']} testID={testID}>
      <ForestStatusBar />
      <ThreadHeader tone="deep" title={title} onBack={() => communityBack(navigation)} testID={headerTestID} />
      <View style={[styles.flex, { backgroundColor: semanticColors.bgPrimary }]}>{children}</View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({ flex: { flex: 1 } });
