import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { FoodReviewUnavailableError, loadCoachFoodReview, type ClientFast, type RecordedFoodEntry } from '../../../api/coachFoodReviewApi';
import { useCurrentMacrosForClient } from '../../../hooks/useMacros';
import {
  groupRecordedMeals,
  resolveCoachTargets,
  sumFoodEntries,
} from '../../../utils/coach/foodReview';
import type { ThemeColors } from '../../../theme/ThemeProvider';
import type { ClientProfile } from '../../../types';
import type { ClientDetailStyles } from './styles';
import { getTodayString } from '../../../utils/date';
import { fastWords } from '../../../utils/coach/fastBesideMeals';
import { FoodLogDay } from './FoodLogDay';
import { kcalText, plusDays } from './thisWeek';

const SENTENCE = { fontSize: 14, lineHeight: 20, letterSpacing: 0.1, textTransform: 'none' } as const; // the pill's words as they are written

/** "Goal: 2,200 kcal and 165 g protein a day", with what is set of the two; null when neither is. */
function goalLine(t: { calories: number | null; protein: number | null } | null): string | null {
  const parts = [t?.calories != null ? `${kcalText(t.calories)} kcal` : null, t?.protein != null ? `${t.protein} g protein` : null].filter(Boolean);
  return parts.length ? `Goal: ${parts.join(' and ')} a day` : null;
}

