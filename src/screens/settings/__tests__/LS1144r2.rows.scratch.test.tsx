import React from 'react';
import * as fs from 'fs';
import { StyleSheet } from 'react-native';
import { useBlockedUsersStore } from '../../../store/blockedUsersStore';
import BlockedUsersScreen from '../BlockedUsersScreen';
import { onPhone, type Part, type Placed } from '../../../testSupport/phoneScreen';
import { mockState, open, sides, type Phone } from './LS1144r2.kit';

const mockNavigation = {
  goBack: jest.fn(), navigate: jest.fn(), addListener: () => () => undefined, getState: () => ({ type: 'stack' }),
  getParent: () => ({ getState: () => ({ type: 'tab' }), getParent: () => undefined }),
};
jest.mock('@expo/vector-icons', () => ({
  Ionicons: ({ size, style }: { size: number; style?: unknown }) => require('react').createElement(require('react-native').View, { style: [{ width: size, height: size }, style] }),
}));
jest.mock('@react-navigation/native', () => ({ NavigationContext: require('react').createContext(null), useNavigation: () => mockNavigation, useFocusEffect: () => undefined }));
jest.mock('../../../hooks/useCurrentUser', () => ({ useCurrentUser: () => mockState.user }));
jest.mock('../../../services/sentry', () => ({ captureError: jest.fn(), captureErrorWithoutPii: jest.fn() }));
jest.mock('../../../api/messagesApi', () => ({ messagesModerationApi: { listBlocked: jest.fn(async () => ({ blocked: mockState.blocked })), unblock: jest.fn() } }));

const said = (n: Part | string): string => (typeof n === 'string' ? n : (n.children ?? []).map(said).join(''));
const NAMES = ['Al', 'Bo Li', 'Robin Vale', 'Casey Holt', 'Jordan Pike', 'Emma Mwangi', 'William Moore', 'Mia Wu', 'Christina Anderson', 'Alexander Hamilton', 'Christopher Lee', 'Mary-Jane Watson',
  'Maximiliana Featherstonehaugh', 'Bartholomew Featherstonehaugh', 'Konstantinos Papadopoulos', 'Maria Fernanda de Oliveira Souza', 'Siobhan O\'Connor', 'WWWWWWWW MMMMMMMM', 'mmmmmmmmmmmm', 'Blocked user', 'johnsmith1990', 'Ann-Christin Mueller-Westernhagen'];
const TEXTS = [0.85, 1, 1.12, 1.15, 1.24, 1.3, 1.35, 1.4, 1.49, 1.5, 1.64, 1.8, 1.95, 2, 2.35, 2.76, 3.12];
const WIDTHS = [320, 360, 375, 390, 393, 402, 412, 430, 440, 480, 600];
/** How wide a word stands, told by the engine itself: the word alone in a box with no end. */
it('rows', async () => {
  const out: string[] = []; const wrong: string[] = [];
  let n = 0;
  const memo: Record<string, number> = {};
  for (const width of WIDTHS) for (const text of TEXTS) for (let from = 0; from < NAMES.length; from += 8) {
    const some = NAMES.slice(from, from + 8);
    mockState.blocked = some.map((displayName, i) => ({ blockedId: `b${from + i}`, displayName, blockedAt: i % 2 ? '2026-12-23T18:00:00Z' : '2026-10-28T18:00:00Z' }));
    await useBlockedUsersStore.getState().reset();
    const ui = await open(<BlockedUsersScreen />, [width, 3000, 47, 34] as Phone, text);
    const tree = sides(ui.toJSON() as unknown as Part);
    const all = onPhone([tree], { width, height: 3000, fontScale: text });
    const wordsOf = (part: Part) => said(part).split(/(?<=-)|\s/).filter(Boolean).map((w) => ({ w, needs: memo[`${w}|${text}|${JSON.stringify(StyleSheet.flatten(part.props.style as never))}`] ??= onPhone([{ type: 'View', props: { style: { flexDirection: 'row' } }, children: [{ ...part, props: { ...part.props, style: { ...(StyleSheet.flatten(part.props.style as never) as object), flexShrink: 0 } }, children: [w] }] }], { width: 5000, height: 500, fontScale: text })[2].width }));
    const whole = width - 48 - 32 - 52 - 2 / 3;
    const cells: string[] = [];
    for (const name of some) {
      const i = all.findIndex((l) => l.part.type === 'Text' && said(l.part) === name);
      const who = all[i]; const when = all[i + 1]; const button = all.find((l) => l.part.props.accessibilityLabel === `Unblock ${name}`) as Placed;
      n += 1;
      const under = button.y >= when.y + when.height - 0.5;
      const at = `${width} ${Math.round(text * 100)} ${name}`;
      const breaks: string[] = [];
      for (const l of [who, when]) for (const { w, needs } of wordsOf(l.part)) if (needs > l.width + 1) breaks.push(`"${w}" needs ${Math.round(needs)} has ${Math.round(l.width)}${needs <= whole ? ' FITS THE CARD' : ''}`);
      if (button.x + button.width > width - 40 + 0.5) breaks.push(`button ends ${button.x + button.width}`);
      if (button.x < 40) breaks.push('button left');
      if (who.x + who.width > width - 40 + 0.5) breaks.push('name over the edge');
      if (button.width < 88 || button.height < 44) breaks.push('small button');
      const labels = all.find((l) => l.part.type === 'Text' && said(l.part) === 'Unblock' && l.x >= button.x && l.y >= button.y && l.y < button.y + button.height) as Placed;
      if (wordsOf(labels.part)[0].needs > labels.width + 1) breaks.push(`Unblock broken ${labels.width}`);
      cells.push(`${name}: ${under ? 'under' : 'beside'} ${Math.round(who.width)}${breaks.length ? ' BREAK' : ''}`);
      if (breaks.length) wrong.push(`${at} (${under ? 'under' : 'beside'}): ${breaks.join('; ')}`);
    }
    out.push(`${width} ${Math.round(text * 100)} | ${cells.join(' | ')}`);
    await ui.unmount();
  }
  fs.writeFileSync('scratch-ls/rows.txt', out.join('\n'));
  fs.writeFileSync('scratch-ls/rows-bad.txt', `${n} rows ${wrong.length} with a break\n${wrong.join('\n')}`);
}, 1500000);
