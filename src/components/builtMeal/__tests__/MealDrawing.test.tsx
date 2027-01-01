// BOWL-PAGES: the drawings. Every part of every menu has a picture, a part nobody drew gets the plain one of its kind.
import fs from 'fs';
import path from 'path';
import React from 'react';
import { AccessibilityInfo, Animated } from 'react-native';
import { act, render } from '@testing-library/react-native';
import { readMenu } from '../../../lib/builtMeal/readMenu';
import { newMeal, setCount, stepsOf, tapPart } from '../../../lib/builtMeal/rules';
import type { BuiltMeal, Menu, PartKind } from '../../../lib/builtMeal/types';
import { layersOf, startLook, trayOf } from '../layers';
import MealDrawing from '../MealDrawing';
import { BASE, TRAY } from '../pictures';

const menus = ['chipotle', 'subway', 'chick-fil-a'].map((key) => readMenu({ ...jest.requireActual(`../../../lib/builtMeal/__tests__/fixtures/${key}.json`), version: 'v1' }) as Menu);
const [chipotle, subway, chickfila] = menus;
const keys = (menu: Menu, meal?: BuiltMeal) => layersOf(menu, meal).layers.map((l) => l.key);
const tapped = (menu: Menu, start: string, ...parts: string[]) => parts.reduce((m, p) => tapPart(menu, m, p), newMeal(menu, start));

it('every part of the three menus lies in a tray of its own, and every start and every pick has a picture', () => {
  const plain = [TRAY.plain_sauce];
  for (const menu of menus) {
    for (const key of Object.keys(menu.parts)) {
      const look = trayOf(menu, key);
      if (menu.parts[key].kind === 'none') expect(look).toBeNull();
      else { expect(look?.at).toBeTruthy(); expect(plain).not.toContain(look?.at); }
    }
    for (const start of menu.start.choices) {
      const empty = newMeal(menu, start.key);
      for (const meal of [empty, ...stepsOf(menu, empty).flatMap((s) => s.groups).flatMap((g) => g.parts).map((p) => tapPart(menu, empty, p.part))]) {
        for (const layer of layersOf(menu, meal).layers) expect({ [layer.key]: !!layer.at && layer.w > 0 }).toEqual({ [layer.key]: true });
      }
      expect(startLook(start)?.at ?? layersOf(menu, empty).layers.length).toBeTruthy();
    }
  }
});

it('a part nobody drew gets the plain one of its kind, in the tray and in the meal', () => {
  const step = chipotle.forms.bowl.steps[2];
  const menu = { ...chipotle, parts: { ...chipotle.parts, mystery: { name: 'Mystery', kind: 'cheese' as PartKind, kcal: 1 } }, forms: { ...chipotle.forms, bowl: { steps: [{ ...step, groups: [{ ...step.groups[0], parts: [{ part: 'mystery' }] }] }] } } };
  expect(trayOf(menu, 'mystery')).toEqual({ at: TRAY.cheese });
  expect(keys(menu, tapped(menu, 'bowl', 'mystery'))).toEqual(['dish', 'mystery', 'shade']);
});

it('the bowl, the tacos and the sub fill up with what is picked', () => {
  expect(keys(chipotle)).toEqual(['dish', 'shade']);
  expect(keys(chipotle, tapped(chipotle, 'supergreens', 'chicken', 'steak', 'cheese'))).toEqual(['dish', 'bed', 'chicken', 'steak', 'cheese', 'shade']);
  expect(layersOf(chipotle, setCount(chipotle, newMeal(chipotle, 'crispy-tacos'), 1)).layers.map((l) => l.at)).toEqual([BASE.crispy_back, BASE.crispy_front]);
  const top = (...parts: string[]) => layersOf(subway, tapped(subway, 'footlong', 'multigrain', ...parts)).layers.find((l) => l.key === 'top');
  expect(top()?.at).toBe(BASE.top_multigrain);
  expect(top('grilled-chicken', 'provolone')!.y).toBeLessThan(top('grilled-chicken')!.y);
  expect(top('grilled-chicken')!.y).toBeLessThan(top()!.y);
});

it('a swap takes the place of what the sandwich comes with', () => {
  expect(keys(chickfila, newMeal(chickfila, 'deluxe'))).toContain('has-american');
  const swapped = keys(chickfila, tapped(chickfila, 'deluxe', 'deluxe-pepper-jack', 'bun-none'));
  expect(swapped).not.toContain('has-american');
  expect(swapped).toContain('deluxe-pepper-jack');
  expect(swapped).not.toContain('top');
});

it.each([[false, true], [true, false]])('less motion asked for: %s, a new part drops in: %s', async (less, drops) => {
  jest.spyOn(AccessibilityInfo, 'isReduceMotionEnabled').mockResolvedValue(less);
  const timing = jest.spyOn(Animated, 'timing');
  const { rerender } = await render(<MealDrawing menu={chipotle} meal={tapped(chipotle, 'bowl')} size={112} grows />);
  await act(async () => undefined);
  timing.mockClear();
  await rerender(<MealDrawing menu={chipotle} meal={tapped(chipotle, 'bowl', 'chicken')} size={112} grows />);
  expect(timing.mock.calls.length > 0).toBe(drops);
});

it('the pictures stay under 2.5 MB together, each of them is used, and all are there', () => {
  const root = path.resolve(__dirname, '../../../../assets/builtMeal');
  const files = fs.readdirSync(root).flatMap((dir) => fs.readdirSync(path.join(root, dir)).map((f) => `${dir}/${f}`));
  const table = fs.readFileSync(path.resolve(__dirname, '../pictures.ts'), 'utf8');
  const named = [...table.matchAll(/builtMeal\/([a-z]+\/[a-z0-9_]+\.webp)/g)].map((m) => m[1]);
  expect(named.sort()).toEqual(files.sort());
  expect(files.reduce((sum, f) => sum + fs.statSync(path.join(root, f)).size, 0)).toBeLessThan(2.5 * 1024 * 1024);
});
