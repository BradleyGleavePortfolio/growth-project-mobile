/* Kit of review LS round 2 (growth-project-mobile#1144): a page drawn at a size, and phoneScreen's one gap filled (an edge at one side only). */
import React from 'react';
import { Alert, Dimensions, Linking, StyleSheet } from 'react-native';
import { act, fireEvent, render } from '@testing-library/react-native';
import { SafeAreaInsetsContext } from 'react-native-safe-area-context';

export const mockState = {
  tabs: true, user: { id: 'u', email: 'alex@example.com', role: 'student', coach_id: 'c' } as Record<string, unknown> | null,
  deletion: {} as Record<string, unknown>, providers: ['email'] as string[], blocked: [] as unknown[],
  sharing: { kind: 'ok', state: { coachId: 'c' } } as Record<string, unknown>, export: (async () => null) as () => Promise<unknown>, support: 'opened',
};
export const settle = () => act(async () => { await new Promise((done) => setTimeout(done, 8)); });
export type Phone = readonly [number, number, number, number];
export const PHONES: Phone[] = [[320, 568, 20, 0], [360, 640, 24, 24], [360, 780, 24, 48], [375, 667, 20, 0], [390, 844, 47, 34], [412, 915, 24, 48], [430, 932, 59, 34]];
export const open = async (page: React.ReactElement, [width, height, top, bottom]: Phone, fontScale: number) => {
  const size = { width, height, scale: 3, fontScale };
  Dimensions.set({ window: size, screen: size });
  const ui = await render(<SafeAreaInsetsContext.Provider value={{ top, bottom, left: 0, right: 0 }}>{page}</SafeAreaInsetsContext.Provider>);
  await settle();
  return ui;
};
export { Alert, Linking, act, fireEvent };

/** phoneScreen.ts knows no edge at one side only: that edge takes the same room as padding. */
type P = { type: string; props: Record<string, unknown>; children: Array<P | string> | null };
export const sides = <T,>(tree: T): T => {
  const go = (n: P | string): P | string => {
    if (typeof n === 'string') return n;
    const st = { ...(StyleSheet.flatten(n.props.style as never) ?? {}) } as Record<string, number | undefined>;
    for (const side of ['Left', 'Right']) {
      const b = st[`border${side}Width`];
      if (b == null) continue;
      if (st.borderWidth != null) { // the one side wins over all sides
        st[`padding${side}`] = Number(st[`padding${side}`] ?? st.paddingHorizontal ?? st.padding ?? 0) + b - st.borderWidth;
      } else st[`padding${side}`] = Number(st[`padding${side}`] ?? st.paddingHorizontal ?? st.padding ?? 0) + b;
      delete st[`border${side}Width`];
    }
    return { ...n, props: { ...n.props, style: st }, children: n.children?.map(go) ?? null };
  };
  return go(tree as unknown as P) as unknown as T;
};
