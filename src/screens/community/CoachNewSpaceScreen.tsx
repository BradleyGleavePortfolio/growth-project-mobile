/**
 * CoachNewSpaceScreen (D10-BUILD-COMMUNITY; C6CHAT-S-V2 v1, v2 and v3): New space in three steps on one route, inside
 * the shared Screen wrapper (its top bar the header, its one primary button the pinned footer; R8).
 *
 * v1: the name (2 to 120 characters once trimmed, as CreateCohortDto) and the kind, Chat space or Announcement space.
 * v2: who can join. "All my clients" is the radio, selected; "Create space" makes { name, kind, visibility: 'clients' }.
 * "Included with a package" opens v3 (R6). v3: the coach's live packages (coachPackagesApi.list, isLivePackage); "Create
 * space" makes { name, kind, visibility: 'package', package_ids } with at least one pick. The create goes through
 * useCreateCohort (one send per tap); a failure says why (alertCoachFailure's words; a name already used says "space",
 * D10C-W6) and keeps every entry. Close on v1 leaves;
 * Back on v2 or v3 steps back with the entries kept, and so do Android's Back and the iPhone edge swipe: usePreventRemove
 * holds them (native-stack passes preventNativeDismiss to the native screen only for it; a raw beforeRemove listener
 * cannot hold the swipe, ClientNavigator.tsx's m#521 note). A Create leaves once, with nothing held. Nothing is saved
 * to the phone. Every word draws whole at 320 pt and 130% text: the top bar's title wraps at a space between two equal
 * side slots sized to their content, and a card's title column fits "Announcement" (LS-D10C-1 B2 and its class).
 * The page is the app's page colour, Sunlit sand (the Screen wrapper's own bgPrimary, owner #203-E86), so the strip
 * and the page are one colour. Left out (R4; each its own v1 row, 203-D62, #203-E124): Public on TGP and "You can
 * change this later.".
 *
 * Layers (COACH-SPACE-LAYERS-M, v1 and v2): the third kind, Section; INSIDE, a row that opens the picker
 * (CoachInsideSheet, l3's look) with Top level and the sections a space can sit in from the Home's own list, and "Spaces
 * can sit up to 3 levels deep."; Create sends parent_id only when a section is picked. Step 2 starts on the section's own
 * visibility (v2's smart default): inside a package section Next opens the package pick, with v2 one Back away; else
 * All my clients as before. A section that left the list since (deleted elsewhere) reads as Top level; the server's
 * layout refusals say main's 409 sentence. Inside a second-level section Section is not offered (FIX-CSLM-1): it would
 * sit at the third level and hold nothing; a Section picked before falls back to Chat space.
 *
 * FIX-CSLM-2 (203-D73, owner #ALM-E59; the v3 frame "Inside a package section, Next opens the package pick"): the pick
 * opens with the section's packages ticked (package_ids on its list row, COACH-LIST-PACKAGE-IDS-BE; none when the row
 * carries none: null, [], or a server without that field). Only a section other than the last one resets the ticks, so
 * Back and Next keep his own changes. Under the packages, the panel says how many clients the ticked packages open the
 * space to now ("{n} clients get access now. Access ends when their package ends.", client_count from b#1277 through
 * usePackageReach); with none ticked, while a count is read, or when it fails, no panel and no number, and the pick and
 * Create work as before. Offline, a number already read stays on screen for the same set; a set never read shows none.
 *
 * FIX-CSLM-3 (OPERATOR RULING 7426891877, LO B1 = LS C1): the ticks stay in their package section. Next with the space
 * put anywhere else, or that section deleted elsewhere or no longer a package section, clears them, so the pick opens
 * with none ticked and Create sends none of them; back inside the section, Next ticks its packages again.
 */
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Alert, StyleSheet, Text, TextInput, View, type LayoutChangeEvent } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useNavigation, usePreventRemove } from '@react-navigation/native';
import HapticPressable from '../../components/HapticPressable';
import { Screen } from '../../ui/layout/Screen';
import { PrimaryButton } from '../../ui/buttons/PrimaryButton';
import { HapticService } from '../../ui/haptics/haptics.service';
import { useCoachCohorts, useCreateCohort, usePackageReach } from '../../hooks/useCoachCommunity';
import type { CreateCohortInput } from '../../api/coachCommunityApi';
import { describeCommunityFailure } from '../../api/communityErrors';
import { coachPackagesApi, isLivePackage, type CoachPackage } from '../../api/packagesApi';
import { forestPop as fp, layout, neutral, schemeCard, typography } from '../../theme/tokens';
import type { CoachCommunityNav } from './coachCommunityNavTypes';
import CoachInsideSheet, { TOP_LEVEL } from './CoachInsideSheet';
import { MAX_LEVEL, insideChoices } from './coachSpaceTree';

