/**
 * Coach Codes screen (b#658 code tools, server flag FEATURE_COACH_CODE_TOOLS).
 *
 * List, create, rotate (with a grace period), turn off, and share each code
 * as text or as a QR. Shows today's signups per code and warns when a code
 * gets far more signups than usual (`unusual_today`), the sign it leaked.
 * Mounted by CoachCodesEntry only when GET /coach/codes answers; while the
 * server flag is off the entry shows the legacy InviteCodesScreen.
 *
 * Style C (K1, COACH-INVITES-C-M): the green top, white cards, one forest button.
 * What the pages beside it share is exported here: CodesPage (its loading page),
 * PullGround and PageTitle (Who joined and Invites).
 *
 * Until Get paid is finished no code is shared: the list says so itself
 * (INVITE-STRIPE-STOP-M, lib/coachSetup/shareStop.ts).
 */
import React, { useCallback, useContext, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Keyboard,
  Modal,
  Pressable,
  RefreshControl,
  ScrollView,
  Share,
  StyleSheet,
  Text,
  TextInput,
  View,
  useWindowDimensions,
  type LayoutChangeEvent,
  type RefreshControlProps,
  type StyleProp,
  type TextInputProps,
  type ViewStyle,
} from 'react-native';
import * as Sharing from 'expo-sharing';
import { Ionicons } from '@expo/vector-icons';
import type { NavigationProp, ParamListBase } from '@react-navigation/native';
import { captureRef } from 'react-native-view-shot';
import { SafeAreaFrameContext } from 'react-native-safe-area-context';
import { useTheme } from '../../theme/ThemeProvider';
import { colors as palette, gold, layout, radius, spacing, typography, voiceFaces, withAlpha } from '../../theme/tokens';
import { PrimaryButton, TextLink } from '../../ui/buttons/PrimaryButton';
import { Screen, useScreenInsets } from '../../ui/layout/Screen';
import { useWindowInsets } from '../../ui/layout/ScreenArea';
import CodeQr from '../../components/coach/CodeQr';
import FinishGetPaid from '../../components/coach/setup/FinishGetPaid';
import { useComeBack } from '../../hooks/useComeBack';
import { JOIN_WITH_A_CODE } from '../../lib/coachSetup/connectCopy';
import { needsGetPaid } from '../../lib/coachSetup/shareStop';
import { Masthead, mealStyles, Notice } from './meals/mealUi';
import {
  coachCodesApi,
  coachCodesErrorMessage,
  newCreateKey,
  ROTATE_GRACE_CHOICES,
  type CoachCode,
  type CoachCodeList,
  type CoachCodeSignupsByCode,
} from '../../api/coachCodesApi';

const STATUS_LABEL: Record<CoachCode['status'], string> = {
  active: 'Active',
  retiring: 'Retiring',
  revoked: 'Off',
  expired: 'Expired',
  used_up: 'Used up',
};

function shortDate(iso: string | null): string | null {
  if (!iso) return null;
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return null;
  return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
}

export function shareMessage(c: Pick<CoachCode, 'code' | 'join_url'>): string {
  return `Use code ${c.code} to join TGP Fitness: ${c.join_url}`;
}

/** "Signups: N today · N in 7 days · N in total", and "· N of M used" on a capped code (CO_A item 15). */
function signupsLine(c: CoachCode, today: CoachCodeSignupsByCode | undefined): string {
  const parts = [
    ...(today ? [`${today.today} today`] : []),
    `${c.signups_7d} in 7 days`,
    `${c.signups_total} in total`,
    ...(c.max_uses ? [`${c.used_count ?? 0} of ${c.max_uses} used`] : []),
  ];
  return `Signups: ${parts.join(' · ')}`;
}

/** Behind a page's scroll area: a pull down shows green over the green top, a bounce at the foot the page's colour. */
export function PullGround() {
  const { semanticColors: sc } = useTheme();
  return (
    <View style={StyleSheet.absoluteFill} pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants" testID="pull-ground">
      <View style={[styles.fill, { backgroundColor: sc.surface.masthead }]} />
      <View style={[styles.fill, { backgroundColor: sc.bgPrimary }]} />
    </View>
  );
}

