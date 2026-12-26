/**
 * TourStory - full, quiet pages from Roman, one at a time (TOUR-STORIES-M; sheet 49, panels 1 to 4; owner #203-E166, #203-E208).
 * It draws the pages it is given, with Next on each, Start on the last and Skip on all. Who reads, when they come and what the
 * account remembers is the business of whoever puts it there (TourHost for a client): `onDone` and `onSkip` tell. It fills its
 * parent, and what lies behind it is the parent's to hide from a screen reader. The words are in tour/tourTips.ts.
 */
import React, { useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, Animated, Keyboard, Platform, ScrollView, StyleSheet, Text, View } from 'react-native';
import RomanAvatar from '../roman/RomanAvatar';
import { useStatusBarBandWhile } from '../StatusBarBand';
import { SkipSheet } from './TourTip';
import { useReducedMotion } from '../../hooks/useReducedMotion';
import { useTheme } from '../../theme/ThemeProvider';
import { typography, withAlpha } from '../../theme/tokens';
import { PrimaryButton, TextLink } from '../../ui/buttons/PrimaryButton';
import { footerBottomPadding, useScreenInsets } from '../../ui/layout/Screen';
import type { StoryPage } from '../../tour/tourTips';

export const STORY_FADE_MS = 200;
/** A page takes no tap for this long: the second of two quick ones, or a finger on its way to what stood there before. */
export const REST_MS = 400;
const SILENT = { accessibilityElementsHidden: true, importantForAccessibility: 'no-hide-descendants' } as const;

export default function TourStory({ pages, onDone, onSkip }: { pages: StoryPage[]; onDone: () => void; onSkip: () => void }): React.ReactElement {
  const { semanticColors: sc } = useTheme();
  const insets = useScreenInsets();
  const reduced = useReducedMotion();
  const [at, setAt] = useState(0);
  const [asking, setAsking] = useState(false);
  const resting = useRef(true);
  useStatusBarBandWhile(sc.surface.forestBand, true, true);
  useEffect(() => { Keyboard.dismiss(); }, []); // of a page behind, a chat for one
  useEffect(() => {
    resting.current = true;
    const timer = setTimeout(() => { resting.current = false; }, REST_MS);
    return () => clearTimeout(timer);
  }, [at]);
  const last = at === pages.length - 1;
  const onNext = () => {
    if (resting.current) return;
    if (last) onDone();
    else setAt(at + 1);
  };
  return (
    <View testID="tour-story" accessibilityViewIsModal style={[styles.ground, { backgroundColor: sc.surface.forestBand, paddingTop: insets.top }]}>
      <Page key={at} page={pages[at]} count={`${at + 1} of ${pages.length}`} reduced={reduced} />
      <View style={[styles.foot, { paddingBottom: footerBottomPadding(insets.bottom) }]}>
        <View testID="tour-story-dots" style={styles.dots} {...SILENT}>
          {pages.map((page, i) => (
            <View key={page.title} style={[styles.dot, i === at ? { backgroundColor: sc.data.leaf } : { backgroundColor: sc.textOnMastheadMuted, opacity: 0.5 }]} />
          ))}
        </View>
        <PrimaryButton label={last ? 'Start' : 'Next'} tone="cream" haptic={false} onPress={onNext} testID="tour-story-next" />
        <TextLink label="Skip" tone="onForest" onPress={() => setAsking(true)} labelStyle={styles.skip} testID="tour-story-skip" />
      </View>
      <SkipSheet visible={asking} onSkip={onSkip} onClose={() => setAsking(false)} />
    </View>
  );
}

/** What changes from page to page. It scrolls on a small phone with large text; the foot never does. */
function Page({ page, count, reduced }: { page: StoryPage; count: string; reduced: boolean }): React.ReactElement {
  const { semanticColors: sc } = useTheme();
  const title = useRef<Text>(null);
  const [fade] = useState(() => new Animated.Value(reduced ? 1 : 0));
  useEffect(() => {
    if (reduced) fade.setValue(1);
    else Animated.timing(fade, { toValue: 1, duration: STORY_FADE_MS, useNativeDriver: true }).start();
  }, [fade, reduced]);
  useEffect(() => {
    if (Platform.OS !== 'web' && title.current) AccessibilityInfo.sendAccessibilityEvent(title.current, 'focus');
  }, []);
  return (
    <ScrollView testID="tour-story-words" style={styles.words} contentContainerStyle={styles.middle} alwaysBounceVertical={false}>
      <Animated.View testID="tour-story-page" style={[styles.page, { opacity: fade }]}>
        <View testID="tour-story-face" {...SILENT}><RomanAvatar size={72} /></View>
        <Text testID="tour-story-count" accessibilityLabel={`Page ${count}`} style={[typography.eyebrow, { color: sc.textOnMastheadMuted }]}>{count}</Text>
        <Text ref={title} testID="tour-story-title" accessibilityRole="header" maxFontSizeMultiplier={1.4} style={[typography.h1, styles.centred, styles.title, { color: sc.textOnAccent }]}>
          {page.title}
        </Text>
        <Text testID="tour-story-body" style={[typography.body, styles.centred, styles.body, { color: withAlpha(sc.textOnAccent, 0.86) }]}>{page.body}</Text>
      </Animated.View>
    </ScrollView>
  );
}

const SIDE = 28; // the drawing's own side space on a page without a paper
const styles = StyleSheet.create({
  ground: { position: 'absolute', top: 0, right: 0, bottom: 0, left: 0 },
  words: { flex: 1 },
  middle: { flexGrow: 1, justifyContent: 'center', paddingHorizontal: SIDE, paddingVertical: 16 },
  page: { alignItems: 'center', gap: 14 },
  centred: { textAlign: 'center' },
  title: { fontFamily: typography.h3.fontFamily, fontWeight: typography.h3.fontWeight },
  body: { lineHeight: 23, maxWidth: 330 },
  foot: { paddingHorizontal: SIDE, paddingTop: 8, gap: 6 },
  dots: { flexDirection: 'row', alignSelf: 'center', gap: 6 },
  skip: { fontFamily: typography.bodyMd.fontFamily, fontWeight: typography.bodyMd.fontWeight },
  dot: { width: 7, height: 7, borderRadius: 4 },
});