type Step = 'name' | 'who' | 'packages';
type Kind = NonNullable<CreateCohortInput['kind']>;
type IconName = React.ComponentProps<typeof Ionicons>['name'];
type Packages = { state: 'idle' | 'loading' | 'failed' } | { state: 'ready'; rows: CoachPackage[] };

const NAME_MIN = 2;
const NAME_MAX = 120;
/** main's name_taken sentence (communityErrors.ts) with this page's word, "space" (D10C-W6). */
const NAME_TAKEN = 'You already used this name for a space. Choose a different name.';
/** The server's layout refusals (b#1272: the section went, or a fourth level): main's 409 sentence (communityErrors.ts). */
const LAYOUT_CHANGED = 'This changed while you were looking at it. Refresh, then try again.';
const LAYOUT_CODES = ['community.layout.invalid_parent', 'community.layout.too_deep'];
/** v3's panel (C6S2-S-37, the v3 frame's words), one client in the singular (as m#1054's row gives it, #203-E15). */
const reachLine = (n: number) =>
  `${n} ${n === 1 ? 'client gets' : 'clients get'} access now. Access ends when their package ends.`;

/** alertCoachFailure's alert, word for word, except a name already used and a layout refusal. */
function alertCreateFailure(err: unknown): void {
  const f = describeCommunityFailure(err, 'moderate');
  const layout = f.code !== null && LAYOUT_CODES.includes(f.code);
  Alert.alert(f.title, f.code === 'community.cohort.name_taken' ? NAME_TAKEN : layout ? LAYOUT_CHANGED : f.message);
}
const KINDS: { kind: Kind; icon: IconName | '#'; title: string; line: string }[] = [
  { kind: 'chat', icon: '#', title: 'Chat space', line: 'Everyone in the space can post.' },
  { kind: 'announcement', icon: 'megaphone-outline', title: 'Announcement space', line: 'Only you post. Members react and reply in threads.' },
  { kind: 'section', icon: 'layers-outline', title: 'Section', line: 'A space that holds spaces. It has no chat of its own.' },
];

function Option({ icon, title, line, on, role, chevron, onPress, testID }: {
  icon: IconName | '#'; title: string; line: string; on: boolean; role: 'radio' | 'button'; chevron?: boolean; onPress: () => void; testID: string;
}): React.ReactElement {
  return (
    <HapticPressable intent="light" onPress={onPress} accessibilityRole={role} accessibilityLabel={`${title}, ${line}`}
      accessibilityState={role === 'radio' ? { checked: on } : undefined} style={[s.card, on && s.cardOn, on && schemeCard]} testID={testID}>
      <View style={[s.tile, on && s.tileOn]}>
        {icon === '#' ? <Text style={[s.hash, { color: on ? fp.onDeep : fp.forest }]}>#</Text>
          : <Ionicons name={icon} size={22} color={on ? fp.onDeep : fp.forest} />}
      </View>
      <View style={s.cardText}>
        <Text style={s.cardTitle}>{title}</Text>
        <Text style={s.cardLine}>{line}</Text>
      </View>
      {chevron ? <Ionicons name="chevron-forward" size={22} color={fp.n700} />
        : <View style={[s.radio, on && s.radioOn]}>{on ? <View style={s.radioDot} /> : null}</View>}
    </HapticPressable>
  );
}

