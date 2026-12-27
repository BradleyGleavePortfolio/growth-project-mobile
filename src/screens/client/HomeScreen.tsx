/**
 * HomeScreen — today's verified summary, one primary action and a hairline
 * metric row. Existing Home sections retain their order and handlers.
 */

import React, { useEffect, useCallback, useState } from 'react';
import {
  View,
  Text,
  Pressable,
  ScrollView,
  RefreshControl,
  StyleSheet,
} from 'react-native';
import { SkeletonScreen } from '../../ui/skeletons/Skeleton';
import { useFocusEffect, useNavigation, NavigationProp, ParamListBase } from '@react-navigation/native';
import { useCurrentUser } from '../../hooks/useCurrentUser';
import { useMacroTargets } from '../../hooks/useMacroTargets';
import { useSettings } from '../../hooks/useSettings';
import { useClientStore } from '../../store/clientStore';
import { track } from '../../lib/analytics';
import { radius, typography } from '../../theme/tokens';
import { SafeAreaView } from 'react-native-safe-area-context';
import { openTrain } from '../../navigation/openTrain';
import { useTheme } from '../../theme/ThemeProvider';
// Sprint B-2 — cross-pillar holistic insights tile (component shipped
// in PR #130; this PR places it on HomeScreen).
import HolisticInsightsTile from '../../components/home/HolisticInsightsTile';
import PendingInviteBanner from '../../components/PendingInviteBanner';
import FinishJoining from '../../components/join/FinishJoining';
import { DunningBanner } from '../../entitlements/dunning/DunningBanner';
import HomeHeaderActions from '../../components/home/HomeHeaderActions';
import RenewalHome from '../../components/renewal/RenewalHome';
import PushPermissionCard from '../../components/home/PushPermissionCard';
import CoachIntroductionBanner from '../../components/home/CoachIntroductionBanner';
// A1-COACHLESS: banner, code sheet and scripted Roman card for a client with
// no coach. Renders nothing unless the server flag coachless_home is on.
import CoachlessHomeSlot from '../../components/coachless/CoachlessHomeSlot';
import { useClientNeedsCoach } from '../../components/coachless/JoinCoachState';
// Client tutorial (C08/C09): pinned macro card and Message your coach row.
// Renders nothing unless featureFlags.clientTutorial.
import TutorialHomeSlot from '../../components/tutorial/TutorialHomeSlot';
// Lighter start for never-trackers (onboarding contract v1 addition 8): the
// grid shows calories and protein only while the macro display mode is
// 'simple', and a one-time Roman card introduces carbohydrate and fat when
// the simple week ends. 'full' (the existing grid) when the backend is silent.
import FullMacrosIntroCard from '../../components/home/FullMacrosIntroCard';
import { useMacroDisplayMode } from '../../macros/macroDisplayStore';
import { homeCells, type HomeCell } from '../../macros/macroDisplay';
import { workoutApi } from '../../services/api';
import { workoutBuilderApi } from '../../api/workoutBuilderApi';
import {
  loadActiveWorkoutSession,
  type PersistedActiveWorkoutSession,
} from '../../storage/activeWorkoutSession';
import ProfileNudge from '../../components/home/ProfileNudge';
import { useRefreshOnOpen } from '../../hooks/useRefreshOnOpen';
import { getTodayString } from '../../utils/date';
import { homeDateLine } from './homeDate';
import { isWorkoutDoneToday, type WorkoutRowLike } from '../../utils/workout/workoutDoneToday';
import { assignmentPlanName } from '../../utils/workout/assignmentPrescription';
import { isInProgress } from '../../utils/workout/startedWorkout';
import { dayAssignment, drawnPlanName, homeBuilt } from '../../utils/workout/planDisplayName';
import CoachErrorState from '../../components/community/coach/CoachErrorState';
import { featureFlags } from '../../config/featureFlags';
import { countsInDay } from '../../utils/log/queuedDay';
// UI-1 rings and tiles layout, behind featureFlags.clientHomeRings (on in the store build).
import RingsHomeScreen, { RingsHomeWaiting, type RingsWorkoutReads } from './home/RingsHomeScreen';

// ─── Progress line ────────────────────────────────────────────────────────────

function buildProgressLine(mealsLogged: number, workoutDone: boolean, planName: string | null, inProgress: boolean): string {

  const parts: string[] = [];

  if (mealsLogged === 1) parts.push('One meal logged.');
  else if (mealsLogged === 2) parts.push('Two meals logged.');
  else if (mealsLogged === 3) parts.push('Three meals logged.');
  else if (mealsLogged > 3) parts.push(`${mealsLogged} meals logged.`);

  if (inProgress) {
    parts.push('A workout is in progress.');
  } else if (workoutDone) {
    parts.push('Workout complete.');
  } else if (planName) {
    parts.push(`${planName} is ready.`);
  }

  return parts.join(' ');
}

