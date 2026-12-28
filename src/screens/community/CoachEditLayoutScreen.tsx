/**
 * CoachEditLayoutScreen (COACH-EDIT-LAYOUT-M; C6CHAT-S-V2 l1 and l3): Edit layout, opened from the menu behind the
 * community's name. Every space and section in the coach's own tree (coachSpaceTree: each level steps in 18, a section
 * its name in capitals and its chevron, who sees it in a tag under the name); each row has "Options for {name}": Move to,
 * Move up and Move down. Move up and Move down act at once among the row's siblings; Move to opens the Move sheet
 * (CoachMoveSheet, l3), so nothing here needs a drag. A move is told aloud, and one into a folded section opens it. The top
 * level is spaces first, then sections, as the Home and the client's list draw it (coachLayout.ts). New section and New space
 * stand at the foot and open New space.
 *
 * Moves change a draft only (coachLayout.ts). Done saves the whole layout in one PATCH
 * /community/workspaces/:id/layout (b#1272 CONTRACT 7325950774) with only the rows that changed, puts the saved
 * order in the list every coach page reads and goes back; with nothing moved it goes back with no call. A refusal because
 * the layout changed elsewhere reads the spaces again and shows the server's layout; too_deep keeps the draft and says the
 * depth line; any other failure keeps the draft, says why and reads the list again. The server keeps each space's visibility.
 *
 * Leaving another way (Cancel and the swipe on an iPhone, Android's Back) asks first while something moved is not saved, and waits while
 * Done saves; then the row options and the foot are off too (FIX-CELM-1). A page over this one that leaves past it (New space
 * goes to the Home once a public space is made) comes back here instead, with every move kept. The first read with nothing
 * cached is a still skeleton; a failed read says so with Try again.
 *
 * COACH-LAYOUT-DRAG-M (l2): each row ends in six dots. Held, the row goes with the finger as a white card with a forest edge, a
 * leaf line shows where it lands and a dark strip over the foot says it; let go, it is there in the draft (coachLayoutDrag.ts).
 * Everything still works without a drag: for a screen reader the dots open the Move sheet and move up and down.
 */
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AccessibilityInfo, Alert, Animated, Modal, Platform, Pressable, ScrollView, StyleSheet, Text, View, useWindowDimensions, type LayoutChangeEvent,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { StackActions, useNavigation, usePreventRemove } from '@react-navigation/native';
import { useQueryClient } from '@tanstack/react-query';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { GestureDetector, GestureHandlerRootView } from 'react-native-gesture-handler';
import HapticPressable from '../../components/HapticPressable';
import { Screen } from '../../ui/layout/Screen';
import { PrimaryButton } from '../../ui/buttons/PrimaryButton';
import { HapticService } from '../../ui/haptics/haptics.service';
import { coachCommunityKeys, useCoachCohorts } from '../../hooks/useCoachCommunity';
import { communityKeys } from '../../hooks/useCommunity';
import { useNextWindow } from '../../hooks/useNextWindow';
import { communityApi } from '../../api/communityApi';
import { coachCommunityApi, type CoachCohort } from '../../api/coachCommunityApi';
import { describeCommunityFailure } from '../../api/communityErrors';
import { brand, forestPop as fp, layout, radius, shadows, typography, voiceShades } from '../../theme/tokens';
import type { CoachCommunityNav, CoachCommunityStackParamList } from './coachCommunityNavTypes';
import { Sign, SpaceTag, tagOf, type SignName } from './CoachSpaceTag';
import CoachMoveSheet from './CoachMoveSheet';
import { INDENT, MAX_LEVEL, isSection, showsTag } from './coachSpaceTree';
import {
  canMoveBy, draftOf, draftRows, layoutChanges, moveBy, moveInto, moveTargets, parentOf, placeWords, reconcile, type LayoutDraft,
} from './coachLayout';
import { DOTS, useLayoutDrag } from './coachLayoutDrag';

/**
 * The server's layout refusals (b#1272). FIX-CELM-1 (OPERATOR RULING 7420864780, LO C1 = LS C4): unknown_space and
 * invalid_parent mean the layout changed elsewhere, so the page re-reads the spaces, starts the draft again from the
 * server's layout and says so (the operator's words, #203-E15). LO C3: too_deep says New space's depth line (S2_v1_new).
 */
