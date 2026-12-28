/**
 * CoachNewSpaceScreen (D10-BUILD-COMMUNITY; COACH-NEW-SPACE-M; C6CHAT-S-V2 v1 to v4, goal pictures coach_5 and coach_6):
 * New space in steps on one route, inside the shared Screen wrapper (its top bar the header, its one button the footer).
 *
 * v1: the name (2 to 120 characters once trimmed, as CreateCohortDto), the kind (Chat space, Announcement space, Section)
 * and Inside, a row that opens the picker (CoachInsideSheet) with Top level and the coach's sections a space can sit in.
 * A section inside a second-level section could hold nothing, so Section is not offered there; one picked before falls
 * back to Chat space, and so does one whose section moved. `parent_id` goes with the Create only when a section is picked.
 * The route's `kind: 'section'` opens the page on Section, and `levels` gives each section's level in Edit layout's draft:
 * a section takes a space, or a Section, only with room at the deeper of its draft and server levels (mobile#1058).
 *
 * v2: who can join, three round choices, All my clients picked. All my clients creates from here; Included with a package
 * goes on to v3 and Public on TGP to v4 with Next. A section has no public link on the server, so Public is not offered
 * for one. v3: the coach's live packages (coachPackagesApi.list, isLivePackage) and how many clients the picked ones let
 * in (usePackageReach; no line with none picked, while they are counted, or when the count fails). v4 (NewSpacePublic.tsx)
 * makes { visibility: 'public' } and goes back to the Home with the new space's invite sheet open (the Home's `invite` param).
 *
 * Inside a package section Next opens v3 with that section's packages picked (its row's package_ids). Coming again from the
 * same section keeps the coach's own changes. The picks stay in their section (FIX-CSLM-3, FIX-CSLM-4): with the space put
 * anywhere else, or that section gone from the list or no longer a package section, they are none and v2 is back on All my
 * clients. `kept` reads that while drawing, so no frame can send or count an old pick; the effect only tidies up after.
 *
 * One send per tap (useCreateCohort); a failure says why (alertCoachFailure's words; a name already used says "space",
 * D10C-W6; a layout refusal says main's 409 sentence) and keeps every entry. Close on v1 leaves; Back on a later step steps
 * back with the entries kept, and so do Android's Back and the iPhone edge swipe: usePreventRemove holds them (native-stack
 * passes preventNativeDismiss to the native screen only for it; ClientNavigator.tsx's m#521 note). A Create leaves once,
 * with nothing held. Nothing is saved to the phone. Every word draws whole at 320 pt and 130% text. Every step opens at its
 * top, and its foot button does nothing until 400 ms after it is drawn, so a double tap never goes through two steps.
 *
 * COACH-SPACE-ACCESS-M: with the route's `edit` (Who has access, Change visibility) the page is Change visibility for that
 * space: no name, kind or Inside. It opens on v2 titled "Change visibility" with Back and no step counter, the space's
 * current choice picked, the package card a button with an arrow that opens v3 with its live linked packages picked. "Save
 * changes" stays off until the choice or the picks move, then sends PATCH /community/cohorts/:id with exactly { visibility:
 * 'clients' } or { visibility: 'package', package_ids } (useUpdateCohortAccess), once, and leaves once to Who has access. A
 * refused save says why and keeps the choice. Public is not offered here: the server refuses it for an existing space.
 */
import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Alert, Keyboard, Platform, ScrollView, StyleSheet, Text, TextInput, View, type LayoutChangeEvent } from 'react-native';
import { StackActions, useNavigation, usePreventRemove, useRoute } from '@react-navigation/native';
import HapticPressable from '../../components/HapticPressable';
import { Screen } from '../../ui/layout/Screen';
import { PrimaryButton } from '../../ui/buttons/PrimaryButton';
import { HapticService } from '../../ui/haptics/haptics.service';
import { useCoachCohorts, useCreateCohort, usePackageReach, useUpdateCohortAccess } from '../../hooks/useCoachCommunity';
import type { CohortAccessInput, CreateCohortInput } from '../../api/coachCommunityApi';
import { describeCommunityFailure } from '../../api/communityErrors';
import { coachPackagesApi, isLivePackage, type CoachPackage } from '../../api/packagesApi';
import { brand, colors, forestPop as fp, layout, lightTokens, neutral, radius, typography } from '../../theme/tokens';
import type { CoachCommunityNav, CoachCommunityRoute } from './coachCommunityNavTypes';
import CoachInsideSheet, { RoundChoice, Sign, TOP_LEVEL, type SignName } from './CoachInsideSheet';
import { PUBLIC_CARD, PublicBefore } from './NewSpacePublic';
import { MAX_LEVEL, insideChoices, type TreeRow } from './coachSpaceTree';

