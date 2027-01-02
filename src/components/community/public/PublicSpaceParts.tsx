/**
 * PUBLIC-SPACE-JOIN-M: the parts of a public space's preview, Style 1 "Channel" (owner #203-E139; GOAL frames
 * PUBLIC-PREVIEW S1_F01 to S1_F12 at tgp-agent-context bbaa10ac). Forest Pop on the surface page: the deep space header,
 * the cream coach card (schemeCard), the coach's posts with reactions as counts, the pinned Join bar. Nothing here
 * takes a member: the preview's data has no member field (publicSpacesApi drops any).
 */
import React, { useContext, useEffect, useState } from 'react';
import { Image, Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { NavigationContext } from '@react-navigation/native';
import { useStatusBarBandWhile } from '../../StatusBarBand';
import { colors, forestPop, schemeCard } from '../../../theme/tokens';
import type { PublicSpacePost, PublicSpacePreview } from '../../../api/publicSpacesApi';

const SERIF = 'CormorantGaramond_500Medium';
const REGULAR = 'Inter_400Regular';
const MEDIUM = 'Inter_500Medium';
const SEMIBOLD = 'Inter_600SemiBold';

/** "1 member", "9 members". */
export const membersLine = (n: number): string => `${n} ${n === 1 ? 'member' : 'members'}`;

/** The space header (S1_F01): Close, the globe and the name, the member count. Loading and the error pages: Close only. */
export function PublicSpaceHeader({ space, onClose }: { space?: PublicSpacePreview['space']; onClose: () => void }): React.ReactElement {
  const insets = useSafeAreaInsets();
  useDeepBandWhileFocused();
  return (
    <View style={[styles.header, { paddingTop: insets.top + 8 }]}>
      <Pressable onPress={onClose} accessibilityRole="button" accessibilityLabel="Close" hitSlop={4} style={styles.close} testID="public-space-close">
        <Ionicons name="close" size={26} color={forestPop.onDeep} />
      </Pressable>
      {space ? (
        <View style={styles.headerText} accessible accessibilityRole="header">
          <View style={styles.titleRow}>
            <Ionicons name="globe-outline" size={20} color={forestPop.leaf} />
            <Text style={styles.title} numberOfLines={1}>{space.name}</Text>
          </View>
          <Text style={styles.count}>{membersLine(space.member_count)}</Text>
        </View>
      ) : null}
    </View>
  );
}

function CoachMark({ coach, size }: { coach: PublicSpacePreview['coach']; size: number }): React.ReactElement {
  const photo = coach.photo_url && /^https:\/\//.test(coach.photo_url) ? coach.photo_url : null;
  const box = { width: size, height: size, borderRadius: 12 };
  if (photo) return <Image source={{ uri: photo }} style={box} accessibilityIgnoresInvertColors />;
  return (
    <View style={[styles.mark, box]}>
      <Text style={[styles.markLetter, { fontSize: size * 0.5 }]}>{coach.initial}</Text>
    </View>
  );
}

/** The coach card: his photo or initial, name, role line and business, the space's description (read as one). */
export function PublicSpaceCoachCard({ data }: { data: PublicSpacePreview }): React.ReactElement {
  const { coach, space } = data;
  const role = [coach.role_line, coach.business_name].filter((part): part is string => !!part).join(' · ');
  return (
    <View style={[styles.card, schemeCard]} accessible testID="public-space-coach">
      <View style={styles.coachRow}>
        <CoachMark coach={coach} size={52} />
        <View style={styles.coachText}>
          <Text style={styles.coachName}>{coach.first_name}</Text>
          {role ? <Text style={styles.coachRole}>{role}</Text> : null}
        </View>
      </View>
      {space.description ? <Text style={styles.description}>{space.description}</Text> : null}
    </View>
  );
}

function postTime(iso: string): string {
  const at = new Date(iso);
  if (Number.isNaN(at.getTime())) return '';
  const now = new Date();
  return at.toDateString() === now.toDateString()
    ? at.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })
    : at.toLocaleDateString([], { month: 'short', day: 'numeric' });
}

