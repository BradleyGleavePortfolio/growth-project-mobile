/**
 * TWO-STEP-M: a coach turns two-step sign-in on. Page one makes a key at the provider and hands it to the app that makes
 * the codes, page two checks the first six digits. Both pages are one screen, so the key is kept here and nowhere else:
 * not in the navigation state, not on the phone. Begun and left, it starts again with a new key; the step is on only
 * after the right code.
 */
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, ActivityIndicator, BackHandler, Linking, Platform, Pressable, StyleSheet, Text, View, type ScrollView } from 'react-native';
import * as Clipboard from 'expo-clipboard';
import { Ionicons } from '@expo/vector-icons';
import type { NavigationProp, ParamListBase } from '@react-navigation/native';
import { storePassedSession } from '../../services/api';
import { sessionGeneration } from '../../services/sessionFence';
import { checkCode, checkedFactor, ISSUER, newKey, SecondStepError, type NewKey } from '../../services/secondStep/provider';
import { providerToken, settleTwoStep } from '../../services/secondStep/useTwoStep';
import { errorStatus } from '../../types/common';
import { Headline, Overline, PrimaryButton, Screen, TextLink } from '../../ui';
import { HapticService } from '../../ui/haptics/haptics.service';
import { styleCWords } from '../../ui/layout/StyleCYouParts';
import { styleCCard } from '../../ui/layout/StyleCYouPage';
import { useTheme } from '../../theme/ThemeProvider';
import { colors, layout, lightTokens, typography } from '../../theme/tokens';
import { RoundBack } from '../auth/AuthStyleB';
import { CODE_LENGTH, codeAnswer, SixDigits, type CodeAnswer } from '../auth/SixDigits';
import { useAnswerInSight } from '../auth/useAnswerInSight';

const IPHONE = Platform.OS === 'ios';
const CODES_APP = IPHONE ? 'Passwords' : 'Google Authenticator';
const NO_APP = IPHONE
  ? 'Passwords did not open. Tap Copy, then add the key there yourself.'
  : 'This phone has no app for codes yet. Get Google Authenticator, free on Google Play.';
const groups = (key: string) => key.match(/.{1,4}/g) ?? [];

/** An iPhone has a link of its own that opens Passwords and no other app (Apple: securing logins with verification codes). */
async function handToApp(link: string): Promise<boolean> {
  for (const url of IPHONE ? [link.replace(/^otpauth:/, 'apple-otpauth:'), link] : [link]) {
    try {
      await Linking.openURL(url);
      return true;
    } catch {
      // The next one, or the words under the button. What failed holds the key, so it is not logged.
    }
  }
  return false;
}

