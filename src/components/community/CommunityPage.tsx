/**
 * COMMUNITY-C-M: one page of the client's Community stack, as #1132 built Messages, New message and Classroom: the shared
 * deep bar with the page's title and Back (communityBack), the status band in the same green while the page is in front,
 * and the page below. Every state of a page returns this same element, so the bar stays in place from one to the next.
 * The keyboard view stands right under the safe area and holds the bar too: on iPhone it counts its place from its parent,
 * so under the bar it would miss the strip and the bar, and the keyboard would cover a page's text box by as much.
 */
import React from 'react';
import { StyleSheet } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useNavigation, type NavigationProp, type ParamListBase } from '@react-navigation/native';
import ThreadHeader from './ThreadHeader';
import { ForestStatusBar } from '../StatusBarBand';
import { communityBack } from '../../screens/community/communityBack';
import { useTheme } from '../../theme/useTheme';
import { forestPop as fp } from '../../theme/tokens';
import { KeyboardAvoidingView } from '../../ui/layout/KeyboardAvoidingView';
import { useScreenAreaKeyboardOffset } from '../../ui/layout/ScreenArea';

export default function CommunityPage({ title, subtitle, trailing, headerTestID, testID, children }: {
  title: string;
  /** LEADERBOARD-M: a line under the title, and a button at the bar's right end. Either one draws the bar of a chat
   * (ThreadHeader voiceB); with neither the bar is as it was. */
  subtitle?: string;
  trailing?: React.ReactNode;
  headerTestID: string;
  testID?: string;
  children: React.ReactNode;
}): React.ReactElement {
  const navigation = useNavigation<NavigationProp<ParamListBase>>();
  const { semanticColors } = useTheme();
  const keyboardOffset = useScreenAreaKeyboardOffset();
  return (
    <SafeAreaView style={[styles.flex, { backgroundColor: fp.deep }]} edges={['top']} testID={testID}>
      <ForestStatusBar />
      <KeyboardAvoidingView style={[styles.flex, { backgroundColor: semanticColors.bgPrimary }]} keyboardVerticalOffset={keyboardOffset}>
        <ThreadHeader tone="deep" title={title} subtitle={subtitle} trailing={trailing} voiceB={!!(subtitle || trailing)}
          onBack={() => communityBack(navigation)} testID={headerTestID} />
        {children}
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({ flex: { flex: 1 } });