/** One coach post: reactions as counts only, never who; replies counted and locked until Join. */
export function PublicSpacePostRow({ post, coach, locked }: { post: PublicSpacePost; coach: PublicSpacePreview['coach']; locked: boolean }): React.ReactElement {
  const reactions = Object.entries(post.reactions).filter(([, n]) => n > 0);
  return (
    <View style={styles.post}>
      <CoachMark coach={coach} size={40} />
      <View style={styles.postBody}>
        <View style={styles.postMeta}>
          <Text style={styles.postName}>{coach.first_name}</Text>
          <View style={styles.coachTag}><Text style={styles.coachTagText}>Coach</Text></View>
          <Text style={styles.postTime}>{post.pinned ? 'Pinned' : postTime(post.created_at)}</Text>
        </View>
        {post.title ? <Text style={styles.postTitle}>{post.title}</Text> : null}
        <Text style={styles.postText}>{post.text}</Text>
        {reactions.length > 0 ? (
          <View style={styles.reactions}>
            {reactions.map(([kind, n]) => (
              <View key={kind} style={styles.reaction}><Text style={styles.reactionText}>{`${kind} ${n}`}</Text></View>
            ))}
          </View>
        ) : null}
        {locked && post.reply_count > 0 ? (
          <View style={styles.lockRow}>
            <Ionicons name="lock-closed-outline" size={15} color={forestPop.n700} />
            <Text style={styles.lockText}>{`${post.reply_count} replies. Join to read them.`}</Text>
          </View>
        ) : null}
      </View>
    </View>
  );
}

/** A cream panel with an icon, a serif title and a line (F10, F11) or a line alone (F02, F08). */
export function PublicSpaceNote({ icon, title, body, children, testID }: {
  icon: React.ComponentProps<typeof Ionicons>['name'];
  title?: string;
  body: string;
  children?: React.ReactNode;
  testID?: string;
}): React.ReactElement {
  return (
    <View style={[styles.card, schemeCard, styles.note]} testID={testID}>
      <Ionicons name={icon} size={22} color={forestPop.forest} />
      {title ? <Text style={styles.noteTitle} accessibilityRole="header">{title}</Text> : null}
      <Text style={title ? styles.noteBody : styles.noteLine}>{body}</Text>
      {children}
    </View>
  );
}

/** F09: main's still shapes, no shimmer. */
export function PublicSpaceLoading(): React.ReactElement {
  return (
    <View style={styles.loading} testID="public-space-loading">
      {[0, 1, 2].map((n) => (
        <View key={n} style={styles.skeletonCard}>
          <View style={styles.skeletonMark} />
          <View style={styles.skeletonLines}>
            <View style={[styles.skeletonLine, { width: '90%' }]} />
            <View style={[styles.skeletonLine, { width: '100%' }]} />
            <View style={[styles.skeletonLine, { width: '70%' }]} />
          </View>
        </View>
      ))}
    </View>
  );
}

/** S1_F01: the deep header runs to the top edge; the band is the deep colour while this page (or p4 over it) has the focus. */
export function useDeepBandWhileFocused(): void {
  const navigation = useContext(NavigationContext);
  const [focused, setFocused] = useState(() => navigation?.isFocused?.() ?? true);
  useEffect(() => {
    if (typeof navigation?.addListener !== 'function') return undefined;
    const offFocus = navigation.addListener('focus', () => setFocused(true));
    const offBlur = navigation.addListener('blur', () => setFocused(false));
    return () => { offFocus(); offBlur(); };
  }, [navigation]);
  useStatusBarBandWhile(forestPop.deep, focused);
}

/** The pinned bar: one forest button, its line under it; or, joined, the box that opens the space (p5). */
export function PublicSpaceBar({ label, onPress, busy, note, error, testID }: {
  label: string;
  onPress: () => void;
  busy?: boolean;
  note?: string;
  error?: string;
  testID: string;
}): React.ReactElement {
  const insets = useSafeAreaInsets();
  return (
    <View style={[styles.bar, { paddingBottom: Math.max(insets.bottom, 12) + 10 }]}>
      {error ? (
        <View style={styles.errorRow} accessibilityRole="alert">
          <Ionicons name="alert-circle-outline" size={17} color={colors.error} />
          <Text style={styles.errorText}>{error}</Text>
        </View>
      ) : null}
      <Pressable
        onPress={onPress}
        disabled={busy}
        accessibilityRole="button"
        accessibilityState={{ disabled: !!busy, busy: !!busy }}
        style={({ pressed }) => [styles.button, (pressed || busy) && styles.pressed]}
        testID={testID}
      >
        {error ? <Ionicons name="refresh" size={18} color={forestPop.onDeep} /> : null}
        <Text style={styles.buttonText}>{label}</Text>
      </Pressable>
      {note ? <Text style={styles.barNote}>{note}</Text> : null}
    </View>
  );
}