/** For the Masthead's `title`: Back under this page's own name, a control at the right of its row, and the serif title. */
export function PageTitle({ title, onBack, backLabel = 'Back', backTestID, trailing }: {
  title: string; onBack?: () => void; backLabel?: string; backTestID?: string; trailing?: React.ReactNode;
}) {
  const { semanticColors: sc } = useTheme();
  return (
    <>
      {onBack || trailing ? (
        <View style={mealStyles.backRow}>
          {onBack ? (
            <Pressable accessibilityRole="button" accessibilityLabel={backLabel} onPress={onBack} hitSlop={8} testID={backTestID}
              style={({ pressed }) => [mealStyles.back, pressed && mealStyles.pressed]}>
              <Ionicons name="chevron-back" size={24} color={sc.textOnAccent} />
            </Pressable>
          ) : <View />}
          {trailing}
        </View>
      ) : null}
      <Text accessibilityRole="header" style={[mealStyles.title, { color: sc.textOnAccent }]}>{title}</Text>
    </>
  );
}

/** Invite codes around whatever it shows: the same page and green top while it loads, when it fails and over the list. */
export function CodesPage({ navigation, stopped, refreshControl, scrollRef, testID, children }: {
  navigation: NavigationProp<ParamListBase>; stopped: boolean; refreshControl?: React.ReactElement<RefreshControlProps>;
  scrollRef?: React.Ref<ScrollView>; testID: string; children: React.ReactNode;
}) {
  const { semanticColors: sc } = useTheme();
  return (
    <View style={styles.fill}>
      <PullGround />
      <Screen
        edges={[]}
        scrollClearsKeyboard
        refreshControl={refreshControl}
        scrollRef={scrollRef}
        style={styles.clear}
        contentStyle={[styles.content, { backgroundColor: sc.bgPrimary }]}
        testID={testID}
      >
        <Masthead
          title={<PageTitle title="Invite codes" onBack={navigation.canGoBack?.() ? () => navigation.goBack() : undefined} backTestID="coach-codes-back" />}
          sub={stopped ? JOIN_WITH_A_CODE : 'Share a code, its link or its QR. Clients who join with it are connected to you.'}
        />
        {children}
      </Screen>
    </View>
  );
}

/** What went wrong, in ink beside a gold edge; `card` when it stands on the page itself. */
function Problem({ text, card, box, onLayout, testID }: {
  text: string; card?: boolean; box?: React.Ref<View>; onLayout?: (e: LayoutChangeEvent) => void; testID?: string;
}) {
  const { semanticColors: sc } = useTheme();
  return (
    <View
      ref={box}
      accessible
      accessibilityRole="alert"
      onLayout={onLayout}
      style={[card && [styles.card, { backgroundColor: sc.bgSurface, borderColor: sc.border }], styles.problem, { borderLeftColor: gold[500] }]}
      testID={testID}
    >
      <Text style={[typography.body, { color: sc.textPrimary }]}>{text}</Text>
    </View>
  );
}

