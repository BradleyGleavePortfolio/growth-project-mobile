/**
 * RingsHomeScreen — UI-1 client Home, "rings and tiles" (owner 10-09; V1_1_UI_SPEC UI-1),
 * rendered by HomeScreen when featureFlags.clientHomeRings is on. HomeScreen keeps the
 * day and workout reads; this layout shows the coach row and bell (coachless: Roman
 * locked), the date, three dials (calories, protein and today's movements, RINGS-TODAY-M; sleep is a tile), Roman's line
 * (coached only), the day's one forest button, the tiles, Join a coach for a coachless client (m#654; under the tiles, so
 * that the first page has one clear next step, FIRST-WEEK-M #CABO-E27) and the one notice slot (today's Home notices, most urgent first, one at
 * a time); an ended plan's "Renew now" banner sits above the dials (RENEWAL3 B1) and a failed
 * payment shows alone under them (#RINGS-PAY-SLOT). Every read refreshes on open: focus
 * and a return to the foreground. Edit tiles follows in the next UI-1 pull request.
 * HOME-C-M (#ALM-E182; C7 Style B B_home1 for the rings on forest, Style C C_home1 and the Food day for the shape):
 * everything down to the dials stands on one forest masthead from the top of the phone, and the page with its 24 pt
 * corners overlaps the masthead's foot and holds the rest. The look only: order, words and actions are UI-1's.
 */
import React, { useCallback, useRef, useState } from 'react';
import { RefreshControl, ScrollView, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useNavigation, type NavigationProp, type ParamListBase } from '@react-navigation/native';
import { useTheme } from '../../../theme/ThemeProvider';
import { layout, radius, typography, withAlpha, type SemanticTokens } from '../../../theme/tokens';
import { openFood } from '../../../navigation/openFood';
import { openTrain } from '../../../navigation/openTrain';
import { useCurrentUser } from '../../../hooks/useCurrentUser';
import { useTodayCheckIn } from '../../../hooks/useApi';
import { useWearableSamples } from '../../../hooks/useWearableSamples';
import { useWearableConnections } from '../../../hooks/useWearableConnections';
import { useRefreshOnOpen } from '../../../hooks/useRefreshOnOpen';
import { usePhysicianOk } from '../../../hooks/usePhysicianOk';
import { useDeviceHealthOnOpen } from '../../../hooks/useDeviceHealthOnOpen';
import { bucketDateLocal } from '../../../utils/date';
import { QuietError, QuietLoading } from '../../../ui/states/QuietStates';
import { PrimaryButton, TextLink } from '../../../ui';
import { useScreenInsets } from '../../../ui/layout/Screen';
import { StyleCMasthead, StyleCPaper } from '../../../ui/layout/StyleCPage';
import HomeHeaderActions from '../../../components/home/HomeHeaderActions';
import CoachlessHomeSlot from '../../../components/coachless/CoachlessHomeSlot';
import HomeDial, { DIAL_SIZE, TRACK_ALPHA } from '../../../components/home/rings/HomeDial';
import { SkeletonList } from '../../../ui/skeletons/Skeleton';
import { foodDial, lastNightSleep, noHealthSource, proteinDial, sleepWeek, type DialView } from '../../../components/home/rings/homeRings';
import { sleepTile, type ReadState } from '../../../components/home/rings/homeTiles';
import { movementsDial } from '../../../components/home/rings/movements';
import type { WorkoutOffer, WorkoutsToday } from '../../../components/home/rings/useWorkoutsToday';
import HomeRomanLine from '../../../components/home/rings/HomeRomanLine';
import TourTip from '../../../components/tour/TourTip';
import HomeTiles, { type HomeTilesProps } from '../../../components/home/rings/HomeTiles';
import { HomeNoticeSlot } from '../../../components/home/HomeNoticeSlot';
import { DunningBanner } from '../../../entitlements/dunning/DunningBanner';
import PendingInviteBanner from '../../../components/PendingInviteBanner';
import RenewalHome from '../../../components/renewal/RenewalHome';
import FinishJoining from '../../../components/join/FinishJoining';
import ProfileNudge from '../../../components/home/ProfileNudge';
import PushPermissionCard from '../../../components/home/PushPermissionCard';
import CoachIntroductionBanner from '../../../components/home/CoachIntroductionBanner';
import FullMacrosIntroCard from '../../../components/home/FullMacrosIntroCard';
import TutorialTarget from '../../../components/tutorial/TutorialTarget';
import { featureFlags } from '../../../config/featureFlags';
import { REVEAL_COPY } from '../../../lib/consultation/copy';
import { fillCopy } from '../../../lib/consultation/engine';
import { currentGate } from '../../../tutorial/tutorialMachine';
import { emitTutorialSignal } from '../../../tutorial/tutorialEvents';
import { useTutorialStore } from '../../../tutorial/tutorialStore';
import { homeDateLine } from '../homeDate';