/** p5 (S2_p5_joined): the Join bar becomes the space's message box; it opens the space. */
export function PublicSpaceBox({ onPress }: { onPress: () => void }): React.ReactElement {
  const insets = useSafeAreaInsets();
  return (
    <View style={[styles.bar, styles.boxBar, { paddingBottom: Math.max(insets.bottom, 12) }]}>
      <Pressable onPress={onPress} accessibilityRole="button" style={styles.box} testID="public-space-box">
        <Text style={styles.boxText}>Type a message...</Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  header: { backgroundColor: forestPop.deep, flexDirection: 'row', alignItems: 'center', paddingHorizontal: 8, paddingBottom: 12, minHeight: 64 },
  close: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  headerText: { flex: 1, marginLeft: 4 },
  titleRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  title: { flexShrink: 1, color: forestPop.onDeep, fontFamily: SEMIBOLD, fontSize: 20 },
  count: { color: forestPop.onDeepMuted, fontFamily: REGULAR, fontSize: 14, marginTop: 2 },
  card: { borderRadius: 16, borderWidth: 1, borderColor: colors.stone, padding: 16 },
  coachRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  coachText: { flex: 1 },
  coachName: { color: colors.ink, fontFamily: SEMIBOLD, fontSize: 17 },
  coachRole: { color: forestPop.n700, fontFamily: REGULAR, fontSize: 14, marginTop: 2 },
  description: { color: colors.ink, fontFamily: REGULAR, fontSize: 16, lineHeight: 23, marginTop: 12 },
  mark: { backgroundColor: forestPop.forest, alignItems: 'center', justifyContent: 'center' },
  markLetter: { color: forestPop.gold, fontFamily: SERIF },
  post: { flexDirection: 'row', gap: 12, paddingVertical: 12 },
  postBody: { flex: 1 },
  postMeta: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 8 },
  postName: { color: colors.ink, fontFamily: SEMIBOLD, fontSize: 16 },
  coachTag: { backgroundColor: forestPop.deep, borderRadius: 12, paddingHorizontal: 8, paddingVertical: 2 },
  coachTagText: { color: forestPop.gold, fontFamily: MEDIUM, fontSize: 12 },
  postTime: { color: forestPop.n700, fontFamily: REGULAR, fontSize: 13 },
  postTitle: { color: colors.ink, fontFamily: SEMIBOLD, fontSize: 16, marginTop: 4 },
  postText: { color: colors.ink, fontFamily: REGULAR, fontSize: 16, lineHeight: 23, marginTop: 2 },
  reactions: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 10 },
  reaction: { borderWidth: 1, borderColor: colors.stone, borderRadius: 12, paddingHorizontal: 12, minHeight: 32, justifyContent: 'center' },
  reactionText: { color: colors.ink, fontFamily: MEDIUM, fontSize: 14 },
  lockRow: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 10 },
  lockText: { flexShrink: 1, color: forestPop.n700, fontFamily: REGULAR, fontSize: 14 },
  note: { gap: 8 },
  noteTitle: { color: colors.ink, fontFamily: SERIF, fontSize: 24 },
  noteBody: { color: colors.ink, fontFamily: REGULAR, fontSize: 15, lineHeight: 21 },
  noteLine: { color: colors.ink, fontFamily: REGULAR, fontSize: 15, lineHeight: 21 },
  loading: { padding: 16, gap: 12 },
  skeletonCard: { flexDirection: 'row', gap: 12, borderWidth: 1, borderColor: colors.stone, borderRadius: 16, padding: 16, backgroundColor: forestPop.surface },
  skeletonMark: { width: 32, height: 32, borderRadius: 8, backgroundColor: colors.cream },
  skeletonLines: { flex: 1, gap: 10, paddingTop: 4 },
  skeletonLine: { height: 10, borderRadius: 5, backgroundColor: colors.cream },
  bar: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.stone, backgroundColor: forestPop.surface, paddingHorizontal: 20, paddingTop: 11, gap: 8 },
  errorRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 6 },
  errorText: { flex: 1, color: colors.ink, fontFamily: REGULAR, fontSize: 14, lineHeight: 20 },
  button: { minHeight: 52, borderRadius: 12, backgroundColor: forestPop.forest, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, paddingHorizontal: 16 },
  pressed: { opacity: 0.85 },
  buttonText: { color: forestPop.onDeep, fontFamily: SEMIBOLD, fontSize: 17 },
  barNote: { color: forestPop.n700, fontFamily: REGULAR, fontSize: 13, textAlign: 'center' },
  boxBar: { flexDirection: 'row' },
  box: { flex: 1, minHeight: 44, borderRadius: 22, borderWidth: 1, borderColor: colors.stone, paddingHorizontal: 16, justifyContent: 'center', backgroundColor: forestPop.surface },
  boxText: { color: forestPop.n700, fontFamily: REGULAR, fontSize: 16 },
});
