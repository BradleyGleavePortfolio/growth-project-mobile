/**
 * Screen: the one page wrapper for client screens (DS-PRIMITIVES-133, B13,
 * B28, B39). Insets come from react-native-safe-area-context (Android
 * edge-to-edge included) plus breathing room under the status bar; the
 * footer is pinned above the gesture bar and rises with the keyboard.
 */
import React, { useCallback, useContext } from 'react';
import {
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  View,
  type RefreshControlProps,
  type ScrollViewProps,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { SafeAreaInsetsContext } from 'react-native-safe-area-context';
import { useTheme } from '../../theme/ThemeProvider';
import { layout } from '../../theme/tokens';
import { useScreenAreaKeyboardOffset, useWindowInsets } from './ScreenArea';
import { AndroidKeyboardSpace, KeyboardAvoidingView } from './KeyboardAvoidingView';
import { useFieldInView, type useListInPlace } from './keepInView';

export type ScreenEdge = 'top' | 'bottom';

const NO_INSETS = { top: 0, bottom: 0, left: 0, right: 0 };

/** Insets without requiring a provider (tests and previews render without one). */
export function useScreenInsets() {
  return useContext(SafeAreaInsetsContext) ?? NO_INSETS;
}

/** Bottom padding for a pinned footer: never flush with a device edge. */
export function footerBottomPadding(insetBottom: number): number {
  return Math.max(insetBottom, layout.footerBottomMin) + layout.footerBottomGap;
}

export interface ScreenProps {
  children?: React.ReactNode;
  /** Which device insets this screen owns. Tab roots: ['top']. Under a stack header: ['bottom'] or []. */
  edges?: readonly ScreenEdge[];
  scroll?: boolean; // default true; false renders a fixed column
  header?: React.ReactNode; // above the scroll area (ScreenTopBar)
  footer?: React.ReactNode; // pinned: one PrimaryButton and at most one TextLink
  keyboardAware?: boolean; // footer rises with the keyboard (default true)
  /**
   * A page with a field in its scroll area and no footer, or one that stays put (keyboardAware false): the scroll area
   * alone ends at the keyboard, so the field in use and what is under it can be reached; the rest of the page stays.
   */
  scrollClearsKeyboard?: boolean;
  centerContent?: boolean; // vertically centred content (prototype 00, 03)
  refreshControl?: React.ReactElement<RefreshControlProps>;
  contentStyle?: StyleProp<ViewStyle>;
  style?: StyleProp<ViewStyle>;
  /** For a page where something opens over a list in use: `page` of useListInPlace (keepInView.ts); scroll only. */
  inPlace?: ReturnType<typeof useListInPlace>['page'];
  /** The scroll area, for a screen that must bring one of its own items into view (scroll only). */
  scrollRef?: React.Ref<ScrollView>;
  /** What the scroll area tells a page that looks where its parts stand (useInSight, useSearchOnTop); with keyboardAware off. */
  scrollArea?: Pick<ScrollViewProps, 'onLayout' | 'onContentSizeChange' | 'onScroll' | 'onScrollBeginDrag' | 'onScrollEndDrag'>;
  /** Drawn inside a <Modal>: its top edge is the window's and its keyboard view counts no band (OFFLINE-BAND-ROOT-M). */
  inModal?: boolean;
  testID?: string;
}

export function Screen({
  children,
  edges = ['top', 'bottom'],
  scroll = true,
  header,
  footer,
  keyboardAware = true,
  scrollClearsKeyboard,
  centerContent = false,
  refreshControl,
  contentStyle,
  style,
  inPlace,
  scrollRef,
  scrollArea,
  inModal = false,
  testID,
}: ScreenProps): React.ReactElement {
  const { semanticColors: sc } = useTheme();
  const insets = useScreenInsets();
  // OFFLINE-BAND-ROOT-M: under the screen area the top inset is 0 while the offline band shows; a Modal draws from the
  // window's top over the band, so a Screen in one takes the window's. The keyboard view adds the area's place.
  const keyboardOffset = useScreenAreaKeyboardOffset();
  const windowInsets = useWindowInsets();
  const top = edges.includes('top') ? (inModal ? windowInsets.top : insets.top) + layout.statusBarGap : 0;
  const ownsBottom = edges.includes('bottom');
  // Without a footer the content itself clears the gesture bar.
  const contentBottom = !footer && ownsBottom ? footerBottomPadding(insets.bottom) : layout.gutter;

  const content = [styles.content, centerContent && styles.centered, { paddingBottom: contentBottom }, contentStyle];

  // A footer that rises shortens the page: on an iPhone the box in use then comes over it (KEYBOARD-COACH-2-M).
  const rises = keyboardAware && !!footer;
  const follows = rises && Platform.OS === 'ios'; // any other page keeps its scroll area as it was
  const { ref: ownRef, ...fieldInView } = useFieldInView();
  const bothRefs = useCallback((area: ScrollView | null) => {
    ownRef.current = area;
    if (typeof scrollRef === 'function') scrollRef(area);
    else if (scrollRef) scrollRef.current = area;
  }, [ownRef, scrollRef]);

  const body = scroll ? (
    <AndroidKeyboardSpace enabled={!!scrollClearsKeyboard}><ScrollView
      {...(follows ? fieldInView : scrollArea)}
      ref={follows ? bothRefs : scrollRef}
      automaticallyAdjustKeyboardInsets={scrollClearsKeyboard}
      testID={testID ? `${testID}-scroll` : undefined}
      {...(inPlace ? { ...inPlace, onScroll: (e: Parameters<typeof inPlace.onScroll>[0]) => { (follows ? fieldInView : scrollArea)?.onScroll?.(e); inPlace.onScroll(e); } } : null)}
      style={styles.fill}
      contentContainerStyle={content}
      keyboardShouldPersistTaps="handled"
      keyboardDismissMode="interactive"
      showsVerticalScrollIndicator={false}
      refreshControl={refreshControl}
    >
      {children}
    </ScrollView></AndroidKeyboardSpace>
  ) : (
    <View testID={testID ? `${testID}-scroll` : undefined} style={[styles.fill, content]}>
      {children}
    </View>
  );

  const footerBottom = ownsBottom ? footerBottomPadding(insets.bottom) : layout.gutter;
  const footerView = footer ? (
    <View testID={testID ? `${testID}-footer` : undefined} style={[styles.footer, { paddingBottom: footerBottom }]}>
      {footer}
    </View>
  ) : null;

  const inner = (<>{header}{body}{footerView}</>);

  return (
    <View
      testID={testID}
      style={[
        styles.root,
        { backgroundColor: sc.bgPrimary, paddingTop: top, paddingLeft: insets.left, paddingRight: insets.right },
        style,
      ]}
    >
      {rises ? (
        <KeyboardAvoidingView
          style={styles.fill}
          keyboardVerticalOffset={inModal ? 0 : keyboardOffset}
        >
          {inner}
        </KeyboardAvoidingView>
      ) : (
        inner
      )}
    </View>
  );
}

export interface ScreenTopBarProps {
  onBack?: () => void;
  backLabel?: string;
  /** Right-hand slot, e.g. <TextLink label="Finish later" size="small" />. */
  trailing?: React.ReactNode;
  /** A fixed title between Back and the trailing slot; it never scrolls (LS-913R3 B1, C7 consent). */
  title?: React.ReactNode;
  /** On a forest ground the chevron is light; the page lays the ground under the bar (COACH-BUILDER-C-M). */
  onDark?: boolean;
  testID?: string;
}

/** Back chevron (44 pt) and an optional trailing text action, on the page gutter. */
export function ScreenTopBar({ onBack, backLabel = 'Back', trailing, title, onDark = false, testID }: ScreenTopBarProps): React.ReactElement {
  const { semanticColors: sc } = useTheme();
  return (
    <View style={styles.topBar} testID={testID}>
      {onBack ? (
        <Pressable
          onPress={onBack}
          accessibilityRole="button"
          accessibilityLabel={backLabel}
          hitSlop={8}
          testID={testID ? `${testID}-back` : undefined}
          style={({ pressed }) => [styles.back, pressed && styles.pressed]}
        >
          <Ionicons name="chevron-back" size={22} color={onDark ? sc.textOnAccent : sc.textPrimary} />
        </Pressable>
      ) : (
        <View style={styles.back} />
      )}
      {title ? <View style={styles.title}>{title}</View> : null}
      {trailing ? <View style={styles.trailing}>{trailing}</View> : title ? <View style={styles.back} /> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  fill: { flex: 1 },
  content: { flexGrow: 1, paddingHorizontal: layout.gutter },
  centered: { justifyContent: 'center' },
  footer: {
    paddingHorizontal: layout.gutter,
    paddingTop: layout.footerTopGap,
    gap: layout.footerItemGap,
  },
  topBar: {
    minHeight: layout.touchMin,
    paddingHorizontal: layout.gutter - 8,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  // The chevron glyph sits about 2 pt inside its box, so 16 + 6 + 2 lands on the 24 pt gutter.
  back: { width: layout.touchMin, height: layout.touchMin, justifyContent: 'center', paddingLeft: 6 },
  trailing: { flexShrink: 1, alignItems: 'flex-end', paddingRight: 8 },
  title: { flex: 1, alignItems: 'center' },
  pressed: { opacity: 0.6 },
});
