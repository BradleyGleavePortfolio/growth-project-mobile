/**
 * CoachEditLayoutScreen (COACH-EDIT-LAYOUT-M; C6CHAT-S-V2 l1 and l3): Edit layout, opened from the Home's SPACES line
 * (k01). Every space and section in the Home's own tree (coachSpaceTree: each level steps in 18 pt, a section its name
 * in capitals and its chevron, the tag under a name where the Home shows one); each row has "Options for {name}", a
 * menu of Move to, Move up and Move down. Move up and Move down act at once among the row's siblings; Move to opens
 * the Move sheet (CoachMoveSheet, l3), the screen reader and switch control path. New section and New space sit at
 * the foot and open New space (New section with Section picked).
 *
 * Moves change a draft only (coachLayout.ts). Done saves the whole layout in one PATCH
 * /community/workspaces/:id/layout (b#1272 CONTRACT 7325950774) with only the rows that changed, puts the saved
 * order in the Home's list and goes back; with nothing moved it goes back with no call. A refused save keeps the draft
 * and says why (a layout refusal in main's 409 sentence, as New space). The server keeps each space's visibility.
 * Leaving another way (the edge swipe, Android's Back) drops the draft. Each row ends in a grip (COACH-LAYOUT-DRAG-M,
 * l2): dragging it moves the row in the draft (coachLayoutDrag.ts says where it lands) and tapping it opens the Move
 * sheet, the screen reader's path; the hint line over the rows says so. The first read with nothing cached is the
 * Home's still skeleton; a failed read the Home's s03 words and Try again.
 */
