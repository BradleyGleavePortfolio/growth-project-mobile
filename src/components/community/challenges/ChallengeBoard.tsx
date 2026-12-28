/**
 * CHALLENGE-PAGE-M: who shares in one challenge, as the picked board draws it (page 4), and the sheet behind the page's i.
 * Whether others see a client is the client's own choice: with sharing off the card says only how many share and has one
 * button. With it on, the own place stands first and the two beside it follow; the rest comes when it is asked for.
 * A row is a name, a place and a number, so a hold on it asks to block that person; there are no words on it to report.
 */
import React, { useState } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { CommunityChallenge, CommunityChallengeLeaderboardRow } from '../../../api/communityChallengesApi';
import { memberName } from '../../../api/memberName';
import type { CurrentUser } from '../../../hooks/useCurrentUser';
import { useReducedMotion } from '../../../hooks/useReducedMotion';
import { colors, forestPop as fp, neutral, radius, withAlpha } from '../../../theme/tokens';
import { firstNameFor, YOUR_COACH } from '../../../utils/userName';
import HapticPressable from '../../HapticPressable';
import SafetyMenu from '../SafetyMenu';
import { useSafetyHolds } from '../SafetyHold';
import { amountWords, goalWords, lastDayWords, Overline, phaseOf, spanWords, TITLE } from './ChallengeParts';

type Place = CommunityChallengeLeaderboardRow;
type Viewer = CurrentUser | null | undefined;

/** The board without the people this person blocked: a place counts only those who are still on it. */
export function withoutBlocked(places: Place[], blocked: ReadonlySet<string>): Place[] {
  const gone = places.filter((p) => blocked.has(p.user_id));
  return places.filter((p) => !blocked.has(p.user_id)).map((p) => ({ ...p, rank: p.rank - gone.filter((g) => g.rank < p.rank).length }));
}

/** The nearest above and the nearest below; at either end the two nearest. */
function besideOwn(places: Place[]): Place[] {
  const at = places.findIndex((p) => p.is_self);
  const from = Math.min(Math.max(at - 1, 0), Math.max(places.length - 3, 0));
  return at < 0 ? [] : places.slice(from, from + 3).filter((p) => !p.is_self);
}

/** The second button of a challenge page: white with a forest edge, so the page keeps one main button. */
export function OutlineButton({ label, onPress, busy = false, testID }: { label: string; onPress: () => void; busy?: boolean; testID?: string }): React.ReactElement {
  return (
    <HapticPressable intent="medium" onPress={onPress} disabled={busy} accessibilityRole="button" accessibilityLabel={label}
      accessibilityState={{ disabled: busy, busy }} style={s.button} testID={testID}>
      <Text style={s.buttonText}>{label}</Text>
    </HapticPressable>
  );
}

interface PlacesProps {
  /** The board as the server sent it so far, the best first, without the people this person blocked. */
  places: Place[];
  /** 'waiting' also while the own place is still looked for; 'failed' keeps what is known. */
  state: 'waiting' | 'failed' | 'ready';
  /** The own number as the card above has it. */
  own: number;
  unit: string | null;
  viewer: Viewer;
  /** The server has more places than were read. */
  more: boolean;
  busy: boolean;
  onMore: () => void;
  onRetry: () => void;
}

export default function ChallengeBoard({ shared, count, coach, onShare, sharing, ...board }: PlacesProps & {
  shared: boolean;
  /** How many share, as the server counts them; an older one does not say. */
  count: number | null | undefined;
  /** The first name of the coach who set it; null when the server does not say. */
  coach: string | null;
  onShare: () => void;
  sharing: boolean;
}): React.ReactElement {
  const others = count ? `${count} of ${coach ?? YOUR_COACH}'s clients ${count === 1 ? 'shares' : 'share'} here. ` : '';
  return (
    <View style={s.card} testID="community-challenge-leaderboard">
      <Overline header>Board</Overline>
      {shared ? <Places {...board} /> : (
        <>
          <Text style={s.off}>Sharing is off</Text>
          <Text style={s.words}>{`${others}Share yours to see where you stand.`}</Text>
          <OutlineButton label="Share my progress" onPress={onShare} busy={sharing} testID="community-challenge-optin" />
        </>
      )}
    </View>
  );
}