export default function CoachCodesScreen({
  initial,
  navigation,
}: {
  initial: CoachCodeList;
  navigation: NavigationProp<ParamListBase>;
}) {
  const { semanticColors: sc } = useTheme();
  const insets = useScreenInsets();
  const area = useContext(SafeAreaFrameContext)?.y ?? 0; // where the page begins in the window: under the offline band while it shows
  const { height } = useWindowDimensions();
  const scrollRef = useRef<ScrollView>(null);
  const bannerRef = useRef<View>(null);
  const [codes, setCodes] = useState<CoachCode[]>(initial.codes);
  const [note, setNote] = useState(initial.tracking_note);
  const [today, setToday] = useState<Map<string, CoachCodeSignupsByCode>>(new Map());
  const [refreshing, setRefreshing] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [banner, setBanner] = useState<{ text: string; id: number } | null>(null);
  const failures = useRef(0);
  const seen = useRef(0); // the failure the page has gone to
  const [rotating, setRotating] = useState<CoachCode | null>(null);
  const [qrFor, setQrFor] = useState<CoachCode | null>(null);
  const stopped = codes.some(needsGetPaid);
  const asked = useRef(0);
  const shown = useRef(0); // the list, or the coach's own change, that the rows show: a list asked for before it is old

  /** Every failure is a new one, also with the same words: its line is a box of its own, so a phone tells its place. */
  const fail = useCallback((text: string) => {
    failures.current += 1;
    setBanner({ text, id: failures.current });
  }, []);

  const loadSignups = useCallback(async () => {
    try {
      // 8 days: today plus the full trailing week that unusual_today compares against.
      const s = await coachCodesApi.signups(8);
      setToday(new Map(s.by_code.map((r) => [r.code, r])));
    } catch {
      // Counts are extra: the list still shows each code's 7-day total.
      setToday(new Map());
    }
  }, []);

  useEffect(() => {
    void loadSignups();
  }, [loadSignups]);

  /** Pulled by the coach, or in silence when the page comes back to the front: then a failure changes nothing. */
  const refresh = useCallback(async (silent = false) => {
    asked.current += 1;
    const n = asked.current;
    if (!silent) setRefreshing(true);
    try {
      const list = await coachCodesApi.list();
      if (silent && n < shown.current) return void refresh(true); // a code changed meanwhile: this list is older than the page
      shown.current = n;
      setCodes(list.codes);
      setNote(list.tracking_note);
      setBanner(null);
      await loadSignups();
    } catch (err) {
      if (!silent) fail(coachCodesErrorMessage(err, 'load'));
    } finally {
      if (!silent) setRefreshing(false);
    }
  }, [fail, loadSignups]);
  useComeBack(navigation, () => void refresh(true), { foreground: true });
  useEffect(() => { if (stopped) setQrFor(null); }, [stopped]);

  /**
   * Replace rows the server returned by id; add new ones (a created code, a
   * rotation's successor, an archived coach link) at the top of the codes,
   * under the coach link. An answer that leaves the word on Get paid out keeps the row's last one.
   */
  const applyChange = (next: CoachCode, previous?: CoachCode | null) => {
    asked.current += 1;
    shown.current = asked.current;
    setCodes((prev) => {
      const incoming = [...(previous ? [previous] : []), next];
      const out = prev.map((c) => {
        const now = incoming.find((n) => n.id === c.id);
        return now ? { share_needs_get_paid: c.share_needs_get_paid, ...now } : c;
      });
      for (const n of incoming) {
        if (out.some((c) => c.id === n.id)) continue;
        const at = n.kind === 'coach_link' ? 0 : out.findIndex((c) => c.kind !== 'coach_link');
        out.splice(at < 0 ? out.length : at, 0, n);
      }
      return out;
    });
  };

  const rotate = async (code: CoachCode, graceHours: number) => {
    setRotating(null);
    setBusyId(code.id);
    setBanner(null);
    try {
      const res = await coachCodesApi.rotate(code, graceHours);
      applyChange(res.code, res.previous);
      void loadSignups();
    } catch (err) {
      fail(coachCodesErrorMessage(err, 'rotate'));
    } finally {
      setBusyId(null);
    }
  };

  const revoke = (code: CoachCode) => {
    Alert.alert(
      `Turn off ${code.code}?`,
      'New signups with this code stop now. Clients who already joined stay connected to you.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Turn off',
          style: 'destructive',
          onPress: async () => {
            setBusyId(code.id);
            setBanner(null);
            try {
              const res = await coachCodesApi.revoke(code.id);
              applyChange(res.code);
            } catch (err) {
              fail(coachCodesErrorMessage(err, 'revoke'));
            } finally {
              setBusyId(null);
            }
          },
        },
      ],
    );
  };

  const shareText = async (code: CoachCode) => {
    try {
      await Share.share({ message: shareMessage(code), url: code.join_url });
    } catch {
      fail('The share sheet did not open. Copy the code instead: ' + code.code);
    }
  };

  /**
   * The answer to a press on a card far down stands at the top of the list: the page goes there when it is out of sight,
   * once for each failure. A phone tells every later change of its place too, when the coach has gone on to something else.
   */
  const seeBanner = ({ nativeEvent: { layout: place } }: LayoutChangeEvent) => {
    if (!banner || seen.current === banner.id) return;
    seen.current = banner.id;
    bannerRef.current?.measureInWindow((_x, y) => {
      if (y >= area + insets.top && y + place.height <= height - 100) return; // 100: the tab bar
      scrollRef.current?.scrollTo({ y: place.y - insets.top - layout.statusBarGap, animated: true });
    });
  };

  // The Modals stay siblings of the Screen.
  return (
    <>
      <CodesPage
        navigation={navigation}
        stopped={stopped}
        scrollRef={scrollRef}
        // Under the clock on an iPhone and over the green top, as on Clients; Android draws the spinner on a white disc of its own.
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => refresh()} progressViewOffset={insets.top} style={styles.spinner} tintColor={sc.textOnAccent} colors={[sc.accent]} />}
        testID="coach-codes-screen"
      >
        <CreateCode onCreated={(c) => applyChange(c)} page={scrollRef} />
        <View style={styles.doors}>
          <OutlineButton label="Bulk invite from a list" onPress={() => navigation.navigate('BulkInvite')} testID="coach-codes-bulk-invite" style={styles.door} />
          <OutlineButton label="Emailed invites" onPress={() => navigation.navigate('CoachInvites')} testID="coach-codes-emailed-invites" style={styles.door} />
        </View>
        {stopped ? <FinishGetPaid navigation={navigation} onCodes /> : null}
        {banner ? <Problem key={banner.id} card text={banner.text} box={bannerRef} onLayout={seeBanner} testID="coach-codes-banner" /> : null}
        {codes.map((c) => {
          const live = c.status === 'active' || c.status === 'retiring';
          // A retiring code is already replaced: it can only be turned off early.
          const shareable = c.status === 'active';
          const joined = c.kind === 'invite_code' && c.signups_total > 0;
          const t = today.get(c.code);
          const until = c.status === 'retiring' ? shortDate(c.expires_at) : null;
          return (
            <View key={`${c.id}:${c.code}`} style={[styles.card, { backgroundColor: sc.bgSurface, borderColor: sc.border }]} testID={`coach-code-${c.code}`}>
              <View style={styles.row}>
                <Text style={[styles.code, { color: sc.textPrimary }]} maxFontSizeMultiplier={1.3} selectable={!stopped}>{c.code}</Text>
                <View style={styles.state}>
                  {busyId === c.id ? <ActivityIndicator color={sc.accent} /> : null}
                  <View style={[styles.pill, { borderColor: live ? sc.accent : sc.border }]}>
                    <Text style={[styles.pillText, live && { color: sc.accentText }]}>{STATUS_LABEL[c.status]}</Text>
                  </View>
                </View>
              </View>
              <View>
                <Text style={styles.meta}>
                  {c.kind === 'coach_link' ? 'Coach link' : c.label || 'Code'}
                  {c.package ? ` · ${c.package.name}` : ''}
                </Text>
                {until ? <Text style={styles.meta}>Keeps working until {until}</Text> : null}
                {c.status === 'active' && c.expires_at ? (
                  <Text style={styles.meta}>Expires {shortDate(c.expires_at)}</Text>
                ) : null}
                {c.rotated_to ? <Text style={styles.meta}>Replaced by {c.rotated_to.code}</Text> : null}
                <Text style={styles.meta}>{signupsLine(c, t)}</Text>
              </View>
              {t?.unusual_today ? (
                <View testID={`coach-code-unusual-${c.code}`}>
                  <Notice icon="alert-circle-outline">
                    Many more signups today than usual. If this code was posted somewhere public, rotate it.
                  </Notice>
                </View>
              ) : null}
              {(live && (!stopped || c.kind === 'invite_code')) || joined ? (
                <View style={styles.actions}>
                  {shareable && !stopped ? (
                    <>
                      <Action label="Share" onPress={() => shareText(c)} id={`share-${c.code}`} />
                      <Action label="QR" onPress={() => setQrFor(c)} id={`qr-${c.code}`} />
                    </>
                  ) : null}
                  {joined ? (
                    <Action
                      label="Who joined"
                      onPress={() => navigation.navigate('InviteCodeRedeemers', { inviteCodeId: c.id, code: c.code })}
                      id={`joined-${c.code}`}
                    />
                  ) : null}
                  {live && c.kind === 'invite_code' ? (
                    <Action label="Turn off" onPress={() => revoke(c)} id={`revoke-${c.code}`} disabled={busyId !== null} destructive />
                  ) : null}
                </View>
              ) : null}
              {shareable ? (
                // CO_A item 16: Rotate in its own 44 pt row below a hairline, apart from the everyday actions.
                <View style={[styles.rotateRow, { borderTopColor: sc.border }]}>
                  <Pressable
                    style={({ pressed }) => [styles.rotate, busyId !== null && styles.disabled, pressed && mealStyles.pressed]}
                    onPress={() => setRotating(c)}
                    disabled={busyId !== null}
                    accessibilityRole="button"
                    testID={`coach-code-rotate-${c.code}`}
                  >
                    <Ionicons name="refresh-outline" size={16} color={palette.graphite} />
                    <Text style={styles.rotateText}>Rotate</Text>
                  </Pressable>
                </View>
              ) : null}
            </View>
          );
        })}
        <Text style={styles.note}>{note}</Text>
      </CodesPage>

      <Modal visible={rotating !== null} transparent animationType="fade" onRequestClose={() => setRotating(null)}>
        <SmallWindow testID="coach-code-rotate-sheet">
          <Text accessibilityRole="header" style={[mealStyles.cardTitle, styles.windowTitle, { color: sc.textPrimary }]}>Replace {rotating?.code}</Text>
          <Text style={styles.meta}>
            A new code with the same settings is made now. Clients who already joined stay connected to you.
          </Text>
          {ROTATE_GRACE_CHOICES.map((g) => (
            <OutlineButton key={g.hours} label={g.label} onPress={() => rotating && rotate(rotating, g.hours)} testID={`coach-code-grace-${g.hours}`} />
          ))}
          <TextLink label="Cancel" underline={false} onPress={() => setRotating(null)} />
        </SmallWindow>
      </Modal>

      <QrSheet code={qrFor} onClose={() => setQrFor(null)} onShareText={shareText} />
    </>
  );
}