import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import {
  AccessibilityInfo, Alert, Modal, Pressable, StyleSheet, Text, View, useWindowDimensions, type LayoutChangeEvent, type ViewProps,
} from 'react-native';
import { Ionicons, MaterialIcons } from '@expo/vector-icons';
import { useNavigation } from '@react-navigation/native';
import { useQueryClient } from '@tanstack/react-query';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Animated, { useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { Gesture, GestureDetector, GestureHandlerRootView } from 'react-native-gesture-handler';
import HapticPressable from '../../components/HapticPressable';
import { Screen } from '../../ui/layout/Screen';
import { PrimaryButton } from '../../ui/buttons/PrimaryButton';
import { HapticService } from '../../ui/haptics/haptics.service';
import { coachCommunityKeys, useCoachCohorts } from '../../hooks/useCoachCommunity';
import { communityKeys } from '../../hooks/useCommunity';
import { communityApi } from '../../api/communityApi';
import { coachCommunityApi, type CoachCohort } from '../../api/coachCommunityApi';
import { describeCommunityFailure } from '../../api/communityErrors';
import { forestPop as fp, layout, lightTokens, radius, shadows, typography, withAlpha } from '../../theme/tokens';
import type { CoachCommunityNav } from './coachCommunityNavTypes';
import { SpaceTag, tagOf } from './CoachSpacesHomeScreen';
import CoachMoveSheet from './CoachMoveSheet';
import { INDENT, MAX_LEVEL, isSection, showsTag, visibleRows, type TreeRow } from './coachSpaceTree';
import {
  canMoveBy, draftOf, draftRows, layoutChanges, moveBy, moveInto, moveTargets, parentOf, reconcile, type LayoutDraft,
} from './coachLayout';
import { dropPlace, dropRows, moveToPlace, movingLine, nearestGap, sumTo } from './coachLayoutDrag';
import { useReduceMotion } from '../client/wearables/components/useReduceMotion';

/** The server's layout refusals (b#1272): main's 409 sentence (communityErrors.ts), as New space says them. */
const LAYOUT_CHANGED = 'This changed while you were looking at it. Refresh, then try again.';
const LAYOUT_CODES = ['community.layout.unknown_space', 'community.layout.invalid_parent', 'community.layout.too_deep'];

export default function CoachEditLayoutScreen(): React.ReactElement {
  const navigation = useNavigation<CoachCommunityNav>();
  const qc = useQueryClient();
  const { bottom } = useSafeAreaInsets();
  const { width, fontScale } = useWindowDimensions();
  const cohorts = useCoachCohorts();
  const list = cohorts.data;
  const [draft, setDraft] = useState<LayoutDraft | null>(() => (list ? draftOf(list) : null));
  // A newer list (a space made from here, one deleted elsewhere) keeps every move made so far.
  useEffect(() => { if (list) setDraft((d) => (d ? reconcile(d, list) : draftOf(list))); }, [list]);
  const rows = useMemo(() => (list && draft ? draftRows(list, draft) : []), [list, draft]);
  const [folded, setFolded] = useState<ReadonlySet<string>>(new Set());
  const [menu, setMenu] = useState<string | null>(null);
  const [moving, setMoving] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const sending = useRef(false);
  const [side, setSide] = useState(0);
  const fitSide = (e: LayoutChangeEvent) => { const w = e.nativeEvent.layout.width; setSide((v) => (w > v ? w : v)); };
  // l1 at 130% text and at 320 pt: New section over New space.
  const stack = (width - 44) / 2 < 150 * fontScale;
  const loading = cohorts.isLoading;
  const failed = !loading && list === undefined;
  const cohortOf = (id: string | null) => rows.find((r) => r.cohort.id === id)?.cohort ?? null;

  // Dragging (l2). The lifted row and the rows it passes only slide (a transform): nothing under the finger is put in
  // a new order until it lets go, when the draft takes the place the leaf line shows.
  const reduce = useReduceMotion();
  const heights = useRef(new Map<string, number>());
  const [drag, setDrag] = useState<Drag | null>(null);
  const dragRef = useRef<Drag | null>(null);
  const droppedAt = useRef(0);
  const show = (d: Drag | null) => { dragRef.current = d; setDrag(d); };
  const over = (d: Drag, gap: number): Drag => {
    const place = dropPlace(rows, d.draft, d.drop, gap, d.id, folded);
    const preview = moveToPlace(d.draft, d.id, place);
    const line = movingLine(preview, rows, d.id);
    if (line !== d.line) AccessibilityInfo.announceForAccessibility(line);
    const level = place.parent === null ? 1 : (rows.find((r) => r.cohort.id === place.parent)?.level ?? 0) + 1;
    return { ...d, gap, preview, line, level };
  };
  const lift = (id: string, downY: number) => {
    const shown = visibleRows(rows, folded);
    const at = shown.findIndex((r) => r.cohort.id === id);
    if (at < 0 || !draft || dragRef.current) return;
    const drop = dropRows(shown, id);
    const hs = drop.map((r) => heights.current.get(r.cohort.id) ?? ROW);
    void HapticService.selection();
    const height = heights.current.get(id) ?? ROW;
    show(over({ id, at, drop, heights: hs, from: sumTo(hs, at), height, downY, draft, gap: at, preview: draft, line: '', level: 1 }, at));
  };
  const follow = (y: number) => {
    const d = dragRef.current;
    const gap = d ? nearestGap(d.heights, d.from, y - d.downY) : -1;
    if (d && gap !== d.gap) show(over(d, gap));
  };
  const letGo = (ok: boolean) => {
    const d = dragRef.current;
    if (!d) return;
    droppedAt.current = Date.now();
    if (ok) {
      setDraft(d.preview);
      void HapticService.softImpact();
    }
    show(null);
  };
  // The finger that ends a drag on the grip is not a tap; a tap (a screen reader's double tap) opens the Move sheet.
  const reorder = (id: string) => { if (!dragRef.current && Date.now() - droppedAt.current > 500) setMoving(id); };
  const grip = (id: string) => Gesture.Pan().runOnJS(true).minDistance(4).enabled(!saving).withTestId(`edit-layout-drag-${id}`)
    .onStart((e) => lift(id, e.absoluteY - e.translationY))
    .onUpdate((e) => follow(e.absoluteY))
    .onEnd((_e, ok) => letGo(ok))
    .onFinalize(() => letGo(false));
  // The lifted row sits over its gap; a row between where it was and that gap steps aside by its height.
  const shift = (id: string): number => {
    if (!drag) return 0;
    if (id === drag.id) return sumTo(drag.heights, drag.gap) - drag.from;
    const j = drag.drop.findIndex((r) => r.cohort.id === id);
    if (j < drag.at) return j >= drag.gap ? drag.height : 0;
    return j < drag.gap ? -drag.height : 0;
  };

  const fold = (id: string) => {
    void HapticService.selection();
    setFolded((f) => { const n = new Set(f); if (!n.delete(id)) n.add(id); return n; });
  };
  const step = (id: string, by: -1 | 1) => setDraft((d) => (d ? moveBy(d, id, by) : d));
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
      if (navigation.isFocused()) navigation.goBack();
    } catch (err) {
      sending.current = false;
      setSaving(false);
      void HapticService.error();
      const f = describeCommunityFailure(err, 'moderate');
      Alert.alert(f.title, f.code !== null && LAYOUT_CODES.includes(f.code) ? LAYOUT_CHANGED : f.message);
    }
  };

  const header = (
    <View style={s.bar}>
      <View style={[s.side, { minWidth: side }]} />
      <Text style={s.barTitle} accessibilityRole="header" testID="edit-layout-title">Edit layout</Text>
      <View style={[s.side, s.sideEnd, { minWidth: side }]} onLayout={fitSide}>
        <HapticPressable intent="light" onPress={() => void done()} disabled={saving} accessibilityRole="button" accessibilityLabel="Done"
          accessibilityState={{ disabled: saving, busy: saving }} style={[s.done, saving && s.off]} testID="edit-layout-done">
          <Text style={s.doneText}>Done</Text>
        </HapticPressable>
      </View>
    </View>
  );

  // Side by side each button takes half the line; stacked, each the full width (a flex: 1 wrapper in a column would
  // collapse to no height).
  const half = stack ? undefined : s.fill;
  const footer = (
    <View style={[s.foot, stack && s.footStack]}>
      {drag ? (
        <View pointerEvents="none" style={s.moving} testID="edit-layout-moving">
          <Text style={s.movingText}>{drag.line}</Text>
        </View>
      ) : null}
      <HapticPressable intent="light" onPress={() => navigation.navigate('CoachCommunityNewSpace', { kind: 'section' })} accessibilityRole="button"
        accessibilityLabel="New section" containerStyle={half} style={s.footButton} testID="edit-layout-new-section">
        <Ionicons name="layers-outline" size={22} color={fp.forest} />
        <Text style={s.footText}>New section</Text>
      </HapticPressable>
      <HapticPressable intent="light" onPress={() => navigation.navigate('CoachCommunityNewSpace')} accessibilityRole="button"
        accessibilityLabel="New space" containerStyle={half} style={s.footButton} testID="edit-layout-new-space">
        <Ionicons name="add" size={24} color={fp.forest} />
        <Text style={s.footText}>New space</Text>
      </HapticPressable>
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
    const drawn = visibleRows(rows, folded).filter((r) => !drag || !r.ancestors.includes(drag.id)).map((r) => {
      const c = r.cohort;
      const lifted = drag?.id === c.id;
      const tag = showsTag(r) ? tagOf(c) : null;
      const label = [c.name, tag?.label].filter(Boolean).join(', ');
      const left = { paddingLeft: 16 + INDENT * (Math.min(lifted && drag ? drag.level : r.level, MAX_LEVEL) - 1) };
      const shut = folded.has(c.id);
      const what = isSection(c) ? (
        <HapticPressable intent="light" onPress={() => fold(c.id)} accessibilityRole="button" accessibilityLabel={label}
          accessibilityState={{ expanded: !shut }} containerStyle={s.fill} style={[s.what, left]} testID={`edit-layout-section-${c.id}`}>
          <View style={s.icon}><Ionicons name={shut ? 'chevron-forward' : 'chevron-down'} size={16} color={fp.forest} /></View>
          <View style={s.words}>
            <Text style={s.sectionName}>{c.name}</Text>
            {tag ? <View style={s.tagRow}><SpaceTag tag={tag} /></View> : null}
          </View>
        </HapticPressable>
      ) : (
        <View accessible accessibilityLabel={label} style={[s.what, left]} testID={`edit-layout-space-${c.id}`}>
          <View style={s.icon} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
            {c.visibility === 'public' ? <Ionicons name="globe-outline" size={22} color={fp.forest} />
              : c.kind === 'announcement' ? <Ionicons name="megaphone-outline" size={22} color={fp.forest} />
                : <Text style={s.hash}>#</Text>}
          </View>
          <View style={s.words}>
            <Text style={s.spaceName}>{c.name}</Text>
            {tag ? <View style={s.tagRow}><SpaceTag tag={tag} /></View> : null}
          </View>
        </View>
      );
      return (
        <Slide key={c.id} shift={shift(c.id)} lifted={lifted} moving={drag !== null} reduce={reduce} style={[s.row, lifted && s.lifted]}
          onLayout={(e) => { if (!dragRef.current) heights.current.set(c.id, e.nativeEvent.layout.height); }} testID={`edit-layout-row-${c.id}`}>
          {what}
          <HapticPressable intent="light" onPress={() => setMenu(c.id)} accessibilityRole="button" accessibilityLabel={`Options for ${c.name}`}
            style={s.options} testID={`edit-layout-options-${c.id}`}>
            <Ionicons name="ellipsis-horizontal" size={22} color={fp.forest} />
          </HapticPressable>
          <GestureDetector gesture={grip(c.id)}>
            <Pressable onPress={() => reorder(c.id)} accessibilityRole="button" accessibilityLabel={`Reorder ${c.name}`} style={s.grip}
              testID={`edit-layout-grip-${c.id}`}>
              <MaterialIcons name="drag-indicator" size={24} color={fp.forest} />
            </Pressable>
          </GestureDetector>
          {lifted ? <View style={[s.dropLine, { left: left.paddingLeft - 2 }]} testID="edit-layout-drop-line" /> : null}
        </Slide>
      );
    });
    body = (
      <GestureHandlerRootView style={s.list}>
        <Text style={s.hint} testID="edit-layout-hint">Drag to reorder. Drop a space on a section to put it inside.</Text>
        {drawn}
      </GestureHandlerRootView>
    );
  }

  const item = (label: string, enabled: boolean, onPress: () => void, testID: string) => (
    <HapticPressable intent="light" onPress={onPress} disabled={!enabled} accessibilityRole="button" accessibilityLabel={label}
      accessibilityState={{ disabled: !enabled }} style={[s.item, !enabled && s.off]} testID={testID}>
      <Text style={s.itemText}>{label}</Text>
    </HapticPressable>
  );
  const menuSpace = cohortOf(menu);
  const movingSpace = cohortOf(moving);

  return (
    <>
      <Screen header={header} footer={footer} contentStyle={s.content} testID="edit-layout">{body}</Screen>
      {/* The row menu, the K2 cohort page's sheet (CoachCommunityCohortDetailScreen): a card over a scrim. */}
      <Modal visible={menuSpace != null} transparent animationType="fade" onRequestClose={() => setMenu(null)}>
        <View style={[s.sheetRoot, { paddingBottom: 16 + bottom }]}>
          <Pressable onPress={() => setMenu(null)} accessibilityRole="button" accessibilityLabel="Close"
            style={[StyleSheet.absoluteFill, s.scrim]} testID="edit-layout-menu-scrim" />
          {menuSpace && draft ? (
            <View style={s.sheet} testID="edit-layout-menu">
              {item('Move to', true, () => { setMenu(null); setMoving(menuSpace.id); }, 'edit-layout-menu-move-to')}
              {item('Move up', canMoveBy(draft, menuSpace.id, -1), () => { setMenu(null); step(menuSpace.id, -1); }, 'edit-layout-menu-up')}
              {item('Move down', canMoveBy(draft, menuSpace.id, 1), () => { setMenu(null); step(menuSpace.id, 1); }, 'edit-layout-menu-down')}
            </View>
          ) : null}
        </View>
      </Modal>
      {movingSpace && draft ? (
        <CoachMoveSheet space={movingSpace} now={parentOf(draft, movingSpace.id)} targets={moveTargets(rows, movingSpace.id)}
          canUp={canMoveBy(draft, movingSpace.id, -1)} canDown={canMoveBy(draft, movingSpace.id, 1)}
          onUp={() => step(movingSpace.id, -1)} onDown={() => step(movingSpace.id, 1)}
          onMove={(parent) => { setDraft(moveInto(draft, movingSpace.id, parent)); setMoving(null); }}
          onClose={() => setMoving(null)} />
      ) : null}
    </>
  );
}