const LAYOUT_SHOWN = 'This changed while you were looking at it. The latest layout is shown now.';
const CHANGED_CODES = ['community.layout.unknown_space', 'community.layout.invalid_parent'];
const TOO_DEEP = 'community.layout.too_deep';
const DEPTH_LINE = 'Spaces can sit up to 3 levels deep.';
const WAY = { up: -1, down: 1 } as const;
type NewSpaceParams = NonNullable<CoachCommunityStackParamList['CoachCommunityNewSpace']>;

export default function CoachEditLayoutScreen(): React.ReactElement {
  const navigation = useNavigation<CoachCommunityNav>();
  const qc = useQueryClient();
  const { bottom } = useSafeAreaInsets();
  const { width, fontScale } = useWindowDimensions();
  const cohorts = useCoachCohorts();
  const list = cohorts.data;
  const [draft, setDraft] = useState<LayoutDraft | null>(() => (list ? draftOf(list) : null));
  const latest = useRef(draft); // two quick taps: the second moves what the first left
  const put = useCallback((d: LayoutDraft) => { latest.current = d; setDraft(d); }, []);
  // A newer list (a space made from here, one deleted elsewhere) keeps every move made so far. With nothing moved here it
  // stands as the server sent it: an order made on another phone is not this coach's change, to be asked about or sent back.
  const seen = useRef(list);
  useEffect(() => {
    const was = seen.current;
    seen.current = list;
    const d = latest.current;
    if (list) put(d && was && layoutChanges(was, d).length > 0 ? reconcile(d, list) : draftOf(list));
  }, [list, put]);
  const rows = useMemo(() => (list && draft ? draftRows(list, draft) : []), [list, draft]);
  const [folded, setFolded] = useState<ReadonlySet<string>>(new Set());
  const [saving, setSaving] = useState(false);
  const sending = useRef(false);
  // An iPhone shows one window at a time (FIX-CELM-1, useNextWindow): the row's menu, then its Move sheet, each once the one
  // before it has gone. Nothing opens while Done saves.
  const menu = useNextWindow<CoachCohort>();
  const sheet = useNextWindow<CoachCohort>();
  const openIn = (window: typeof menu, c: CoachCohort) => {
    const next = () => { if (!sending.current) window.open(c); };
    if (menu.there && !menu.visible) menu.close(next);
    else sheet.close(next);
  };
  // A move is told once, with its new place: in the open Move sheet at once, else when the window has gone, because a screen
  // reader drops words said while one slides away.
  const toSay = useRef<string | null>(null);
  const say = useCallback(() => {
    if (toSay.current) AccessibilityInfo.announceForAccessibility(toSay.current);
    toSay.current = null;
  }, []);
  useEffect(say, [say, menu.there, sheet.there]);
  const move = (id: string, next: (d: LayoutDraft) => LayoutDraft) => {
    const was = latest.current;
    if (sending.current || !was || !list) return;
    const d = next(was);
    if (d === was) return;
    put(d);
    toSay.current = placeWords(list, d, id);
  };
  const step = (id: string, by: -1 | 1) => move(id, (d) => moveBy(d, id, by));
  // The section a space went to opens, with those above it, so the coach sees where it is.
  const unfold = (parent: string | null) => {
    const open = [parent, ...(rows.find((r) => r.cohort.id === parent)?.ancestors ?? [])];
    setFolded((f) => new Set([...f].filter((x) => !open.includes(x))));
  };
  const into = (id: string, parent: string | null) => { move(id, (d) => moveInto(d, id, parent)); unfold(parent); };
  const drag = useLayoutDrag({ list, draft, rows, folded, off: saving, onDrop: (id, next, parent) => { move(id, () => next); unfold(parent); say(); } });
  const held = drag.drag?.held ? drag.drag : null;
  // Done saves, or a finger holds a row: whatever else would change the list or leave the page from its bar (Done, the options,
  // the folds, the foot) rests on this one value.
  const busy = saving || !!held;

  // Leaving with moves that are not saved asks first, in the words the app's other drafts have; while Done saves, Back waits
  // for its answer. A good save lets go of the hold first (leaving), then the page goes back once, so nothing asks.
  const dirty = !!list && !!draft && layoutChanges(list, draft).length > 0;
  const [leaving, setLeaving] = useState(false);
  usePreventRemove((dirty || saving) && !leaving, ({ data }) => {
    if (navigation.getState().routes.at(-1)?.name !== 'CoachCommunityEditLayout') {
      navigation.dispatch(StackActions.popTo('CoachCommunityEditLayout'));
      return;
    }
    if (sending.current) return;
    Alert.alert('Discard edits?', 'Changes that have not been saved will be removed.', [
      { text: 'Keep editing', style: 'cancel' },
      { text: 'Discard', style: 'destructive', onPress: () => navigation.dispatch(data.action) },
    ]);
  });
  useEffect(() => { if (leaving) navigation.goBack(); }, [leaving, navigation]);

  const [side, setSide] = useState(0); // Done's width, and Cancel's
  const [cancel, setCancel] = useState(0);
  const fitSide = (e: LayoutChangeEvent) => setSide(e.nativeEvent.layout.width);
  // l1: side by side from 350 wide, New section over New space at 130 percent text. "New section" with its sign needs about
  // 155 of its half (LS C1, FIX-CELM-1).
  const stack = (width - 40) / 2 < 155 * fontScale;
  const loading = cohorts.isLoading;
  const failed = !loading && list === undefined;
  // LO C3 (FIX-CELM-1): New section and New space get each section's level in the draft, so they offer only a parent with
  // room there as well as on the server.
  const levels = useMemo(() => Object.fromEntries(rows.filter((r) => isSection(r.cohort)).map((r) => [r.cohort.id, r.level])), [rows]);

  const fold = (id: string) => setFolded((f) => { const n = new Set(f); if (!n.delete(id)) n.add(id); return n; });
  const retry = async () => {
    const r = await cohorts.refetch();
    if (r.isError) void HapticService.error();
  };

  const done = async () => {
    if (sending.current) return;
    const changes = list && draft ? layoutChanges(list, draft) : [];
    if (changes.length === 0) { navigation.goBack(); return; }
    sending.current = true;
    setSaving(true);
    try {
      const me = await qc.fetchQuery({ queryKey: communityKeys.me(), queryFn: () => communityApi.getMe(), staleTime: Infinity });
      if (!me.workspace_id) throw new Error('No community workspace');
      const saved = new Map((await coachCommunityApi.saveLayout(me.workspace_id, changes)).map((r) => [r.id, r]));
      qc.setQueryData<CoachCohort[]>(coachCommunityKeys.cohorts(), (old) => old?.map((c) => {
        const r = saved.get(c.id);
        return r ? { ...c, parent_id: r.parent_id, sort_order: r.sort_order } : c;
      }));
      void qc.invalidateQueries({ queryKey: coachCommunityKeys.cohorts() });
      void HapticService.success();
      if (navigation.isFocused()) setLeaving(true);
    } catch (err) {
      void HapticService.error();
      const f = describeCommunityFailure(err, 'moderate');
      if (f.code === TOO_DEEP) Alert.alert(f.title, DEPTH_LINE);
      else if (f.code !== null && CHANGED_CODES.includes(f.code)) {
        try {
          await qc.invalidateQueries({ queryKey: coachCommunityKeys.cohorts() }, { throwOnError: true });
          const fresh = qc.getQueryData<CoachCohort[]>(coachCommunityKeys.cohorts());
          if (fresh) put(draftOf(fresh));
          Alert.alert(f.title, LAYOUT_SHOWN);
        } catch (readErr) {
          // The re-read failed too: the draft stays and the alert says why the read failed.
          const r = describeCommunityFailure(readErr, 'moderate');
          Alert.alert(r.title, r.message);
        }
      } else {
        // The save may have landed and only its answer was lost: what the server has now, under the moves kept here.
        void qc.invalidateQueries({ queryKey: coachCommunityKeys.cohorts() });
        Alert.alert(f.title, f.message);
      }
    } finally {
      // LS C3 (FIX-CELM-1): however the save ends (back, refused, failed, or ended off this page), Done is ready again.
      sending.current = false;
      setSaving(false);
    }
  };

  // GOAL 13: the title in the middle on an iPhone, at the left on Android, where l1 leaves the room of a Back button free.
  // There an iPhone has Cancel (#ALM-E245), Done's twin and the way of Back. It is the wider word, so the title keeps that much
  // from Done as well; the three words stop growing with the text setting where they would meet.
  const ios = Platform.OS === 'ios';
  const busy = saving; // Cancel and Done rest together
  const grows = ios ? (width - 72) / 196 : undefined;
  const header = (
    <View style={s.bar}>
      {ios ? (
        <View onLayout={(e) => setCancel(e.nativeEvent.layout.width)}>
          <HapticPressable intent="light" onPress={() => navigation.goBack()} disabled={busy} accessibilityRole="button" accessibilityLabel="Cancel"
            accessibilityState={{ disabled: saving }} style={[s.done, saving && s.off]} testID="edit-layout-cancel">
            <Text style={s.button} maxFontSizeMultiplier={grows}>Cancel</Text>
          </HapticPressable>
        </View>
      ) : <View style={s.side} />}
      <Text style={[s.title, ios ? [s.middle, { marginRight: Math.max(0, cancel - side) }] : s.left]} maxFontSizeMultiplier={grows}
        accessibilityRole="header" testID="edit-layout-title">Edit layout</Text>
      <View onLayout={fitSide}>
        <HapticPressable intent="light" onPress={() => void done()} disabled={busy} accessibilityRole="button" accessibilityLabel="Done"
          accessibilityState={{ disabled: saving, busy: saving }} style={[s.done, saving && s.off]} testID="edit-layout-done">
          <Text style={s.button} maxFontSizeMultiplier={grows}>Done</Text>
        </HapticPressable>
      </View>
    </View>
  );

  // Side by side each button takes half the line; stacked, each the full width (a flex: 1 wrapper in a column would collapse).
  // LS C3 (FIX-CELM-1): while Done saves both are off.
  const add = (label: string, sign: SignName, params: NewSpaceParams, testID: string) => (
    <HapticPressable intent="light" onPress={() => navigation.navigate('CoachCommunityNewSpace', params)} disabled={busy} accessibilityRole="button"
      accessibilityLabel={label} accessibilityState={{ disabled: saving }} containerStyle={stack ? undefined : s.fill} style={[s.add, saving && s.off]} testID={testID}>
      <Sign name={sign} />
      <Text style={[s.button, s.shrink]}>{label}</Text>
    </HapticPressable>
  );
  // The dots without a drag: a screen reader's tap opens the Move sheet, its actions move the row by one. Android tells the tap as
  // the action `activate`, an iPhone only through onAccessibilityTap.
  const actions = (id: string) => [
    { name: 'activate', label: 'Move to' },
    ...(['up', 'down'] as const).filter((way) => draft && canMoveBy(draft, id, WAY[way])).map((way) => ({ name: way, label: `Move ${way}` })),
  ];
  const act = (c: CoachCohort, name: string) => {
    if (busy) return;
    if (name === 'activate') openIn(sheet, c);
    if (name !== 'up' && name !== 'down') return;
    step(c.id, WAY[name]);
    say();
  };
  const footer = (
    <View style={[s.foot, stack && s.stacked]}>
      {held?.words ? <View pointerEvents="none" style={s.moving} onLayout={(e) => drag.measureStrip(e.nativeEvent.layout.height + 8)} testID="edit-layout-moving"><Text style={s.movingText}>{held.words}</Text></View> : null}
      {add('New section', 'layers', { kind: 'section', levels }, 'edit-layout-new-section')}
      {add('New space', 'plus', { levels }, 'edit-layout-new-space')}
    </View>
  );

  let body: React.ReactNode;
  if (loading) {
    body = (
      <View accessible accessibilityLabel="Loading your community" accessibilityState={{ busy: true }} testID="edit-layout-loading">
        {[60, 78, 70, 86, 62, 74].map((pct) => (
          <View key={pct} style={s.skRow}>
            <View style={s.skIcon} />
            <View style={[s.skBar, { width: `${pct}%` }]} />
          </View>
        ))}
      </View>
    );
  } else if (failed) {
    body = (
      <View style={s.error} testID="edit-layout-error">
        <View style={s.errorTile}>
          <Ionicons name="cloud-offline-outline" size={30} color={fp.forest} />
        </View>
        <Text style={s.errorText}>Your community did not load. Check your connection, then try again.</Text>
        <PrimaryButton label="Try again" onPress={() => void retry()} style={s.retry} testID="edit-layout-retry" />
      </View>
    );
  } else {
    const drawn = drag.shown.map((r) => {
      const c = r.cohort;
      const isHeld = held?.id === c.id;
      const tag = showsTag(r) ? tagOf(c) : null;
      const label = [c.name, tag?.label].filter(Boolean).join(', ');
      const left = { paddingLeft: 16 + INDENT * (Math.min((isHeld && held.level) || r.level, MAX_LEVEL) - 1) };
      const shut = folded.has(c.id);
      const words = (style: object) => (
        <View style={s.words}>
          <Text style={style}>{c.name}</Text>
          {tag ? <SpaceTag tag={tag} /> : null}
        </View>
      );
      const what = isSection(c) ? (
        <HapticPressable intent="light" onPress={() => { if (!held) fold(c.id); }} accessibilityRole="button" accessibilityLabel={label}
          accessibilityState={{ expanded: !shut }} containerStyle={s.fill} style={[s.what, left]} testID={`edit-layout-section-${c.id}`}>
          <View style={s.chevron}><Sign name={shut || isHeld ? 'shut' : 'open'} size={14} color={brand[500]} weight={2.2} /></View>
          {words(s.sectionName)}
        </HapticPressable>
      ) : (
        <View accessible accessibilityLabel={label} style={[s.what, left]} testID={`edit-layout-space-${c.id}`}>
          <Sign name={c.visibility === 'public' ? 'globe' : c.kind === 'announcement' ? 'speaker' : 'hash'} />
          {words(s.spaceName)}
        </View>
      );
      return (
        <Animated.View key={c.id} onLayout={(e) => { if (!isHeld) drag.measure(c.id, e.nativeEvent.layout.height); }} testID={`edit-layout-row-${c.id}`}
          style={[drag.drag?.id === c.id && s.over, isHeld && { height: drag.tall(c.id) }, { transform: [{ translateY: drag.slideOf(c.id) }] }]}>
          <View style={[s.row, isHeld && s.held, isHeld && !drag.reduce && shadows.lg]} testID={isHeld ? 'edit-layout-held' : undefined}>
            {what}
            <HapticPressable intent="light" onPress={() => openIn(menu, c)} disabled={busy} accessibilityRole="button"
              accessibilityLabel={`Options for ${c.name}`} accessibilityState={{ disabled: saving }} style={[s.options, saving && s.off]}
              testID={`edit-layout-options-${c.id}`}>
              <Sign name="more" size={22} />
            </HapticPressable>
            <GestureDetector gesture={drag.gestureOf(c.id)}>
              <View collapsable={false} accessible accessibilityLabel={`Drag ${c.name}`} accessibilityState={{ disabled: saving }}
                accessibilityActions={actions(c.id)} onAccessibilityAction={(e) => act(c, e.nativeEvent.actionName)} onAccessibilityTap={() => act(c, 'activate')}
                style={[s.options, s.grip, saving && s.off]} testID={`edit-layout-grip-${c.id}`}>
                <Sign name="grip" size={22} weight={4.3} />
              </View>
            </GestureDetector>
          </View>
        </Animated.View>
      );
    });
    body = (
      <>
        <Text style={s.hint}>Drag to reorder. Drop a space on a section to put it inside.</Text>
        <View onLayout={(e) => { drag.area.list = e.nativeEvent.layout.y; }} style={{ minHeight: drag.length }} testID="edit-layout-rows">
          {drawn}
          {held?.line === undefined ? null : (
            <View pointerEvents="none" style={[s.line, { top: held.line + 1, left: 24 + INDENT * ((held.level ?? 1) - 1) }]} testID="edit-layout-drop-line" />
          )}
        </View>
      </>
    );
  }

  const item = (label: string, sign: SignName, enabled: boolean, onPress: () => void, testID: string) => (
    <HapticPressable intent="light" onPress={onPress} disabled={!enabled} accessibilityRole="button" accessibilityLabel={label}
      accessibilityState={{ disabled: !enabled }} style={[s.item, !enabled && s.off]} testID={testID}>
      <Sign name={sign} size={22} />
      <Text style={s.itemText}>{label}</Text>
    </HapticPressable>
  );
  const asked = menu.of;
  const moving = sheet.of;
  const closeMenu = () => menu.close();

  return (
    // Round what scrolls: on Android the six dots and the list's own scroll know of each other only so.
    <GestureHandlerRootView style={s.fill} onAccessibilityEscape={() => navigation.goBack()} testID="edit-layout-page">
      <Screen header={header} footer={footer} scroll={false} contentStyle={s.content} testID="edit-layout">
        <ScrollView ref={drag.scroll} scrollEnabled={!held} contentContainerStyle={[s.list, { paddingBottom: drag.strip + 8 }]} showsVerticalScrollIndicator={false} testID="edit-layout-list"
          onLayout={(e) => { drag.area.height = e.nativeEvent.layout.height; }}
          onScroll={(e) => { drag.area.y = e.nativeEvent.contentOffset.y; }} scrollEventThrottle={16}>
          {body}
        </ScrollView>
      </Screen>
      {/* The row's menu, in the look of the sheet behind the community's name (CoachHomeSheets). */}
      <Modal key={`menu-${menu.opening}`} visible={menu.visible} transparent animationType="slide" statusBarTranslucent onRequestClose={closeMenu} onDismiss={menu.onGone}>
        <View style={s.room}>
          <Pressable onPress={closeMenu} accessibilityRole="button" accessibilityLabel="Close" style={[StyleSheet.absoluteFill, s.scrim]} testID="edit-layout-menu-scrim" />
          {asked && draft ? (
            <View style={[s.sheet, { paddingBottom: bottom + 8 }]} accessibilityViewIsModal onAccessibilityEscape={closeMenu} testID="edit-layout-menu">
              <View style={s.handle} />
              <Text style={s.menuTitle} accessibilityRole="header">{asked.name}</Text>
              {item('Move to', 'folder', true, () => menu.close(() => sheet.open(asked)), 'edit-layout-menu-move-to')}
              {item('Move up', 'up', canMoveBy(draft, asked.id, -1), () => { menu.close(); step(asked.id, -1); }, 'edit-layout-menu-up')}
              {item('Move down', 'down', canMoveBy(draft, asked.id, 1), () => { menu.close(); step(asked.id, 1); }, 'edit-layout-menu-down')}
            </View>
          ) : null}
        </View>
      </Modal>
      {sheet.there && moving && draft ? (
        <CoachMoveSheet key={`sheet-${sheet.opening}`} open={sheet.visible} space={moving} now={parentOf(draft, moving.id)} targets={moveTargets(rows, moving.id)}
          canUp={canMoveBy(draft, moving.id, -1)} canDown={canMoveBy(draft, moving.id, 1)} onUp={() => { step(moving.id, -1); say(); }}
          onDown={() => { step(moving.id, 1); say(); }} onMove={(parent) => { into(moving.id, parent); sheet.close(); }} onClose={() => sheet.close()} onGone={sheet.onGone} />
      ) : null}
    </GestureHandlerRootView>
  );
}

