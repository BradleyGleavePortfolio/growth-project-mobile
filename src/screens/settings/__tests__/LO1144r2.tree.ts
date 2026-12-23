/** Scratch: phoneScreen.ts does not know a border at the left or right alone; in the engine a border and a padding take the same room. */
import { StyleSheet } from 'react-native';
import type { Part } from '../../../testSupport/phoneScreen';
type St = Record<string, number | string | undefined>;
export function sides(n: Part | string): Part | string {
  if (typeof n === 'string') return n.replace(/\u200B/g, ' ');
  const st = { ...((StyleSheet.flatten(n.props.style as object) ?? {}) as St) };
  for (const side of ['Left', 'Right']) {
    const b = st[`border${side}Width`];
    if (b === undefined) continue;
    delete st[`border${side}Width`];
    st[`padding${side}`] = Number(st[`padding${side}`] ?? st.paddingHorizontal ?? st.padding ?? 0) + Number(b) - Number(st.borderWidth ?? 0);
  }
  return { ...n, props: { ...n.props, style: st }, children: n.children ? n.children.map(sides) : null };
}
