/**
 * CRISIS-LINE-CALL-M (alm-e159): the one home of the three crisis addresses, their labels and what opens them. Used by
 * Roman's buttons (RomanCrisisActions), the words of the 911 / 988 lines, and the alerts that hold a line.
 *   - crisisWords(text): a text's props for its own Text, with "call 911" and "call or text 988" as links. The bytes stay;
 *     a text without the phrases comes back as it is. A plain function, so no part with a telling name stands in the tree.
 *     That Text has no padding or border of its own: a phone looks up the touched letter without them, so a finger on 911
 *     would open 988. They go on a View around it.
 *   - crisisAlert(title, message): the alert as before, and the numbers as buttons only when the message holds a line.
 * Who pressed is never sent, counted or logged. A phone that cannot call leaves the numbers readable and says nothing.
 */
import React from 'react';
import { Alert, Linking, Platform, Text, type AccessibilityActionEvent, type AlertButton } from 'react-native';
import { logger } from '../utils/logger';

/** Each number action: its label, what a screen reader says ("nine one one", never a whole number), and where it opens. */
export const DIAL = {
  call_911: { label: 'Call 911', spoken: 'Call 9 1 1', url: 'tel:911' },
  call_988: { label: 'Call 988', spoken: 'Call 988', url: 'tel:988' },
  text_988: { label: 'Text 988', spoken: 'Text 988', url: 'sms:988' },
} as const;
type Dial = keyof typeof DIAL;

export function openDial(url: string): void {
  Linking.openURL(url).catch(() => logger.warn('roman.crisis_action_open_failed', url.split(':')[0]));
}

const DOUBLE_TAP_MS = 700;
let last = { what: '', at: 0 };
/** The second tap of a quick two does nothing. Another number, or a clock that was set back, is never held up. */
function once(what: string, run: () => void): void {
  const at = Date.now();
  if (last.what === what && at >= last.at && at - last.at < DOUBLE_TAP_MS) return;
  last = { what, at };
  run();
}
const dial = (code: Dial) => once(code, () => openDial(DIAL[code].url));
const button = (code: Dial): AlertButton => ({ text: DIAL[code].label, onPress: () => dial(code) });

/** The two phrases as the lines have them: the first is one number to call, the second a choice. */
const PHRASE = /\b(call 911|call or text 988)\b/i;
const pressPhrase = (phrase: string) => (phrase.endsWith('911')
  ? dial('call_911')
  : once('988', () => Alert.alert('', undefined, [button('call_988'), button('text_988'), { text: 'Cancel', style: 'cancel' }])));

export function crisisWords(text: string): { children: React.ReactNode; accessibilityLabel?: string } {
  const parts = text.split(PHRASE); // every second part is a phrase
  if (parts.length === 1) return { children: text };
  return {
    accessibilityLabel: text.replace(/\b911\b/g, '9 1 1'),
    children: parts.map((part, i) => (i % 2 === 0 ? part : (
      <Text key={i} accessibilityRole="link" onPress={() => pressPhrase(part)} style={{ textDecorationLine: 'underline' }}>{part}</Text>
    ))),
  };
}

/** `Alert.alert(title, message)`; with a line in the message the numbers come first and OK last (Android has room for three). */
export function crisisAlert(title: string, message: string): void {
  if (!PHRASE.test(message)) return Alert.alert(title, message);
  const codes: Dial[] = Platform.OS === 'android' ? ['call_911', 'call_988'] : ['call_911', 'call_988', 'text_988'];
  Alert.alert(title, message, [...codes.map(button), { text: 'OK', style: 'cancel' }]);
}

/** For a notice that is one button to a screen reader, so its links cannot be reached: the three as its actions. */
export const DIAL_ACTIONS = {
  accessibilityActions: (Object.keys(DIAL) as Dial[]).map((name) => ({ name, label: DIAL[name].spoken })),
  onAccessibilityAction: ({ nativeEvent: { actionName } }: AccessibilityActionEvent) => { if (actionName in DIAL) dial(actionName as Dial); },
};