const s = StyleSheet.create({
  // HapticPressable lays its style out inside an animated wrapper; containerStyle gives the wrapper the row's room.
  fill: { flex: 1 },
  shrink: { flexShrink: 1, textAlign: 'center' },
  off: { opacity: 0.4 },
  content: { paddingHorizontal: 0, paddingBottom: 0 },
  list: { flexGrow: 1 },
  hint: { paddingHorizontal: 16, paddingBottom: 6, fontFamily: 'Inter_400Regular', fontSize: 13, lineHeight: 19, color: fp.n700 },
  // Straight under the clock, as drawn: the 52 hold the breathing room that Screen adds above a header.
  bar: { minHeight: 52, marginTop: -layout.statusBarGap, flexDirection: 'row', alignItems: 'center', gap: 4, paddingTop: 2, paddingHorizontal: 8, paddingBottom: 6 },
  side: { width: layout.touchMin },
  title: { flex: 1, fontFamily: 'Inter_600SemiBold', fontSize: 17, lineHeight: 21, color: fp.ink },
  middle: { textAlign: 'center' },
  left: { textAlign: 'left', paddingLeft: 4 },
  done: { minHeight: layout.touchMin, justifyContent: 'center', paddingVertical: 10, paddingHorizontal: 12 },
  button: { fontFamily: 'Inter_600SemiBold', fontSize: 16, lineHeight: 21, color: fp.forest },
  row: { flexDirection: 'row', alignItems: 'center', paddingVertical: 2, paddingRight: 4 },
  what: { flex: 1, minHeight: layout.touchMin, flexDirection: 'row', alignItems: 'center', gap: 8 },
  chevron: { width: 16, alignItems: 'center' },
  words: { flex: 1, gap: 4, alignItems: 'flex-start' },
  spaceName: { fontFamily: 'Inter_400Regular', fontSize: 16, lineHeight: 20, color: fp.ink },
  sectionName: { ...typography.eyebrow, fontFamily: 'Inter_600SemiBold', fontSize: 12, lineHeight: 16, letterSpacing: 1.4, color: brand[500], textTransform: 'uppercase' },
  options: { width: layout.touchMin, height: layout.touchMin, alignItems: 'center', justifyContent: 'center' },
  grip: { width: DOTS, height: DOTS, marginLeft: 8 },
  // l2: the held row, the leaf line where it lands (under the held row, so its name can always be read) and the strip that says it.
  over: { zIndex: 2 },
  held: { marginHorizontal: 8, marginVertical: -1.5, borderWidth: 1.5, borderRadius: 12, borderColor: fp.forest, backgroundColor: fp.surface },
  line: { position: 'absolute', right: 16, zIndex: 1, height: 5, borderWidth: 1, borderRadius: 3, borderColor: fp.moss, backgroundColor: fp.leaf },
  moving: { position: 'absolute', left: 16, right: 16, bottom: '100%', marginBottom: 8, borderRadius: 12, paddingVertical: 12, paddingHorizontal: 14, backgroundColor: fp.deep },
  movingText: { fontFamily: 'Inter_400Regular', fontSize: 14, lineHeight: 20, color: fp.onDeep },
  // The foot: a line over two outlined buttons, 16 from the edges (l1; Screen's own footer stands 24 and 12 away).
  foot: {
    flexDirection: 'row', gap: 8, marginHorizontal: -layout.gutter, marginTop: -layout.footerTopGap, padding: 16, paddingBottom: 16 - layout.footerBottomGap,
    borderTopWidth: 1, borderTopColor: fp.sageLine,
  },
  stacked: { flexDirection: 'column' },
  add: {
    minHeight: 52, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, borderRadius: radius.button,
    borderWidth: 1.5, borderColor: fp.forest, paddingHorizontal: 12, paddingVertical: 12,
  },
  room: { flex: 1, justifyContent: 'flex-end' },
  scrim: { backgroundColor: voiceShades.scrim },
  sheet: { paddingTop: 8, backgroundColor: fp.surface, borderTopLeftRadius: radius.sheet, borderTopRightRadius: radius.sheet },
  handle: { width: 36, height: 5, borderRadius: 3, marginBottom: 8, alignSelf: 'center', backgroundColor: fp.sageLine },
  menuTitle: { paddingHorizontal: 20, paddingBottom: 4, fontFamily: 'Inter_400Regular', fontSize: 14, lineHeight: 19, color: fp.n700 },
  item: { minHeight: 50, flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 8, paddingHorizontal: 20 },
  itemText: { flex: 1, fontFamily: 'Inter_400Regular', fontSize: 16.5, lineHeight: 22, color: fp.ink },
  // The Home's skeleton and its failed read.
  skRow: { flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 48, paddingHorizontal: 16 },
  skIcon: { width: 20, height: 20, borderRadius: 6, backgroundColor: fp.sage },
  skBar: { height: 14, borderRadius: 7, backgroundColor: fp.sage },
  error: { alignItems: 'center', paddingHorizontal: 24, paddingTop: 40, gap: 16 },
  errorTile: { width: 64, height: 64, borderRadius: 16, backgroundColor: fp.sage, alignItems: 'center', justifyContent: 'center' },
  errorText: { ...typography.body, color: fp.ink, textAlign: 'center' },
  retry: { alignSelf: 'stretch' },
});
