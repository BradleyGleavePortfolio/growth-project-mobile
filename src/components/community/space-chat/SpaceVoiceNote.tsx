/**
 * SC-M2 (FX-871 PR 2, agent 170): a voice note in the space stream, drawn as mockup VOICE-B 05b draws it, on m#848's
 * player (FX-848 owns the player; this file only feeds it). Someone else's note shows a leaf "New" pill until the viewer
 * has played it to the end, then "✓ Played"; playing to the end tells the server (POST community/voice-notes/:id/heard)
 * and keeps the answer in the note's query so the row does not flip back. The viewer's own notes carry neither. A note
 * still in the phone's outbox plays from the file on the phone (`localUri`) and shows its send state in the card as
 * m#848 draws it: a sending circle; offline, the circle and a struck-through wifi mark, spoken "Waiting to send" (owner
 * 10-20 12:25: a mark beside the note, never a sentence; FR-871R5); Not sent, the red line with Try again and Delete.
 * Until it has sent, its disc is greyed and does not play (FR-871R5, m#879 Opus B3). On the coach's deep card every
 * mark is on-deep and the red line sits on a light strip (FR-871R5, m#879 Sol B2). A play that fails (the signed URL
 * ran out) asks the server for a fresh one; a lookup that fails has Try again (FR-871, m#879 Sol B3).
 * DM-PARITY-KIT-PROPS-M (owner 203-D67): a 1:1 chat gives its own `source` (the note's lookup and its heard call); a
 * space gives none and keeps communityVoiceApi.getOne and spaceChatApi.markHeard.
 */
