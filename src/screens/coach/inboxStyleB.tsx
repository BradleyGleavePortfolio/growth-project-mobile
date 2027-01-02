/**
 * K2 Style B parts for the coach Messages tab and Roman's drafts (owner #196-D10: "BUILD THE PICKED STYLES AND
 * SCREENS"; drawing planning/MOCKUP3/K2/style-b). Colours come from `coachInboxB` in theme/tokens.
 *
 * Words: only words in the app today or owner-approved. The drawn parts that need new server data (Needs you order,
 * wait times, Draft ready, safety rows) or new words are not here; they are listed in the PR split plan.
 */
import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useIsFocused, useNavigation, NavigationProp, ParamListBase } from '@react-navigation/native';
import MonogramBadge from '../../components/community/coach/MonogramBadge';
import { coachInboxB as B, colors, radius } from '../../theme/tokens';
import { usePendingAiDrafts } from '../../hooks/usePendingAiDrafts';
import { featureFlags } from '../../config/featureFlags';
import RomanAvatar from '../../components/roman/RomanAvatar';
import { usePathChangeDrafts } from './copilot/PathChangeDrafts';
import { readStateOf, romanDraftsCount } from './romanDraftsCount';

const SERIF = 'CormorantGaramond_400Regular';

/** Roles that see Roman's drafts (the gateway's @Roles('coach', 'owner')). */
export const canSeeDrafts = (role?: string | null): boolean => role === 'coach' || role === 'owner';

export function initialsOf(name: string): string {
  return name.split(' ').filter(Boolean).map((n) => n[0]).join('').slice(0, 2).toUpperCase();
}

/**
 * Roman's drafts the coach sees, counted as coach Home counts them (DRAFTS-COUNT-M): the drafts the queue shows (the one
 * visible-drafts rule in usePendingAiDrafts) and, with clientPathCopilot on, the workout changes of the drafts screen's
 * own Copilot read. A read with no answer yet counts nothing (OPERATOR RULINGS 15:1x: the partial number, as Home's).
 */
export function useRomanDrafts(enabled: boolean): { total: number } {
  const list = usePendingAiDrafts({ enabled });
  const path = usePathChangeDrafts(enabled);
  const c = romanDraftsCount(list.data?.drafts, readStateOf(list),
    featureFlags.clientPathCopilot ? { n: path.data?.length, state: readStateOf(path) } : null);
  return { total: c.waiting };
}

/** Roman's drafts as one line over the clients (INBOX-LOOK): only while some wait; opens the Pending AI drafts screen. */
export function RomanDraftsHero(): React.ReactElement | null {
  const isFocused = useIsFocused();
  const navigation = useNavigation<NavigationProp<ParamListBase>>();
  const { total: n } = useRomanDrafts(isFocused);
  if (n === 0) return null;
  return (
    <View testID="inbox-roman-drafts">
      <Pressable
        onPress={() => navigation.navigate('ClientsStack', { screen: 'PendingAiDrafts', initial: false })}
        accessibilityRole="button"
        accessibilityLabel={`Approve Roman's drafts, ${n}`}
        testID="inbox-drafts-open"
        style={({ pressed }) => [s.roman, pressed && s.pressed]}
      >
        <View style={s.ring}><RomanAvatar crop="neutral" size={28} /></View>
        <Text style={s.romanText}>{`Roman has ${n} ${n === 1 ? 'draft' : 'drafts'} ready`}</Text>
        <Ionicons name="chevron-forward" size={18} color={B.deep} />
      </Pressable>
    </View>
  );
}

export interface InboxTileProps {
  /** The client, for their picture. */
  personId?: string;
  name: string;
  preview: string;
  time?: string;
  unread?: number;
  pinned?: boolean;
  muted?: boolean;
  italic?: boolean;
  onPress: () => void;
  onLongPress?: () => void;
  accessibilityLabel: string;
  accessibilityHint?: string;
  testID?: string;
}

/** One conversation: cream tile, forest monogram, name and time, two-line preview, unread count pill. */
export function InboxTile(p: InboxTileProps): React.ReactElement {
  const unread = p.unread ?? 0;
  return (
    <Pressable
      style={({ pressed }) => [s.tile, pressed && s.pressed]}
      onPress={p.onPress}
      onLongPress={p.onLongPress}
      delayLongPress={p.onLongPress ? 350 : undefined}
      accessibilityRole="button"
      accessibilityLabel={p.accessibilityLabel}
      accessibilityHint={p.accessibilityHint}
      testID={p.testID}
    >
      <MonogramBadge personId={p.personId} name={p.name} tile={s.mono}><View style={s.mono}><Text style={s.monoText} maxFontSizeMultiplier={1.2}>{initialsOf(p.name)}</Text></View></MonogramBadge>
      <View style={s.tileBody}>
        <View style={s.topLine}>
          <Text style={s.name} numberOfLines={2}>{p.name}</Text>
          {p.pinned ? <Ionicons name="pin" size={14} color={B.muted} accessibilityLabel="Pinned" /> : null}
          {p.muted ? <Ionicons name="notifications-off-outline" size={14} color={B.muted} accessibilityLabel="Muted" /> : null}
          {p.time ? <Text style={s.time}>{p.time}</Text> : null}
        </View>
        <Text style={[s.preview, p.italic && s.italic]} numberOfLines={2}>{p.preview}</Text>
        {unread > 0 ? (
          <View style={s.pill}>
            <Text style={[s.pillText, p.muted && s.pillTextMuted]}>{unread > 99 ? '99+' : unread}</Text>
          </View>
        ) : null}
      </View>
    </Pressable>
  );
}

