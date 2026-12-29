/**
 * BUILDER-TOP-M: the green top of the workout builder (K3 C_day, C_offline). BuilderBar never scrolls: Back, the program, Undo
 * and the three dots. BuilderMast scrolls away under it: the workout's name, typed right there, the line that says where it
 * stands and whether it is saved, and the days of its week. Both show what the page gives them; the page saves.
 */
import React from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import { Ionicons } from '@expo/vector-icons';
import HapticPressable from '../../HapticPressable';
import AutosaveStatusPill, { pillCall, type AutosaveStatusPillProps } from '../../workout/AutosaveStatusPill';
import { useProgram } from '../../../hooks/usePrograms';
import { mast } from '../../../screens/client/workouts/workoutStyleC';
import { layout, radius, spacing, typography } from '../../../theme/tokens';
import { ScreenTopBar } from '../../../ui';
import { DayStrip, type DayStripProps } from './DayStrip';
import { placeWords, type Place } from './programWeek';

const Title = ({ children }: { children: string }) => <Text accessibilityRole="header" numberOfLines={2} maxFontSizeMultiplier={1.6} style={s.title}>{children}</Text>;
function ProgramTitle({ id, words }: { id: string; words: string }) {
  return <Title>{useProgram(id).data?.name?.trim() || words}</Title>;
}

export interface BuilderBarProps {
  words: string; // while the program has no name here
  named?: string; // the workout's own name, while the head with it is folded or scrolled away under Roman's strip
  place: Place | null;
  onUndo: (() => void) | null; // null: this workout has no Undo
  undoOff: boolean;
  /** Undo cannot be tapped now, and does not look it: a save runs for a moment. */
  undoHeld: boolean;
  onMenu: () => void;
  onBack: () => void;
  children?: React.ReactNode;
}
export function BuilderBar({ words, named, place, onUndo, undoOff, undoHeld, onMenu, onBack, children }: BuilderBarProps) {
  return (
    <View testID="builder-bar" style={s.bar}>
      <ScreenTopBar onBack={onBack} onDark testID="builder-top-bar" title={named ? <Title>{named}</Title> : place ? <ProgramTitle id={place.programId} words={words} /> : <Title>{words}</Title>}
        trailing={(
          <View style={s.signs}>
            {onUndo ? (
              <HapticPressable intent="medium" accessibilityRole="button" accessibilityLabel="Undo last change" accessibilityState={{ disabled: undoOff || undoHeld }} disabled={undoOff || undoHeld}
                onPress={onUndo} style={[s.sign, undoOff && s.off]}>
                {/* The design's own arrow: the one of the icon font reads as "reply". */}
                <Svg width={24} height={24} viewBox="0 0 24 24" fill="none" stroke={mast.ink} strokeWidth={1.9} strokeLinecap="round" strokeLinejoin="round">
                  <Path d="M9.5 7.5 5.5 11.5l4 4M5.5 11.5h9a4.6 4.6 0 0 1 0 9.2h-1.8" />
                </Svg>
              </HapticPressable>
            ) : null}
            <HapticPressable accessibilityRole="button" accessibilityLabel="Workout actions" onPress={onMenu} style={s.sign}>
              <Ionicons name="ellipsis-horizontal" size={22} color={mast.ink} />
            </HapticPressable>
          </View>
        )} />
      {children ? <View style={s.barAnswer}>{children}</View> : null}
    </View>
  );
}

/** What the line says of the save. `word`: "Saved" and its like. `pill`: the hook's own state, for what has a tap to help. */
export interface SaveState { word: string | null; pill: Pick<AutosaveStatusPillProps, 'status' | 'mirrorDegraded' | 'refused' | 'lastSavedAt'> | null; onPress: () => void }

