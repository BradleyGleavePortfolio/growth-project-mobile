/**
 * BOWL-PAGES: the drawings of the restaurant builder. The meal with its picks in it (a part that goes in drops into its place and
 * what lies over it makes room; still when the phone asks for less motion), one part in its tray, a start on its tile, and the
 * plate of two halves. Decorative: the words beside them say the food.
 */
import React, { useEffect, useRef } from 'react';
import { Animated, Easing, Image, StyleSheet, View, type ImageSourcePropType, type StyleProp, type ViewStyle } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { newMeal, startOf } from '../../lib/builtMeal/rules';
import type { BuiltMeal, Menu } from '../../lib/builtMeal/types';
import { useReduceMotion } from '../../screens/client/wearables/components/useReduceMotion';
import { radius } from '../../theme/tokens';
import { FOOD, layersOf, startLook, trayOf, type Layer } from './layers';
import { BASE } from './pictures';

/** The metal of a tray, the green under a whole thing, the edge of a plate. */
const TRAY = { light: '#FFFDF7', rim: '#EDE4D2', low: '#D3C6AD', edge: '#CDBF9F', ground: '#345440', gone: '#B7AF9F' };
const HIDDEN = { accessibilityElementsHidden: true, importantForAccessibility: 'no-hide-descendants', 'aria-hidden': true } as const;

function Piece({ layer, scale, moves }: { layer: Layer; scale: number; moves: boolean }) {
  const y = layer.y * scale;
  const at = useRef(new Animated.Value(y)).current;
  const shown = useRef(new Animated.Value(moves ? 0 : 1)).current;
  useEffect(() => {
    if (!moves) { at.setValue(y); shown.setValue(1); return undefined; }
    const go = Animated.parallel([
      Animated.timing(at, { toValue: y, duration: 240, easing: Easing.out(Easing.cubic), useNativeDriver: true }),
      Animated.timing(shown, { toValue: 1, duration: 280, easing: Easing.out(Easing.cubic), useNativeDriver: true }),
    ]);
    go.start();
    return () => go.stop();
  }, [y, moves, at, shown]);
  const [w, h] = [layer.w * scale, layer.h * scale];
  return (
    <Animated.Image source={layer.at} resizeMode="stretch" fadeDuration={0}
      style={{ position: 'absolute', left: layer.x * scale - w / 2, top: -h / 2, width: w, height: h, opacity: shown,
        transform: [{ translateY: at }, { translateY: shown.interpolate({ inputRange: [0, 1], outputRange: [-18, 0] }) }, { scale: shown.interpolate({ inputRange: [0, 1], outputRange: [1.18, 1] }) }, ...(layer.flip ? [{ scaleY: -1 }] : [])] }} />
  );
}

/** The meal in a square of `size` (or `height` high); without a meal the empty one. `grows`: it is being built, so the bottom keeps its place and a new part drops in. */
export default function MealDrawing({ menu, meal, size, height = size, grows = false }: { menu: Menu; meal?: BuiltMeal; size: number; height?: number; grows?: boolean }) {
  const still = useReduceMotion();
  const { w, h, top, layers } = layersOf(menu, meal);
  const up = grows ? 0 : top;
  const scale = Math.min(size / w, height / (h - up));
  // What is there when the page opens, and another start, is simply there.
  const start = meal?.start;
  const seen = useRef<string | undefined>('');
  const moves = grows && !still && seen.current === start;
  useEffect(() => { seen.current = start; }, [start]);
  const piece = (layer: Layer, dx = 0, dy = up) => <Piece key={`${start ?? ''}/${layer.key}`} layer={{ ...layer, x: layer.x - dx, y: layer.y - dy }} scale={scale} moves={moves} />;
  const inside = layers.filter((l) => l.inside);
  const at = layers.findIndex((l) => l.inside);
  const edge = (100 - FOOD) * scale;
  return (
    <View style={{ width: size, height, alignItems: 'center', justifyContent: 'center' }} pointerEvents="none" {...HIDDEN} testID="meal-drawing">
      <View style={{ width: w * scale, height: (h - up) * scale }}>
        {inside.length === 0 ? layers.map((l) => piece(l)) : (
          <>
            {layers.slice(0, at).map((l) => piece(l))}
            <View style={{ position: 'absolute', left: edge, top: edge, width: 2 * FOOD * scale, height: 2 * FOOD * scale, borderRadius: FOOD * scale, overflow: 'hidden' }}>
              {inside.map((l) => piece(l, 100 - FOOD, 100 - FOOD))}
            </View>
            {layers.slice(at + inside.length).map((l) => piece(l))}
          </>
        )}
      </View>
    </View>
  );
}