type Step = 'name' | 'who' | 'packages' | 'public';
type Kind = NonNullable<CreateCohortInput['kind']>;
type Packages = { state: 'idle' | 'loading' | 'failed' } | { state: 'ready'; rows: CoachPackage[] };
/** v2's choices; Change visibility offers the first two. */
type Who = 'clients' | 'package' | 'public';
const whoOf = (visibility: string): Who | null => (visibility === 'clients' || visibility === 'package' ? visibility : null);
const sameIds = (a: string[], b: string[]) => a.length === b.length && a.every((id) => b.includes(id));
/** How deep a section sits: the deeper of its server level and its level in Edit layout's draft (the route's `levels`). */
const levelOf = (row: TreeRow, levels?: Record<string, number>) => Math.max(row.level, levels?.[row.cohort.id] ?? 0);
/** v3's total line (C6S2-S-37), one client in the singular. */
const reachLine = (n: number) =>
  `${n} ${n === 1 ? 'client gets' : 'clients get'} access now. Access ends when their package ends.`;

const NAME_MIN = 2;
const NAME_MAX = 120;
/** main's name_taken sentence (communityErrors.ts) with this page's word, "space" (D10C-W6). */
const NAME_TAKEN = 'You already used this name for a space. Choose a different name.';
/** The server's layout refusals (the section went, or a fourth level): main's 409 sentence (communityErrors.ts). */
const LAYOUT_CHANGED = 'This changed while you were looking at it. Refresh, then try again.';
const LAYOUT_CODES = ['community.layout.invalid_parent', 'community.layout.too_deep'];

/** alertCoachFailure's alert, word for word, except a name already used and a layout refusal. */
function alertCreateFailure(err: unknown): void {
  const f = describeCommunityFailure(err, 'moderate');
  Alert.alert(f.title, f.code === 'community.cohort.name_taken' ? NAME_TAKEN : LAYOUT_CODES.includes(f.code ?? '') ? LAYOUT_CHANGED : f.message);
}
const KINDS: { kind: Kind; icon: SignName; title: string; line: string }[] = [
  { kind: 'chat', icon: 'hash', title: 'Chat space', line: 'Everyone in the space can post.' },
  { kind: 'announcement', icon: 'speaker', title: 'Announcement space', line: 'Only you post. Members react and reply in threads.' },
  { kind: 'section', icon: 'layers', title: 'Section', line: 'A space that holds spaces. It has no chat of its own.' },
];

const PACKAGE_LINE = 'Clients with the packages you pick. Access ends when their package ends.';
const CLIENTS_LINE = 'Every client you coach now. Access ends when they stop being your client.';

/** One card of a choice. `opens`: Change visibility's package card, a button with an arrow that opens the packages. */
function Option({ icon, title, line, on, opens = false, onPress, testID }: {
  icon: SignName; title: string; line: string; on: boolean; opens?: boolean; onPress: () => void; testID: string;
}): React.ReactElement {
  return (
    <HapticPressable intent="light" onPress={onPress} accessibilityRole={opens ? 'button' : 'radio'} accessibilityLabel={`${title}, ${line}`}
      accessibilityState={opens ? { selected: on } : { checked: on }} style={[s.card, on && s.cardOn]} testID={testID}>
      <View style={[s.tile, on && s.tileOn]}><Sign name={icon} size={22} color={on ? fp.onDeep : fp.forest} /></View>
      <View style={s.cardText}>
        <Text style={s.cardTitle}>{title}</Text>
        <Text style={[s.cardLine, on && s.cardLineOn]}>{line}</Text>
      </View>
      <View style={s.end}>{opens ? <Sign name="right" size={18} color={fp.brand400} /> : <RoundChoice on={on} />}</View>
    </HapticPressable>
  );
}

