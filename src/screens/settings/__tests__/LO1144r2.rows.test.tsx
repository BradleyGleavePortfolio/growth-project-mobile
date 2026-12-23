/** Scratch: the rows of Blocked users, measured with src/testSupport/phoneScreen.ts (growth-project-mobile#1175). */
import React from 'react';
import { readFileSync, writeFileSync } from 'fs';
import { Dimensions, StyleSheet } from 'react-native';
import { act, render } from '@testing-library/react-native';
import { SafeAreaInsetsContext } from 'react-native-safe-area-context';
import { onPhone, type Part, type Placed } from '../../../testSupport/phoneScreen';

const mockNavigation = {
  goBack: jest.fn(), navigate: jest.fn(), addListener: () => () => undefined, getState: () => ({ type: 'stack' }),
  getParent: () => ({ getState: () => ({ type: 'tab' }), getParent: () => undefined }),
};
jest.mock('@expo/vector-icons', () => ({
  Ionicons: ({ size, style }: { size: number; style?: unknown }) => require('react').createElement(require('react-native').View, { style: [{ width: size, height: size }, style] }),
}));
jest.mock('@react-navigation/native', () => ({ NavigationContext: require('react').createContext(null), useNavigation: () => mockNavigation, useFocusEffect: () => undefined }));
jest.mock('../../../hooks/useCurrentUser', () => ({ useCurrentUser: () => ({ id: 'u', email: 'alex@example.com', role: 'student' }) }));
let mockBlocked: unknown[] = [];
jest.mock('../../../api/messagesApi', () => ({ messagesModerationApi: { listBlocked: jest.fn(async () => ({ blocked: mockBlocked })), unblock: jest.fn() } }));
import { useBlockedUsersStore } from '../../../store/blockedUsersStore';
import { sides } from './LO1144r2.tree';
import BlockedUsersScreen from '../BlockedUsersScreen';

const said = (n: Part | string): string => (typeof n === 'string' ? n : (n.children ?? []).map(said).join(''));
/** the widths of the app's own fonts through onPhone itself: a word alone on an endless phone */
const alone: Record<string, number> = {};
const need = (word: string, style: object, max: number | undefined, t: number): number => {
  const key = JSON.stringify([word, style, max, t]);
  alone[key] ??= onPhone([{ type: 'View', props: { style: { flexDirection: 'row' } }, children: [{ type: 'Text', props: { style: { ...style, flexShrink: 0 }, maxFontSizeMultiplier: max }, children: [word] }] }], { width: 5000, height: 500, fontScale: t })[2].width;
  return alone[key];
};
const NAMES: string[] = JSON.parse(process.env.LO_NAMES as string);
const DATE = process.env.LO_DATE ?? '2026-12-23T18:00:00Z';
it('rows', async () => {
  if (process.env.LO_WHEN) jest.spyOn(Date.prototype, 'toLocaleDateString').mockReturnValue(process.env.LO_WHEN); // the date as another region writes it
  const out: string[] = ['name|width|text|button|roomForName|widestWordNeeds|card room|dateNeeds|nameLines|broken|why'];
  let broke = 0; let n = 0;
  for (const w of [320, 360, 375, 390, 412]) for (const t of [1, 1.15, 1.3, 1.5, 2, 3.1]) {
    const size = { width: w, height: 5000, scale: 3, fontScale: t }; Dimensions.set({ window: size, screen: size });
    mockBlocked = NAMES.map((displayName, i) => ({ blockedId: `b${i}`, displayName, blockedAt: DATE }));
    await useBlockedUsersStore.getState().reset();
    const ui = await render(<SafeAreaInsetsContext.Provider value={{ top: 24, bottom: 24, left: 0, right: 0 }}><BlockedUsersScreen /></SafeAreaInsetsContext.Provider>);
    await act(async () => { await new Promise((r) => setTimeout(r, 2)); });
    const all = onPhone([sides(ui.toJSON() as unknown as Part) as Part], { width: w, height: 5000, fontScale: t });
    await ui.unmount();
    for (const name of NAMES) {
      const at = all.findIndex((p) => p.part.type === 'Text' && said(p.part) === name);
      if (at < 0) { out.push(`${name}|${w}|${t}|NOT FOUND`); continue; }
      const [who, when] = [all[at], all[at + 1]];
      const button = all.find((p) => p.part.props.accessibilityLabel === `Unblock ${name}`) as Placed;
      const needs = (p: Placed) => said(p.part).split(' ').map((x) => ({ x, w: need(x, StyleSheet.flatten(p.part.props.style as object) as object, p.part.props.maxFontSizeMultiplier as number | undefined, t) }));
      const under = button.y >= when.y + when.height - 0.5;
      const whole = w - 48 - 32 - 52;
      const nn = needs(who); const dn = needs(when);
      const broken = [...nn.map((q) => ({ ...q, room: who.width })), ...dn.map((q) => ({ ...q, room: when.width }))].filter((q) => q.w > q.room + 0.5);
      const fits = broken.filter((q) => q.w <= whole + 0.5);
      const over = button.x + button.width > w - 24 - 16 + 0.5;
      const lineH = 24 * Math.min(t, 99);
      n++; if (fits.length || over) broke++;
      out.push([name, w, Math.round(t * 100), under ? 'under' : 'beside', Math.round(who.width), Math.round(Math.max(...nn.map((q) => q.w))), whole, Math.round(Math.max(...dn.map((q) => q.w))), Math.round(who.height / lineH), broken.map((q) => `${q.x} ${Math.round(q.w)}>${Math.round(q.room)}`).join(','), fits.length ? 'FITS THE CARD' : over ? 'OVER' : broken.length ? 'wider than the card' : ''].join('|'));
    }
  }
  writeFileSync(process.env.LO_OUT as string, `${out.join('\n')}\n${n} rows, ${broke} broken that fit\n`);
}, 600000);
