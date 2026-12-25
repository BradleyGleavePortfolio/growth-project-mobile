/**
 * CRISIS-LINE-CALL-M, for tests: the buttons an alert that holds a 911 / 988 line carries (Android has room for three),
 * the whole text a part draws, the words inside a link too, and what stands after a line and reaches over its own edge.
 */
import { StyleSheet } from 'react-native';

type Drawn = { children: readonly unknown[] };
export const drawnText = (part: Drawn): string => part.children.map((c) => (typeof c === 'string' ? c : drawnText(c as Drawn))).join('');

const call = (text: string) => ({ text, onPress: expect.any(Function) as unknown });
export const crisisButtons = (os: 'ios' | 'android' = 'ios') => [
  call('Call 911'), call('Call 988'), ...(os === 'ios' ? [call('Text 988')] : []), { text: 'OK', style: 'cancel' },
];

type Placed = Drawn & { type?: unknown; props: Record<string, unknown>; parent: Placed | null };
/**
 * The parts drawn after `line` that can lie over it. A phone gives the finger to the part drawn last, by its box and the
 * hitSlop round it (RCTViewComponentView.mm betterHitTest, Android TouchTargetHelper.kt). Boxes one after the other never
 * lie over each other, so only a hitSlop, a place of its own (absolute) or a place moved back (below zero) reaches the
 * line. What stands in a roll or a cut box answers inside that box only.
 */
export function reachOut(line: Placed): string[] {
  const found: string[] = [];
  const look = (part: unknown): void => {
    if (typeof part === 'string') return;
    const { type, props, children } = part as Placed;
    const style = (StyleSheet.flatten(props.style as object) ?? {}) as Record<string, unknown>;
    const movedBack = Object.entries(style).some(([name, value]) => /^(margin|top$|bottom$)/.test(name) && Number(value) < 0);
    if (props.hitSlop || style.position === 'absolute' || movedBack) found.push(String(props.testID ?? props.accessibilityLabel ?? type));
    if (type !== 'RCTScrollView' && style.overflow !== 'hidden') children.forEach(look);
  };
  for (let at = line; at.parent; at = at.parent) at.parent.children.slice(at.parent.children.indexOf(at) + 1).forEach(look);
  return found;
}
