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
 * order in the Home's list and goes back; with nothing moved it goes back with no call. A refusal because the layout
 * changed elsewhere re-reads the spaces and shows the server's layout; too_deep keeps the draft and says the depth line;
 * any other failure keeps the draft and says why. While Done saves, the row options and the foot are off (FIX-CELM-1).
 * The server keeps each space's visibility.
 * Leaving another way (the edge swipe, Android's Back) drops the draft. Dragging, its grips and its hint line are
 * COACH-LAYOUT-DRAG-M's. The first read with nothing cached is the Home's still skeleton; a failed read the Home's s03
 * words and Try again.
 */
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Alert, Modal, Platform, Pressable, StyleSheet, Text, View, useWindowDimensions, type LayoutChangeEvent } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useNavigation } from '@react-navigation/native';
import { useQueryClient } from '@tanstack/react-query';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import HapticPressable from '../../components/HapticPressable';
import { Screen } from '../../ui/layout/Screen';
import { PrimaryButton } from '../../ui/buttons/PrimaryButton';
import { HapticService } from '../../ui/haptics/haptics.service';
import { coachCommunityKeys, useCoachCohorts } from '../../hooks/useCoachCommunity';
import { communityKeys } from '../../hooks/useCommunity';
import { communityApi } from '../../api/communityApi';
import { coachCommunityApi, type CoachCohort } from '../../api/coachCommunityApi';
import { describeCommunityFailure } from '../../api/communityErrors';
import { forestPop as fp, layout, lightTokens, radius, typography, withAlpha } from '../../theme/tokens';
import type { CoachCommunityNav, CoachCommunityStackParamList } from './coachCommunityNavTypes';
import { SpaceTag, tagOf } from './CoachSpacesHomeScreen';
import CoachMoveSheet from './CoachMoveSheet';
import { INDENT, MAX_LEVEL, isSection, showsTag, visibleRows } from './coachSpaceTree';
import {
  canMoveBy, draftOf, draftRows, layoutChanges, moveBy, moveInto, moveTargets, parentOf, reconcile, type LayoutDraft,
} from './coachLayout';

/**
 * The server's layout refusals (b#1272). FIX-CELM-1 (OPERATOR RULING 7420864780, LO C1 = LS C4): unknown_space and
 * invalid_parent mean the layout changed elsewhere, so the page re-reads the spaces, starts the draft again from the
 * server's layout and says so (the operator's words, #203-E15). LO C3: too_deep says New space's depth line (S2_v1_new).
 */