/** A second button of these pages: outlined, 48 high, its words on as many lines as they need. */
function OutlineButton({ label, onPress, testID, style }: { label: string; onPress: () => void; testID?: string; style?: StyleProp<ViewStyle> }) {
  const { semanticColors: sc } = useTheme();
  return (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      style={({ pressed }) => [styles.outline, { borderColor: sc.accent }, style, pressed && mealStyles.pressed]}
      testID={testID}
    >
      <Text style={[styles.outlineText, { color: sc.accentText }]}>{label}</Text>
    </Pressable>
  );
}

/** One of a card's everyday actions. */
function Action({ label, onPress, id, disabled, destructive }: { label: string; onPress: () => void; id: string; disabled?: boolean; destructive?: boolean }) {
  const { colors, semanticColors: sc } = useTheme();
  return (
    <Pressable
      style={({ pressed }) => [styles.action, { borderColor: sc.border }, disabled && styles.disabled, pressed && mealStyles.pressed]}
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      testID={`coach-code-${id}`}
    >
      <Text style={[styles.actionText, { color: destructive ? colors.error : sc.accentText }]}>{label}</Text>
    </Pressable>
  );
}

/** A small light window in the middle of the phone; what is longer than the phone scrolls inside it. */
function SmallWindow({ testID, children }: { testID: string; children: React.ReactNode }) {
  const { semanticColors: sc } = useTheme();
  const insets = useWindowInsets(); // a Modal starts at the window's top, over the offline band
  return (
    <View style={[styles.scrim, { backgroundColor: withAlpha(sc.textPrimary, 0.42), paddingVertical: Math.max(layout.gutter, insets.top, insets.bottom) }]}>
      <ScrollView style={[styles.window, { backgroundColor: sc.bgSurface }]} contentContainerStyle={styles.windowBody} alwaysBounceVertical={false} testID={testID}>
        {children}
      </ScrollView>
    </View>
  );
}