export default function TwoStepSetupScreen({ navigation }: { navigation: NavigationProp<ParamListBase> }) {
  const { semanticColors: sc = lightTokens } = useTheme();
  const [key, setKey] = useState<NewKey | null>(null);
  /** The factor whose digits page two checks; without a `key` it was made before and there is no page one. */
  const [factorId, setFactorId] = useState<string | null>(null);
  const [page, setPage] = useState<1 | 2>(1);
  const [failed, setFailed] = useState(false);
  const [written, setWritten] = useState(false);
  const [copied, setCopied] = useState(false);
  const [noApp, setNoApp] = useState(false);
  const [code, setCode] = useState('');
  const [answer, setAnswer] = useState<CodeAnswer | null>(null);
  const [busy, setBusy] = useState(false);
  const pageRef = useRef<ScrollView>(null);
  const inSight = useAnswerInSight(pageRef, page === 1 ? (noApp ? NO_APP : '') : answer ? [answer.line, answer.more].filter(Boolean).join(' ') : '');
  const here = useRef(true);
  /**
   * The token the digits go with, the same one for every try. When the answer to a right code was lost the provider
   * refuses to renew this session, and only this token gets the person on.
   */
  const sendsWith = useRef<string | null>(null);
  /** The digits were right and the session is stored; the server alone has not said yes. */
  const passed = useRef(false);

  const leave = useCallback(() => { if (here.current && navigation.isFocused()) navigation.goBack(); }, [navigation]);

  const start = useCallback(async () => {
    setFailed(false);
    try {
      const token = await providerToken();
      const before = await checkedFactor(token);
      if (!before) {
        const made = await newKey(token);
        if (!here.current) return;
        setKey(made);
        setFactorId(made.factorId);
        return;
      }
      // A right code went through earlier and the server never heard of it. This session may have to show its digits.
      const on = await settleTwoStep().then((state) => state.on, (err) => {
        if (errorStatus(err) === 409) return false;
        throw err;
      });
      if (!here.current) return;
      if (on) {
        leave();
        return;
      }
      setFactorId(before);
      setPage(2);
    } catch {
      if (here.current) setFailed(true);
    }
  }, [leave]);

  useEffect(() => {
    here.current = true;
    void start();
    return () => { here.current = false; };
  }, [start]);

  const toKey = page === 2 && !!key;
  const back = useCallback(() => {
    if (toKey) setPage(1);
    else navigation.goBack();
  }, [navigation, toKey]);
  useEffect(() => {
    navigation.setOptions({ gestureEnabled: !toKey });
    if (!toKey) return undefined;
    const held = BackHandler.addEventListener('hardwareBackPress', () => {
      setPage(1);
      return true;
    });
    return () => held.remove();
  }, [navigation, toKey]);

  useEffect(() => {
    if (!copied) return undefined;
    const id = setTimeout(() => setCopied(false), 2000);
    return () => clearTimeout(id);
  }, [copied]);

  const copy = async () => {
    if (!key) return;
    void HapticService.selection();
    await Clipboard.setStringAsync(key.key);
    setCopied(true);
    AccessibilityInfo.announceForAccessibility('Copied');
  };

  const open = async () => {
    if (!key) return;
    inSight.asked();
    setNoApp(false);
    if (await handToApp(key.link)) setPage(2);
    else setNoApp(true);
  };

  const turnOn = async () => {
    if (!factorId || busy) return;
    inSight.asked();
    setBusy(true);
    setAnswer(null);
    try {
      if (!passed.current) {
        sendsWith.current ??= await providerToken();
        const session = sessionGeneration();
        const pair = await checkCode(sendsWith.current, factorId, code);
        // Stored whether or not the page is still open: the token before it is of no more use.
        if (!(await storePassedSession(pair, session))) return;
        passed.current = true;
      }
      if (!(await settleTwoStep()).on) throw new SecondStepError('no_answer');
      void HapticService.success();
      leave();
    } catch (err) {
      if (err instanceof SecondStepError && err.reason === 'expired') sendsWith.current = null;
      if (!here.current) return;
      void HapticService.error();
      setAnswer(codeAnswer(err, 'start again'));
      setBusy(false);
    }
  };

  const header = <RoundBack onBack={back} testID="two-step-back" step={{ n: page, of: 2 }} pill />;

  if (page === 2) {
    return (
      <Screen key="code" edges={['top']} testID="two-step-code" scrollRef={pageRef} header={header}
        footer={<PrimaryButton label="Turn on" onPress={turnOn} loading={busy} disabled={code.length < CODE_LENGTH} testID="two-step-turn-on" />}>
        <Headline style={s.title}>Enter the code</Headline>
        <Text style={styleCWords.body}>{`Find ${ISSUER} in ${CODES_APP} and type the six digits it shows.`}</Text>
        <SixDigits code={code} onCode={(next) => { setCode(next); setAnswer(null); }} answer={answer} answerRef={inSight.box} editable={!busy} />
        {answer ? null : <Text style={[s.hint, { color: sc.textMuted }]}>Your other phones will have to sign in again.</Text>}
      </Screen>
    );
  }

  return (
    <Screen key="key" edges={['top']} testID="two-step-key" scrollRef={pageRef} header={header}
      footer={failed ? <PrimaryButton label="Try again" onPress={() => void start()} testID="two-step-retry" /> : (
        <>
          <PrimaryButton label={`Open ${CODES_APP}`} onPress={open} disabled={!key || !written} wrap testID="two-step-open" />
          <TextLink label="I added the key myself" disabled={!key || !written} onPress={() => setPage(2)} testID="two-step-added" />
        </>
      )}>
      <Headline style={s.title}>Get your codes</Headline>
      <Text style={styleCWords.body}>
        {`${IPHONE ? 'The Passwords app on this iPhone' : 'Google Authenticator is a free app that'} makes a six-digit code, new every 30 seconds. A sign\u2011in on a new phone will ask for it.`}
      </Text>
      {failed ? (
        <Text style={[styleCWords.strong, s.failed]} accessibilityRole="alert" accessibilityLiveRegion="assertive">Your key did not load. Check your connection, then try again.</Text>
      ) : (
        <>
          <View style={[styleCCard(sc), s.card]}>
            <View style={s.cardHead}>
              <Overline style={s.over}>Your key</Overline>
              <TextLink label={copied ? 'Copied' : 'Copy'} accessibilityLabel={copied ? 'Copied' : 'Copy your key'} tone="accent" disabled={!key} onPress={() => void copy()} style={s.copy} testID="two-step-copy" />
            </View>
            {key ? (
              <View style={s.key} accessible accessibilityLabel={`Your key: ${groups(key.key).map((g) => g.split('').join(' ')).join(', ')}`} testID="two-step-key-words">
                {groups(key.key).map((group, i) => <Text key={i} maxFontSizeMultiplier={1.5} style={[s.group, { color: sc.textPrimary }]}>{group}</Text>)}
              </View>
            ) : <ActivityIndicator color={sc.accent} style={s.loading} />}
            <Text style={[styleCWords.small, s.cardWords]}>On a new phone, this key brings your codes back. Write it on paper and keep it at home, not in your email.</Text>
          </View>
          <Pressable onPress={() => { void HapticService.selection(); setWritten((v) => !v); }} disabled={!key} style={s.tick}
            accessibilityRole="checkbox" accessibilityLabel="I wrote the key down" accessibilityState={{ checked: written, disabled: !key }} testID="two-step-written">
            <View style={[s.box, { borderColor: sc.accent }, written && { backgroundColor: sc.accent }]}>
              {written ? <Ionicons name="checkmark" size={18} color={sc.textOnAccent} /> : null}
            </View>
            <Text style={[styleCWords.strong, s.tickWords]}>I wrote the key down</Text>
          </Pressable>
          {noApp ? <Text ref={inSight.box} style={styleCWords.strong} accessibilityRole="alert" accessibilityLiveRegion="assertive" testID="two-step-no-app">{NO_APP}</Text> : null}
        </>
      )}
    </Screen>
  );
}

const s = StyleSheet.create({
  title: { marginTop: 8, marginBottom: 8 },
  hint: { ...typography.body, lineHeight: 25 },
  failed: { marginTop: 16 },
  card: { paddingHorizontal: 16, paddingBottom: 14, marginTop: 16 },
  cardHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  over: { color: colors.graphite, marginBottom: 0 },
  copy: { paddingHorizontal: 0 },
  key: { flexDirection: 'row', flexWrap: 'wrap', marginTop: 2, marginBottom: 6 },
  // Four groups in a row as in the drawing; large letters take as many as fit.
  group: { ...typography.bodyMd, fontSize: 17, lineHeight: 28, letterSpacing: 1.6, minWidth: '24%', paddingRight: 8 },
  loading: { height: 56, marginTop: 2, marginBottom: 6 },
  cardWords: { lineHeight: 21, color: colors.graphite },
  tick: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: layout.touchMin, marginTop: 14 },
  box: { width: 24, height: 24, borderRadius: 6, borderWidth: 1.5, alignItems: 'center', justifyContent: 'center' },
  tickWords: { flex: 1, lineHeight: 22 },
});
