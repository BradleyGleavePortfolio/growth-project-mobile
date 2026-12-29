/**
 * TIME-PICKERS-M: the one part with which a day or an hour is picked by tapping, with the phone's own calendar and wheels.
 *
 * It opens in the page, right under what was tapped. The page holds it: one is open at a time, a tap on the same button closes
 * it. Every turn is picked at once; only Done, or the page, closes it. An iPhone sends a dismiss as each turn ends: that
 * changes nothing. A day and an hour are those of the phone's own clock: no zone is ever handed over. As it opens it gives one
 * light tick (its button gives none), sends the keyboard away and moves the page, whose scroll view it finds by itself, as far
 * as it must for the tapped button and Done to be both in sight. Android shows its own window, which closes with any answer.
 * A page that draws one picker in one place for two times of the same mode gives it a `key` for each: without one the second
 * opens with no tick, no fade and no look at the page.
 */
import React, { useLayoutEffect, useRef, useState } from 'react';
import { AccessibilityInfo, Animated, Keyboard, Platform, useWindowDimensions, View, type HostInstance, type LayoutChangeEvent, type ScrollView } from 'react-native';
import DateTimePicker from '@react-native-community/datetimepicker';
import { useTheme } from '../../theme/ThemeProvider';
import { layout, spacing } from '../../theme/tokens';
import { PrimaryButton, TextLink } from '../buttons/PrimaryButton';
import { HapticService } from '../haptics/haptics.service';
import { placeOnPage } from '../layout/keepInView';

export interface PhonePickerProps {
  mode: 'day' | 'time';
  value: Date;
  minDay?: Date; // the first and the last day of the calendar; an hour has neither
  maxDay?: Date;
  onPicked: (date: Date) => void;
  onClose: () => void;
  doneButton?: boolean; // Done as the forest button, where no other stands (a sheet)
  testID?: string; // of the phone's own part; Done is `${testID}-done`
}

const CALENDAR_FROM = 360; // a narrower window has no room for the phone's calendar
const FADE_MS = 150;
export const SECOND_TAP_MS = 400; // two taps on Done closer than this are one
const EDGE = spacing.md; // the room left over the tapped button and under Done
const TAPPED = 2 * layout.touchMin + spacing.sm; // a tapped row is not higher; what stands over it is not the button

type Page = ScrollView & HostInstance & { getInnerViewRef: () => HostInstance };

/** The page moves no further than it must for both to be in sight; if they have no room together, the button stays. */
export function bringInSight(box: HostInstance | null) {
  let page = box?.parentElement as HostInstance | null | undefined;
  while (page && !('getInnerViewRef' in page)) page = page.parentElement as HostInstance | null;
  const area = page as unknown as Page | null;
  const own = placeOnPage(area, box);
  if (!area || !box || !own) return;
  let first = box;
  while (!first.previousElementSibling && first.parentElement && first.parentElement !== area.getInnerViewRef()) first = first.parentElement as HostInstance;
  const over = placeOnPage(area, first.previousElementSibling as HostInstance | null);
  const top = Math.max(over?.top ?? own.top, own.top - TAPPED) - EDGE;
  const now = area.scrollTop;
  const to = Math.max(0, Math.min(top, Math.max(now, own.top + own.height + EDGE - area.clientHeight)));
  if (Math.abs(to - now) < 1) return;
  void AccessibilityInfo.isReduceMotionEnabled().then((reduced) => area.scrollTo({ y: to, animated: !reduced }));
}

export function PhonePicker({ mode, value, minDay, maxDay, onPicked, onClose, doneButton, testID }: PhonePickerProps): React.ReactElement {
  const { semanticColors: sc } = useTheme();
  const { width } = useWindowDimensions();
  const [shown] = useState(() => new Animated.Value(0));
  const box = useRef<View>(null);
  const height = useRef(0);
  const doneAt = useRef(0);
  // Android opens its window anew, and forgets the day a person stands on, when it is handed other functions: these stay the same.
  const page = useRef({ onPicked, onClose });
  useLayoutEffect(() => { page.current = { onPicked, onClose }; });
  const [answers] = useState(() => ({ onValueChange: (_e: unknown, date: Date) => { page.current.onPicked(date); page.current.onClose(); }, onDismiss: () => page.current.onClose() }));

  useLayoutEffect(() => {
    height.current = 0;
    shown.setValue(0);
    void HapticService.selection();
    void AccessibilityInfo.isReduceMotionEnabled().then((reduced) => {
      if (reduced) shown.setValue(1);
      else Animated.timing(shown, { toValue: 1, duration: FADE_MS, useNativeDriver: true }).start();
    });
    const late = Keyboard.isVisible() ? Keyboard.addListener('keyboardDidHide', () => { late?.remove(); bringInSight(box.current); }) : null;
    Keyboard.dismiss();
    return () => late?.remove();
  }, [mode, shown]);

  // The phone tells the size of its own part a moment after the page is laid out: each time it is higher, the page is looked at.
  const grown = ({ nativeEvent }: LayoutChangeEvent) => {
    if (nativeEvent.layout.height <= height.current) return;
    height.current = nativeEvent.layout.height;
    if (!Keyboard.isVisible()) bringInSight(box.current);
  };
  const done = () => {
    if (Date.now() - doneAt.current >= SECOND_TAP_MS) onClose();
    doneAt.current = Date.now();
  };

  const day = mode === 'day' ? { mode: 'date' as const, minimumDate: minDay, maximumDate: maxDay } : { mode: 'time' as const };
  if (Platform.OS !== 'ios') {
    return <DateTimePicker {...day} value={value} display="default" {...answers} testID={testID} />;
  }
  const calendar = mode === 'day' && width >= CALENDAR_FROM;
  return (
    <View ref={box} collapsable={false} onLayout={grown} testID={testID ? `${testID}-box` : undefined}>
      <Animated.View style={{ opacity: shown }}>
        <DateTimePicker key={mode} {...day} value={value} locale="en-US" onValueChange={(_e, date) => onPicked(date)} testID={testID}
          {...(calendar ? { display: 'inline', accentColor: sc.accent } : { display: 'spinner' })} {...(mode === 'time' ? { minuteInterval: 5 } : null)}
          style={{ maxWidth: '100%', alignSelf: 'center' }} />
        {doneButton ? <PrimaryButton label="Done" haptic={false} onPress={done} style={{ marginTop: spacing.sm }} testID={testID ? `${testID}-done` : undefined} />
          : <TextLink label="Done" tone="accent" underline={false} align="end" onPress={done} testID={testID ? `${testID}-done` : undefined} />}
      </Animated.View>
    </View>
  );
}