/** The drawn loading state: plain shapes, no words (Roman's line only for a coach who sees drafts). */
export function InboxSkeleton({ rows = 5, hero = false }: { rows?: number; hero?: boolean }): React.ReactElement {
  return (
    <View testID="inbox-loading" accessibilityLabel="Loading" accessible>
      {hero ? <View style={s.ghostHero} /> : null}
      {Array.from({ length: rows }, (_, i) => (
        <View key={i} style={s.ghostTile} />
      ))}
    </View>
  );
}

/** Shared page styles for the two inbox screens (each screen keeps its own search field: memberContentAccess EXEMPT rows). */
export const inboxB = StyleSheet.create({
  page: { backgroundColor: B.page },
  filters: { flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 36 }, // 44 pt targets (hitSlop) around 36 pt pills, as on Clients
  chip: { minHeight: 36, justifyContent: 'center', paddingHorizontal: 14, borderRadius: radius.chip, borderWidth: 1, borderColor: B.onDeepMuted },
  chipOn: { backgroundColor: B.onDeep, borderColor: B.onDeep },
  chipText: { fontFamily: 'Inter_600SemiBold', fontSize: 15, fontWeight: '600', color: B.onDeep },
  chipTextOn: { color: B.deep },
  errorCard: { backgroundColor: B.tile, borderRadius: radius.card, padding: 20, gap: 8 },
  errorTitle: { fontFamily: SERIF, fontSize: 24, lineHeight: 31, color: B.ink },
  errorBody: { fontFamily: 'Inter_400Regular', fontSize: 16, lineHeight: 23, color: B.body },
  retry: { marginTop: 8, minHeight: 48, borderRadius: radius.button, borderWidth: 1.5, borderColor: B.deep, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 18 },
  retryText: { fontFamily: 'Inter_600SemiBold', fontSize: 16, fontWeight: '600', color: B.deep },
  search: { flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 48, backgroundColor: B.chip, borderRadius: radius.input, borderWidth: 1, borderColor: B.line, paddingHorizontal: 14 },
  searchOn: { borderColor: B.deep, borderWidth: 1.5 },
  // LS-952 C2: minWidth 0 lets the field give way to the clear control (a web input keeps its own width otherwise)
  searchInput: { flex: 1, minWidth: 0, minHeight: 44, fontFamily: 'Inter_400Regular', fontSize: 16, color: B.ink, paddingVertical: 10 },
  clear: { minWidth: 44, minHeight: 44, alignItems: 'center', justifyContent: 'center', marginRight: -10 },
  allRead: { backgroundColor: B.tile, borderRadius: radius.card, padding: 20, fontFamily: 'Inter_400Regular', fontSize: 16, lineHeight: 23, color: B.body },
});

const s = StyleSheet.create({
  pressed: { opacity: 0.85 },
  roman: { flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 46, paddingLeft: 8, paddingRight: 12, paddingVertical: 5, borderRadius: radius.card, borderWidth: 1, borderColor: B.line, backgroundColor: B.chip },
  ring: { flexShrink: 0, borderWidth: 2, borderColor: colors.romanAccent, borderRadius: radius.chip, padding: 2 },
  romanText: { flex: 1, fontFamily: 'Inter_600SemiBold', fontSize: 16, lineHeight: 22, fontWeight: '600', color: B.deep },
  tile: { flexDirection: 'row', alignItems: 'center', gap: 14, backgroundColor: B.tile, borderRadius: radius.card, paddingVertical: 16, paddingHorizontal: 14, marginBottom: 10 },
  ghostTile: { height: 72, borderRadius: radius.card, backgroundColor: B.ghost, marginBottom: 10 },
  ghostHero: { height: 46, borderRadius: radius.card, backgroundColor: B.ghostHero, marginBottom: 10 },
  mono: { width: 36, height: 36, borderRadius: radius.chip, backgroundColor: B.deep, alignItems: 'center', justifyContent: 'center' },
  monoText: { fontFamily: SERIF, fontSize: 16, lineHeight: 20, color: B.onDeep },
  tileBody: { flex: 1, gap: 4 },
  topLine: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  name: { flexShrink: 1, fontFamily: 'Inter_600SemiBold', fontSize: 17, lineHeight: 22, fontWeight: '600', color: B.ink },
  time: { marginLeft: 'auto', flexShrink: 0, fontFamily: 'Inter_400Regular', fontSize: 14, lineHeight: 19, color: B.muted },
  preview: { fontFamily: 'Inter_400Regular', fontSize: 16, lineHeight: 22, color: B.body },
  italic: { fontStyle: 'italic' },
  pill: { alignSelf: 'flex-start', marginTop: 4, minWidth: 32, borderRadius: radius.chip, backgroundColor: B.chip, paddingHorizontal: 12, paddingVertical: 4, alignItems: 'center' },
  pillText: { fontFamily: 'Inter_600SemiBold', fontSize: 14, lineHeight: 19, fontWeight: '600', color: B.deep },
  pillTextMuted: { color: B.muted },
});