export interface RingsHomeScreenProps {
  day: HomeTilesProps['day'] & {
    error: string | null; retrying: boolean; calories: number | undefined; calorieTarget: number | undefined; protein?: number; proteinTarget?: number;
  };
  workout: Omit<WorkoutsToday, 'settled'> & Pick<WorkoutOffer, 'exists' | 'hasCoachPlan'> & {
    label: string; hint: string; onContinue: () => void;
    /** The button starts a workout: not one under way, and not only a way to Train. */
    starts: boolean;
    /** The words may take a second line (HOME-NEXT-STEP: a day and a workout's name). */
    wraps?: boolean;
  };
  refreshing: boolean;
  onRefresh: () => Promise<void>;
  /** "Try again" under the day's message: the day read again, or the glass that was not saved added again. */
  onTryAgain: () => Promise<void>;
}

/** The plan page's own line, without its second sentence on the coach. */
const PHYSICIAN_LINE = fillCopy(REVEAL_COPY.physicianStart, { coachless: true });

/** The finger's reach past "I have the OK": nothing on the upper side, where the day's button ends 3 pt above it. */
const PHYSICIAN_OK_REACH = { top: 0, bottom: 8, left: 8, right: 8 };

const readState = (q: { isSuccess: boolean; isError: boolean }): ReadState => (q.isSuccess ? 'ok' : q.isError ? 'failed' : 'pending');

/** A screen reader passes over a lone dash: "Movements, — done" would be heard as "Movements, done". */
const dialLabel = (name: string, v: DialView, opens: string): string =>
  `${[name, v.value === '—' ? 'not loaded' : `${v.value} ${v.unit}`, v.sub].filter(Boolean).join(', ')}. Opens ${opens}`;

/** Home's one green, as drawn (the owner's pick, 12-22), and StyleCMasthead's own (it gives the top strip the same):
 *  everything on this page that is or matches it reads this line. */
const homeGreen = (sc: SemanticTokens): string => sc.surface.forestBand;

/** The one built masthead on its green: Home's scroll has the page colour behind its foot, so the green is painted here. */
function HomeMasthead({ children, testID }: { children: React.ReactNode; testID: string }) {
  return <View style={{ backgroundColor: homeGreen(useTheme().semanticColors) }} testID={testID}><StyleCMasthead>{children}</StyleCMasthead></View>;
}

/** Before the signed-in person is read: Home's own green top with quiet marks where the actions, the date and the dials
 *  come, and the grey bars on the page, so no light page flashes ahead of Home. No words; hidden from a screen reader, as the bars were. */
export function RingsHomeWaiting() {
  const { semanticColors: sc } = useTheme();
  const quiet = withAlpha(sc.textOnAccent, 0.16);
  return (
    <SafeAreaView edges={['top', 'left', 'right']} style={[styles.fill, { backgroundColor: homeGreen(sc) }]} testID="home-waiting"
      accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <HomeMasthead testID="home-waiting-masthead">
        <View style={styles.waitingActions}><View style={[styles.waitingBar, { backgroundColor: quiet }]} /></View>
        <View style={[styles.waitingBar, { backgroundColor: quiet }]} />
        <View style={styles.waitingDials}>
          {['calories', 'protein', 'movements'].map((dial) => (
            <View key={dial} style={styles.waitingDial}><View style={[styles.waitingRing, { borderColor: withAlpha(sc.textOnAccent, TRACK_ALPHA) }]} /></View>
          ))}
        </View>
      </HomeMasthead>
      <StyleCPaper><SkeletonList count={5} /></StyleCPaper>
    </SafeAreaView>
  );
}