function CreateCode({ onCreated, page }: { onCreated: (c: CoachCode) => void; page: React.RefObject<ScrollView | null> }) {
  const { semanticColors: sc } = useTheme();
  const clock = useScreenInsets().top + layout.statusBarGap;
  const { fontScale } = useWindowDimensions();
  const formRef = useRef<View>(null);
  const place = useRef({ y: 0, height: 0 }); // of the form, in the page
  const [open, setOpen] = useState(false);
  const [label, setLabel] = useState('');
  const [maxUses, setMaxUses] = useState('');
  const [days, setDays] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // One key per create attempt, reused on every retry of the same inputs.
  const keyRef = useRef<string | null>(null);
  const edit = (set: (v: string) => void) => (v: string) => {
    keyRef.current = null;
    set(v);
  };

  // The phone brings the field in use over its keyboard, not the buttons under it. This brings the whole form, never its top under the clock.
  useEffect(() => {
    const shown = Keyboard.addListener('keyboardDidShow', ({ endCoordinates }) => {
      formRef.current?.measureInWindow((_x, top) => {
        const { y, height } = place.current;
        const to = Math.max(clock, endCoordinates.screenY - spacing.md - height);
        if (top > to) page.current?.scrollTo({ y: y - to, animated: true });
      });
    });
    return () => shown.remove();
  }, [clock, page]);

  const submit = async () => {
    setError(null);
    const body: { label?: string; max_uses?: number; expires_at?: string } = {};
    if (label.trim()) body.label = label.trim();
    if (maxUses.trim()) {
      const n = Number(maxUses.trim());
      if (!Number.isInteger(n) || n < 1) return setError('Signup limit must be a whole number of 1 or more.');
      body.max_uses = n;
    }
    if (days.trim()) {
      const n = Number(days.trim());
      if (!Number.isInteger(n) || n < 1 || n > 365) return setError('Days must be a whole number from 1 to 365.');
      body.expires_at = new Date(Date.now() + n * 24 * 60 * 60 * 1000).toISOString();
    }
    keyRef.current = keyRef.current ?? newCreateKey();
    setBusy(true);
    try {
      const res = await coachCodesApi.create(body, keyRef.current);
      keyRef.current = null;
      onCreated(res.code);
      setOpen(false);
      setLabel('');
      setMaxUses('');
      setDays('');
    } catch (err) {
      setError(coachCodesErrorMessage(err, 'create'));
    } finally {
      setBusy(false);
    }
  };

  if (!open) return <PrimaryButton label="Create code" onPress={() => setOpen(true)} testID="coach-code-create-open" />;
  // Several lines, so that a long name is read whole at any text size; Return still closes the keyboard.
  const field: TextInputProps = {
    style: [styles.input, { color: sc.textPrimary, borderColor: sc.border, backgroundColor: sc.bgSurface }],
    placeholderTextColor: sc.textMuted,
    multiline: true,
    submitBehavior: 'blurAndSubmit',
  };
  // Room for the word "Create", which PrimaryButton lets grow to 160 percent: from 360 wide the two stand side by side at
  // every text size, at 320 up to 130 percent, where the word just fits, and over that one under the other.
  const half = [styles.half, { flexBasis: Math.max(110, 2 * layout.gutter + 51.5 * Math.min(fontScale, 1.6)) }];
  return (
    <View
      ref={formRef}
      onLayout={(e) => { place.current = e.nativeEvent.layout; }}
      style={[styles.card, { backgroundColor: sc.bgSurface, borderColor: sc.border }]}
      testID="coach-code-create-form"
    >
      <Text style={styles.fieldName}>Name (optional)</Text>
      <TextInput {...field} accessibilityLabel="Name (optional)" placeholder="e.g. Front desk" value={label} onChangeText={edit((v) => setLabel(v.replace(/\n/g, ' ')))} maxLength={60} testID="coach-code-create-label" />
      <Text style={styles.fieldName}>Signup limit (optional)</Text>
      <TextInput {...field} accessibilityLabel="Signup limit (optional)" value={maxUses} onChangeText={edit(setMaxUses)} keyboardType="number-pad" testID="coach-code-create-max" />
      <Text style={styles.fieldName}>Stops working after this many days (optional)</Text>
      <TextInput {...field} accessibilityLabel="Stops working after this many days (optional)" value={days} onChangeText={edit(setDays)} keyboardType="number-pad" testID="coach-code-create-days" />
      {error ? <Problem text={error} testID="coach-code-create-error" /> : null}
      <View style={styles.pair}>
        <OutlineButton label="Cancel" onPress={() => setOpen(false)} testID="coach-code-create-cancel" style={half} />
        <PrimaryButton label="Create" onPress={submit} loading={busy} testID="coach-code-create-submit" style={half} />
      </View>
    </View>
  );
}