/** The step on the page, and since when it is drawn (performance.now): Infinity until it is, -Infinity for the one the page
 * opened on. */
type Shown = { step: Step; since: number };
/** The button of the next step stands where the last one was tapped: this soon after a step change a tap on it is still the
 * second one of a double tap, and it does nothing (a public space cannot be taken back in the app). A busy phone handles that
 * second tap late, so the time runs from the first drawing of the step. */
const SECOND_TAP_MS = 400;

/** The one button at the foot (GOAL 13): 52 tall, corner 12, 16 from the sides and above the phone's edge (Screen's footer
 * stands 24 and 8 away), its label 600. */
function FootButton({ label, shown, disabled = false, loading = false, onPress, testID }: {
  label: string; shown: React.RefObject<Shown>; disabled?: boolean; loading?: boolean; onPress: () => void; testID: string;
}): React.ReactElement {
  const off = disabled || loading;
  const tap = () => { if (performance.now() - shown.current.since >= SECOND_TAP_MS) onPress(); };
  return (
    <HapticPressable intent="light" onPress={tap} disabled={off} accessibilityRole="button" accessibilityLabel={label}
      accessibilityState={{ disabled: off, busy: loading }} containerStyle={s.foot} style={[s.button, disabled && !loading && s.buttonOff]} testID={testID}>
      {loading ? <ActivityIndicator color={fp.onDeep} testID={`${testID}-spinner`} />
        : <Text style={[s.buttonText, disabled && s.buttonTextOff]} maxFontSizeMultiplier={1.6}>{label}</Text>}
    </HapticPressable>
  );
}