export default function RingsHomeScreen({ day, workout, refreshing, onRefresh, onTryAgain }: RingsHomeScreenProps) {
  const { semanticColors: sc } = useTheme();
  const navigation = useNavigation<NavigationProp<ParamListBase>>();
  const currentUser = useCurrentUser();
  const coached = !!currentUser?.coach_id;
  const pageArea = useRef<ScrollView>(null);
  // FIRST-WEEK-M (#CABO-E27): the plan page's own line stands beside the button until the client says the OK is there. Nothing is locked.
  const physician = usePhysicianOk(workout);
  const { ask: askPhysician } = physician;
  const waits = physician.waits && workout.starts;
  // MSG-TIME-M: with a coach the ask for alerts stands first on the page until it is answered, message or not: the coach's first
  // one may go out minutes after the sign-up, when the app is closed already.
  const [askShown, setAskShown] = useState(false);
  const asksAlerts = coached && askShown;
  // One thing at a time: Roman's tip waits until the ask is answered, or known not to come.
  const [askDue, setAskDue] = useState(true);
  // Until the health answers are known a button that starts a workout is in outline too, without the line: same place, same size.
  // And any button while the ask stands over it: one green button at a time.
  const quiet = waits || asksAlerts || (workout.starts && !physician.known);
  // TOUR-STEP5-M: the tour's targets step points at the Calories dial here (the older Home has its targets card).
  const tourTargets = useTutorialStore((s) =>
    featureFlags.clientTutorial && s.tutorial.status === 'active' && currentGate(s.tutorial)?.target === 'macro-card');
  // One window per local day (last 7 days through tomorrow's midnight), so the query key is
  // stable: Home reopens on cached data and pull to refresh refetches the same key.
  const now = new Date();
  const timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone;
  const today = bucketDateLocal(now, timeZone);
  const sleepRead = useWearableSamples(
    { bucket: 'SLEEP_RECOVERY', ...sleepWeek(now, timeZone), granularity: 'day', preferredOnly: true },
    { enabled: !!currentUser },
  );
  const checkIn = useTodayCheckIn(today, !!currentUser);
  const connections = useWearableConnections();
  const { refetch: refetchSleep } = sleepRead;
  const { refetch: refetchCheckIn } = checkIn;
  const { refetch: refetchConnections } = connections;
  const refresh = useCallback(async (again = false) => {
    await Promise.all([again ? onTryAgain() : onRefresh(), askPhysician(), refetchSleep(), refetchCheckIn(), refetchConnections()]);
  }, [onRefresh, onTryAgain, askPhysician, refetchSleep, refetchCheckIn, refetchConnections]);

  // Refresh on open: Home's reads again on each refocus and return to the foreground; Health on this phone
  // on first open and on each return to the app, so last night reaches the Sleep tile without opening Health.
  useDeviceHealthOnOpen(connections.data);
  useRefreshOnOpen(() => {
    void refetchSleep(); void refetchCheckIn(); void refetchConnections();
  });

  // ROMAN-NOTICE-M: Roman's line says what Roman is, so it takes more room. Where the glass is too short for that at the phone's
  // letters (as laid out by the phone's own engine in RingsHomeScreen.test), the day's button comes first and stays whole.
  // The physician line over the button takes its own room (FIRST-WEEK-M).
  const { height, fontScale } = useWindowDimensions();
  const { top, bottom } = useScreenInsets();
  const buttonFirst = coached && height - top - bottom < 280 + 270 * fontScale + (waits ? 40 : 0);
  const romanLine = coached ? <HomeRomanLine /> : null;

  const calories = foodDial({ ready: day.ready, eaten: day.calories, target: day.calorieTarget });
  const protein = proteinDial({ ready: day.ready, eaten: day.protein, target: day.proteinTarget });
  const movements = movementsDial({ ...workout, today });
  // #RINGS-CONNECT: Connections only when the client's connections list none connected and Health has no
  // number for last night; every other state opens Recovery (HomeTiles). Both sit in the Home stack, so Back lands on Home.
  const noSource = noHealthSource(connections);
  const sleep = sleepTile({
    ...lastNightSleep(sleepRead.data, now, timeZone),
    checkInHours: Number((checkIn.data as { sleep_hours?: number | string | null } | null | undefined)?.sleep_hours) || null,
    reads: { health: readState(sleepRead), checkIn: readState(checkIn) },
    noSource,
  });

  const green = homeGreen(sc);

  return (
    <SafeAreaView edges={['top', 'left', 'right']} style={[styles.fill, { backgroundColor: green }]} testID="home-ground">
      {/* Behind the scroll: a pull down shows the masthead's green above it (the spinner on it), a bounce at the foot the page. */}
      <View style={[styles.behind, { backgroundColor: sc.bgPrimary }]} pointerEvents="none" testID="home-page-behind" />
      <ScrollView
        ref={pageArea}
        testID="home-scroll"
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl testID="home-refresh-control" refreshing={refreshing} onRefresh={() => refresh()} tintColor={sc.textOnAccent} colors={[sc.accent]} />
        }
      >
        <HomeMasthead testID="home-masthead">
          <View style={styles.top}><HomeHeaderActions layout="rings" ground={green} /></View>
          {day.error ? (
            <View testID="home-day-data-error-card" style={[styles.error, { backgroundColor: sc.bgSurface }]}>
              <QuietError layout="inline" message={day.error} onRetry={() => void refresh(true)} retrying={day.retrying} testID="home-day-data-error" />
            </View>
          ) : null}
          <Text testID="home-date" style={[typography.eyebrow, styles.date, { color: sc.textOnMastheadMuted }]}>{homeDateLine(new Date())}</Text>
          {/* RENEWAL3 B1: the ended plan's "Renew now" banner (and its Day 0/1/7 pop-up) above the dials, as the GOAL draws it:
              14 pt under the date and about 14 pt over the rings (11 here plus the ring's own inset). */}
          <RenewalHome style={[styles.renew, { backgroundColor: green === sc.surface.masthead ? sc.surface.forestBand : sc.surface.masthead }]} />
          <View style={styles.dials} testID="home-dials">
            {/* Behind the dial and only during that step, so the dial keeps its tap and Home its layout. */}
            {tourTargets ? (
              <TutorialTarget id="macro-card" style={styles.caloriesSpot}><View testID="home-dial-calories-spot" /></TutorialTarget>
            ) : null}
            <HomeDial label="Calories" view={calories} testID="home-dial-calories" accessibilityLabel={dialLabel('Calories', calories, 'Food')}
              onPress={() => { emitTutorialSignal('macro_card_opened'); openFood(navigation); }} />
            <HomeDial label="Protein" view={protein} testID="home-dial-protein" accessibilityLabel={dialLabel('Protein', protein, 'Food')}
              onPress={() => openFood(navigation)} />
            <HomeDial label="Movements" view={movements} testID="home-dial-movements" accessibilityLabel={dialLabel('Movements', movements, 'Train')}
              onPress={() => openTrain(navigation)} />
          </View>
        </HomeMasthead>
        <View style={styles.page} testID="home-page"><StyleCPaper scrolls style={styles.paper}>
          {/* #RINGS-PAY-SLOT: the failed payment alone, up under the dials (renewal is above them); every other notice waits in the slot. */}
          <DunningBanner surface="HomeScreen" presentation="section" style={styles.pay} />
          {coached ? <PushPermissionCard presentation="home" onShown={setAskShown} onDue={setAskDue} style={styles.alerts} /> : null}
          {currentUser ? <TourTip id="home" page={pageArea} waits={coached && askDue} style={{ marginTop: 24 }} /> : null}
          {buttonFirst ? null : romanLine}
          <View style={coached ? styles.cta : styles.ctaFirst}>
            {workout.exists === 'loading' ? (
              <QuietLoading label="Loading" rows={1} testID="cta-skeleton" />
            ) : workout.exists ? (
              <>
                {/* It grows as far as the words of the button under it, so that the button stays over the tab bar at the largest letters. */}
                {waits ? <Text testID="home-physician-line" maxFontSizeMultiplier={1.6} style={[styles.physicianLine, { color: sc.textPrimary }]}>{PHYSICIAN_LINE}</Text> : null}
                <PrimaryButton label={workout.label} accessibilityHint={workout.hint} onPress={workout.onContinue} wrap={workout.wraps} tone={quiet ? 'outline' : 'forest'} testID="home-continue-cta" />
                {waits ? (
                  <TextLink label="I have the OK" tone="accent" labelStyle={styles.physicianOk} onPress={physician.haveIt} hitSlop={PHYSICIAN_OK_REACH} style={styles.physicianLink} testID="home-physician-ok" />
                ) : null}
              </>
            ) : (
              // With no workout yet, food logging is the primary action (as on today's Home).
              <PrimaryButton label="Log a meal →" accessibilityLabel="Log a meal" onPress={() => openFood(navigation)} tone={asksAlerts ? 'outline' : 'forest'} testID="home-explore-cta" />
            )}
          </View>
          {buttonFirst ? romanLine : null}
          <HomeTiles day={day} sleep={sleep} checkIn={checkIn.data} refreshing={refreshing} noSource={noSource} />
          <CoachlessHomeSlot part="join" />
          {/* UI-1 spec item 9: one notice at a time, most urgent first (HomeNoticeSlot's rank). */}
          <HomeNoticeSlot style={styles.notices}>
            <PendingInviteBanner />
            {coached ? null : <PushPermissionCard presentation="section" />}
            <FinishJoining />
            <CoachIntroductionBanner />
            <FullMacrosIntroCard carbsG={day.carbsTarget} fatG={day.fatTarget} />
            <ProfileNudge hasCoachPlan={workout.hasCoachPlan} hasTargets={(day.calorieTarget ?? 0) > 0} />
          </HomeNoticeSlot>
        </StyleCPaper></View>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  behind: { position: 'absolute', left: 0, right: 0, bottom: 0, height: '50%' },
  content: { flexGrow: 1 },
  top: { paddingTop: 6 },
  error: { borderRadius: radius.card, paddingHorizontal: 16, paddingVertical: 4, marginBottom: 20 }, // a card, as ink on the green would not read
  page: { flexGrow: 1 },
  paper: { paddingHorizontal: layout.gutter, paddingBottom: 48 },
  date: { marginBottom: 7 }, // with the dials' 11: 18 from the date to the dials when there is no banner
  renew: { marginTop: 7, marginBottom: 0 },
  dials: { flexDirection: 'row', justifyContent: 'space-between', marginTop: 11 },
  caloriesSpot: { position: 'absolute', top: 0, bottom: 0, left: 0, width: '33%' }, // the Calories dial's own box (HomeDial)
  cta: { marginTop: 20 },
  ctaFirst: { marginTop: 24 }, // the first thing on the page
  physicianLine: { ...typography.body, lineHeight: 24, textAlign: 'center', marginBottom: 14 },
  // 14 pt from the button to the words and the tiles where they stand without it: the 44 pt the finger has reach past the words.
  physicianLink: { marginTop: 3, marginBottom: -11 },
  physicianOk: { ...typography.bodyMd, lineHeight: 22, textAlign: 'center' },
  pay: { marginTop: 24, marginBottom: 0, paddingTop: 0, paddingBottom: 0, borderTopWidth: 0 }, // the page's own top edge stands for its rule; the Roman line or the button below brings its own gap
  alerts: { marginTop: 24 },
  notices: { marginTop: layout.sectionGap },
  // The real parts' own heights (the 44 pt row, the date, the dials with their two lines), so nothing jumps when Home comes.
  waitingActions: { height: 50, justifyContent: 'center', paddingTop: 6, marginBottom: 20 },
  waitingBar: { width: 150, height: 13, borderRadius: radius.chip },
  waitingDials: { flexDirection: 'row', justifyContent: 'space-between', marginTop: 18, paddingBottom: 45 },
  waitingDial: { width: '33%', alignItems: 'center' },
  waitingRing: { width: DIAL_SIZE - 5, height: DIAL_SIZE - 5, margin: 2.5, borderRadius: DIAL_SIZE / 2, borderWidth: 7 }, // HomeDial's own ring
});