const s = StyleSheet.create({
  content: { paddingHorizontal: 0, paddingTop: 4 },
  // l1's bar: the title centred between two equal side slots (New space's), Done at the end.
  bar: { minHeight: 56, flexDirection: 'row', alignItems: 'center', paddingHorizontal: 8 },
  side: { minHeight: layout.touchMin, justifyContent: 'center', alignItems: 'flex-start' },
  sideEnd: { alignItems: 'flex-end' },
  barTitle: { flex: 1, textAlign: 'center', fontFamily: 'Inter_600SemiBold', fontSize: 18, color: fp.ink },
  done: { minHeight: layout.touchMin, justifyContent: 'center', paddingHorizontal: 8 },
  doneText: { fontFamily: 'Inter_600SemiBold', fontSize: 18, color: fp.forest },
  off: { opacity: 0.4 },
  row: { flexDirection: 'row', alignItems: 'center', paddingRight: 4 },
  // HapticPressable lays its style out inside an animated wrapper; containerStyle gives the wrapper the row's room.
  fill: { flex: 1 },
  what: { flex: 1, minHeight: 48, flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 6 },
  icon: { width: 24, alignItems: 'center' },
  words: { flex: 1, gap: 4, alignItems: 'flex-start' },
  hash: { fontFamily: 'Inter_400Regular', fontSize: 22, lineHeight: 26, color: fp.forest },
  spaceName: { ...typography.h4, fontFamily: 'Inter_400Regular', color: fp.ink },
  sectionName: { ...typography.eyebrow, fontFamily: 'Inter_600SemiBold', fontSize: 12, lineHeight: 16, letterSpacing: 1.4, color: fp.forest, textTransform: 'uppercase' },
  tagRow: { flexDirection: 'row' },
  options: { width: layout.touchMin, height: layout.touchMin, alignItems: 'center', justifyContent: 'center', marginRight: 8 },
  // The foot: a hairline over two outlined buttons on the page's 16 pt edge (l1), one over the other when they do not fit.
  foot: {
    flexDirection: 'row', gap: 12, marginHorizontal: -layout.gutter, marginTop: -layout.footerTopGap, paddingTop: layout.footerTopGap,
    paddingHorizontal: 16, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: lightTokens.border,
  },
  footStack: { flexDirection: 'column' },
  footButton: {
    minHeight: 52, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 10, borderRadius: 14,
    borderWidth: 1.5, borderColor: fp.forest, paddingHorizontal: 12, paddingVertical: 8,
  },
  footText: { fontFamily: 'Inter_600SemiBold', fontSize: 17, color: fp.forest, flexShrink: 1, textAlign: 'center' },
  sheetRoot: { flex: 1, justifyContent: 'flex-end', paddingHorizontal: 16 },
  scrim: { backgroundColor: withAlpha(fp.ink, 0.45) },
  sheet: { borderRadius: radius.sheet, backgroundColor: fp.surface, overflow: 'hidden' },
  item: { minHeight: 56, justifyContent: 'center', paddingHorizontal: 20 },
  itemText: { fontFamily: 'Inter_600SemiBold', fontSize: 17, color: fp.ink },
  // The Home's s01 skeleton and s03 block.
  skRow: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 48, paddingHorizontal: 16 },
  skIcon: { width: 22, height: 22, borderRadius: 6, backgroundColor: fp.sage },
  skBar: { height: 14, borderRadius: 7, backgroundColor: fp.sage },
  error: { alignItems: 'center', paddingHorizontal: 24, paddingTop: 40, gap: 16 },
  errorTile: { width: 64, height: 64, borderRadius: 16, backgroundColor: fp.sage, alignItems: 'center', justifyContent: 'center' },
  errorText: { ...typography.body, color: fp.ink, textAlign: 'center' },
  retry: { alignSelf: 'stretch' },
  // l2: the hint line, the grip, the lifted row (the page's card on its forest edge, the 8% shadow), the leaf line
  // where it lands, and the spoken position over the foot.
  list: { alignSelf: 'stretch' },
  hint: { fontFamily: 'Inter_400Regular', fontSize: 15, lineHeight: 20, color: lightTokens.textMuted, paddingHorizontal: 16, paddingBottom: 8 },
  grip: { width: layout.touchMin, height: layout.touchMin, alignItems: 'center', justifyContent: 'center' },
  lifted: {
    marginHorizontal: 8, marginVertical: -1.5, borderRadius: 14, borderWidth: 1.5, borderColor: fp.forest, backgroundColor: fp.surface,
    zIndex: 1, ...shadows.lg,
  },
  dropLine: { position: 'absolute', top: -8, right: 6, height: 3, borderRadius: 1.5, backgroundColor: fp.leaf },
  moving: {
    position: 'absolute', left: 16, right: 16, bottom: '100%', marginBottom: 8, borderRadius: 14, backgroundColor: fp.deep,
    paddingHorizontal: 15, paddingVertical: 10,
  },
  movingText: { fontFamily: 'Inter_400Regular', fontSize: 16, lineHeight: 20, color: fp.onDeep },
});