function Places({ places, state, own, unit, viewer, more, busy, onMore, onRetry }: PlacesProps): React.ReactElement {
  const holds = useSafetyHolds();
  const [full, setFull] = useState(false);
  const mine = places.find((p) => p.is_self);
  if (state === 'ready' && !places.length) return <Text style={[s.words, s.under]}>No shared progress to show yet.</Text>;
  const others = full ? places.filter((p) => !p.is_self) : besideOwn(places);
  const hidden = places.length - others.length - (mine ? 1 : 0);
  return (
    <View style={s.under}>
      <View accessibilityRole="list" accessibilityLabel={`Leaderboard, ${others.length + 1} ${others.length ? 'rows' : 'row'}`} accessibilityLiveRegion="polite"
        testID="community-challenge-leaderboard-list">
        <Row id={viewer?.id ?? 'me'} rank={mine?.rank} name={mine?.name ? memberName(mine.name) : firstNameFor(viewer) ?? 'You'} amount={amountWords(own, { target_value: null, unit })} own />
        {others.map((p) => {
          const name = memberName(p.name);
          const hold = p.user_id === viewer?.coach_id ? undefined : holds.hold(p.user_id, 'block'); // one's coach cannot be blocked
          return (
            <React.Fragment key={p.user_id}>
              <Row id={p.user_id} rank={p.rank} name={name} amount={amountWords(p.progress_value, { target_value: null, unit })} hold={hold} />
              <SafetyMenu ref={holds.menu(p.user_id)} trigger={false} targetType="post" targetId={p.user_id} authorUserId={p.user_id} authorName={name}
                viewerUserId={viewer?.id} viewerCoachId={viewer?.coach_id} testID={`community-challenge-lb-safety-${p.user_id}`} />
            </React.Fragment>
          );
        })}
      </View>
      {state === 'waiting' ? (
        <View accessible accessibilityRole="progressbar" accessibilityLabel="Loading the leaderboard" accessibilityState={{ busy: true }} testID="community-challenge-lb-loading">
          <View style={s.still} /><View style={[s.still, s.shorter]} />
        </View>
      ) : null}
      {state === 'failed' ? (
        <>
          <Text style={s.words}>The leaderboard did not load just now.</Text>
          <OutlineButton label="Try again" onPress={onRetry} busy={busy} testID="community-challenge-lb-retry" />
        </>
      ) : null}
      {state === 'ready' && (hidden > 0 || more) ? (
        <HapticPressable intent="light" disabled={busy} accessibilityRole="button" accessibilityState={{ disabled: busy, busy }} style={s.link}
          onPress={() => { setFull(true); if (more && !hidden) onMore(); }} testID="community-challenge-leaderboard-load-more">
          <Text style={s.linkText}>{full ? 'Show more' : 'Show the full board'}</Text>
        </HapticPressable>
      ) : null}
    </View>
  );
}

function Row({ id, rank, name, amount, own = false, hold }: {
  id: string; rank?: number; name: string; amount: string; own?: boolean; hold?: ReturnType<ReturnType<typeof useSafetyHolds>['hold']>;
}): React.ReactElement {
  return (
    <Pressable
      {...hold}
      role="listitem"
      accessible
      accessibilityLabel={[rank ? `Rank ${rank}` : null, own ? 'you' : null, name, amount].filter(Boolean).join(', ')}
      accessibilityActions={hold ? [{ name: 'block', label: `Block ${name}` }] : undefined}
      onAccessibilityAction={(e) => { if (e.nativeEvent.actionName === 'block') hold?.onLongPress(); }}
      style={[s.row, own ? s.own : null]}
      testID={`community-challenge-lb-${id}`}
    >
      <Text style={[s.rank, own ? s.strong : null]} testID={own && rank ? 'community-challenge-self-rank' : undefined}>{rank ?? ''}</Text>
      <View style={s.who}>
        <Text style={[s.name, own ? s.strong : null]}>{name}</Text>
        {own && name !== 'You' ? <Text style={s.small}>you</Text> : null}
      </View>
      <Text style={[s.amount, own ? s.strong : null]}>{amount}</Text>
    </Pressable>
  );
}