export interface BuilderMastProps {
  name: string;
  onName: (name: string) => void;
  nameRef: React.Ref<TextInput>;
  locked: boolean;
  place: Place | null;
  save: SaveState;
  days: Omit<DayStripProps, 'place'> | null;
  folded?: boolean; // nothing of it but the green over the page: the coach writes to Roman
  square?: boolean; // Roman's strip hangs under it and has the round corners
  children?: React.ReactNode; // the answers of Undo and of a refused save
}
export function BuilderMast({ name, onName, nameRef, locked, place, save, days, folded, square, children }: BuilderMastProps) {
  const call = save.pill ? pillCall(save.pill) : null;
  // Refused, or edited elsewhere: these are not drawn, and stay the pill they were, on a line of their own.
  const ownPill = !!call && (save.pill?.status === 'conflict' || !!save.pill?.refused);
  const word = ownPill ? null : call?.label ?? save.word;
  const parts = [place && placeWords(place), word].filter(Boolean) as string[];
  const line = <Text style={s.line}>{parts.join(' \u00b7 ')}</Text>;
  const spoken = parts.join(', ').replace(' \u00b7 ', ', ');
  if (folded) return <View testID="builder-masthead"><View style={s.pulled} pointerEvents="none" /></View>;
  return (
    <View testID="builder-masthead" style={[s.mast, square && s.square]}>
      {/* An iPhone page can be pulled down past its top: it is green there too. */}
      <View style={s.pulled} pointerEvents="none" />
      <TextInput
        ref={nameRef}
        accessibilityLabel="Plan name"
        value={name}
        onChangeText={(next) => onName(next.replace(/\s*\n\s*/g, ' '))}
        editable={!locked}
        placeholder="e.g. Push day A"
        placeholderTextColor={mast.muted}
        cursorColor={mast.chosen}
        selectionColor={mast.chosen}
        // A long name takes a second line. It is one line of words all the same: the return key closes the keyboard, and a line
        // break that is pasted in is a space.
        multiline
        scrollEnabled={false}
        submitBehavior="blurAndSubmit"
        style={s.name}
        maxLength={120}
      />
      {word && call ? (
        <Pressable testID="mwb-autosave-pill" accessibilityRole="button" accessibilityLabel={spoken} accessibilityHint={call.hint} accessibilityLiveRegion="polite" onPress={save.onPress}
          style={({ pressed }) => [s.tries, pressed && s.pressed]}>{line}</Pressable>
      ) : word ? (
        <View testID="mwb-autosave-pill" accessible accessibilityRole="text" accessibilityLabel={spoken} accessibilityState={{ busy: word === 'Saving' }} accessibilityLiveRegion="polite">{line}</View>
      ) : line}
      {ownPill && save.pill ? <View style={s.ownPill}><AutosaveStatusPill testID="mwb-autosave-pill" {...save.pill} onPress={save.onPress} /></View> : null}
      {children}
      {place && days ? <View style={s.days}><DayStrip place={place} {...days} /></View> : null}
    </View>
  );
}

const s = StyleSheet.create({
  bar: { backgroundColor: mast.ground },
  title: { ...typography.h4, fontFamily: 'Inter_600SemiBold', fontWeight: '600', fontSize: 16, lineHeight: 20, color: mast.ink, alignSelf: 'stretch' },
  signs: { flexDirection: 'row', gap: 2, marginRight: -10 },
  sign: { width: layout.touchMin, height: layout.touchMin, alignItems: 'center', justifyContent: 'center' },
  off: { opacity: 0.38 },
  pressed: { opacity: 0.6 },
  barAnswer: { paddingHorizontal: layout.gutter, paddingBottom: spacing.sm },
  mast: {
    backgroundColor: mast.ground, marginHorizontal: -layout.gutter, paddingHorizontal: layout.gutter, paddingBottom: 17,
    marginBottom: spacing.lg, borderBottomLeftRadius: radius.sheet, borderBottomRightRadius: radius.sheet,
  },
  square: { marginBottom: 0, borderBottomLeftRadius: 0, borderBottomRightRadius: 0 },
  pulled: { position: 'absolute', left: -layout.gutter, right: -layout.gutter, top: -1000, height: 1001, backgroundColor: mast.ground },
  // The name is typed on its own line in the serif (lining figures: the old-style 1 reads as a capital I).
  name: {
    ...typography.h1, letterSpacing: 0, minHeight: layout.touchMin, marginTop: -1, marginBottom: -4, paddingHorizontal: 0, paddingVertical: 2, color: mast.ink,
    fontVariant: ['lining-nums'], textAlignVertical: 'center',
  },
  line: { ...typography.bodySmall, minHeight: 22, color: mast.muted },
  tries: { minHeight: layout.touchMin, justifyContent: 'center' },
  ownPill: { marginTop: spacing.sm },
  days: { marginTop: spacing.sm },
});