import React, { useMemo, useRef } from 'react';
import { ActivityIndicator, Alert, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import type { SafetyHoldBinding } from '../SafetyHold';
import VoiceNotePlayer from '../VoiceNotePlayer';
import { resolveVoicePlayback, type VoicePlaybackPort } from '../voicePlaybackPort';
import { communityVoiceApi, type VoiceNoteView } from '../../../api/communityVoiceApi';
import { colors, forestPop as fp, radius, semantic, spacing } from '../../../theme/tokens';
import { spaceChatApi, type SpaceMessage } from './spaceChatApi';

const SMALL_GREY = colors.graphite;

export const spaceVoiceKey = (voiceNoteId: string) => ['community', 'space-chat-voice', voiceNoteId] as const;
/** LS-943 B1: the server will not give this viewer the note: 403, or 404 (a note out of sight is a 404; spaceChatApi isNoAccess). */
const refusedBy = (err: unknown): boolean => [403, 404].includes((err as { status?: number } | null)?.status ?? 0);

/** The resolved player, with one extra step when a clip plays to the end. */
export function withHeard(base: VoicePlaybackPort, onHeard: () => void): VoicePlaybackPort {
  return {
    isAvailable: base.isAvailable,
    load: (url, events) => base.load(url, { ...events, onEnd: () => { events.onEnd?.(); onHeard(); } }),
  };
}

export interface SpaceVoiceNoteProps {
  voice: NonNullable<SpaceMessage['voice_note']>;
  coach: boolean;
  /** The viewer's own note: no New / Played mark, nothing sent to the heard route. */
  mine: boolean;
  offline: boolean;
  /** A note still on the phone (outbox): play the file there, no server lookups. */
  localUri?: string | null;
  /** An outbox note's state ('waiting' only while offline: online it is next in the queue, drawn as sending). */
  send?: 'sending' | 'waiting' | 'failed';
  /** LS-938R2 B5: how much of a sending note is up (0..1), drawn as a bar under the player. */
  progress?: number;
  onRetry?: () => void;
  onDiscard?: () => void;
  /** CHAT-LOOK-M (B1, round 1): the row's press and hold, on the player's own buttons too; a tap keeps its job. */
  hold?: SafetyHoldBinding;
  /** Tests inject a port; defaults to the resolved adapter. */
  playback?: VoicePlaybackPort;
  /** DM-PARITY-KIT-PROPS-M: where the note is read and marked heard (a space's: the community voice routes). */
  source?: { load(id: string): Promise<VoiceNoteView>; markHeard(id: string): Promise<string> };
}

export default function SpaceVoiceNote(p: SpaceVoiceNoteProps): React.ReactElement {
  const { voice, coach, mine, offline, localUri, playback, send, progress } = p;
  const qc = useQueryClient();
  const sourceRef = useRef(p.source);
  sourceRef.current = p.source;
  const note = useQuery({
    queryKey: spaceVoiceKey(voice.id),
    queryFn: () => (sourceRef.current ? sourceRef.current.load(voice.id) : communityVoiceApi.getOne(voice.id)),
    staleTime: 5 * 60_000,
    enabled: !localUri,
  });
  // LS-943 B1: once the lookup is refused, the copy kept from an earlier answer is not played or marked (its url goes,
  // so the player lets the clip go); an offline or passing error keeps it, with Try again.
  const data = !localUri && note.isError && refusedBy(note.error) ? undefined : note.data;
  const heard = !mine && !localUri && !!data?.heard_at;
  const sentRef = useRef(false);
  const wantHeard = !mine && !localUri && !heard;
  const wantRef = useRef(wantHeard);
  wantRef.current = wantHeard;
  const port = useMemo(() => withHeard(playback ?? resolveVoicePlayback(), () => {
    if (!wantRef.current || sentRef.current) return;
    sentRef.current = true;
    (sourceRef.current ? sourceRef.current.markHeard(voice.id) : spaceChatApi.markHeard(voice.id)).then(
      (at) => qc.setQueryData<VoiceNoteView>(spaceVoiceKey(voice.id), (old) => (old ? { ...old, heard_at: at } : old)),
      () => { sentRef.current = false; },
    );
  }), [playback, qc, voice.id]);

  const ink = coach ? fp.onDeep : SMALL_GREY;
  const status = send === 'waiting' || send === 'sending' ? (
    <View style={s.played} accessible accessibilityLabel={send === 'waiting' ? 'Waiting to send' : 'Sending…'} testID={`space-chat-voice-${send}-${voice.id}`}>
      <ActivityIndicator size="small" color={ink} testID={`space-chat-voice-circle-${voice.id}`} />
      {send === 'waiting' ? (
        <View style={s.wifiOff} testID={`space-chat-voice-wifi-off-${voice.id}`}>
          <Ionicons name="wifi-outline" size={18} color={ink} />
          <View style={[s.strike, { backgroundColor: ink }]} />
        </View>
      ) : null}
    </View>
  ) : null;
  const trailing = send ? status : mine || localUri || !data ? null : heard ? (
    <View style={s.played} testID={`space-chat-voice-played-${voice.id}`}>
      <Ionicons name="checkmark" size={14} color={coach ? fp.onDeep : SMALL_GREY} />
      <Text style={[s.playedText, coach ? s.onDeep : null]}>Played</Text>
    </View>
  ) : (
    <View style={[s.newPill, coach ? s.newCoach : null]} testID={`space-chat-voice-new-${voice.id}`}>
      <Text style={s.newText}>New</Text>
    </View>
  );

  // LO-943 N1: the bar and its spoken value share one clamped figure.
  const pct = Math.round(Math.min(1, Math.max(0, progress ?? 0)) * 100);
  const confirmDiscard = () => Alert.alert('Delete this voice note?', undefined, [
    { text: 'Cancel', style: 'cancel' },
    { text: 'Delete', style: 'destructive', onPress: p.onDiscard },
  ]);
  const footer = send === 'failed' ? (
    <View style={s.failed} testID={`space-chat-voice-failed-${voice.id}`}>
      <View style={[s.failedLine, coach ? s.failedStrip : null]} accessibilityRole="alert">
        <Ionicons name="alert-circle-outline" size={16} color={fp.error} />
        <Text style={s.failedText}>That didn’t send. Your recording is safe — try sending again.</Text>
      </View>
      <View style={s.actions}>
        <TouchableOpacity onPress={p.onRetry} accessibilityRole="button" accessibilityLabel="Try sending the voice note again" style={s.retry} testID={`space-chat-retry-${voice.id}`}>
          <Ionicons name="refresh" size={18} color={fp.onDeep} />
          <Text style={[s.actionText, { color: fp.onDeep }]}>Try again</Text>
        </TouchableOpacity>
        <TouchableOpacity onPress={confirmDiscard} accessibilityRole="button" accessibilityLabel="Delete" style={s.del} testID={`space-chat-discard-${voice.id}`}>
          <Text style={[s.actionText, { color: coach ? fp.onDeep : fp.n700 }]}>Delete</Text>
        </TouchableOpacity>
      </View>
    </View>
  ) : send === 'sending' && progress !== undefined ? (
    <View style={[s.track, coach ? s.trackCoach : null]} accessibilityRole="progressbar"
      accessibilityValue={{ min: 0, max: 100, now: pct }} testID={`space-chat-voice-progress-${voice.id}`}>
      <View style={[s.fill, coach ? s.fillCoach : null, { width: `${pct}%` }]} />
    </View>
  ) : !localUri && note.isError && !note.isFetching ? (
    <TouchableOpacity {...p.hold} onPress={() => { void note.refetch(); }} accessibilityRole="button" accessibilityLabel="Try again" style={s.del} testID={`space-chat-voice-retry-${voice.id}`}>
      <Text style={[s.actionText, { color: coach ? fp.onDeep : fp.n700 }]}>Try again</Text>
    </TouchableOpacity>
  ) : undefined;

  return (
    <VoiceNotePlayer
      url={localUri ?? data?.url ?? null}
      durationMs={voice.duration_ms}
      peaks={voice.waveform_peaks ?? undefined}
      tone={coach ? 'coach' : 'light'}
      offline={send === 'waiting' || send === 'sending' || (!localUri && offline)}
      playback={port}
      onPlaybackError={localUri ? undefined : () => { void note.refetch(); }}
      trailing={trailing}
      footer={footer}
      hold={p.hold}
      testID={`space-chat-voice-${voice.id}`}
    />
  );
}

const s = StyleSheet.create({
  // GOAL .bst: 500 13 pt, 4 pt gap. .bnew: 4 x 9 padding inside a 1 pt moss edge (none on the coach card), 600 12 pt.
  played: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  playedText: { fontFamily: 'Inter_500Medium', fontWeight: '500', fontSize: 13, lineHeight: 16, color: SMALL_GREY },
  onDeep: { color: fp.onDeep },
  newPill: { backgroundColor: fp.leaf, borderWidth: 1, borderColor: fp.moss, borderRadius: 999, paddingHorizontal: 8, paddingVertical: 2 },
  newCoach: { borderWidth: 0, paddingHorizontal: 9, paddingVertical: 3 },
  newText: { fontFamily: 'Inter_600SemiBold', fontWeight: '600', fontSize: 12, lineHeight: 14, letterSpacing: 0, color: fp.ink },
  // GOAL .bstat / .bact (m#848's failed card): red 13 / 1.4 line, then Try again (forest) and Delete.
  failed: { gap: 6, marginTop: 8 },
  failedLine: { flexDirection: 'row', gap: 6, alignItems: 'flex-start' },
  failedStrip: { backgroundColor: semantic.danger.bg, borderRadius: radius.input, padding: spacing.sm },
  wifiOff: { width: 20, height: 20, alignItems: 'center', justifyContent: 'center' },
  strike: { position: 'absolute', width: 22, height: 2, borderRadius: 1, transform: [{ rotate: '-45deg' }] },
  failedText: { flex: 1, fontFamily: 'Inter_400Regular', fontSize: 13, lineHeight: 18, color: fp.error },
  actions: { flexDirection: 'row', alignItems: 'center', gap: 8, flexWrap: 'wrap' },
  retry: { minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: spacing.sm, paddingHorizontal: spacing.lg, borderRadius: radius.button, backgroundColor: fp.forest },
  del: { minHeight: 44, minWidth: 44, paddingHorizontal: spacing.sm, alignItems: 'center', justifyContent: 'center' },
  // LS-938R2 B5: the upload bar (bars or lines only), forest on leaf; on the coach's deep card, light on moss.
  track: { height: 4, borderRadius: 2, marginTop: 8, backgroundColor: fp.leaf, overflow: 'hidden' },
  trackCoach: { backgroundColor: fp.moss },
  fill: { height: 4, borderRadius: 2, backgroundColor: fp.forest },
  fillCoach: { backgroundColor: fp.onDeep },
  actionText: { fontFamily: 'Inter_600SemiBold', fontWeight: '600', fontSize: 15, lineHeight: 20 },
});