/** A metal tray of any shape: a field of food, or one whole thing on green. `null`: nothing (a dashed place). */
export function Tray({ look, style, children }: { look: { at: ImageSourcePropType; whole?: true } | null; style?: StyleProp<ViewStyle>; children?: React.ReactNode }) {
  if (!look && !children) return <View style={[s.tray, s.gone, style]} {...HIDDEN} />;
  return (
    <View style={[s.tray, style]} pointerEvents="none" {...HIDDEN}>
      <LinearGradient colors={[TRAY.light, TRAY.rim, TRAY.low]} style={StyleSheet.absoluteFill} />
      <View style={s.food}>
        {look ? <Image source={look.at} resizeMode={look.whole ? 'contain' : 'cover'} fadeDuration={0} style={s.fill} /> : children}
        {look && !look.whole ? <Image source={BASE.tray_shade} resizeMode="stretch" fadeDuration={0} style={[StyleSheet.absoluteFill, s.fill]} /> : null}
      </View>
    </View>
  );
}

/** One part, as it lies at the counter. */
export function PartDrawing({ menu, part, size }: { menu: Menu; part: string; size: number }) {
  return <Tray look={trayOf(menu, part)} style={{ width: size, height: size * 0.72, borderRadius: size > 60 ? radius.button : radius.input }} />;
}

/** A start: its own food, the rolled one, or the empty bowl, shell or bread. */
export function StartDrawing({ menu, start, size }: { menu: Menu; start: string; size: number }) {
  const choice = startOf(menu, { start });
  const look = choice ? startLook(choice) : null;
  const box = { width: size, height: size * 0.68, borderRadius: radius.button };
  if (!choice) return <Tray look={null} style={box} />;
  if (look) return <Tray look={look} style={box} />;
  // A 6 inch beside a footlong looks as short as it is.
  const wide = choice.noun === 'sub' && choice.key === '6-inch' ? 0.52 : 0.8;
  return <Tray look={null} style={box}><View style={s.middle}><MealDrawing menu={menu} meal={newMeal(menu, start)} size={size * wide} height={size * 0.68 - 14} /></View></Tray>;
}

/** Two that share a plate, each its own half; one alone fills it. */
export function PlateDrawing({ menu, parts, size }: { menu: Menu; parts: string[]; size: number }) {
  const rim = Math.max(3, size * 0.06);
  return (
    <View style={[s.plate, { width: size, height: size, borderRadius: size / 2, padding: rim }]} pointerEvents="none" {...HIDDEN}>
      <LinearGradient colors={[TRAY.light, TRAY.rim, TRAY.low]} style={StyleSheet.absoluteFill} />
      <View style={[s.halves, { borderRadius: size / 2, gap: Math.max(2, size * 0.022) }]}>
        {parts.map((key) => { const look = trayOf(menu, key); return look ? <Image key={key} source={look.at} resizeMode="cover" fadeDuration={0} style={s.half} /> : <View key={key} style={s.half} />; })}
      </View>
    </View>
  );
}

/** Several parts in one tray: the first six, side by side. */
export function MixDrawing({ menu, parts, size }: { menu: Menu; parts: string[]; size: number }) {
  const looks = parts.map((key) => ({ key, look: trayOf(menu, key) })).filter((x) => x.look).slice(0, parts.length > 3 ? 6 : 3);
  return (
    <Tray look={null} style={{ width: size, height: size * 0.72, borderRadius: radius.input }}>
      <View style={s.mix}>{looks.map(({ key, look }) => <Image key={key} source={look!.at} resizeMode="cover" fadeDuration={0} style={[s.mixed, looks.length > 3 && s.mixedLow]} />)}</View>
    </Tray>
  );
}

const s = StyleSheet.create({
  tray: { borderRadius: radius.button, overflow: 'hidden', borderWidth: 1, borderColor: TRAY.edge, padding: 3 },
  food: { flex: 1, borderRadius: radius.control, overflow: 'hidden', backgroundColor: TRAY.ground },
  gone: { borderStyle: 'dashed', borderWidth: 1.5, borderColor: TRAY.gone },
  fill: { width: '100%', height: '100%' },
  middle: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  plate: { overflow: 'hidden', borderWidth: 1, borderColor: TRAY.edge },
  halves: { flex: 1, flexDirection: 'row', overflow: 'hidden', backgroundColor: TRAY.light },
  half: { flex: 1, height: '100%' },
  mix: { flex: 1, flexDirection: 'row', flexWrap: 'wrap', backgroundColor: TRAY.light, gap: 1 },
  mixed: { flexGrow: 1, flexBasis: '30%', width: '30%', height: '100%' },
  mixedLow: { height: '48%' },
});