/** Behind the i: when, how much, who set it, and the way out of the board. */
export function ChallengeDetails({ challenge, coach, onStop, onClose }: {
  challenge: CommunityChallenge; coach: string | null;
  /** Given while the person shares. */
  onStop?: () => void;
  onClose: () => void;
}): React.ReactElement {
  const insets = useSafeAreaInsets();
  const { height } = useWindowDimensions();
  const still = useReducedMotion();
  const now = Date.now();
  const ends = phaseOf(challenge, now) === 'soon' && challenge.ends_at ? `Ends ${lastDayWords(challenge.ends_at)}` : null; // the first day stands on the line before
  const lines = [spanWords(challenge, now), ends, goalWords(challenge), coach ? `Set by ${coach}` : null].filter(Boolean);
  return (
    <Modal transparent visible animationType={still ? 'none' : 'slide'} statusBarTranslucent onRequestClose={onClose}>
      <View style={s.scrim}>
        <Pressable style={StyleSheet.absoluteFill} onPress={onClose} accessible={false} importantForAccessibility="no" testID="community-challenge-details-scrim" />
        <View style={[s.sheet, { maxHeight: height * 0.85, paddingBottom: insets.bottom + 24 }]} accessibilityViewIsModal onAccessibilityEscape={onClose} testID="community-challenge-details-sheet">
          <View style={s.grab} />
          <View style={s.sheetHead}>
            <Text style={s.sheetTitle} accessibilityRole="header">Challenge details</Text>
            <HapticPressable intent="light" onPress={onClose} accessibilityRole="button" accessibilityLabel="Close" style={s.close} testID="community-challenge-details-close">
              <Ionicons name="close" size={22} color={fp.forest} />
            </HapticPressable>
          </View>
          <ScrollView style={s.scroll}>
            {lines.map((line) => <Text key={line} style={s.line}>{line}</Text>)}
            {onStop
              ? <OutlineButton label="Stop sharing" onPress={onStop} testID="community-challenge-optout" />
              : <Text style={[s.words, s.private]}>Your progress stays private unless you share it.</Text>}
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
}

const s = StyleSheet.create({
  card: { marginTop: 16, marginHorizontal: 16, padding: 20, borderRadius: 20, backgroundColor: fp.sage },
  off: { ...TITLE, fontSize: 24, lineHeight: 30 },
  words: { fontFamily: 'Inter_400Regular', fontSize: 15, lineHeight: 22, color: fp.n700, marginTop: 4 },
  under: { marginTop: 8 },
  button: { alignSelf: 'flex-start', minHeight: 48, marginTop: 12, paddingHorizontal: 16, paddingVertical: 10, borderRadius: radius.button, borderWidth: 1, borderColor: fp.forest, backgroundColor: neutral[0], justifyContent: 'center' },
  buttonText: { fontFamily: 'Inter_600SemiBold', fontSize: 15, lineHeight: 20, color: fp.forest, textAlign: 'center' },
  // The rows reach over the card's inner space, so a name still starts where the card's words do.
  row: { minHeight: 48, flexDirection: 'row', alignItems: 'center', columnGap: 12, paddingVertical: 10, paddingHorizontal: 12, marginHorizontal: -12, borderRadius: radius.input },
  own: { backgroundColor: neutral[0] },
  rank: { minWidth: 20, fontFamily: 'Inter_400Regular', fontSize: 15, lineHeight: 22, color: fp.n700, fontVariant: ['tabular-nums'] },
  who: { flex: 1, minWidth: 0, flexDirection: 'row', flexWrap: 'wrap', alignItems: 'baseline', columnGap: 8 },
  name: { flexShrink: 1, fontFamily: 'Inter_400Regular', fontSize: 16, lineHeight: 22, color: fp.ink },
  strong: { fontFamily: 'Inter_600SemiBold', color: fp.ink },
  small: { fontFamily: 'Inter_400Regular', fontSize: 14, lineHeight: 19, color: fp.n700 },
  amount: { maxWidth: '45%', textAlign: 'right', fontFamily: 'Inter_400Regular', fontSize: 15, lineHeight: 22, color: fp.ink, fontVariant: ['tabular-nums'] },
  still: { height: 14, marginTop: 14, borderRadius: radius.control, backgroundColor: fp.sageLine },
  shorter: { width: '70%', marginBottom: 4 },
  link: { minHeight: 44, marginTop: 4, alignSelf: 'flex-start', justifyContent: 'center' },
  linkText: { fontFamily: 'Inter_600SemiBold', fontSize: 15, lineHeight: 20, color: fp.forest },
  scrim: { flex: 1, justifyContent: 'flex-end', backgroundColor: withAlpha(colors.ink, 0.4) },
  sheet: { backgroundColor: neutral[0], borderTopLeftRadius: radius.sheet, borderTopRightRadius: radius.sheet, paddingHorizontal: 20, paddingTop: 8 },
  grab: { width: 36, height: 5, borderRadius: 3, alignSelf: 'center', marginBottom: 10, backgroundColor: fp.sageLine },
  sheetHead: { flexDirection: 'row', alignItems: 'center', columnGap: 12 },
  sheetTitle: { ...TITLE, flex: 1, fontSize: 26, lineHeight: 32 },
  close: { width: 44, height: 44, alignItems: 'flex-end', justifyContent: 'center' },
  scroll: { flexGrow: 0 },
  line: { fontFamily: 'Inter_400Regular', fontSize: 16, lineHeight: 28, color: fp.ink },
  private: { marginTop: 8 },
});