/** A row's height before it reports one: l1's row. */
const ROW = 48;

/** A lifted row: where it was among the rows it lands between, their heights, the gap it is over and the draft there. */
type Drag = {
  id: string; at: number; drop: TreeRow[]; heights: number[]; from: number; height: number; downY: number;
  draft: LayoutDraft; gap: number; preview: LayoutDraft; line: string; level: number;
};

/** A row while one is lifted: it slides by `shift` over 200 ms and, lifted, scales to 1.02 over 150 ms (at once with Reduce Motion). */
function Slide({ shift, lifted, moving, reduce, style, ...rest }: ViewProps & { shift: number; lifted: boolean; moving: boolean; reduce: boolean }) {
  const y = useSharedValue(0);
  const scale = useSharedValue(1);
  useLayoutEffect(() => { y.value = moving && !reduce ? withTiming(shift, { duration: 200 }) : shift; }, [y, shift, moving, reduce]);
  useLayoutEffect(() => {
    scale.value = lifted && !reduce ? withTiming(1.02, { duration: 150 }) : lifted ? 1.02 : 1;
  }, [scale, lifted, reduce]);
  const slid = useAnimatedStyle(() => ({ transform: [{ translateY: y.value }, { scale: scale.value }] }));
  return <Animated.View {...rest} style={[style, slid]} />;
}