// ─── NumberCell ────────────────────────────────────────────────────────────────

interface NumberCellProps {
  label: string;
  value: string;
  hint?: string;
  onPress?: () => void;
  accessibilityLabel?: string;
}

function NumberCell({ label, value, hint, onPress, accessibilityLabel }: NumberCellProps) {
  const { semanticColors: sc } = useTheme();
  const Inner = (
    <View style={{ width: '100%', paddingVertical: 20, paddingHorizontal: 4 }}>
      <Text style={{ ...typography.eyebrow, color: sc.textMuted, marginBottom: 6 }}>
        {label}
      </Text>
      <Text testID={`home-value-${label}`} style={{ ...typography.h2, color: sc.textPrimary, fontVariant: ['tabular-nums'] }}>
        {value}
      </Text>
      {hint ? (
        <Text style={{ ...typography.bodySmall, fontSize: 13, color: sc.textMuted, marginTop: 4 }}>
          {hint}
        </Text>
      ) : null}
    </View>
  );
  if (onPress) {
    return (
      <Pressable
        onPress={onPress}
        accessibilityRole="button"
        accessibilityLabel={accessibilityLabel ?? `${label}: ${value}`}
        style={({ pressed }) => ({ flex: 1, minWidth: 0, minHeight: 44, opacity: pressed ? 0.7 : 1 })}
      >
        {Inner}
      </Pressable>
    );
  }
  return <View style={{ flex: 1, minWidth: 0 }}>{Inner}</View>;
}

// ─── Main Screen ──────────────────────────────────────────────────────────────