export default function CoachNewSpaceScreen(): React.ReactElement {
  const navigation = useNavigation<CoachCommunityNav>();
  const create = useCreateCohort();
  const cohorts = useCoachCohorts();
  const choices = useMemo(() => insideChoices(cohorts.data ?? []), [cohorts.data]);
  const [parentId, setParentId] = useState<string | null>(null);
  const [picking, setPicking] = useState(false);
  const parentRow = choices.find((r) => r.cohort.id === parentId) ?? null;
  const parent = parentRow?.cohort ?? null;
  const inside = parent ? { parent_id: parent.id } : {};
  // LO N1 / LS C2 (FIX-CSLM-1): a section inside a second-level section would sit at the third level, where nothing can
  // go inside it, so Section is offered only at the top level or inside a top-level section.
  const sectionFits = (row: { level: number } | null) => (row?.level ?? 0) < MAX_LEVEL - 1;
  const kinds = sectionFits(parentRow) ? KINDS : KINDS.filter((k) => k.kind !== 'section');
  const [step, setStep] = useState<Step>('name');
  const [name, setName] = useState('');
  const [chosenKind, setKind] = useState<Kind>('chat');
  // A Section picked before such a section was put in INSIDE is Chat space (the first kind); so is one whose section moved.
  const kind: Kind = chosenKind === 'section' && !sectionFits(parentRow) ? 'chat' : chosenKind;
  const [picks, setPicks] = useState<string[]>([]);
  // FIX-CSLM-2: the package section whose packages were last put in the picks.
  const [ticksFrom, setTicksFrom] = useState<string | null>(null);
  const [packages, setPackages] = useState<Packages>({ state: 'idle' });
  const sending = useRef(false);
  const [leaving, setLeaving] = useState(false);
  const trimmed = name.trim();
  const named = Array.from(trimmed).length >= NAME_MIN;
  const stepBack = () => setStep(step === 'packages' ? 'who' : 'name');
  // The top bar's two side slots take their content's width (Close or Back, the counter) and the wider of the two on
  // both sides, so the title stays centred and the counter keeps one line at any text size; the title wraps at a space.
  const [side, setSide] = useState(0);
  const fitSide = (e: LayoutChangeEvent) => { const w = e.nativeEvent.layout.width; setSide((v) => (w > v ? w : v)); };

  // Android's Back and the iPhone edge swipe step back like the top bar while v2 or v3 is open. After a Create the
  // hold is off first (leaving), then the page goes back once, so nothing holds the Create's goBack.
  usePreventRemove(step !== 'name' && !leaving, stepBack);
  useEffect(() => { if (leaving) navigation.goBack(); }, [leaving, navigation]);

  const loadPackages = async () => {
    setPackages({ state: 'loading' });
    try {
      const res = await coachPackagesApi.list();
      setPackages({ state: 'ready', rows: res.data.filter(isLivePackage) });
    } catch {
      setPackages({ state: 'failed' });
      void HapticService.error();
    }
  };
  const openPackages = () => {
    setStep('packages');
    if (packages.state === 'idle' || packages.state === 'failed') void loadPackages();
  };
  // v2's smart default: inside a package section the visibility step starts on the package pick, with the section's
  // packages ticked (FIX-CSLM-2); a section other than the last one brings its own, so Back and Next keep his changes.
  const next = () => {
    void HapticService.selection();
    if (parent?.visibility === 'package') {
      if (ticksFrom !== parent.id) {
        setPicks(parent.package_ids ?? []);
        setTicksFrom(parent.id);
      }
      openPackages();
    } else {
      // FIX-CSLM-3 (LO B1 = LS C1): a package section's ticks stay in it, so a space put anywhere else starts with none.
      if (ticksFrom !== null) { setPicks([]); setTicksFrom(null); }
      setStep('who');
    }
  };
  // FIX-CSLM-3, the same clear when the list takes that section away while it is still INSIDE, on any step (deleted
  // elsewhere, or no longer a package section): that needs no Next.
  const sectionGone = ticksFrom !== null && parentId === ticksFrom && parent?.visibility !== 'package';
  useEffect(() => {
    if (sectionGone) { setPicks([]); setTicksFrom(null); }
  }, [sectionGone]);
  // LO-1053R4 fix probe: a render with the section gone already draws and sends none of its ticks.
  const ticks = sectionGone ? [] : picks;
  const live = packages.state === 'ready' ? packages.rows : [];
  const picked = live.filter((p) => ticks.includes(p.id)).map((p) => p.id);
  const reach = usePackageReach(step === 'packages' ? picked : []);

  const send = (input: CreateCohortInput) => {
    if (sending.current || create.isPending || leaving) return;
    sending.current = true;
    create.mutate(input, {
      onSuccess: () => {
        void HapticService.success();
        setLeaving(true);
      },
      onError: alertCreateFailure,
      onSettled: () => { sending.current = false; },
    });
  };

  const counter = step === 'packages' ? null : `${step === 'name' ? 1 : 2} of 2`;
  const title = step === 'name' ? 'New space' : step === 'who' ? 'Visibility' : 'Included with a package';
  const header = (
    <View style={s.bar}>
      <View style={[s.side, { minWidth: side }]} onLayout={fitSide}>
        <HapticPressable intent="light" onPress={() => (step === 'name' ? navigation.goBack() : stepBack())}
          accessibilityRole="button" accessibilityLabel={step === 'name' ? 'Close' : 'Back'} style={s.barButton} testID="new-space-back">
          <Ionicons name={step === 'name' ? 'close' : 'chevron-back'} size={26} color={fp.ink} />
        </HapticPressable>
      </View>
      <Text style={s.barTitle} accessibilityRole="header"
        accessibilityLabel={counter ? `${title}, step ${step === 'name' ? 1 : 2} of 2` : title} testID="new-space-title">{title}</Text>
      <View style={[s.side, s.sideEnd, { minWidth: side }]} onLayout={fitSide}>
        {counter ? <Text style={s.counter} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">{counter}</Text> : null}
      </View>
    </View>
  );

  const busy = create.isPending;
  const footer = step === 'name' ? (
    <PrimaryButton label="Next: visibility" disabled={!named} testID="new-space-next" onPress={next} />
  ) : step === 'who' ? (
    <PrimaryButton label="Create space" disabled={busy} loading={busy} testID="new-space-create"
      onPress={() => send({ name: trimmed, kind, visibility: 'clients', ...inside })} />
  ) : (
    <PrimaryButton label="Create space" disabled={busy || picked.length === 0} loading={busy} testID="new-space-create"
      onPress={() => send({ name: trimmed, kind, visibility: 'package', package_ids: picked, ...inside })} />
  );

  let body: React.ReactNode;
  if (step === 'name') {
    body = (
      <>
        <Text style={s.label} nativeID="new-space-name-label">Space name</Text>
        <TextInput value={name} onChangeText={(v) => setName(v.slice(0, NAME_MAX))} maxLength={NAME_MAX} autoFocus
          accessibilityLabel="Space name" accessibilityLabelledBy="new-space-name-label" style={s.field} returnKeyType="next"
          onSubmitEditing={() => { if (named) next(); }} testID="new-space-name" />
        <Text style={s.eyebrow}>Kind</Text>
        <View accessibilityRole="radiogroup" style={s.options}>
          {kinds.map((k) => (
            <Option key={k.kind} icon={k.icon} title={k.title} line={k.line} on={kind === k.kind} role="radio"
              onPress={() => { if (kind !== k.kind) void HapticService.selection(); setKind(k.kind); }} testID={`new-space-kind-${k.kind}`} />
          ))}
        </View>
        <Text style={s.eyebrow}>Inside</Text>
        <HapticPressable intent="light" onPress={() => setPicking(true)} accessibilityRole="button"
          accessibilityLabel={`Inside, ${parent?.name ?? TOP_LEVEL}`} style={s.inside} testID="new-space-inside">
          <Ionicons name="folder-outline" size={24} color={fp.forest} />
          <Text style={s.insideName} numberOfLines={2}>{parent?.name ?? TOP_LEVEL}</Text>
          <Ionicons name="chevron-forward" size={22} color={fp.n700} />
        </HapticPressable>
        <Text style={s.depth}>Spaces can sit up to 3 levels deep.</Text>
        {picking ? (
          <CoachInsideSheet choices={choices} value={parent?.id ?? null} onClose={() => setPicking(false)}
            onPick={(id) => {
              if (chosenKind === 'section' && !sectionFits(choices.find((r) => r.cohort.id === id) ?? null)) setKind('chat');
              setParentId(id);
              setPicking(false);
            }} />
        ) : null}
      </>
    );
  } else if (step === 'who') {
    body = (
      <>
        <Text style={s.question} accessibilityRole="header">{`Who can join ${trimmed}?`}</Text>
        <View style={s.options}>
          <Option icon="cube-outline" title="Included with a package" line="Clients with the packages you pick. Access ends when their package ends."
            on={false} role="button" chevron onPress={openPackages} testID="new-space-package" />
          <View accessibilityRole="radiogroup">
            <Option icon="people-outline" title="All my clients" line="Every client you coach now. Access ends when they stop being your client."
              on role="radio" onPress={() => undefined} testID="new-space-clients" />
          </View>
        </View>
      </>
    );
  } else {
    body = (
      <>
        <Text style={s.question} accessibilityRole="header">Pick packages</Text>
        <Text style={s.lead}>{`Clients with any of these packages can open ${trimmed}.`}</Text>
        {packages.state === 'ready' && live.length === 0 ? (
          <Text style={s.lead} testID="new-space-packages-none">No packages to pick yet.</Text>
        ) : null}
        {packages.state === 'failed' ? (
          <View style={s.failed} testID="new-space-packages-failed">
            <Text style={s.lead}>Your packages did not load. Check your connection, then try again.</Text>
            <PrimaryButton label="Try again" onPress={() => void loadPackages()} testID="new-space-packages-retry" />
          </View>
        ) : null}
        {packages.state === 'loading' || packages.state === 'idle' ? (
          <View accessible accessibilityLabel="Loading your packages" accessibilityState={{ busy: true }} style={s.options} testID="new-space-packages-loading">
            {[0, 1, 2].map((n) => <View key={n} style={s.skRow} />)}
          </View>
        ) : null}
        <View style={s.options}>
          {live.map((p) => {
            const on = ticks.includes(p.id);
            const count = p.statsAvailable ? `${p.subscriberCount} active ${p.subscriberCount === 1 ? 'client' : 'clients'}` : null;
            return (
              <HapticPressable key={p.id} intent="light" accessibilityRole="checkbox" accessibilityState={{ checked: on }}
                accessibilityLabel={[p.title, count].filter(Boolean).join(', ')} style={[s.pkg, on && s.cardOn, on && schemeCard]}
                onPress={() => { void HapticService.selection(); setPicks(on ? ticks.filter((id) => id !== p.id) : [...ticks, p.id]); }}
                testID={`new-space-pkg-${p.id}`}>
                <View style={s.cardText}>
                  <Text style={s.cardTitle} numberOfLines={2}>{p.title}</Text>
                  {count ? <Text style={s.cardLine}>{count}</Text> : null}
                </View>
                <View style={[s.check, on && s.checkOn]}>{on ? <Ionicons name="checkmark" size={18} color={fp.onDeep} /> : null}</View>
              </HapticPressable>
            );
          })}
        </View>
        {picked.length > 0 && typeof reach.data === 'number' && !reach.isError ? (
          <View style={[s.total, schemeCard]} accessible accessibilityLiveRegion="polite" testID="new-space-reach">
            <Ionicons name="cube-outline" size={20} color={fp.forest} />
            <Text style={s.totalText}>{reachLine(reach.data)}</Text>
          </View>
        ) : null}
      </>
    );
  }

  return (
    <Screen header={header} footer={footer} contentStyle={s.content} testID="coach-new-space">
      {body}
    </Screen>
  );
}

const s = StyleSheet.create({
  content: { paddingHorizontal: 16, paddingTop: 8 },
  bar: { minHeight: 56, flexDirection: 'row', alignItems: 'center', paddingHorizontal: 8 },
  side: { minHeight: layout.touchMin, justifyContent: 'center', alignItems: 'flex-start' },
  sideEnd: { alignItems: 'flex-end' },
  barButton: { width: layout.touchMin, minHeight: layout.touchMin, justifyContent: 'center', alignItems: 'flex-start', paddingLeft: 6 },
  barTitle: { flex: 1, textAlign: 'center', fontFamily: 'Inter_600SemiBold', fontSize: 18, color: fp.ink },
  counter: { fontFamily: 'Inter_500Medium', fontSize: 15, color: fp.brand400, paddingRight: 8 },
  label: { fontFamily: 'Inter_600SemiBold', fontSize: 15, color: fp.ink, marginBottom: 8 },
  field: { minHeight: 52, borderRadius: 14, borderWidth: 1.5, borderColor: fp.forest, backgroundColor: neutral[0], paddingHorizontal: 14, fontFamily: 'Inter_400Regular', fontSize: 17, color: fp.ink },
  eyebrow: { ...typography.eyebrow, fontFamily: 'Inter_600SemiBold', fontSize: 12, lineHeight: 16, letterSpacing: 1.4, color: fp.forest, marginTop: 24, marginBottom: 10 },
  options: { gap: 12 },
  inside: { minHeight: layout.touchMin, flexDirection: 'row', alignItems: 'center', gap: 14, paddingVertical: 6 },
  insideName: { flex: 1, fontFamily: 'Inter_400Regular', fontSize: 17, color: fp.ink },
  depth: { fontFamily: 'Inter_400Regular', fontSize: 15, lineHeight: 20, color: fp.n700, marginTop: 12 },
  card: { minHeight: 72, flexDirection: 'row', alignItems: 'center', gap: 10, padding: 12, borderRadius: 16, borderWidth: 1, borderColor: fp.sageLine, backgroundColor: neutral[0] },
  cardOn: { borderColor: fp.forest, borderWidth: 1.5 },
  tile: { width: 44, height: 44, borderRadius: 12, alignItems: 'center', justifyContent: 'center', backgroundColor: fp.sage },
  tileOn: { backgroundColor: fp.forest },
  hash: { fontFamily: 'Inter_400Regular', fontSize: 24, lineHeight: 28 },
  cardText: { flex: 1, gap: 2 },
  cardTitle: { fontFamily: 'Inter_600SemiBold', fontSize: 17, color: fp.ink },
  cardLine: { fontFamily: 'Inter_400Regular', fontSize: 15, lineHeight: 20, color: fp.n700 },
  radio: { width: 26, height: 26, borderRadius: 13, borderWidth: 2, borderColor: fp.brand400, alignItems: 'center', justifyContent: 'center' },
  radioOn: { borderColor: fp.forest },
  radioDot: { width: 14, height: 14, borderRadius: 7, backgroundColor: fp.forest },
  question: { fontFamily: 'Inter_600SemiBold', fontSize: 22, lineHeight: 28, color: fp.ink, marginBottom: 16 },
  lead: { ...typography.body, color: fp.n700, marginBottom: 16 },
  failed: { gap: 4, marginBottom: 16 },
  skRow: { height: 64, borderRadius: 16, backgroundColor: fp.sage },
  pkg: { minHeight: 64, flexDirection: 'row', alignItems: 'center', gap: 14, paddingVertical: 12, paddingHorizontal: 14, borderRadius: 16, borderWidth: 1, borderColor: fp.sageLine, backgroundColor: neutral[0] },
  check: { width: 26, height: 26, borderRadius: 7, borderWidth: 2, borderColor: fp.brand400, alignItems: 'center', justifyContent: 'center' },
  checkOn: { backgroundColor: fp.forest, borderColor: fp.forest },
  total: { flexDirection: 'row', alignItems: 'flex-start', gap: 12, marginTop: 12, paddingVertical: 14, paddingHorizontal: 16, borderRadius: 16 },
  totalText: { ...typography.body, flex: 1, color: fp.ink },
});
