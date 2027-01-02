/**
 * ROMAN-LOGS-M: where a new box stands in the chat. Every other answer goes to the end of the list, as before; a box that is
 * taller than the room opens at its top, and "More below" stands over the box to type in until its buttons are in sight. While a
 * finger works in a box, the list does not move under it.
 */
import React, { useCallback, useEffect, useRef, useState, type RefObject } from 'react';
import { Pressable, StyleSheet, Text, View, type FlatList, type LayoutChangeEvent, type NativeScrollEvent, type NativeSyntheticEvent } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import type { RomanMessage } from '../../../api/romanApi';
import { useTheme } from '../../../theme/useTheme';
import { typography } from '../../../theme/tokens';

/** Under the buttons of a box that ends the list: its own padding, the row's and the list's. */
const UNDER_BUTTONS = 44;
/** Under the box itself: the row's padding and the list's. */
const UNDER_BOX = 24;

export function useLogBoxPlace({ list, last, toEnd, isStill }: {
  list: RefObject<FlatList<RomanMessage> | null>; last: RomanMessage | undefined; toEnd: () => void; isStill: boolean;
}) {
  const at = useRef({ offset: 0, room: 0, all: 0 });
  const touched = useRef(false);
  const [isMoreBelow, setMoreBelow] = useState(false);
  const box = last?.logBox && (last.logBox.state === 'waiting' || last.logBox.state === 'part') ? last : undefined;
  const waiting = useRef(box);
  waiting.current = box;

  const look = useCallback(() => {
    const { offset, room, all } = at.current;
    setMoreBelow(!!waiting.current && room > 0 && all - room - offset > UNDER_BUTTONS);
  }, []);
  useEffect(look, [look, box]);

  const height = useRef(0);
  const settle = useCallback(() => {
    // A box that fits the room ends the list, as every other answer; a taller one stands with its top at the top of the room.
    if (waiting.current && height.current + UNDER_BOX > at.current.room) list.current?.scrollToItem({ item: waiting.current, viewPosition: 0, animated: !isStill });
    else toEnd();
  }, [list, toEnd, isStill]);
  const seen = useRef<string | undefined>(undefined);
  const isSheet = useRef(false);

  return {
    isMoreBelow,
    /** A message came, or a send began or ended. What the finger did to a box holds until the next message. */
    onNew: () => {
      if (last?.id !== seen.current) touched.current = false;
      seen.current = last?.id;
      if (!touched.current) settle();
    },
    /** The box has its height now: only from here on can the list go to its top. */
    onPlaced: useCallback((id: string, tall: number) => {
      if (waiting.current?.id !== id) return;
      height.current = tall;
      if (!touched.current) requestAnimationFrame(settle);
    }, [settle]),
    /** The list does not know the box's place yet: to the end, and to its top once it stands (onPlaced). */
    onNoPlace: toEnd,
    onTouched: useCallback(() => { touched.current = true; }, []),
    onSheet: useCallback((isOpen: boolean) => { isSheet.current = isOpen; }, []),
    /** The keyboard came up for a number or a food of the box, not for the chat's own words. */
    isInBox: () => isSheet.current,
    onDrag: () => { if (waiting.current) touched.current = true; },
    onContentSizeChange: (_w: number, h: number) => {
      at.current.all = h;
      if (!touched.current) settle();
      look();
    },
    /** The room grew or shrank. `follows`: the keyboard is up, and the list follows its latest message. */
    onLayout: (e: LayoutChangeEvent, follows: boolean) => {
      at.current.room = e.nativeEvent.layout.height;
      if (!touched.current && (follows || waiting.current)) settle();
      look();
    },
    onScroll: (e: NativeSyntheticEvent<NativeScrollEvent>) => {
      const { contentOffset, contentSize, layoutMeasurement } = e.nativeEvent;
      at.current = { offset: contentOffset.y, room: layoutMeasurement.height, all: contentSize.height };
      look();
    },
    goToEnd: () => { touched.current = true; list.current?.scrollToEnd({ animated: !isStill }); },
  };
}

export function MoreBelow({ onPress }: { onPress: () => void }) {
  const { semanticColors: sc } = useTheme();
  return (
    <View style={styles.over} pointerEvents="box-none">
      <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel="More below" accessibilityHint="Goes to Confirm" testID="roman-more-below"
        style={({ pressed }) => [styles.bar, { backgroundColor: sc.bgPrimary, borderTopColor: sc.border }, pressed && styles.pressed]}>
        <Text style={[styles.words, { color: sc.accentText }]}>More below</Text>
        <Ionicons name="arrow-down" size={18} color={sc.accentText} />
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  over: { position: 'absolute', left: 0, right: 0, bottom: 0 },
  bar: { minHeight: 52, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 10, borderTopWidth: 1 },
  pressed: { opacity: 0.8 },
  words: { fontFamily: typography.micro.fontFamily, fontSize: 16, lineHeight: 22 },
});
