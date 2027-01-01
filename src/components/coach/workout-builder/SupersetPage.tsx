/**
 * BUILDER-ORDER-M: the page that links exercises as a superset (K3 C_superset), over the tabs, mounted for one visit. The coach
 * ticks two or more, sees what the client will see, and the button hands them over; a superset that is ticked whole can be taken
 * apart the same way. It keeps no rows of its own, and closed by the X it changes nothing.
 */
import React, { useMemo, useRef, useState } from 'react';
import { Modal, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { StatusBar } from 'expo-status-bar';
import HapticPressable from '../../HapticPressable';
import { roundsOf, TRAIN_COPY } from '../../../screens/client/train/TrainToday';
import { mast, wsc } from '../../../screens/client/workouts/workoutStyleC';
import { useEntrance, useToldOnIphone } from '../../../screens/coach/client-plan/PlanExercisePage';
import { blocksIn } from '../../../screens/coach/client-plan/planDraft';
import { letterAt } from '../../../screens/coach/client-plan/planWeek';
import type { DraftExerciseRow } from '../../../screens/coach/CoachWorkoutBuilderScreen';
import { useTheme } from '../../../theme/ThemeProvider';
import { layout, radius, schemeCard, schemeCardOutline, spacing, typography, type SemanticTokens } from '../../../theme/tokens';
import { footerBottomPadding, PrimaryButton, useScreenInsets, useWindowInsets } from '../../../ui';
import { HapticService } from '../../../ui/haptics/haptics.service';
import { setsWords } from '../../../utils/workout/changeLine';
import { isWholeSuperset, linkRows } from './blockOrder';
import { loadWords } from './BuilderRows';
import { useNames, type FoundNames } from './foundNames';

export interface SupersetPageProps {
  visible: boolean; // false: it leaves
  onGone: () => void; // the phone's word that it has gone
  rows: DraftExerciseRow[];
  names: FoundNames;
  clientFirst: string | null; // on a client's copy
  off: boolean; // a save or an undo runs
  onLink: (clientIds: string[], apart: boolean) => boolean; // false: not taken, and the page stays with its ticks
  onClose: () => void;
}

export default function SupersetPage({ visible, onGone, rows: live, names, clientFirst, off, onLink, onClose }: SupersetPageProps) {
  const { semanticColors: sc } = useTheme();
  const s = useMemo(() => makeStyles(sc), [sc]);
  const entrance = useEntrance();
  const [windowTop, bottom] = [useWindowInsets().top, useScreenInsets().bottom];
  // While it slides away it stays as it was: the list under it has its new order by then.
  const last = useRef(live);
  if (visible) last.current = live;
  const rows = last.current;
  const [ticks, setTicks] = useState<string[]>([]);
  // The tick of a row that is gone goes with it.
  const there = ticks.filter((id) => rows.some((r) => r.clientId === id));
  if (there.length < ticks.length) setTicks(there);

  const blocks = blocksIn(rows);
  const ticked = rows.filter((r) => there.includes(r.clientId));
  const many = ticked.length > 1;
  const apart = isWholeSuperset(rows, there);
  const heading = there.length ? `${there.length} selected` : 'Link exercises';

  const name = useNames(names, ticked);
  const letter = letterAt(blocksIn(linkRows(rows, there, LINKED)).findIndex((b) => b[0].superset_group_id === LINKED));
  const facts = [TRAIN_COPY.superset, many && TRAIN_COPY.rounds(roundsOf(ticked)), ticked.every((r) => loadWords(r)?.shown === BODY) && BODY].filter(Boolean);
  const sees = `${clientFirst || 'Your client'} sees`;
  const spoken = [sees, letter, name, ...facts].join(', ');
  useToldOnIphone(many ? spoken : heading, visible);

  const taken = useRef(false); // of two taps at once the first counts
  const done = () => {
    if (taken.current || !onLink(there, apart)) return; // not while a save or an undo runs
    taken.current = true;
    void HapticService.mediumImpact();
    onClose();
  };
  const tile = (words: string) => <View style={s.mark}><Text maxFontSizeMultiplier={1.3} style={s.letter}>{words}</Text></View>;

  return (
    <Modal visible={visible && entrance !== null} onDismiss={onGone} animationType={entrance ?? 'slide'} presentationStyle="fullScreen" statusBarTranslucent
      backdropColor={sc.bgPrimary} onRequestClose={onClose} testID="superset">
      <StatusBar style="light" />
      <View testID="superset-page" style={s.page}>
        <View style={[s.mast, { paddingTop: windowTop + spacing.xs }]}>
          <View style={s.flex}>
            <Text accessibilityRole="header" accessibilityLiveRegion="polite" maxFontSizeMultiplier={1.6} style={s.title}>{heading}</Text>
            <Text maxFontSizeMultiplier={1.6} style={s.under}>Pick the exercises to do back to back</Text>
          </View>
          <HapticPressable accessibilityRole="button" accessibilityLabel="Close" onPress={onClose} style={s.close}>
            <Ionicons name="close-outline" size={28} color={mast.ink} />
          </HapticPressable>
        </View>
        <ScrollView testID="superset-list" style={s.flex} contentContainerStyle={s.list} showsVerticalScrollIndicator={false}>
          {rows.map((row, i) => (
            <Exercise key={row.clientId} at={i} row={row} names={names} letter={letterAt(blocks.findIndex((b) => b.includes(row)))} tile={tile} ticked={there.includes(row.clientId)} off={off}
              onTick={() => setTicks((now) => (now.includes(row.clientId) ? now.filter((id) => id !== row.clientId) : [...now, row.clientId]))} s={s} />
          ))}
          {many ? (
            <View testID="superset-sees" accessible accessibilityLiveRegion="polite" accessibilityLabel={spoken} style={s.sees}>
              <Text style={s.seesHead}>{sees}</Text>
              <View style={s.seen}>
                {tile(letter)}
                <View style={s.flex}>
                  <Text style={s.name}>{name}</Text>
                  <Text style={s.numbers}>{facts.join(' \u00b7 ')}</Text>
                </View>
              </View>
            </View>
          ) : null}
        </ScrollView>
        <View style={[s.foot, { paddingBottom: footerBottomPadding(bottom) }]}>
          <PrimaryButton label={apart ? 'Take apart' : 'Link as superset'} disabled={!many || off} haptic={false} onPress={done} testID="superset-done" />
        </View>
      </View>
    </Modal>
  );
}
const LINKED = 'linked';
const BODY = 'body weight';

type Styles = ReturnType<typeof makeStyles>;
function Exercise({ at, row, names, letter, tile, ticked, off, onTick, s }: {
  at: number; row: DraftExerciseRow; names: FoundNames; letter: string; tile: (words: string) => React.ReactElement; ticked: boolean; off: boolean; onTick: () => void; s: Styles;
}) {
  const name = useNames(names, [row]);
  const [sets, load] = [setsWords(row), loadWords(row)];
  return (
    <HapticPressable testID={`link-${at}`} accessibilityRole="checkbox" accessibilityState={{ checked: ticked, disabled: off }} disabled={off} onPress={onTick} style={s.row}
      accessibilityLabel={[letter, name, sets.spoken.replace(/ sets? of /, ' by '), load?.spoken].filter(Boolean).join(', ')}>
      <View testID={`link-${at}-check`} style={[s.check, ticked && s.checkOn]}>{ticked ? <Ionicons name="checkmark" size={16} color={s.onCheck.color} /> : null}</View>
      {tile(letter)}
      <View style={s.flex}>
        <Text testID={`link-${at}-name`} style={s.name}>{name}</Text>
        <Text style={s.numbers}>{[sets.shown, load?.shown].filter(Boolean).join(' \u00b7 ')}</Text>
      </View>
    </HapticPressable>
  );
}

const makeStyles = (sc: SemanticTokens) => {
  const middle = { alignItems: 'center', justifyContent: 'center' } as const;
  return StyleSheet.create({
    flex: { flex: 1, minWidth: 0 },
    page: { flex: 1, backgroundColor: sc.bgPrimary },
    // The green top does not scroll. The X stands where the three dots stand on the page under it.
    mast: {
      flexDirection: 'row', alignItems: 'center', backgroundColor: mast.ground, paddingHorizontal: layout.gutter, paddingBottom: 18,
      borderBottomLeftRadius: radius.sheet, borderBottomRightRadius: radius.sheet,
    },
    title: { ...typography.h4, fontFamily: 'Inter_600SemiBold', fontWeight: '600', fontSize: 16, lineHeight: 20, color: mast.ink },
    under: { ...typography.bodySmall, fontSize: 13, lineHeight: 18, color: mast.muted },
    close: { ...middle, width: layout.touchMin, height: layout.touchMin, marginRight: -10 },
    list: { paddingHorizontal: layout.gutter, paddingTop: 6, paddingBottom: spacing.md },
    row: { flexDirection: 'row', alignItems: 'flex-start', gap: wsc.letterGap, minHeight: layout.touchMin, paddingVertical: spacing.md, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: sc.border },
    check: { ...middle, width: 26, height: 26, borderWidth: 1, borderColor: sc.data.planned, borderRadius: radius.chip },
    checkOn: { backgroundColor: sc.accent, borderColor: sc.accent },
    onCheck: { color: sc.textOnAccent },
    mark: { ...middle, minWidth: wsc.letterChip, minHeight: wsc.letterChip, borderWidth: wsc.letterLine, borderColor: sc.data.moss, borderRadius: radius.control },
    letter: { ...typography.h3, fontSize: 18, lineHeight: 23, letterSpacing: 0, color: sc.textPrimary, fontVariant: ['lining-nums'] },
    name: { ...typography.h4, color: sc.textPrimary },
    numbers: { ...typography.bodySmall, color: sc.textMuted, fontVariant: ['tabular-nums'] },
    sees: {
      borderWidth: StyleSheet.hairlineWidth, ...schemeCardOutline, ...schemeCard, backgroundColor: sc.bgSurface,
      borderTopRightRadius: radius.card, borderBottomRightRadius: radius.card,
      paddingHorizontal: spacing.md, paddingVertical: spacing.sm, marginTop: spacing.md,
    },
    seesHead: { ...typography.eyebrow, color: sc.accentText },
    seen: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, marginTop: spacing.xs },
    foot: { paddingHorizontal: layout.gutter, paddingTop: layout.footerTopGap },
  });
};
