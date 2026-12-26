/**
 * PLAN-DAY-EXERCISE-M: find another exercise, to swap one of a client's day or to add one. The search, its rows and its
 * three lines are the workout builder's; the same request, so an answer the phone has costs no call. Whoever opens it
 * closes it, on a pick too. On an iPhone `onGone` tells when it is off the screen: a page under it can close only then.
 */
import React, { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Modal, Platform, StyleSheet, Text, TextInput, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useQueryClient } from '@tanstack/react-query';
import { StatusBar } from 'expo-status-bar';
import type { Exercise } from '../../../api/exerciseLibraryApi';
import LoadFailedNotice from '../../../components/coach/LoadFailedNotice';
import HapticPressable from '../../../components/HapticPressable';
import { byIdQuery } from '../../../hooks/exerciseByIdQuery';
import { useExerciseSearch } from '../../../hooks/useExerciseLibrary';
import { displayExerciseName } from '../../../hooks/useExerciseNames';
import { useReducedMotion } from '../../../hooks/useReducedMotion';
import { useTheme } from '../../../theme/ThemeProvider';
import { layout, radius, spacing, typography } from '../../../theme/tokens';
import { Screen } from '../../../ui';

/** Taps this close to "Try again" are that one tap: its answer may put a row under the thumb. */
const RETRY_TAPS_MS = 500;

export interface ExerciseFindSheetProps {
  visible: boolean;
  title: string;
  purpose: 'swap' | 'add';
  onPick: (exerciseId: string) => void;
  onClose: () => void;
  onGone?: () => void;
}

export default function ExerciseFindSheet(props: ExerciseFindSheetProps) {
  return (
    <Modal visible={props.visible} animationType={useReducedMotion() ? 'none' : 'slide'} presentationStyle="pageSheet" statusBarTranslucent
      onRequestClose={props.onClose} onDismiss={props.onGone} testID="exercise-find-sheet">
      <Find {...props} />
    </Modal>
  );
}

function Find({ visible, title, purpose, onPick, onClose }: ExerciseFindSheetProps) {
  const { semanticColors: sc } = useTheme();
  const qc = useQueryClient();
  const [typed, setTyped] = useState('');
  const picked = useRef(false);
  const lastRetryTap = useRef(0);
  useEffect(() => { // opened again while it was still sliding away: empty all the same
    if (!visible) return;
    setTyped('');
    picked.current = false;
  }, [visible]);
  const q = typed.trim();
  const enabled = q.length >= 2;
  const { data, isFetching, isSuccess, isError, refetch } = useExerciseSearch({ q, limit: 8 }, { enabled });
  const found = enabled ? data?.items ?? [] : [];
  const inRetryTaps = () => {
    const now = Date.now();
    if (now - lastRetryTap.current >= RETRY_TAPS_MS) return false;
    lastRetryTap.current = now;
    return true;
  };
  const pick = (exercise: Exercise) => {
    if (!visible || inRetryTaps() || picked.current) return; // not visible: still sliding away
    picked.current = true;
    const { queryKey } = byIdQuery(exercise.id);
    if (qc.getQueryData(queryKey) === undefined) qc.setQueryData(queryKey, exercise); // its name is known at once, with no call
    onPick(exercise.id);
  };
  const [ink, muted, edge] = [{ color: sc.textPrimary }, { color: sc.textMuted }, { borderColor: sc.border }];
  return (
    <Screen
      inModal edges={Platform.OS === 'ios' ? ['bottom'] : ['top', 'bottom']} scrollClearsKeyboard testID="exercise-find"
      header={(
        <View style={s.head}>
          {Platform.OS === 'ios' ? null : <StatusBar style="dark" />}
          <View style={s.titleRow}>
            <Text accessibilityRole="header" numberOfLines={2} maxFontSizeMultiplier={1.3} style={[typography.h1, s.flex, ink]}>{title}</Text>
            <HapticPressable accessibilityRole="button" accessibilityLabel="Close" onPress={onClose} style={s.close}>
              <Ionicons name="close" size={24} color={sc.textPrimary} />
            </HapticPressable>
          </View>
          <TextInput accessibilityLabel="Search exercise catalog" value={typed} onChangeText={setTyped} autoFocus autoCorrect={false} returnKeyType="search"
            placeholder="bench press, squat, ..." placeholderTextColor={sc.textMuted} style={[s.box, ink, edge, { backgroundColor: sc.bgSurface }]} />
        </View>
      )}
    >
      {found.map((exercise) => (
        <HapticPressable key={exercise.id} accessibilityRole="button" onPress={() => pick(exercise)} style={[s.row, edge]}>
          <View style={s.flex}>
            <Text style={[typography.body, ink]}>{displayExerciseName(exercise.name)}</Text>
            {exercise.bodyPart ? <Text style={[typography.caption, s.part, muted]}>{exercise.bodyPart}</Text> : null}
          </View>
          <Ionicons name={purpose === 'add' ? 'add-outline' : 'swap-horizontal-outline'} size={22} color={sc.textPrimary} accessible={false} />
        </HapticPressable>
      ))}
      {enabled && isFetching ? (
        <View style={s.searching} accessibilityLiveRegion="polite">
          <ActivityIndicator size="small" color={sc.textMuted} />
          <Text style={[typography.body, muted]}>Searching exercises…</Text>
        </View>
      ) : enabled && isSuccess && !found.length ? (
        <Text style={[typography.body, s.nothing, muted]} accessibilityLiveRegion="polite">{`No exercise matches “${q}”. Try a shorter word.`}</Text>
      ) : enabled && isError && !found.length ? (
        <View accessibilityLiveRegion="polite">
          <LoadFailedNotice message="Exercises did not load." testID="exercise-search-error"
            onRetry={() => { if (inRetryTaps()) return; lastRetryTap.current = Date.now(); void refetch(); }} />
        </View>
      ) : null}
    </Screen>
  );
}

const s = StyleSheet.create({
  flex: { flex: 1, minWidth: 0 },
  head: { paddingHorizontal: layout.gutter, paddingTop: spacing.lg, paddingBottom: spacing.sm, gap: spacing.md },
  titleRow: { flexDirection: 'row', gap: spacing.sm },
  close: { width: layout.touchMin, height: layout.touchMin, alignItems: 'center', justifyContent: 'center', marginEnd: -spacing.sm },
  box: { ...typography.body, minHeight: 52, borderWidth: StyleSheet.hairlineWidth, borderRadius: radius.input, paddingHorizontal: spacing.md, paddingVertical: spacing.sm },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, minHeight: 52, borderBottomWidth: StyleSheet.hairlineWidth, paddingVertical: spacing.sm },
  part: { fontSize: 13 }, // the builder's
  searching: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, marginTop: spacing.sm },
  nothing: { marginTop: spacing.sm },
});
