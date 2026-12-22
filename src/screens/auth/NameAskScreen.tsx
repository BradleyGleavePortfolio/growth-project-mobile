/**
 * NAME-ASK-M: "What is your name?", one page for a signed-in client or coach with no real name on file (a Google or
 * Apple sign-up that brought none). RootNavigator shows it once per open of the app, after sign-in and the role and
 * before the setup questions; lib/nameAsk says who and sends the name. The field, button and spacing are Create
 * account's (AuthStyleB); the button is pinned and rises with the keyboard (ui Screen).
 * Nobody is held up: a save that fails offers Try again and Not now, Not now is there from the start while the phone
 * has no connection, and it stays usable while a try runs. The way out is the age step's own link (NAME-ASK-2-M).
 */
import React, { useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, Keyboard, Platform, StyleSheet, Text, TextInput, View, type ScrollView } from 'react-native';
import { FieldCard, styleBFieldStyles } from './AuthStyleB';
import { Headline, PrimaryButton, Screen, TextLink } from '../../ui';
import { Spacing } from '../../theme';
import { typography } from '../../theme/tokens';
import { useTheme } from '../../theme/ThemeProvider';
import { readUserCacheSync } from '../../lib/userCache';
import { nameProblem, saveMissingName, tidyName } from '../../lib/nameAsk';
import { AccountAndSupport } from '../consultation/AccountAndSupport';
import type { AccountExits } from '../consultation/RevealScreens';

const LINES = {
  address: 'Type your name, not your email address.',
  long: 'Use 80 letters or fewer.',
  failed: 'Your name did not save.',
} as const;

type Props = { onDone: () => void; offline?: boolean } & AccountExits;

export default function NameAskScreen({ onDone, offline = false, ...exits }: Props) {
  const { semanticColors: sc } = useTheme();
  const [who] = useState(readUserCacheSync);
  const [text, setText] = useState('');
  const [problem, setProblem] = useState<keyof typeof LINES | null>(null);
  const [offerLater, setOfferLater] = useState(false);
  const [busy, setBusy] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const [keyboard, setKeyboard] = useState(0); // 0 while it is down; up, it counts each showing (a new size is one)
  const sending = useRef(false);
  const left = useRef(false);
  const mounted = useRef(true);
  const scroll = useRef<ScrollView>(null);
  const name = tidyName(text);
  const line = problem && LINES[problem];
  // The offline band takes its room from the page: on a short phone only the field and Continue fit over the keyboard.
  const typingOffline = offline && keyboard > 0;

  useEffect(() => {
    mounted.current = true;
    const shown = Keyboard.addListener('keyboardDidShow', () => setKeyboard((times) => times + 1));
    const hidden = Keyboard.addListener('keyboardDidHide', () => setKeyboard(0));
    return () => {
      mounted.current = false;
      shown.remove();
      hidden.remove();
    };
  }, []);
  useEffect(() => {
    // The way out has stepped aside, so the field is the last thing on the page: it scrolls up over the keyboard.
    if (keyboard) scroll.current?.scrollToEnd({ animated: true });
  }, [keyboard]);
  useEffect(() => {
    if (!line) return;
    scroll.current?.scrollToEnd({ animated: true });
    if (Platform.OS === 'ios') AccessibilityInfo.announceForAccessibility(line); // Android reads the live region
  }, [line]);

  const leave = () => {
    if (left.current) return;
    left.current = true;
    sending.current = true;
    setLeaving(true);
    setBusy(true); // until RootNavigator draws what comes next
    onDone();
  };

  const send = async () => {
    if (!name || !who || sending.current) return;
    const wrong = nameProblem(name, who.email);
    setProblem(wrong);
    if (wrong) return;
    sending.current = true;
    setBusy(true);
    Keyboard.dismiss();
    const result = await saveMissingName(who.id, name);
    if (!mounted.current || left.current) return; // gone on with Not now: the name is kept, the page is done
    if (result === 'done') {
      leave();
      return;
    }
    sending.current = false;
    setBusy(false);
    setProblem(result);
    if (result === 'failed') setOfferLater(true);
  };

  return (
    <Screen
      testID="name-ask"
      scrollRef={scroll}
      contentStyle={typingOffline ? styles.close : undefined}
      footer={
        <>
          <PrimaryButton label={problem === 'failed' ? 'Try again' : 'Continue'} onPress={() => void send()} disabled={!name && !busy} loading={busy} />
          {(offerLater || offline) && !typingOffline ? <TextLink label="Not now" onPress={leave} disabled={leaving} /> : null}
        </>
      }
    >
      <View style={styles.header}>
        <Headline style={styles.title}>What is your name?</Headline>
        <Text style={[typography.bodySmall, { color: sc.textMuted }]}>
          {who?.role === 'coach' ? 'Your clients see this name.' : 'Your coach and other members see this name.'}
        </Text>
        <Text style={[typography.bodySmall, { color: sc.textMuted }]}>Check the spelling. You cannot change it in the app yet.</Text>
      </View>
      <FieldCard label="FULL NAME" invalid={problem === 'address' || problem === 'long'}>
        <TextInput
          style={styleBFieldStyles(sc).input}
          value={text}
          onChangeText={(next) => {
            setText(next);
            setProblem(null);
          }}
          placeholder="Your full name"
          placeholderTextColor={sc.textMuted}
          autoCapitalize="words"
          autoCorrect={false}
          accessibilityLabel="Full name"
          textContentType="name"
          editable={!busy}
          returnKeyType="done"
          onSubmitEditing={() => void send()}
        />
      </FieldCard>
      {line ? (
        <View accessible accessibilityRole="alert" accessibilityLiveRegion="assertive">
          <Text style={[typography.bodySmall, { color: sc.textPrimary }]}>{line}</Text>
        </View>
      ) : null}
      <View style={keyboard ? styles.away : undefined}>
        <AccountAndSupport {...exits} disabled={busy} />
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  // Create account's header.
  header: { marginTop: Spacing.lg, marginBottom: Spacing.xl },
  title: { marginBottom: Spacing.sm },
  away: { display: 'none' },
  close: { paddingBottom: 0 },
});
