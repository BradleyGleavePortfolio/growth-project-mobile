/**
 * PHONE-LOOKS-3-M: on Android the chosen day stood in a square, and so did the dots under the days. React Native makes no
 * view on Android for a box that shows nothing (ViewShadowNode.cpp, formsView; a transparent ground is nothing too). When its
 * colour comes later the view is made then, with the newest piece of its style alone, so its round corners are lost
 * (FabricMountingManager.cpp, getProps). collapsable={false} has the box there from the start.
 */
import fs from 'fs';
import path from 'path';
import React from 'react';
import { StyleSheet, type ViewStyle } from 'react-native';
import { render } from '@testing-library/react-native';
import { WeekStrip } from '../WeekStrip';

type Node = { props: Record<string, unknown>; children: (Node | string)[] | null };
const all = (node: Node | string | null): Node[] => (!node || typeof node === 'string' ? [] : [node, ...(node.children ?? []).flatMap(all)]);
const flat = (n: Node) => (StyleSheet.flatten(n.props.style as ViewStyle) ?? {}) as ViewStyle;

it('each day\'s circle and its dot are there before their colour comes', async () => {
  const view = await render(<WeekStrip day="2027-01-02" today="2027-01-02" logged={new Set(['2027-01-01'])} onDay={() => undefined} />);
  const round = all(view.toJSON() as unknown as Node).filter((n) => flat(n).borderRadius !== undefined);
  expect(round.length).toBe(28); // two weeks are drawn, seven days each, a circle and a dot
  expect(round.filter((n) => !flat(n).backgroundColor && n.props.collapsable !== false)).toEqual([]);
});

it.each([
  ['the chosen rest day of a program\'s week', 'programs/ProgramEditorScreen.tsx', '<View style={[styles.disc,'],
  ['a day of the workout builder that gets a workout', '../../components/coach/workout-builder/DayStrip.tsx', '<View style={[s.disc,'],
  ['the line under the open half of Programs', 'meals/mealUi.tsx', '<View style={[s.line,'],
  ['the line under the open page of the calendar', 'calendar/CalendarTop.tsx', '<View style={[mealStyles.line,'],
])('%s keeps its round corners too', (_what, file, bare) => {
  const source = fs.readFileSync(path.join(__dirname, '../..', file), 'utf8');
  expect(source).not.toContain(bare);
  expect(source).toContain(bare.replace('<View ', '<View collapsable={false} '));
});
