/**
 * CommunityComposerScreen — compose a Hall/Cohort post (title + body) or a DM.
 * Mode comes from the route param:
 *   - { mode: 'post' }                    → create a post (title 1..200, body 1..20000)
 *   - { mode: 'dm', recipientId }         → open/seed a DM and send the first line
 *
 * Posts use useCreatePost (optimistic insert + rollback); DMs use useSendDm.
 * The shared deep bar, outlined white fields on the page and one forest Post/Send action
 * in a white foot, with the post confirmation right over it (Style C, S2_k07).
 * Counts mirror real DTO limits; factual post confirmation returns within 300ms.
 * Length caps, post/DM mutations and moderation draft preservation are unchanged.
 * COMMUNITY-C-M: a send that fails is told, after Back too, and its words are here again next time (hooks/useUnsentWords).
 */
import React, { useState } from 'react';
import {
  AccessibilityInfo,
  Platform,
  View,
  Text,
  TextInput,
  StyleSheet,
  ScrollView,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { StackActions, useNavigation, useRoute } from '@react-navigation/native';
import { Ionicons } from '@expo/vector-icons';
import HapticPressable from '../../components/HapticPressable';
import { useTheme } from '../../theme/useTheme';
import { colors, forestPop as fp, layout, spacing, radius, typography } from '../../theme/tokens';
import { ThreadHeader } from '../../components/community';
import { CommunityDidNotLoad, CommunityWait } from '../../components/community/CommunityStates';
import { ForestStatusBar } from '../../components/StatusBarBand';
import { useCurrentUser } from '../../hooks/useCurrentUser';
import {
  useCreatePost,
  useSendDm,
  useCommunityMe,
  useDmMessages,
  usePosts,
  useMyCoachName,
} from '../../hooks/useCommunity';
import { describeCommunityFailure } from '../../api/communityErrors';
import { crisisAlert } from '../../lib/crisisDial';
import { useDraftSendKey } from '../../lib/sendOnce';
import { useUnsentWords } from '../../hooks/useUnsentWords';
import { useConversationClosed, useServerAnswered, useClosedBy, ConversationClosedLine } from '../../components/messaging/ConversationClosed';
import type { CommunityNav, CommunityRoute } from './communityNavTypes';
import { useScreenAreaKeyboardOffset } from '../../ui/layout/ScreenArea';
import { KeyboardAvoidingView } from '../../ui/layout/KeyboardAvoidingView';
import { useFieldInView } from '../../ui/layout/keepInView';

const TITLE_MAX = 200; // mirror backend CreatePostDto.title (1..200)
const POST_BODY_MAX = 20000; // mirror backend CreatePostDto.body (1..20000)
const DM_MAX = 4000; // mirror backend SendDmDto.body (1..4000)
const DID_NOT_LOAD = 'Community space did not load. Check your connection, then try again.';

export default function CommunityComposerScreen(): React.ReactElement {
  const keyboardOffset = useScreenAreaKeyboardOffset();
  const fieldInView = useFieldInView(); // an iPhone: the line being typed stays over the foot
  const { semanticColors } = useTheme();
  const navigation = useNavigation<CommunityNav>();
  const route = useRoute<CommunityRoute<'CommunityComposer'>>();
  const params = route.params;
  const mode = params?.mode ?? 'post';
  const recipientId = params && 'recipientId' in params ? params.recipientId : '';
  const client = useCurrentUser();
  const me = useCommunityMe();
  const workspaceId = me.data?.workspace_id ?? '';
  // B-E2E-1: never send to `workspaces//...`. A member with no community space
  // yet sees a pointer to their coach instead of a Post button that fails.
  const hasWorkspace = workspaceId.length > 0;
  const noWorkspace = !me.isLoading && !me.isError && !hasWorkspace;

  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [confirmation, setConfirmation] = useState<string | null>(null);
  const [inUse, setInUse] = useState<'title' | 'body' | null>(null);

  // FX-872: "Send your coach a message" opens this with no recipient; the DM goes to the member's coach.
  const dmTo = mode === 'dm' ? recipientId || client?.coach_id || '' : '';
  const trimmedTitle = title.trim();
  const trimmedBody = body.trim();
  // SEND-ONCE-PHONE (b#1228): the draft's send-once key lives here with the fields (lib/sendOnce.ts): Send / Post
  // again with the same words after a failure that may have reached the server sends the same key.
  const sendKey = useDraftSendKey();
  // A post's words are its title and body together: a change to either is a new draft, a new key.
  const postWords = (t: string, b: string) => JSON.stringify([t, b]);
  const unsent = useUnsentWords({
    userId: client?.id ?? null,
    place: !hasWorkspace ? null : mode === 'post' ? `new-post:${workspaceId}` : dmTo ? `dm:${workspaceId}:${dmTo}` : null,
    words: mode === 'dm' ? trimmedBody : trimmedTitle || trimmedBody ? postWords(trimmedTitle, trimmedBody) : '',
    keyFor: sendKey.keyFor,
    restore: (words, key) => {
      sendKey.hold(words, key);
      const [t, b] = mode === 'dm' || !words ? ['', words] : (JSON.parse(words) as [string, string]);
      setTitle(t);
      setBody(b);
    },
    tell: (err) => { close(err); alertFailure(err); },
    keepsOpen: true,
  });
  const createPost = useCreatePost(workspaceId, client?.id ?? '', {
    sent: (v) => unsent.sent(postWords(v.title, v.body)), failed: (v, err) => unsent.failed(postWords(v.title, v.body), v.idempotencyKey, err),
  });
  const sendDm = useSendDm(workspaceId, dmTo, client?.id ?? '', {
    sent: (v) => unsent.sent(v.body), failed: (v, err) => unsent.failed(v.body, v.idempotencyKey, err),
  });
  // BLOCK-ALL-M: a block either way (DM) or a ban (post) closes it: the fields go, the typed text stays in this screen.
  // FX-872: the fields draw only once the server answered for this exact place: the DM read with this person, or the
  // feed read for this space (both shared with their screens, so no extra request when you came from there).
  const dmRead = useDmMessages(mode === 'dm' ? workspaceId : '', dmTo);
  const postRead = usePosts(mode === 'post' && hasWorkspace ? workspaceId : null);
  const gateRead = mode === 'dm' ? dmRead : postRead;
  const { closed, open, close } = useConversationClosed(
    mode === 'dm' ? dmTo : null,
    [gateRead.error],
    useServerAnswered(gateRead) && hasWorkspace, // FR-872 (Sol B3): no space now = no fields, even after an answer
  );
  // BLOCK-TELL #169-5: in DM mode `by` picks the line for my side. FR-877R2 (LS B1): this screen shows no name, so
  // BAM-2b takes my coach's name when the DM is with my coach; with no name known it stays BAM-1.
  const by = useClosedBy(mode === 'dm' ? dmTo : null, closed, { errors: [gateRead.error] });
  const coach = useMyCoachName(by === 'them' && dmTo === client?.coach_id ? dmTo : null);

  const bodyMax = mode === 'dm' ? DM_MAX : POST_BODY_MAX;
  const sending = createPost.isPending || sendDm.isPending;
  const canSubmit =
    open &&
    hasWorkspace &&
    !sending &&
    trimmedBody.length > 0 &&
    (mode === 'dm' ? true : trimmedTitle.length > 0);

  // Apple 1.2 content filter: the server rejects objectionable text with 422.
  // The draft stays in the fields so the member can rephrase.
  const alertFailure = (err: unknown) => {
    const failure = describeCommunityFailure(err, mode === 'dm' ? 'send_message' : 'send_post');
    crisisAlert(failure.title, failure.message);
  };
  const showSendError = (err: unknown) => { if (!close(err)) alertFailure(err); };

  // The answer closes this page alone: goBack closes whatever is in front, a chat a notice opened over it too.
  const leave = () => {
    if (navigation.isFocused()) navigation.goBack();
    else navigation.dispatch({ ...StackActions.pop(), source: route.key, target: navigation.getState().key });
  };

  // Sent words leave the fields at once, so nothing that was sent stands there with Send ready.
  const sent = () => { sendKey.sent(); setTitle(''); setBody(''); };

  const submit = () => {
    if (!canSubmit) return;
    const words = mode === 'dm' ? trimmedBody : postWords(trimmedTitle, trimmedBody);
    const idempotencyKey = sendKey.keyFor(words);
    unsent.sending(words, idempotencyKey);
    if (mode === 'dm') {
      sendDm.mutate({ body: trimmedBody, idempotencyKey }, {
        onSuccess: () => { sent(); leave(); },
        onError: (err) => { sendKey.failed(err); showSendError(err); },
      });
      return;
    }
    createPost.mutate(
      { title: trimmedTitle, body: trimmedBody, idempotencyKey },
      {
        onSuccess: () => {
          sent();
          setConfirmation('Post published.');
          if (Platform.OS === 'ios') AccessibilityInfo.announceForAccessibility('Post published.'); // Android reads the live line
          setTimeout(leave, 300);
        },
        onError: (err) => { sendKey.failed(err); showSendError(err); },
      },
    );
  };

  /** A white field with a thin line, forest and twice as wide while it is in use (its padding gives the difference back). */
  const field = (which: 'title' | 'body') => [styles.field, { backgroundColor: semanticColors.bgSurface, borderColor: semanticColors.surface.sageLine, color: semanticColors.textPrimary },
    inUse === which && { borderWidth: 2, padding: spacing.lg - 1, borderColor: semanticColors.accent }];

  return (
    <SafeAreaView
      style={[styles.safe, { backgroundColor: fp.deep }]}
      edges={['top']}
      testID="community-composer-screen"
    >
      <ForestStatusBar />
      <KeyboardAvoidingView
        keyboardVerticalOffset={keyboardOffset}
        style={[styles.flex, { backgroundColor: semanticColors.bgPrimary }]}
      >
        {/* DM-LIST-BACK-M: the shared deep bar, so this page has a Back too. */}
        <ThreadHeader tone="deep" title={mode === 'dm' ? 'New message' : 'New post'} onBack={() => navigation.goBack()}
          testID="community-composer-header" />

        {closed ? <><View style={styles.flex} />{coach.settled ? ( // the bar waits for the name, so its line never changes
          <ConversationClosedLine by={mode === 'dm' ? by : null} name={coach.name} testID="community-composer-closed" />
        ) : null}</> : <>
        <ScrollView
          {...fieldInView}
          style={styles.flex}
          contentContainerStyle={styles.content}
          keyboardShouldPersistTaps="handled"
        >
          {/* FR-872 (Opus C2): the read for this place counts too, so this is never a blank page with no way back */}
          {me.isLoading || gateRead.isLoading ? <View style={styles.side}><CommunityWait words="Loading community space…" /></View> : null}
          {!open && (me.isError || gateRead.isError) ? <CommunityDidNotLoad words={DID_NOT_LOAD}
            onRetry={() => void (me.isError ? me.refetch() : gateRead.refetch())} retryTestID="community-composer-retry" /> : null}
          {open ? <View style={[styles.side, styles.fields]}>
          {mode === 'post' ? (
            <TextInput
              value={title}
              onChangeText={setTitle}
              placeholder="Title"
              placeholderTextColor={semanticColors.textMuted}
              maxLength={TITLE_MAX}
              accessibilityLabel="Post title"
              testID="community-composer-title"
              onFocus={() => setInUse('title')}
              onBlur={() => setInUse(null)}
              style={[field('title'), styles.title]}
            />
          ) : null}

          <TextInput
            value={body}
            onChangeText={setBody}
            placeholder={mode === 'dm' ? 'Write your message' : 'Share something'}
            placeholderTextColor={semanticColors.textMuted}
            maxLength={bodyMax}
            multiline
            accessibilityLabel={mode === 'dm' ? 'Message body' : 'Post body'}
            testID="community-composer-body"
            onFocus={() => setInUse('body')}
            onBlur={() => setInUse(null)}
            style={[field('body'), styles.body]}
          />
          <Text style={styles.count} accessibilityLabel="Body character count">
            {body.length} / {bodyMax}
          </Text>
          {/* The page asks who the person is once a minute: with no signal that is a quiet line here, and the words never move. */}
          {me.isError ? <View>
            <Text style={styles.note}>{DID_NOT_LOAD}</Text>
            <HapticPressable onPress={() => void me.refetch()} accessibilityRole="button" accessibilityLabel="Try again" testID="community-composer-retry" style={styles.again}>
              <Text style={[typography.bodySmall, { color: semanticColors.accentText }]}>Try again</Text>
            </HapticPressable>
          </View> : null}
          </View> : null}

          {noWorkspace ? (
            <View style={[styles.side, styles.card, { backgroundColor: semanticColors.bgSurface, borderColor: semanticColors.surface.sageLine }]}>
              <Text style={styles.note} testID="community-composer-no-workspace">
                No community space is available, so this cannot be shared.
                {client?.coach_id ? ' Message your coach from Home instead.' : ''}
              </Text>
            </View>
          ) : null}
        </ScrollView>

        {open ? <View style={[styles.footer, { backgroundColor: semanticColors.bgSurface, borderTopColor: semanticColors.surface.sageLine }]}>
          {confirmation ? (
            <View style={styles.confirmation} accessibilityLiveRegion="polite">
              <Ionicons name="checkmark-circle" size={20} color={semanticColors.accent} />
              <Text style={[typography.bodySmall, { color: semanticColors.textPrimary }]} testID="community-composer-confirmation">{confirmation}</Text>
            </View>
          ) : null}
          <HapticPressable
            intent="success"
            onPress={submit}
            disabled={!canSubmit}
            accessibilityRole="button"
            accessibilityLabel={mode === 'dm' ? 'Send message' : 'Post'}
            accessibilityState={{ disabled: !canSubmit }}
            testID="community-composer-submit"
            style={[
              styles.submit,
              {
                backgroundColor: canSubmit
                  ? semanticColors.accent
                  : semanticColors.disabledBg,
              },
            ]}
          >
            <Text
              style={[
                styles.submitLabel,
                {
                  color: canSubmit
                    ? semanticColors.textOnAccent
                    : semanticColors.textOnDisabled,
                },
              ]}
            >
              {mode === 'dm' ? 'Send' : 'Post'}
            </Text>
          </HapticPressable>
        </View> : null}
        </>}
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
  flex: { flex: 1 },
  content: { paddingTop: spacing.lg, paddingBottom: spacing.xl },
  side: { marginHorizontal: layout.gutter },
  fields: { gap: spacing.md },
  field: { ...typography.body, borderWidth: 1, borderRadius: radius.input, padding: spacing.lg },
  title: { ...typography.bodyMd, minHeight: 52, paddingVertical: 0 },
  body: { fontSize: 17, minHeight: 160, textAlignVertical: 'top' },
  count: { ...typography.bodySmall, color: colors.graphite, fontVariant: ['tabular-nums'], textAlign: 'right' },
  card: { borderWidth: 1, borderRadius: radius.card, padding: spacing.lg },
  note: { ...typography.bodySmall, color: colors.graphite },
  again: { minHeight: 44, justifyContent: 'center' },
  // The tab bar under the page holds the phone's own space; the foot never gives way, the words over it do.
  footer: { paddingHorizontal: layout.gutter, paddingVertical: layout.footerTopGap, borderTopWidth: StyleSheet.hairlineWidth },
  confirmation: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, marginBottom: spacing.sm },
  submit: { minHeight: layout.buttonHeight, borderRadius: radius.button, justifyContent: 'center', alignItems: 'center' },
  submitLabel: { ...typography.bodyMd },
});