function QrSheet({ code, onClose, onShareText }: { code: CoachCode | null; onClose: () => void; onShareText: (c: CoachCode) => void }) {
  const shotRef = useRef<View>(null);
  const openFor = useRef(code);
  openFor.current = code;
  const [error, setError] = useState<string | null>(null);
  const shareImage = async () => {
    if (!code) return;
    setError(null);
    try {
      const uri = await captureRef(shotRef, { format: 'png', quality: 1, result: 'tmpfile' });
      if (!(await Sharing.isAvailableAsync())) {
        setError('Sharing images is not available on this device. Share the link instead.');
        return;
      }
      if (openFor.current !== code) return; // the stop closed the window while the picture was made
      await Sharing.shareAsync(uri, { mimeType: 'image/png', dialogTitle: `Invite code ${code.code}` });
    } catch {
      if (openFor.current === code) setError('The QR image could not be shared. Share the link instead.');
    }
  };
  return (
    <Modal visible={code !== null} transparent animationType="fade" onRequestClose={onClose}>
      {code ? (
        <SmallWindow testID="coach-code-qr-sheet">
          <View ref={shotRef} collapsable={false} style={styles.qrBox}>
            <CodeQr value={code.qr_payload} size={232} code={code.code} />
            <Text style={styles.qrCode}>{code.code}</Text>
          </View>
          <Text style={styles.meta}>Scanning opens TGP Fitness with this code filled in.</Text>
          {error ? <Problem text={error} /> : null}
          <OutlineButton label="Share QR image" onPress={shareImage} testID="coach-code-qr-share-image" />
          <OutlineButton label="Share link" onPress={() => onShareText(code)} />
          <TextLink label="Close" underline={false} onPress={onClose} />
        </SmallWindow>
      ) : null}
    </Modal>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  clear: { backgroundColor: 'transparent' },
  spinner: { zIndex: 1 },
  content: { gap: spacing.md, paddingBottom: spacing['3xl'] },
  // Each as wide as its words, side by side; when both do not fit, each takes a whole line.
  doors: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  door: { flexGrow: 1, flexShrink: 0, maxWidth: '100%' },
  outline: { minHeight: 48, paddingHorizontal: 10, paddingVertical: 6, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderRadius: radius.button },
  outlineText: { ...typography.bodyMd, fontSize: 15, lineHeight: 22, textAlign: 'center' },
  card: { borderWidth: StyleSheet.hairlineWidth, borderRadius: radius.card, padding: spacing.lg, gap: spacing.sm },
  problem: { borderLeftWidth: 3, paddingLeft: spacing.md },
  row: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', columnGap: spacing.md, rowGap: spacing.xs },
  code: { flexShrink: 0, maxWidth: '100%', fontFamily: voiceFaces.semibold, fontSize: 22, lineHeight: 28, letterSpacing: 1 },
  state: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  pill: { paddingHorizontal: 10, paddingVertical: 2, borderWidth: 1, borderRadius: radius.chip },
  pillText: { fontFamily: voiceFaces.semibold, fontSize: 12, lineHeight: 18, color: palette.graphite },
  meta: { ...typography.bodySmall, color: palette.graphite },
  actions: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: spacing.sm },
  action: { minHeight: layout.touchMin, minWidth: layout.touchMin, paddingHorizontal: 10, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderRadius: radius.button },
  actionText: { fontFamily: voiceFaces.medium, fontSize: 14, lineHeight: 20 },
  disabled: { opacity: 0.5 },
  rotateRow: { borderTopWidth: StyleSheet.hairlineWidth, marginBottom: -spacing.md },
  rotate: { minHeight: layout.touchMin, flexDirection: 'row', alignItems: 'center', gap: spacing.sm, alignSelf: 'flex-start' },
  rotateText: { fontFamily: voiceFaces.medium, fontSize: 14, color: palette.graphite },
  input: { ...typography.body, minHeight: 48, borderWidth: 1, borderRadius: radius.input, paddingHorizontal: spacing.md, paddingVertical: 10 },
  // What a box is for stays over it when it is filled, close to its own box. One line each from 360 wide, so that Create
  // still stands over the number pad of a small Android.
  fieldName: { ...typography.bodySmall, fontSize: 13, lineHeight: 18, color: palette.graphite, marginBottom: -6 },
  pair: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  half: { flexGrow: 1, flexShrink: 0, minHeight: layout.buttonHeight },
  note: { ...typography.bodySmall, fontSize: 13, lineHeight: 19, color: palette.graphite, textAlign: 'center' },
  scrim: { flex: 1, justifyContent: 'center', paddingHorizontal: layout.gutter },
  window: { flexGrow: 0, borderRadius: radius.sheet },
  windowBody: { padding: 20, gap: 10 },
  windowTitle: { fontVariant: ['lining-nums'] }, // the code in it is read figure by figure
  // What a phone camera reads and the picture a client gets: black on white, no edge, no shadow.
  qrBox: { alignItems: 'center', backgroundColor: '#FFFFFF', padding: 16, borderRadius: 12, gap: 8 },
  qrCode: { fontSize: 20, fontWeight: '600', letterSpacing: 1, color: '#000000' },
});
