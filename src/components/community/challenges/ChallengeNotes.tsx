/**
 * CHALLENGE-PAGE-M: the notes under a challenge, as the picked board draws them (page 4): a tile, the name, the coach's
 * mark, the day, and the words, like a message of a space (SpaceChatRow). The page's own top is the head of this list, so
 * all of it scrolls as one. Report and Block stand behind each note's three dots and behind a press and hold; a note the
 * coach removed keeps its place with its one line.
 */
import React from 'react';
import { ActivityIndicator, FlatList, RefreshControl, StyleSheet, Text, View } from 'react-native';
import MonogramBadge from '../coach/MonogramBadge';
import type { CommunityChallengeComment } from '../../../api/communityChallengesApi';
import type { CurrentUser } from '../../../hooks/useCurrentUser';
import { forestPop as fp, radius } from '../../../theme/tokens';
import { dateText } from '../../../utils/date';
import { removedRowLine } from '../removed/removedRowLine';
import VoiceRemovedPlaceholder from '../removed/VoiceRemovedPlaceholder';
import { SafetyHold, useSafetyHolds } from '../SafetyHold';
import SafetyMenu from '../SafetyMenu';
import { spaceTime, tileFor } from '../space-chat/SpaceChatRow';
import { OutlineButton } from './ChallengeBoard';

/** Today the time, in the last six days the weekday, before that the date. */
function dayWords(iso: string, now: number): string {
  const [at, today] = [new Date(iso), new Date(now)];
  if (at.toDateString() === today.toDateString()) return spaceTime(iso);
  const days = (today.setHours(0, 0, 0, 0) - at.getTime()) / 86_400_000;
  return days < 6 ? at.toLocaleDateString('en-US', { weekday: 'short' }) : dateText(at, 'short');
}

/** Who wrote a note, as this person may read it. */
export interface NoteAuthor { name: string; coach: boolean }

