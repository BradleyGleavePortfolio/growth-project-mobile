/**
 * BOWL-PHONE: the restaurant builder's doors in the Add sheet, under its search box (the approved drawing, frames 1, 7, 23 and
 * 25): the chain that is typed, "Your usual at ...", a menu still on its way, and a chain that has published no numbers.
 */
import React from 'react';
import { Image, StyleSheet, View } from 'react-native';
import { FoodRow } from '../log/FoodSearchView';
import { sampleMeal, singleParts, type Door } from '../../lib/builtMeal/findChain';
import type { BuiltMeal, Menu, Usual } from '../../lib/builtMeal/types';
import { useTheme } from '../../theme/useTheme';
import { layout, radius, typography } from '../../theme/tokens';
import { PrimaryButton, TextLink } from '../../ui';
import { QuietText as Text } from '../../ui/progress/QuietBar';
import { QuietOverline } from '../../ui/sections/QuietSection';
import { partFood } from '../../utils/log/builtMealSave';
import { dayLeft, type Fuel } from '../../utils/log/foodTimeline';
import type { SearchResult } from '../../utils/log/types';
import { trayOf } from './layers';
import MealDrawing, { Tray } from './MealDrawing';
import { BASE } from './pictures';

const whole = (v: number) => Math.round(v).toLocaleString('en-US');
/** The bowl beside the words, and two buttons side by side: at larger letters the words have the whole width. */
const ART = 204;
const ART_ROOM = 140;

export interface ChainDoorProps {
  door: Door;
  /** Today's target and what was eaten; null on another day, and without a target or a day that was read. */
  day: { target: Fuel; eaten: Fuel } | null;
  saving: boolean;
  textSize: number;
  /** Opens the builder: at its first step, or on a meal to change. */
  onBuild: (menu: Menu, meal?: BuiltMeal) => void;
  onLogUsual: (usual: Usual) => void;
  onPart: (food: SearchResult) => void;
  onQuickAdd?: () => void;
}