export default function HomeScreen() {
  const { semanticColors: sc } = useTheme();
  const currentUser = useCurrentUser();
  // Coachless clients have no Roman (139-15): no face on the load error.
  const romanLocked = useClientNeedsCoach();
  const { settings, loaded: settingsLoaded } = useSettings();
  const {
    foodLogs,
    dailyTotals,
    waterOz,
    selectedDate,
    hasLoadedDay,
    isLoading,
    loadError,
    loadDayData,
    loadProfile,
  } = useClientStore();

  const navigation = useNavigation<NavigationProp<ParamListBase>>();
  const [refreshing, setRefreshing] = useState(false);
  // B1 (owner ruling 10-08 23:5x): food, water and workouts are the client's
  // own basic functions, open to every client with or without a package, so
  // Home never waits on the entitlement check or shows an access line.
  const dayReady = hasLoadedDay && selectedDate === getTodayString();

  // Stable today date
  const today = new Date();

  // Derive state
  const mealsLogged = (() => {
    if (!dayReady) return 0;
    // FIX-931R2 (LS-931R2B B3): a food the server refused is shown in the day but is no logged meal.
    const mealTypes = new Set(foodLogs.filter(countsInDay).map((f) => f.mealType));
    return mealTypes.size;
  })();

  // B11: workoutDone now comes from /workouts (most recent N sessions). A
  // session with `date` in today's local calendar day satisfies the
  // "workout complete" copy. Falling back to `false` on network error so
  // the home line never claims a workout was done when we couldn't verify.
  const [workoutDone, setWorkoutDone] = useState<boolean>(false);
  const [pendingPlanName, setPendingPlanName] = useState<string | null>(null);
  const [pendingAssignmentId, setPendingAssignmentId] = useState<string | null>(null);
  const [hasCoachPlan, setHasCoachPlan] = useState(false);
  const [activeWorkout, setActiveWorkout] = useState<PersistedActiveWorkoutSession | null>(null);
  // History or a pending coach assignment makes Continue useful. Only show
  // Explore once both reads confirm empty; a failed read keeps workouts reachable.
  const [workoutExists, setWorkoutExists] = useState<boolean | 'loading'>('loading');
  const [workoutReads, setWorkoutReads] = useState<RingsWorkoutReads>({ history: null, assignments: null });
  // UI-1 rings Home: a return to the foreground re-reads the workouts too (useRefreshOnOpen below).
  const [foregrounds, setForegrounds] = useState(0);
  useFocusEffect(useCallback(() => {
    let cancelled = false;
    if (!currentUser) return;
    // The rings Home keeps the verified Train dial and button while it re-reads (no flash on each open).
    if (!featureFlags.clientHomeRings) setWorkoutExists('loading');
    (async () => {
      try {
        const [history, assignments, active] = await Promise.allSettled([
          workoutApi.getAll(featureFlags.clientHomeRings ? 20 : 5), // rings: a week of the client's own workouts
          workoutBuilderApi.listMyAssignments(),
          loadActiveWorkoutSession(currentUser.id),
        ]);
        const rows = history.status === 'fulfilled'
          ? (history.value.data as WorkoutRowLike[] | undefined) || []
          : [];
        const done = isWorkoutDoneToday(rows, getTodayString());
        // CLIENT-DAY-FIXES-M: the rings Home offers Train's workout for the day; the classic Home its first open row.
        const pending = assignments.status !== 'fulfilled' ? undefined : homeBuilt() ? dayAssignment(assignments.value)
          : assignments.value.find((assignment) => !assignment.completed_at);
        const saved = active.status === 'fulfilled' ? active.value?.session ?? null : null;
        // CLIENT-FRESH-READ-M: opened with nothing entered, and the coach changed its exercises since: nothing to resume.
        const savedWorkout = saved && isInProgress(saved, assignments.status === 'fulfilled' ? assignments.value : null) ? saved : null;
        if (!cancelled) {
          setWorkoutDone(done);
          setPendingPlanName((pending && drawnPlanName(assignmentPlanName(pending)?.trim(), 'home')) || null);
          setPendingAssignmentId(pending?.id ?? null);
          setHasCoachPlan(assignments.status === 'fulfilled' && assignments.value.some((assignment) => !!assignment.workout_plan));
          setActiveWorkout(savedWorkout);
          setWorkoutReads({
            history: history.status === 'fulfilled' ? rows : null,
            assignments: assignments.status === 'fulfilled' ? assignments.value : null,
          });
          setWorkoutExists(
            rows.length > 0 || !!pending || !!savedWorkout
            || history.status === 'rejected' || assignments.status === 'rejected',
          );
        }
      } catch {
        if (!cancelled) {
          setWorkoutDone(false);
          // On error, assume workouts exist so we don’t hide the CTA unnecessarily
          setWorkoutExists(true);
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [currentUser?.id, refreshing, foregrounds]));

  const workoutInProgress = !!activeWorkout;
  const dateLine = homeDateLine(today); // B34: "Thursday, 8 October", locale order
  const progressLine = buildProgressLine(mealsLogged, workoutDone, pendingPlanName, workoutInProgress);
  const workoutLabel = workoutInProgress ? 'Resume workout' : !workoutDone && pendingPlanName ? `Start ${pendingPlanName}` : 'Open Train';
  const workoutHint = workoutInProgress
    ? 'Opens your saved workout'
    : !workoutDone && pendingPlanName ? 'Opens the assigned workout' : 'Opens Train';

  // The Food Log uses approximate ml because day reads round to ounces.
  const waterValue = !dayReady || !settingsLoaded || loadError ? '—' : settings.unit === 'kg'
    ? `≈ ${Math.round(waterOz * 29.5735)} ml`
    : `${Math.round(waterOz * 10) / 10} oz`;

  // Macro display: prefer logged value; fall back to "0 of {target}g" when a
  // coach/onboarding target exists; fall back to a "Log to see" prompt only
  // when neither logged data nor a target is present. This is the contract:
  // never render a bare "—" with no path forward — Home always points the
  // user at their next action.
  // Same targets as the Food Log goal line (GET /me/macros/current); the cached
  // profile numbers only cover the first paint.
  const macroTargets = useMacroTargets();
  const proteinTarget = macroTargets?.protein ?? currentUser?.profile?.protein_target;
  const carbsTarget   = macroTargets?.carbs ?? currentUser?.profile?.carbs_target;
  const fatTarget     = macroTargets?.fat ?? currentUser?.profile?.fat_target;

  const buildMacro = (logged: number | undefined, target: number | undefined) => {
    if (!dayReady) {
      return { value: '—', hint: target ? `of ${Math.round(target)}g` : undefined, prompt: true };
    }
    if (logged && logged > 0) {
      return {
        value: `${Math.round(logged)}g`,
        hint: target ? `of ${Math.round(target)}g` : undefined,
        prompt: false,
      };
    }
    if (target && target > 0) {
      return { value: `0 of ${Math.round(target)}g`, hint: undefined, prompt: false };
    }
    // Dignified placeholder: an em-dash, not "Log to see". After Fix #1
    // (lean→backend wiring), this state is hit only briefly — between
    // an offline-finish of onboarding and the reconcile hook's first
    // successful PUT /profile. The cell stays pressable so the user can
    // navigate to Log and start populating data.
    return { value: '—', hint: undefined, prompt: true };
  };

  const protein = buildMacro(dailyTotals?.protein, proteinTarget);
  const carbs   = buildMacro(dailyTotals?.carbs,   carbsTarget);
  const fat     = buildMacro(dailyTotals?.fat,     fatTarget);

  const macroMode = useMacroDisplayMode(currentUser?.id ?? null);
  const calorieTarget = macroTargets?.calories ?? currentUser?.profile?.calorie_target;
  const calories = (() => {
    if (!dayReady) {
      return { value: '—', hint: calorieTarget ? `of ${Math.round(calorieTarget)} kcal` : undefined, prompt: true };
    }
    const logged = dailyTotals?.calories;
    if (logged && logged > 0) {
      return {
        value: `${Math.round(logged)}`,
        hint: calorieTarget ? `of ${Math.round(calorieTarget)} kcal` : 'kcal',
        prompt: false,
      };
    }
    if (calorieTarget && calorieTarget > 0) {
      return { value: '0', hint: `of ${Math.round(calorieTarget)} kcal`, prompt: false };
    }
    return { value: '—', hint: undefined, prompt: true };
  })();
  const macroCells = { CALORIES: calories, PROTEIN: protein, CARBS: carbs, FAT: fat };

  // Home always shows today, even after the Food Log (shared store) moved to another day.
  useEffect(() => {
    if (currentUser) {
      loadDayData(currentUser.id, getTodayString());
      loadProfile(currentUser.id);
    }
  }, [currentUser?.id]);

  useFocusEffect(
    useCallback(() => {
      if (currentUser && selectedDate && selectedDate !== getTodayString()) {
        void loadDayData(currentUser.id, getTodayString());
      }
    }, [currentUser?.id, selectedDate]),
  );
  // UI-1 rings Home: the day re-reads on every open, quietly (no pull spinner). On focus the effect above
  // already re-reads a day the Food Log moved; a return to the foreground re-reads today and the workouts.
  useRefreshOnOpen((why) => {
    if (!featureFlags.clientHomeRings || !currentUser) return;
    if (why === 'foreground') setForegrounds((n) => n + 1);
    if (why === 'foreground' || selectedDate === getTodayString()) void loadDayData(currentUser.id, getTodayString());
  });

  const onRefresh = useCallback(async () => {
    if (!currentUser) return;
    setRefreshing(true);
    try {
      await Promise.all([
        loadDayData(currentUser.id, getTodayString()),
        loadProfile(currentUser.id),
      ]);
    } finally {
      setRefreshing(false);
    }
  }, [currentUser?.id]);

  const onContinue = () => {
    track('home_continue_tapped', { surface: 'home_hero' });
    if (activeWorkout) {
      navigation.navigate('WorkoutTab', {
        screen: 'ActiveWorkout',
        initial: false,
        pop: true, // back to the logger that is open, never a second one over an exercise page
        params: {
          routineName: activeWorkout.routineName,
          exercises: activeWorkout.exercisesJson,
          assignmentId: activeWorkout.assignmentId,
          resume: true,
        },
      });
    } else if (!workoutDone && pendingPlanName && pendingAssignmentId) {
      navigation.navigate('WorkoutAssignmentDetail', { assignmentId: pendingAssignmentId });
    } else {
      openTrain(navigation);
    }
  };

  const goToLog = () => {
    track('home_macro_tapped', { surface: 'home_macro_grid' });
    navigation.navigate('Log');
  };

  if (!currentUser) {
    return featureFlags.clientHomeRings ? <RingsHomeWaiting /> : <SkeletonScreen />;
  }
  if (featureFlags.clientHomeRings) {
    return (
      <RingsHomeScreen
        day={{ ready: dayReady, error: loadError, retrying: isLoading || refreshing, calories: dailyTotals?.calories, calorieTarget,
          protein: dailyTotals?.protein, carbs: dailyTotals?.carbs, fat: dailyTotals?.fat, proteinTarget, carbsTarget, fatTarget,
          simple: macroMode === 'simple', waterOz }}
        workout={{ exists: workoutExists, label: workoutLabel, hint: workoutHint, onContinue, hasCoachPlan, ...workoutReads }}
        refreshing={refreshing}
        onRefresh={onRefresh}
      />
    );
  }

  return (
    <SafeAreaView edges={['top', 'left', 'right']} style={{ flex: 1, backgroundColor: sc.bgPrimary }}>
      <ScrollView
        testID="home-scroll"
        contentContainerStyle={{ paddingHorizontal: 24, paddingTop: 24, paddingBottom: 48 }}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl
            testID="home-refresh-control"
            refreshing={refreshing}
            onRefresh={onRefresh}
            tintColor={sc.textPrimary}
          />
        }
      >
        <HomeHeaderActions />
        {loadError ? (
          <CoachErrorState
            message={loadError}
            onRetry={() => void onRefresh()}
            retrying={isLoading || refreshing}
            testID="home-day-data-error"
            roman={!romanLocked}
          />
        ) : null}
        {/* Hero */}
        <Text testID="home-date" style={{ ...typography.eyebrow, color: sc.textMuted, marginBottom: 16 }}>
          {dateLine}
        </Text>
        {progressLine ? (
          <Text style={{ ...typography.h1, color: sc.textPrimary, marginBottom: 24 }}>
            {progressLine}
          </Text>
        ) : null}
        <RenewalHome />

        {/* Single CTA — conditional on whether workouts exist */}
        {workoutExists === 'loading' ? (
          // Skeleton placeholder while loading — no ActivityIndicator
          <View
            style={{
              height: 60,
              backgroundColor: sc.bgSurface,
              borderRadius: radius.button,
              borderWidth: StyleSheet.hairlineWidth,
              borderColor: sc.border,
            }}
            testID="cta-skeleton"
          />
        ) : workoutExists ? (
          <Pressable
            style={({ pressed }) => ({
              backgroundColor: sc.accent,
              minHeight: 44,
              borderRadius: radius.button,
              paddingVertical: 16,
              paddingHorizontal: 16,
              alignItems: 'center',
              opacity: pressed ? 0.85 : 1,
            })}
            onPress={onContinue}
            accessibilityRole="button"
            accessibilityLabel={workoutLabel}
            accessibilityHint={workoutHint}
            testID="home-continue-cta"
          >
            <Text style={{ ...typography.bodyMd, color: sc.textOnAccent }}>{workoutLabel}</Text>
          </Pressable>
        ) : (
          // With no workout yet, food logging is the primary action.
          <Pressable
            onPress={() => navigation.navigate('Log')}
            accessibilityRole="button"
            accessibilityLabel="Log a meal"
            testID="home-explore-cta"
            style={({ pressed }) => ({
              backgroundColor: sc.accent, minHeight: 44, borderRadius: radius.button,
              paddingVertical: 16, paddingHorizontal: 16, alignItems: 'center', opacity: pressed ? 0.85 : 1,
            })}
          >
            <Text style={{ ...typography.bodyMd, color: sc.textOnAccent }}>
              {'Log a meal →'}
            </Text>
          </Pressable>
        )}

        {!dayReady && !loadError ? (
          <Text style={{ ...typography.bodySmall, color: sc.textMuted, marginTop: 16 }}>
            Loading today's food and water…
          </Text>
        ) : null}
        {/* Owner 10-09 00:0x: "Join a coach" for a client with no coach, every app session. */}
        <CoachlessHomeSlot part="join" />
        {/* All current metrics in one row, without the former 96 pt gap. */}
        <View
          style={{
            flexDirection: 'row', borderTopWidth: StyleSheet.hairlineWidth,
            borderBottomWidth: StyleSheet.hairlineWidth, borderColor: sc.border, marginTop: 24, marginBottom: 24,
          }}
          testID={macroMode === 'simple' ? 'home-number-grid-simple' : 'home-number-grid'}
        >
          {homeCells(macroMode).map((cell: HomeCell) => {
            if (cell === 'WATER') return <NumberCell key={cell} label="WATER" value={waterValue} />;
            const m = macroCells[cell];
            const word = cell.toLowerCase();
            const title = word.charAt(0).toUpperCase() + word.slice(1);
            return (
              <NumberCell
                key={cell}
                label={cell}
                value={m.value}
                hint={m.hint}
                onPress={m.prompt ? goToLog : undefined}
                accessibilityLabel={
                  m.prompt
                    ? `Log a meal to see your ${word}`
                    : `${title}: ${m.value}${m.hint ? `, ${m.hint}` : ''}`
                }
              />
            );
          })}
        </View>
        {/* Supporting sections keep their original relative order. */}
        <FinishJoining />
        <DunningBanner surface="HomeScreen" presentation="section" />
        <CoachlessHomeSlot part="roman" />
        <PendingInviteBanner />
        <PushPermissionCard presentation="section" />
        <ProfileNudge hasCoachPlan={hasCoachPlan} hasTargets={!!calorieTarget && calorieTarget > 0} />
        <CoachIntroductionBanner />
        <FullMacrosIntroCard carbsG={carbsTarget} fatG={fatTarget} />
        <TutorialHomeSlot />
        <HolisticInsightsTile />
      </ScrollView>
    </SafeAreaView>
  );
}