export default function ChallengeNotes({ head, notes, author, viewer, state, onEnd, onRetry, onFirst, refreshing, onRefresh }: {
  head: React.ReactElement;
  notes: CommunityChallengeComment[];
  author: (id: string) => NoteAuthor;
  viewer: CurrentUser | null | undefined;
  /** 'closed': the space is closed to this person, so no note is drawn. 'more': an older page is on its way. */
  state: 'closed' | 'failed' | 'empty' | 'more' | 'ready';
  onEnd: () => void;
  onRetry: () => void;
  /** To the note box, from "nothing yet". */
  onFirst: () => void;
  refreshing: boolean;
  onRefresh: () => Promise<unknown>;
}): React.ReactElement {
  const holds = useSafetyHolds(); // REPORT-ANY-M: a hold on another person's note opens its ••• menu
  const now = Date.now();
  const foot = state === 'failed' ? (
    <View style={s.foot} testID="community-challenge-comments-load-error">
      <Text style={s.quiet}>Encouragement notes did not load.</Text>
      <OutlineButton label="Try again" onPress={onRetry} testID="community-challenge-comments-retry" />
    </View>
  ) : state === 'empty' ? (
    <View style={s.foot} testID="community-challenge-comments-empty">
      <Text style={s.quiet}>No encouragement notes yet. Be the first to leave one.</Text>
      <OutlineButton label="Leave the first note" onPress={onFirst} testID="community-challenge-comments-empty-action" />
    </View>
  ) : state === 'more' ? (
    <View style={s.foot} testID="community-challenge-comments-load-more">
      <ActivityIndicator color={fp.forest} accessibilityRole="progressbar" accessibilityLabel="Loading more notes" />
    </View>
  ) : null;

  const renderNote = ({ item }: { item: CommunityChallengeComment }) => {
    const mine = item.author_user_id === viewer?.id;
    // REMOVED-BY-M3: a note a coach removed reads as one quiet line, with no words and no menu.
    const removed = removedRowLine(item, 'comment', viewer?.id);
    const { name, coach } = author(item.author_user_id);
    const tile = coach ? { bg: fp.deep, fg: fp.gold, edge: undefined } : tileFor(item.author_user_id);
    const testID = `community-challenge-comment-${item.id}`;
    return (
      <View role="listitem" style={s.note} testID={testID}>
        <MonogramBadge personId={coach || mine ? item.author_user_id : undefined} avatarUrl={item.avatar_url} name={name} tile={s.tile}>
          <View style={[s.tile, { backgroundColor: tile.bg }, tile.edge ? { borderWidth: 1, borderColor: tile.edge } : null]}
            accessibilityElementsHidden importantForAccessibility="no-hide-descendants" testID={`${testID}-tile`}>
            <Text style={[coach ? s.coachLetter : s.letter, { color: tile.fg }]} maxFontSizeMultiplier={1.3}>{name.trim().charAt(0).toUpperCase()}</Text>
          </View>
        </MonogramBadge>
        <SafetyHold hold={mine || removed ? undefined : holds.hold(item.id)} style={s.said}>
          <View style={s.who}>
            <Text style={s.name}>{name}</Text>
            {coach ? <Text style={s.mark}>Coach</Text> : null}
            <Text style={s.day}>{dayWords(item.created_at, now)}</Text>
          </View>
          {removed ? <VoiceRemovedPlaceholder line={removed} testID={`${testID}-removed`} /> : <Text style={s.words}>{item.body}</Text>}
        </SafetyHold>
        {/* One report entry for each note (C-314-1): the SafetyMenu, with the reason list and the 24-hour review copy. */}
        {mine || removed ? null : (
          <View style={s.more}>
            <SafetyMenu ref={holds.menu(item.id)} targetType="comment" targetId={item.id} authorUserId={item.author_user_id} authorName={name}
              viewerUserId={viewer?.id} viewerCoachId={viewer?.coach_id} testID={`${testID}-safety`} />
          </View>
        )}
      </View>
    );
  };

  return (
    <FlatList
      data={state === 'closed' ? [] : notes}
      accessibilityRole="list"
      accessibilityLabel={notes.length ? `Encouragement notes, ${notes.length} ${notes.length === 1 ? 'item' : 'items'}` : 'Encouragement notes, empty'}
      accessibilityLiveRegion="polite"
      renderItem={renderNote}
      ListHeaderComponent={head}
      ListFooterComponent={foot}
      keyExtractor={(item) => item.id}
      contentContainerStyle={s.page}
      refreshControl={<RefreshControl refreshing={refreshing} tintColor={fp.forest} colors={[fp.forest]} onRefresh={onRefresh} />}
      onEndReached={onEnd}
      onEndReachedThreshold={0.4}
      testID="community-challenge-comments"
    />
  );
}

const s = StyleSheet.create({
  page: { paddingTop: 16, paddingBottom: 24 },
  foot: { paddingHorizontal: 20, paddingTop: 4, alignItems: 'flex-start' },
  quiet: { fontFamily: 'Inter_400Regular', fontSize: 15, lineHeight: 22, color: fp.n700 },
  note: { flexDirection: 'row', alignItems: 'flex-start', paddingLeft: 20, paddingRight: 16, paddingTop: 12, paddingBottom: 4, columnGap: 12 },
  // As a message of a space has them (SpaceChatRow): a tile of 40, the name, the mark, the time.
  tile: { width: 40, height: 40, borderRadius: 12, alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
  letter: { fontFamily: 'Inter_600SemiBold', fontSize: 15, lineHeight: 20 },
  coachLetter: { fontFamily: 'CormorantGaramond_600SemiBold', fontSize: 20, lineHeight: 26 },
  said: { flex: 1, minWidth: 0 },
  // The three dots stand on the line of the name, so the words have the whole width, as drawn.
  more: { position: 'absolute', top: 0, right: 4 },
  who: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', columnGap: 8, paddingRight: 32 },
  name: { flexShrink: 1, fontFamily: 'Inter_600SemiBold', fontSize: 15, lineHeight: 20, color: fp.ink },
  mark: { fontFamily: 'Inter_600SemiBold', fontSize: 11, lineHeight: 13, letterSpacing: 0.22, color: fp.gold, backgroundColor: fp.deep, borderRadius: radius.chip, paddingHorizontal: 8, paddingVertical: 3, overflow: 'hidden' },
  day: { fontFamily: 'Inter_400Regular', fontSize: 13, lineHeight: 18, color: fp.n700 },
  words: { fontFamily: 'Inter_400Regular', fontSize: 15, lineHeight: 22, color: fp.ink, marginTop: 2 },
});