export default function ChainDoor({ door, day, saving, textSize, onBuild, onLogUsual, onPart, onQuickAdd }: ChainDoorProps) {
  const { semanticColors: sc } = useTheme();
  const light = { color: sc.textOnAccent };
  const ink = { color: sc.textPrimary };
  const quickAdd = onQuickAdd ? <PrimaryButton label="Enter manually" onPress={() => onQuickAdd()} testID="chain-quick-add" /> : null;
  const drawn = textSize <= 1.15;

  if (door.kind === 'numberless') {
    return (
      <View style={[s.card, s.plain, { borderColor: sc.border, backgroundColor: sc.bgSurface }]} testID="chain-door-numberless">
        <Text style={[s.name, ink]} accessibilityRole="header">{door.chain.name}</Text>
        <Text style={[s.words, ink]}>{`${door.chain.name} has not published its numbers, so there is no menu to build from. Nothing here is guessed.`}</Text>
        {quickAdd}
        <Text style={[s.small, s.centre, { color: sc.textMuted }]}>Save it as a meal and it is here next time.</Text>
      </View>
    );
  }

  const band = (art: React.ReactNode, words: React.ReactNode) => (
    <View style={[s.band, { backgroundColor: sc.surface.forestBand }]}>
      <View style={[s.bandWords, drawn && { paddingRight: ART_ROOM - 8 }]}>{words}</View>
      {drawn ? (
        <View style={s.art} pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants">{art}</View>
      ) : null}
    </View>
  );

  if (door.kind === 'coming') {
    return (
      <View style={[s.card, { borderColor: sc.border, backgroundColor: sc.bgSurface }]} testID="chain-door-coming">
        {band(<Image source={BASE.bowl} style={s.faint} fadeDuration={0} />, (
          <>
            <Text style={[s.chain, light]} accessibilityRole="header">{door.chain.name}</Text>
            <Text style={[s.words, light]}>The menu is not on this phone yet. It comes with the next signal and then stays.</Text>
          </>
        ))}
        {quickAdd ? <View style={s.foot}><Text style={[s.small, ink]}>Until then, type in the calories.</Text>{quickAdd}</View> : null}
      </View>
    );
  }

  if (door.kind === 'usual') {
    const { usual, menu } = door;
    const left = day && dayLeft(day.target, day.eaten, { calories: usual.kcal, protein: usual.protein_g });
    const after = !left ? null : left.over ? `${whole(left.kcal)} kcal above today's target.`
      : `Leaves ${whole(left.kcal)} kcal and ${whole(left.protein)} g protein today.`;
    return (
      <View style={[s.card, { borderColor: sc.border, backgroundColor: sc.bgSurface }]} testID="chain-door-usual">
        {band(<MealDrawing menu={menu} meal={usual.meal} size={ART} />, (
          <>
            <Text style={[s.name, light]} accessibilityRole="header">{`Your usual at ${usual.chain_name}`}</Text>
            <Text style={[s.words, light]}>{usual.words}</Text>
            <Text style={[s.number, light]}>{whole(usual.kcal)}<Text style={[s.small, light]}>{'\u00A0kcal'}</Text></Text>
            <Text style={[s.small, light]}>{`${whole(usual.protein_g)} g protein`}</Text>
          </>
        ))}
        <View style={s.foot}>
          {after ? <Text style={[s.small, ink]} testID="chain-usual-leaves">{after}</Text> : null}
          <View style={drawn ? s.pair : s.under}>
            <PrimaryButton label="Log it" loading={saving} onPress={() => onLogUsual(usual)} style={drawn && s.first} testID="chain-usual-log"
              accessibilityLabel={`Log it: your usual at ${usual.chain_name}, ${whole(usual.kcal)} kcal`} />
            <PrimaryButton label="Change" tone="outline" disabled={saving} onPress={() => onBuild(menu, usual.meal)} style={drawn && s.second}
              testID="chain-usual-change" accessibilityLabel={`Change your usual at ${usual.chain_name}`} />
          </View>
          <TextLink label="Build a new meal" tone="accent" disabled={saving} onPress={() => onBuild(menu)} testID="chain-build-new" style={s.link} />
        </View>
      </View>
    );
  }

  const { menu, rest } = door;
  const parts = singleParts(menu, rest);
  return (
    <>
      <View style={[s.card, { borderColor: sc.border, backgroundColor: sc.bgSurface }]} testID="chain-door-build">
        {band(<MealDrawing menu={menu} meal={sampleMeal(menu)} size={ART} />, (
          <>
            <Text style={[s.chain, light]} accessibilityRole="header">{menu.name}</Text>
            <Text style={[s.words, light]}>Build it in the order it was served. Each portion is filled in.</Text>
          </>
        ))}
        <View style={s.foot}><PrimaryButton label={'Build your meal\u00A0\u00A0\u2192'} accessibilityLabel="Build your meal" onPress={() => onBuild(menu)} testID="chain-build" /></View>
      </View>
      {parts.length > 0 ? (
        <View style={s.parts} testID="chain-parts">
          <QuietOverline>Or one part by itself</QuietOverline>
          {parts.map(({ key, part }) => {
            const food = partFood(menu, part);
            return <FoodRow key={key} item={food} art={<Tray look={trayOf(menu, key)} style={s.tray} />} onPress={() => onPart(food)} />;
          })}
        </View>
      ) : null}
    </>
  );
}

const s = StyleSheet.create({
  card: { marginHorizontal: layout.gutter, marginTop: 16, marginBottom: 12, borderRadius: radius.card, borderWidth: StyleSheet.hairlineWidth, overflow: 'hidden' },
  plain: { padding: 20, gap: 12 },
  band: { paddingHorizontal: 20, paddingVertical: 20, minHeight: 148, overflow: 'hidden', justifyContent: 'center' },
  bandWords: { gap: 8 },
  // The bowl runs out of the card at the right, as drawn.
  art: { position: 'absolute', right: ART_ROOM - ART, top: 0, bottom: 0, justifyContent: 'center' },
  chain: { ...typography.h1 },
  name: { ...typography.h2, fontSize: 27, lineHeight: 33 },
  words: { ...typography.bodySmall, fontSize: 15, lineHeight: 21 },
  number: { ...typography.h1, fontVariant: ['lining-nums', 'tabular-nums'] },
  small: { ...typography.bodySmall, fontSize: 14, lineHeight: 20 },
  centre: { textAlign: 'center' },
  foot: { padding: 16, gap: 12 },
  pair: { flexDirection: 'row', gap: 12 },
  under: { gap: 12 },
  first: { flexGrow: 3, flexBasis: 140, width: undefined },
  second: { flexGrow: 2, flexBasis: 110, width: undefined },
  link: { alignSelf: 'center', marginVertical: -6 },
  faint: { width: ART, height: ART, opacity: 0.45 },
  tray: { width: 48, height: 48 },
  parts: { marginHorizontal: layout.gutter, marginTop: 4 },
});
