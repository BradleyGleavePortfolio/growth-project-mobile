/**
 * KeyboardAvoidingView (ANDROID-KEYBOARD-M): the app's one keyboard view. Import it from here, never from
 * react-native (keyboardSafeSheets.test.tsx fails a file that does).
 *
 * iPhone: React Native's own view with behavior "padding", as every screen and sheet passed before. The caller's
 * keyboardVerticalOffset (useScreenAreaKeyboardOffset) counts the offline band there.
 *
 * Android: the app draws edge to edge (Expo 56, React Native 0.85), so neither the screen nor a Modal's own window
 * shrinks for the keyboard; both only hear how far up it reaches. This view pads its bottom by the part of it the
 * keyboard covers. It asks for its real place (measure, from the top of the screen or of the Modal, both of which start
 * at the top edge), so a native header, a top bar or the offline band above it is counted and no caller works out an
 * Android offset. React Native 0.85's own view is not used there: on hide it reads the event as a keyboard at the
 * bottom bar and leaves a gap the height of the two system bars (fixed in 0.86). With no keyboard the caller's style is
 * passed on untouched, so nothing moves at rest.
 */
import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Keyboard,
  KeyboardAvoidingView as NativeKeyboardAvoidingView,
  Platform,
  StyleSheet,
  View,
  type KeyboardAvoidingViewProps,
  type StyleProp,
  type ViewStyle,
} from 'react-native';

export type KeyboardViewProps = Omit<KeyboardAvoidingViewProps, 'behavior' | 'contentContainerStyle' | 'onLayout'>;

export function KeyboardAvoidingView(props: KeyboardViewProps): React.ReactElement {
  if (Platform.OS === 'android') return <AndroidKeyboardView {...props} />;
  return <NativeKeyboardAvoidingView {...props} behavior="padding" />;
}

/**
 * For a list or scroll view that lifts itself on iPhone (automaticallyAdjustKeyboardInsets, which Android ignores):
 * the Android half only. On iPhone it adds nothing, not even a view; nor on Android with `enabled` false (fixed for the
 * life of the page: it decides whether the view is there).
 */
export function AndroidKeyboardSpace({ children, style, enabled = true }: { children: React.ReactNode; style?: StyleProp<ViewStyle>; enabled?: boolean }): React.ReactElement {
  if (Platform.OS !== 'android' || !enabled) return <>{children}</>;
  return <AndroidKeyboardView style={[styles.fill, style]}>{children}</AndroidKeyboardView>;
}

function AndroidKeyboardView({ enabled = true, keyboardVerticalOffset: _iphoneOnly, style, children, ...rest }: KeyboardViewProps) {
  const view = useRef<View>(null);
  // The keyboard's top edge, from the top of the screen; null while it is down. Read at mount too: a sheet can open
  // with the keyboard already up, and Android sends no second event for it.
  const keyboardTop = useRef<number | null>(Keyboard.metrics()?.screenY ?? null);
  const [covered, setCovered] = useState(0); // below 0: it ends above the keyboard
  const update = useCallback(() => {
    const top = keyboardTop.current;
    if (top === null) {
      setCovered(0);
      return;
    }
    view.current?.measure((_x, _y, _width, height, _pageX, pageY) => setCovered(pageY + height - top));
  }, []);
  useEffect(() => {
    const shown = Keyboard.addListener('keyboardDidShow', (e) => {
      keyboardTop.current = e?.endCoordinates?.screenY ?? null;
      update();
    });
    const hidden = Keyboard.addListener('keyboardDidHide', () => {
      keyboardTop.current = null;
      update();
    });
    // The keyboard can come or go between the first drawing and this listening.
    const now = Keyboard.metrics()?.screenY ?? null;
    if (now !== keyboardTop.current) {
      keyboardTop.current = now;
      update();
    }
    return () => {
      shown.remove();
      hidden.remove();
    };
  }, [update]);
  return (
    <View {...rest} ref={view} onLayout={update} style={enabled && covered > 0 ? [style, { paddingBottom: covered }] : style}>
      {children}
    </View>
  );
}

const styles = StyleSheet.create({ fill: { flex: 1 } });