export default function CoachNewSpaceScreen(): React.ReactElement {
  const navigation = useNavigation<CoachCommunityNav>();
  const params = useRoute<CoachCommunityRoute<'CoachCommunityNewSpace'>>().params;
  const edit = params?.edit;
  const levels = params?.levels;
  const create = useCreateCohort();
  const save = useUpdateCohortAccess(edit?.cohortId ?? '');
  const [step, setStep] = useState<Step>(edit ? 'who' : 'name');
  const [name, setName] = useState(edit?.name ?? '');
  const [chosenKind, setKind] = useState<Kind>(params?.kind ?? 'chat');
  const [typing, setTyping] = useState(false);
  const cohorts = useCoachCohorts();
  const choices = useMemo(() => insideChoices(cohorts.data ?? []).filter((r) => levelOf(r, levels) < MAX_LEVEL), [cohorts.data, levels]);
  const [parentId, setParentId] = useState<string | null>(null);
  const [picking, setPicking] = useState(false);
  const parentRow = choices.find((r) => r.cohort.id === parentId) ?? null;
  const parent = parentRow?.cohort ?? null;
  const inside = parent ? { parent_id: parent.id } : {};
  const sectionFits = (row: TreeRow | null) => (row ? levelOf(row, levels) : 0) < MAX_LEVEL - 1;
  const kinds = sectionFits(parentRow) ? KINDS : KINDS.filter((k) => k.kind !== 'section');
  const kind: Kind = chosenKind === 'section' && !sectionFits(parentRow) ? 'chat' : chosenKind;
  const [who, setWho] = useState<Who | null>(edit ? whoOf(edit.visibility) : 'clients');
  const [picks, setPicks] = useState<string[]>(edit?.packageIds ?? []);
  // The package section whose packages were last put in the picks, and whether it is gone from under them (FIX-CSLM-4).
  const [ticksFrom, setTicksFrom] = useState<string | null>(null);
  const sectionGone = ticksFrom !== null && parentId === ticksFrom && parent?.visibility !== 'package';
  const kept = sectionGone ? [] : picks;
  const whoNow: Who | null = who === 'public' && kind === 'section' ? 'clients' : who;
  const [packages, setPackages] = useState<Packages>({ state: 'idle' });
  const sending = useRef(false);
  const [leaving, setLeaving] = useState(false);
  const invite = useRef<{ cohortId: string; name: string } | null>(null);
  const trimmed = name.trim();
  const named = Array.from(trimmed).length >= NAME_MIN;
  // Every step opens at its top, whatever the last one was scrolled to, and its button waits out a double tap (FootButton).
  const shown = useRef<Shown>({ step, since: -Infinity });
  const area = useRef<ScrollView>(null);
  useLayoutEffect(() => {
    if (shown.current.step === step) return;
    const now: Shown = { step, since: Infinity };
    shown.current = now;
    requestAnimationFrame(() => setTimeout(() => { now.since = performance.now(); }, 0));
    area.current?.scrollTo({ y: 0, animated: false });
  }, [step]);
  const stepBack = () => setStep(step === 'packages' || step === 'public' ? 'who' : 'name');
  // The top bar's two side slots take their content's width (Close or Back, the counter) and the wider of the two on
  // both sides, so the title stays centred and the counter keeps one line at any text size; the title wraps at a space.
  const [side, setSide] = useState(0);
  const fitSide = (e: LayoutChangeEvent) => { const w = e.nativeEvent.layout.width; setSide((v) => (w > v ? w : v)); };

  // Android's Back and the iPhone edge swipe step back like the top bar while v2 or v3 is open (v3 only for Change
  // visibility, whose first step is v2). After a Create or a save the hold is off first (leaving), then the page goes
  // back once, so nothing holds its goBack; after a public Create it pops to the Home with its invite sheet instead.
  const first = edit ? step === 'who' : step === 'name';
  usePreventRemove(!first && !leaving, stepBack);
  useEffect(() => {
    if (!leaving) return;
    if (invite.current) navigation.dispatch(StackActions.popTo('CoachCommunityHome', { invite: invite.current }));
    else navigation.goBack();
  }, [leaving, navigation]);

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
  // Tidies up after `kept`; on v3 the coach goes on picking packages, so that choice stays.
  useEffect(() => {
    if (!sectionGone) return;
    setPicks([]);
    setTicksFrom(null);
    if (step !== 'packages') setWho('clients');
  }, [sectionGone, step]);
  // v1's Next: a package section opens on its own packages, and keeps the coach's changes when it is the same one again.
  const next = () => {
    void HapticService.selection();
    if (parent?.visibility === 'package' && ticksFrom !== parent.id) {
      setPicks(parent.package_ids ?? []);
      setTicksFrom(parent.id);
      setWho('package');
      openPackages();
    } else if (parent?.visibility === 'package' && whoNow === 'package') {
      openPackages();
    } else {
      if (ticksFrom !== null && parentId !== ticksFrom) { setPicks([]); setTicksFrom(null); setWho('clients'); }
      setStep('who');
    }
  };
  const choose = (to: Who) => { if (whoNow !== to) { void HapticService.selection(); setWho(to); } };
  const live = packages.state === 'ready' ? packages.rows : [];
  const picked = live.filter((p) => kept.includes(p.id)).map((p) => p.id);
  const reach = usePackageReach(step === 'packages' ? picked : []);

  // One send per tap (a Create or a save): the same success tick, leave and failure words.
  const after = {
    onSuccess: () => {
      void HapticService.success();
      setLeaving(true);
    },
    onError: alertCreateFailure,
    onSettled: () => { sending.current = false; },
  };
  const busy = create.isPending || save.isPending;
  const send = (input: CreateCohortInput) => {
    if (sending.current || busy || leaving) return;
    sending.current = true;
    // A public Create also keeps the new space for the Home's invite sheet, before after's one tick and one leave.
    create.mutate(input, {
      ...after,
      onSuccess: (row) => {
        if (input.visibility === 'public') invite.current = { cohortId: row.id, name: row.name };
        after.onSuccess();
      },
    });
  };
  const saveAccess = (input: CohortAccessInput) => {
    if (sending.current || busy || leaving) return;
    sending.current = true;
    save.mutate(input, after);
  };
  // Change visibility saves only a move: to All my clients from anything else, or to a set of live packages that is not
  // the space's own (its linked packages that are still live; one that is not can only be left out, as the server takes
  // live packages only).
  const linkedLive = edit ? live.filter((p) => edit.packageIds.includes(p.id)).map((p) => p.id) : [];
  const canSave = !edit ? false : step === 'who' ? whoNow === 'clients' && edit.visibility !== 'clients'
    : picked.length > 0 && !(edit.visibility === 'package' && sameIds(picked, linkedLive));

  const counter = edit || step === 'packages' || step === 'public' ? null : `${step === 'name' ? 1 : 2} of 2`;
  const title = step === 'name' ? 'New space' : step === 'who' ? (edit ? 'Change visibility' : 'Visibility')
    : step === 'public' ? PUBLIC_CARD.title : 'Included with a package';
  const ios = Platform.OS === 'ios';
  // iPhone: the title stands in the middle, between two sides of one width. Android: at the left, beside the button.
  const sides = ios ? { minWidth: side } : null;
  const header = (
    <View style={s.bar}>
      <View style={[s.side, sides]} onLayout={fitSide}>
        <HapticPressable intent="light" onPress={() => (first ? navigation.goBack() : stepBack())}
          accessibilityRole="button" accessibilityLabel={step === 'name' ? 'Close' : 'Back'} style={s.barButton} testID="new-space-back">
          <Sign name={step === 'name' ? 'close' : ios ? 'chevron' : 'arrow'} size={24} color={fp.forest} />
        </HapticPressable>
      </View>
      <Text style={[s.barTitle, !ios && s.barTitleLeft]} accessibilityRole="header"
        accessibilityLabel={counter ? `${title}, step ${step === 'name' ? 1 : 2} of 2` : title} testID="new-space-title">{title}</Text>
      <View style={[s.side, s.sideEnd, sides]} onLayout={fitSide}>
        {counter ? <Text style={s.counter} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">{counter}</Text> : null}
      </View>
    </View>
  );

  const footer = step === 'name' ? (
    <FootButton shown={shown} label="Next: visibility" disabled={!named} testID="new-space-next" onPress={next} />
  ) : edit ? (
    <FootButton shown={shown} label="Save changes" disabled={busy || !canSave} loading={busy} testID="new-space-save"
      onPress={() => saveAccess(step === 'who' ? { visibility: 'clients' } : { visibility: 'package', package_ids: picked })} />
  ) : step === 'who' && whoNow !== 'clients' ? (
    <FootButton shown={shown} label="Next" testID="new-space-next"
      onPress={() => { void HapticService.selection(); if (whoNow === 'public') setStep('public'); else openPackages(); }} />
  ) : step === 'who' ? (
    <FootButton shown={shown} label="Create space" disabled={busy} loading={busy} testID="new-space-create"
      onPress={() => send({ name: trimmed, kind, visibility: 'clients', ...inside })} />
  ) : step === 'public' ? (
    <FootButton shown={shown} label="Create public space" disabled={busy} loading={busy} testID="new-space-create"
      onPress={() => send({ name: trimmed, kind, visibility: 'public', ...inside })} />
  ) : (
    <FootButton shown={shown} label="Create space" disabled={busy || picked.length === 0} loading={busy} testID="new-space-create"
      onPress={() => send({ name: trimmed, kind, visibility: 'package', package_ids: picked, ...inside })} />
  );

  let body: React.ReactNode;
  if (step === 'name') {
    body = (
      <>
        <Text style={s.label} nativeID="new-space-name-label">Space name</Text>
        <TextInput value={name} onChangeText={(v) => setName(v.slice(0, NAME_MAX))} maxLength={NAME_MAX} autoFocus
          accessibilityLabel="Space name" accessibilityLabelledBy="new-space-name-label" style={[s.field, typing && s.fieldOn]} returnKeyType="next"
          onFocus={() => setTyping(true)} onBlur={() => setTyping(false)} {...(ios ? { selectionColor: fp.forest } : { cursorColor: fp.forest })}
          onSubmitEditing={() => { if (named) next(); }} testID="new-space-name" />
        <Text style={s.eyebrow}>Kind</Text>
        <View accessibilityRole="radiogroup" style={s.options}>
          {kinds.map((k) => (
            <Option key={k.kind} icon={k.icon} title={k.title} line={k.line} on={kind === k.kind}
              onPress={() => { if (kind !== k.kind) void HapticService.selection(); setKind(k.kind); }} testID={`new-space-kind-${k.kind}`} />
          ))}
        </View>
        <Text style={s.eyebrow}>Inside</Text>
        <HapticPressable intent="light" onPress={() => { Keyboard.dismiss(); setPicking(true); }} accessibilityRole="button"
          accessibilityLabel={`Inside, ${parent?.name ?? TOP_LEVEL}`} style={s.inside} testID="new-space-inside">
          <Sign name="folder" size={20} color={fp.forest} />
          <Text style={s.insideName} numberOfLines={2}>{parent?.name ?? TOP_LEVEL}</Text>
          <Sign name="right" size={18} color={fp.brand400} />
        </HapticPressable>
        <Text style={s.small}>Spaces can sit up to 3 levels deep.</Text>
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
        {edit ? (
          <View style={s.options}>
            <Option icon="box" title="Included with a package" line={PACKAGE_LINE} on={whoNow === 'package'} opens onPress={openPackages} testID="new-space-package" />
            <View accessibilityRole="radiogroup">
              <Option icon="people" title="All my clients" line={CLIENTS_LINE} on={whoNow === 'clients'} onPress={() => choose('clients')} testID="new-space-clients" />
            </View>
          </View>
        ) : (
          <View accessibilityRole="radiogroup" style={s.options}>
            <Option icon="box" title="Included with a package" line={PACKAGE_LINE} on={whoNow === 'package'} onPress={() => choose('package')} testID="new-space-package" />
            <Option icon="people" title="All my clients" line={CLIENTS_LINE} on={whoNow === 'clients'} onPress={() => choose('clients')} testID="new-space-clients" />
            {kind === 'section' ? null : <Option icon="globe" title={PUBLIC_CARD.title} line={PUBLIC_CARD.line} on={whoNow === 'public'}
              onPress={() => choose('public')} testID="new-space-public" />}
          </View>
        )}
        {edit || kind === 'section' || whoNow === 'public' ? null : <Text style={s.small}>You can change this later.</Text>}
      </>
    );
  } else if (step === 'public') {
    body = <PublicBefore name={trimmed} />;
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
            const on = kept.includes(p.id);
            const count = p.statsAvailable ? `${p.subscriberCount} active ${p.subscriberCount === 1 ? 'client' : 'clients'}` : null;
            return (
              <HapticPressable key={p.id} intent="light" accessibilityRole="checkbox" accessibilityState={{ checked: on }}
                accessibilityLabel={[p.title, count].filter(Boolean).join(', ')} style={[s.card, s.pkg, on && s.cardOn]}
                onPress={() => { void HapticService.selection(); setPicks(on ? kept.filter((id) => id !== p.id) : [...kept, p.id]); }}
                testID={`new-space-pkg-${p.id}`}>
                <View style={s.cardText}>
                  <Text style={s.cardTitle} numberOfLines={2}>{p.title}</Text>
                  {count ? <Text style={[s.cardLine, on && s.cardLineOn]}>{count}</Text> : null}
                </View>
                <View style={[s.check, on && s.checkOn]}>{on ? <Sign name="check" size={16} color={fp.onDeep} weight={2.6} /> : null}</View>
              </HapticPressable>
            );
          })}
        </View>
        {picked.length > 0 && typeof reach.data === 'number' && !reach.isError ? (
          <View style={s.total} accessible accessibilityLiveRegion="polite" testID="new-space-reach">
            <View style={s.totalSign}><Sign name="box" size={20} color={fp.forest} /></View>
            <Text style={s.totalText}>{reachLine(reach.data)}</Text>
          </View>
        ) : null}
      </>
    );
  }

  return (
    <Screen header={header} footer={footer} contentStyle={s.content} scrollRef={area} testID="coach-new-space">
      {body}
    </Screen>
  );
}