const LAYOUT_SHOWN = 'This changed while you were looking at it. The latest layout is shown now.';
const CHANGED_CODES = ['community.layout.unknown_space', 'community.layout.invalid_parent'];
const TOO_DEEP = 'community.layout.too_deep';
const DEPTH_LINE = 'Spaces can sit up to 3 levels deep.';
type NewSpaceParams = NonNullable<CoachCommunityStackParamList['CoachCommunityNewSpace']>;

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
  // The Move sheet's space; on iOS `open` is false while the sheet slides away (it stays until its onDismiss).
  const [moving, setMoving] = useState<{ space: CoachCohort; open: boolean } | null>(null);
  const [saving, setSaving] = useState(false);
  const sending = useRef(false);
  // FIX-CELM-1 (LO B1, LO C2): iOS shows one Modal at a time and none while another is still closing (RenewalHome,
  // SpaceChatPlus): a closed Modal is going until its onDismiss (iOS only), and a step that opens the next one waits for
  // it. Elsewhere there is no onDismiss and a closed Modal is gone at once.
  const going = useRef(false);
  const after = useRef<(() => void) | null>(null);
  useEffect(() => () => { after.current = null; }, []);
  const gone = () => {
    going.current = false;
    const next = after.current;
    after.current = null;
    next?.();
  };
  const whenGone = (next: () => void) => { if (going.current) after.current = next; else next(); };
  const closing = (next?: () => void) => {
    if (Platform.OS !== 'ios') { next?.(); return; }
    going.current = true;
    after.current = next ?? null;
  };
  const closeMenu = (next?: () => void) => {
    if (menu === null) return;
    setMenu(null);
    closing(next);
  };
  const closeSheet = () => {
    if (!moving?.open) return;
    if (Platform.OS === 'ios') setMoving({ ...moving, open: false });
    else setMoving(null);
    closing();
  };
  const [side, setSide] = useState(0);
  const fitSide = (e: LayoutChangeEvent) => { const w = e.nativeEvent.layout.width; setSide((v) => (w > v ? w : v)); };
  // l1 at 130% text, at 320 pt and at 360 pt (LS C1, FIX-CELM-1): New section over New space. "New section" with its
  // icon needs about 170 pt of its half at 100% text; side by side at 390 pt as l1 draws.
  const stack = (width - 44) / 2 < 170 * fontScale;
  const loading = cohorts.isLoading;
  const failed = !loading && list === undefined;
  const cohortOf = (id: string | null) => rows.find((r) => r.cohort.id === id)?.cohort ?? null;
  // LO C3 (FIX-CELM-1): New section and New space get each section's level in the draft, so they offer only a parent with
  // room there as well as on the server.
  const levels = useMemo(() => Object.fromEntries(rows.filter((r) => isSection(r.cohort)).map((r) => [r.cohort.id, r.level])), [rows]);
  const newSpace = (params: NewSpaceParams) => navigation.navigate('CoachCommunityNewSpace', params);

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
      void HapticService.error();
      const f = describeCommunityFailure(err, 'moderate');
      if (f.code === TOO_DEEP) Alert.alert(f.title, DEPTH_LINE);
      else if (f.code !== null && CHANGED_CODES.includes(f.code)) {
        try {
          await qc.invalidateQueries({ queryKey: coachCommunityKeys.cohorts() }, { throwOnError: true });
          const fresh = qc.getQueryData<CoachCohort[]>(coachCommunityKeys.cohorts());
          if (fresh) setDraft(draftOf(fresh));
          Alert.alert(f.title, LAYOUT_SHOWN);
        } catch (readErr) {
          // The re-read failed too: the draft stays and the alert says why the read failed.
          const r = describeCommunityFailure(readErr, 'moderate');
          Alert.alert(r.title, r.message);
        }
      } else Alert.alert(f.title, f.message);
    } finally {
      // LS C3 (FIX-CELM-1): however the save ends (back, refused, failed, or ended off this page), Done is ready again.
      sending.current = false;
      setSaving(false);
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
  // LS C3 (FIX-CELM-1): while Done saves, New section, New space and the row options are off.
  const footer = (
    <View style={[s.foot, stack && s.footStack]}>
      <HapticPressable intent="light" onPress={() => newSpace({ kind: 'section', levels })} disabled={saving} accessibilityRole="button"
        accessibilityLabel="New section" accessibilityState={{ disabled: saving }} containerStyle={half} style={[s.footButton, saving && s.off]}
        testID="edit-layout-new-section">
        <Ionicons name="layers-outline" size={22} color={fp.forest} />
        <Text style={s.footText}>New section</Text>
      </HapticPressable>
      <HapticPressable intent="light" onPress={() => newSpace({ levels })} disabled={saving} accessibilityRole="button"
        accessibilityLabel="New space" accessibilityState={{ disabled: saving }} containerStyle={half} style={[s.footButton, saving && s.off]}
        testID="edit-layout-new-space">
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
    body = visibleRows(rows, folded).map((r) => {
      const c = r.cohort;
      const tag = showsTag(r) ? tagOf(c) : null;
      const label = [c.name, tag?.label].filter(Boolean).join(', ');
      const left = { paddingLeft: 16 + INDENT * (Math.min(r.level, MAX_LEVEL) - 1) };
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
        <View key={c.id} style={s.row} testID={`edit-layout-row-${c.id}`}>
          {what}
          <HapticPressable intent="light" onPress={() => whenGone(() => setMenu(c.id))} disabled={saving} accessibilityRole="button"
            accessibilityLabel={`Options for ${c.name}`} accessibilityState={{ disabled: saving }} style={[s.options, saving && s.off]}
            testID={`edit-layout-options-${c.id}`}>
            <Ionicons name="ellipsis-horizontal" size={22} color={fp.forest} />
          </HapticPressable>
        </View>
      );
    });
  }

  const item = (label: string, enabled: boolean, onPress: () => void, testID: string) => (
    <HapticPressable intent="light" onPress={onPress} disabled={!enabled} accessibilityRole="button" accessibilityLabel={label}
      accessibilityState={{ disabled: !enabled }} style={[s.item, !enabled && s.off]} testID={testID}>
      <Text style={s.itemText}>{label}</Text>
    </HapticPressable>
  );
  const menuSpace = cohortOf(menu);

  return (
    <>
      <Screen header={header} footer={footer} contentStyle={s.content} testID="edit-layout">{body}</Screen>
      {/* The row menu, the K2 cohort page's sheet (CoachCommunityCohortDetailScreen): a card over a scrim. */}
      <Modal visible={menuSpace != null} transparent animationType="fade" onRequestClose={() => closeMenu()} onDismiss={gone}>
        <View style={[s.sheetRoot, { paddingBottom: 16 + bottom }]}>
          <Pressable onPress={() => closeMenu()} accessibilityRole="button" accessibilityLabel="Close"
            style={[StyleSheet.absoluteFill, s.scrim]} testID="edit-layout-menu-scrim" />
          {menuSpace && draft ? (
            <View style={s.sheet} testID="edit-layout-menu">
              {/* LO B1: on iOS the Move sheet comes up once the menu has gone. */}
              {item('Move to', true, () => closeMenu(() => setMoving({ space: menuSpace, open: true })), 'edit-layout-menu-move-to')}
              {item('Move up', canMoveBy(draft, menuSpace.id, -1), () => { closeMenu(); step(menuSpace.id, -1); }, 'edit-layout-menu-up')}
              {item('Move down', canMoveBy(draft, menuSpace.id, 1), () => { closeMenu(); step(menuSpace.id, 1); }, 'edit-layout-menu-down')}
            </View>
          ) : null}
        </View>
      </Modal>
      {moving && draft ? (
        <CoachMoveSheet key={moving.space.id} open={moving.open} space={moving.space} now={parentOf(draft, moving.space.id)}
          targets={moveTargets(rows, moving.space.id)}
          canUp={canMoveBy(draft, moving.space.id, -1)} canDown={canMoveBy(draft, moving.space.id, 1)}
          onUp={() => step(moving.space.id, -1)} onDown={() => step(moving.space.id, 1)}
          onMove={(parent) => { setDraft(moveInto(draft, moving.space.id, parent)); closeSheet(); }}
          onClose={closeSheet} onGone={() => { setMoving(null); gone(); }} />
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
  row: { flexDirection: 'row', alignItems: 'center', paddingRight: 8 },
  // HapticPressable lays its style out inside an animated wrapper; containerStyle gives the wrapper the row's room.
  fill: { flex: 1 },
  what: { flex: 1, minHeight: 48, flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 6 },
  icon: { width: 24, alignItems: 'center' },
  words: { flex: 1, gap: 4, alignItems: 'flex-start' },
  hash: { fontFamily: 'Inter_400Regular', fontSize: 22, lineHeight: 26, color: fp.forest },
  spaceName: { ...typography.h4, fontFamily: 'Inter_400Regular', color: fp.ink },
  sectionName: { ...typography.eyebrow, fontFamily: 'Inter_600SemiBold', fontSize: 12, lineHeight: 16, letterSpacing: 1.4, color: fp.forest, textTransform: 'uppercase' },
  tagRow: { flexDirection: 'row' },
  options: { width: layout.touchMin, height: layout.touchMin, alignItems: 'center', justifyContent: 'center' },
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
});