export function FoodLogReviewSection({
  clientId,
  profile,
  today,
  reloadKey = 0,
  onOpenMessages,
  colors,
  styles,
}: {
  clientId: string;
  profile?: ClientProfile | null;
  /** The client's own day (YYYY-MM-DD), the last of the days counted; the phone's while it is not known. */
  today?: string;
  /** Another number reads the meals and the goal again: the page's pull. */
  reloadKey?: number;
  onOpenMessages?: () => void;
  colors: ThemeColors;
  styles: ClientDetailStyles;
}) {
  const [days, setDays] = useState<7 | 14 | 30>(7);
  const [meals, setMeals] = useState<RecordedFoodEntry[]>([]);
  const [fasts, setFasts] = useState<ClientFast[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const currentTarget = useCurrentMacrosForClient(clientId);
  const targets = !currentTarget.isLoading && !currentTarget.isError
    ? resolveCoachTargets(currentTarget.data, profile)
    : null;

  // COACH-MEAL-PHOTO-M: an expired photo link re-reads the review once per load (mount, day change, pull, Retry),
  // quietly: the rows stay (no spinner, no error card), fresh links replace the old ones, a failed re-read keeps them.
  const photoReread = useRef(false);
  const windowKey = useRef('');
  windowKey.current = `${clientId}:${days}`;
  const rereadPhotos = useCallback(() => {
    if (photoReread.current) return;
    photoReread.current = true;
    const key = `${clientId}:${days}`;
    loadCoachFoodReview(clientId, days).then((r) => { if (windowKey.current === key) setMeals(r.meals); }, () => undefined);
  }, [clientId, days]);

  // `behind` (the pull): what is on the page stays until the answer is here. An answer for other days is dropped.
  const load = useCallback(async (behind = false) => {
    const key = `${clientId}:${days}`;
    photoReread.current = false;
    if (!behind) {
      setLoading(true);
      setError(null);
    }
    try {
      const result = await loadCoachFoodReview(clientId, days);
      if (windowKey.current !== key) return;
      setMeals(result.meals);
      setFasts(result.fasts);
      setError(null);
    } catch (err) {
      console.error('FoodLogReviewSection: load failed', err);
      if (windowKey.current !== key) return;
      setError(err instanceof FoodReviewUnavailableError
        ? err.message
        : 'Food logs could not be loaded. Check the connection, then tap Retry.');
    } finally {
      if (windowKey.current === key) setLoading(false);
    }
  }, [clientId, days]);

  useEffect(() => {
    load();
  }, [load]);

  const { refetch: readGoal } = currentTarget;
  const pulled = useRef(reloadKey);
  useEffect(() => {
    if (pulled.current === reloadKey) return;
    pulled.current = reloadKey;
    void load(true);
    void readGoal();
  }, [reloadKey, load, readGoal]);

  // The server's answer to 7 days reaches into an eighth; the page counts the days it names.
  const from = plusDays(today ?? getTodayString(), 1 - days);
  const counted = useMemo(() => meals.filter((m) => m.date.slice(0, 10) >= from), [meals, from]);
  const grouped = useMemo(() => groupRecordedMeals(counted), [counted]);
  const windowTotals = useMemo(() => sumFoodEntries(counted), [counted]);
  // FAST-FOOD-M: the cards, newest first. A day with a fast and no meal has one too, which counts as no logged day.
  const cards = useMemo(() => {
    const shown = fasts.filter((f) => f.day >= from && fastWords(f, Date.now()));
    const meal = new Map(grouped);
    return [...new Set([...meal.keys(), ...shown.map((f) => f.day)])].sort().reverse()
      .map((day) => ({ day, meals: meal.get(day) ?? [], fasts: shown.filter((f) => f.day === day) }));
  }, [grouped, fasts, from]);

  return (
    <>
      <View style={styles.foodReviewHeader}>
        <Text style={[styles.sectionTitle, { flex: 1 }]} accessibilityRole="header">Food log</Text>
        <View style={styles.foodReviewChips}>
          {([7, 14, 30] as const).map((d) => (
            <TouchableOpacity
              key={d}
              onPress={() => setDays(d)}
              style={[styles.foodReviewChip, days === d && styles.foodReviewChipActive]}
              accessibilityRole="button"
              accessibilityLabel={`Review the last ${d} days of food logs`}
              accessibilityState={{ selected: days === d }}
            >
              <Text
                style={[
                  styles.foodReviewChipText,
                  days === d && styles.foodReviewChipTextActive,
                ]}
              >
                {d}d
              </Text>
            </TouchableOpacity>
          ))}
        </View>
      </View>

      {onOpenMessages ? (
        <View style={styles.actionsRow}>
          <TouchableOpacity style={styles.actionPill} onPress={onOpenMessages} accessibilityRole="button">
            <Text style={[styles.actionPillText, SENTENCE]}>Send feedback</Text>
          </TouchableOpacity>
        </View>
      ) : null}

      {loading ? (
        <View style={styles.emptyCard}>
          <ActivityIndicator color={colors.primary} />
          <Text style={styles.emptyText}>Loading meals…</Text>
        </View>
      ) : error ? (
        <View style={styles.emptyCard}>
          <Ionicons name="cloud-offline-outline" size={32} color={colors.textMuted} />
          <Text style={styles.emptyText}>{error}</Text>
          <TouchableOpacity style={styles.textAction} onPress={() => void load()} accessibilityRole="button">
            <Text style={[styles.actionPillText, SENTENCE]}>Retry</Text>
          </TouchableOpacity>
        </View>
      ) : (
        <>
          {grouped.length === 0 ? (
            <View style={[styles.emptyCard, cards.length > 0 && { marginBottom: 12 }]}>
              <Ionicons name="restaurant-outline" size={32} color={colors.textMuted} />
              <Text style={styles.emptyText}>No meals logged in the last {days} days.</Text>
            </View>
          ) : (
            <View style={styles.foodReviewDayCard}>
              {currentTarget.isLoading ? (
                <Text style={styles.logMacros}>Loading target…</Text>
              ) : currentTarget.isError ? (
                <Text style={styles.logMacros}>Target unavailable. Pull down to try again.</Text>
              ) : goalLine(targets) ? (
                <Text style={styles.foodReviewDayDate}>{goalLine(targets)}</Text>
              ) : (
                <Text style={styles.logMacros}>No daily target available.</Text>
              )}
              <Text style={[styles.logMacros, { marginTop: 2 }]}>
                {`Logged ${Math.min(grouped.length, days)} of ${days} days. Average ${kcalText(Math.round(windowTotals.calories / grouped.length))} kcal and ${Math.round(windowTotals.protein / grouped.length)}\u00A0g protein.`}
              </Text>
            </View>
          )}
          {cards.map((card) => (
            <FoodLogDay key={card.day} {...card} goal={targets?.calories ?? null} onPhotoError={rereadPhotos} colors={colors} styles={styles} />
          ))}
        </>
      )}
    </>
  );
}