const s = StyleSheet.create({
  content: { paddingHorizontal: 16, paddingTop: 4 },
  // Straight under the clock, as drawn: the 52 hold the room that Screen adds above a header.
  bar: { minHeight: 52, marginTop: -layout.statusBarGap, flexDirection: 'row', alignItems: 'center', gap: 4, paddingTop: 2, paddingHorizontal: 8, paddingBottom: 6 },
  side: { minHeight: layout.touchMin, justifyContent: 'center', alignItems: 'flex-start' },
  sideEnd: { alignItems: 'flex-end' },
  barButton: { width: layout.touchMin, minHeight: layout.touchMin, justifyContent: 'center', alignItems: 'center' },
  barTitle: { flex: 1, textAlign: 'center', fontFamily: 'Inter_600SemiBold', fontSize: 17, lineHeight: 21, color: fp.ink },
  barTitleLeft: { textAlign: 'left', paddingLeft: 4 },
  counter: { fontFamily: 'Inter_600SemiBold', fontSize: 13, lineHeight: 16, color: fp.brand400, paddingRight: 8 },
  label: { fontFamily: 'Inter_600SemiBold', fontSize: 13, lineHeight: 16, color: colors.charcoal, marginTop: 8, marginBottom: 6 },
  field: { minHeight: 52, borderRadius: radius.input, borderWidth: 1, borderColor: fp.sageLine, backgroundColor: neutral[0], paddingHorizontal: 14, fontFamily: 'Inter_400Regular', fontSize: 16, color: fp.ink },
  fieldOn: { borderWidth: 1.5, paddingHorizontal: 13.5, borderColor: fp.forest },
  eyebrow: { ...typography.eyebrow, fontFamily: 'Inter_600SemiBold', fontSize: 12, lineHeight: 16, letterSpacing: 1.1, color: brand[500], marginTop: 18, marginBottom: 12 },
  options: { gap: 12 },
  inside: { minHeight: layout.touchMin, flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 8 },
  insideName: { flex: 1, fontFamily: 'Inter_400Regular', fontSize: 16.5, lineHeight: 22, color: fp.ink },
  small: { fontFamily: 'Inter_400Regular', fontSize: 13, lineHeight: 19, color: fp.n700, marginTop: 12 },
  // A picked card: sage, a 2 pt forest edge all round. The edge takes the padding's room, so no word moves.
  card: { flexDirection: 'row', alignItems: 'flex-start', gap: 12, padding: 13, borderRadius: radius.card, borderWidth: 1, borderColor: fp.sageLine, backgroundColor: neutral[0] },
  cardOn: { padding: 12, borderWidth: 2, borderColor: fp.forest, backgroundColor: fp.sage },
  tile: { width: 40, height: 40, borderRadius: 12, alignItems: 'center', justifyContent: 'center', backgroundColor: fp.sage },
  tileOn: { backgroundColor: fp.forest },
  end: { minHeight: 40, justifyContent: 'center' },
  cardText: { flex: 1, gap: 2 },
  cardTitle: { fontFamily: 'Inter_600SemiBold', fontSize: 16, lineHeight: 20, color: fp.ink },
  cardLine: { fontFamily: 'Inter_400Regular', fontSize: 13.5, lineHeight: 19, color: fp.n700 },
  cardLineOn: { color: colors.charcoal },
  question: { fontFamily: 'Inter_600SemiBold', fontSize: 19, lineHeight: 25, color: fp.ink, marginBottom: 12 },
  lead: { fontFamily: 'Inter_400Regular', fontSize: 15, lineHeight: 22, color: colors.charcoal, marginBottom: 12 },
  failed: { gap: 4, marginBottom: 16 },
  skRow: { height: 64, borderRadius: radius.card, backgroundColor: fp.sage },
  pkg: { minHeight: 64, alignItems: 'center' },
  check: { width: 24, height: 24, borderRadius: 7, borderWidth: 2, borderColor: fp.brand400, alignItems: 'center', justifyContent: 'center' },
  checkOn: { backgroundColor: fp.forest, borderColor: fp.forest },
  total: { flexDirection: 'row', alignItems: 'flex-start', gap: 10, marginTop: 12, padding: 16, borderRadius: radius.card, backgroundColor: fp.sage },
  totalSign: { minHeight: 22, justifyContent: 'center' },
  totalText: { fontFamily: 'Inter_400Regular', fontSize: 15, lineHeight: 22, flex: 1, color: fp.ink },
  foot: { marginHorizontal: 16 - layout.gutter, marginBottom: 16 - layout.footerBottomGap },
  button: { minHeight: 52, borderRadius: radius.button, alignItems: 'center', justifyContent: 'center', paddingVertical: 12, paddingHorizontal: 16, backgroundColor: fp.forest },
  buttonOff: { backgroundColor: lightTokens.disabledBg },
  buttonText: { fontFamily: 'Inter_600SemiBold', fontSize: 16, lineHeight: 21, color: fp.onDeep, textAlign: 'center' },
  buttonTextOff: { color: lightTokens.textOnDisabled },
});
