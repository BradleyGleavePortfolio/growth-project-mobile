/**
 * TWO-STEP-M: the page between the first step of a sign-in and the app, for a coach who turned two-step sign-in on. It
 * opens from services/secondStep/ask with the session of the first step, which is kept in memory alone, asks the
 * provider whether the six digits are right, and hands back the session that has passed. Leaving it ends the sign-in.
 */
import React, { useEffect, useRef, useState } from 'react';
import { BackHandler, StyleSheet, Text, View, type ScrollView } from 'react-native';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import type { AuthStackParamList } from '../../navigation/AuthNavigator';
import { authApi } from '../../services/api';
import { checkCode, checkedFactor, SecondStepError, type TokenPair } from '../../services/secondStep/provider';
import { endSecondStep, secondStepAttempt } from '../../services/secondStep/ask';
import { Headline, PrimaryButton, Screen, TextLink } from '../../ui';
import { HapticService } from '../../ui/haptics/haptics.service';
import { useTheme } from '../../theme/ThemeProvider';
import { colors, lightTokens, radius, typography } from '../../theme/tokens';
import { styleCWords } from '../../ui/layout/StyleCYouParts';
import { RoundBack } from './AuthStyleB';
import { CODE_LENGTH, codeAnswer, SixDigits, type CodeAnswer } from './SixDigits';
import { useAnswerInSight } from './useAnswerInSight';

/** After the right code the page stays, waiting, until the app opens over it; where a page behind has more to say it makes way. */
const MAKES_WAY_MS = 2000;

const WAYS = [
  ['You have your key', 'Type it into the app that makes your codes, Passwords or Google Authenticator. Your codes come back.'],
  ['Another phone is still signed in', 'On that phone, open Settings, tap Two\u2011step sign\u2011in, then Turn off.'],
  ['You have neither', 'Contact support. It is turned off only after support has spoken with you.'],
] as const;

export default function SecondStepScreen({ navigation }: NativeStackScreenProps<AuthStackParamList, 'SecondStep'>) {
  const { semanticColors: sc = lightTokens } = useTheme();
  const [attempt] = useState(secondStepAttempt);
  const [code, setCode] = useState('');
  const [answer, setAnswer] = useState<CodeAnswer | null>(null);
  const [busy, setBusy] = useState(false);
  const [lost, setLost] = useState(false);
  const pageRef = useRef<ScrollView>(null);
  const inSight = useAnswerInSight(pageRef, answer ? [answer.line, answer.more].filter(Boolean).join(' ') : '');
  const here = useRef(true);
  // The digits were right; what was missing then was the answer to who this is. They are not asked for again.
  const passed = useRef<TokenPair | null>(null);

  useEffect(() => {
    here.current = true;
    return () => {
      here.current = false;
      if (attempt) endSecondStep(attempt, null);
    };
  }, [attempt]);

  // Nobody waits for it (the app was reopened on this page): back to where a sign-in begins.
  useEffect(() => {
    if (!attempt) navigation.goBack();
  }, [attempt, navigation]);

  // The three ways stand on this page too, so Back leads to the digits and not out of the sign-in.
  useEffect(() => {
    navigation.setOptions({ gestureEnabled: !lost });
    if (!lost) return undefined;
    const back = BackHandler.addEventListener('hardwareBackPress', () => {
      setLost(false);
      return true;
    });
    return () => back.remove();
  }, [lost, navigation]);

  const submit = async () => {
    if (!attempt || busy) return;
    inSight.asked();
    setBusy(true);
    setAnswer(null);
    try {
      if (!passed.current) {
        const factorId = await checkedFactor(attempt.first.accessToken);
        // Turned off at the provider since this sign-in began: a new sign-in does not ask.
        if (!factorId) throw new SecondStepError('expired');
        passed.current = await checkCode(attempt.first.accessToken, factorId, code);
      }
      const user = attempt.for === 'signIn' ? (await authApi.meWith(passed.current.accessToken)).data : undefined;
      if (!here.current) return;
      void HapticService.success();
      endSecondStep(attempt, { ...passed.current, user });
      if (attempt.for === 'password') navigation.goBack();
      else setTimeout(() => { if (here.current) navigation.goBack(); }, MAKES_WAY_MS);
    } catch (err) {
      if (!here.current) return;
      void HapticService.error();
      setAnswer(codeAnswer(err));
      setBusy(false);
    }
  };

  if (lost) {
    return (
      <Screen key="lost" testID="second-step-lost" header={<RoundBack onBack={() => setLost(false)} testID="second-step-lost-back" />}
        footer={
          <>
            <PrimaryButton label="Enter a code" onPress={() => setLost(false)} testID="second-step-enter" />
            <TextLink label="Contact support" tone="accent" onPress={() => navigation.navigate('SupportInbox')} testID="second-step-support" />
          </>
        }>
        <Headline style={s.title}>Three ways back in</Headline>
        <View style={[s.ways, { backgroundColor: sc.bgSurface, borderColor: sc.surface.sageLine }]}>
          {WAYS.map(([title, words], i) => (
            <View key={title} style={[s.way, i > 0 && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: sc.surface.sageLine }]}>
              <View style={[s.number, { backgroundColor: colors.cream }]}>
                <Text maxFontSizeMultiplier={1.3} style={[s.numberText, { color: sc.textPrimary }]}>{i + 1}</Text>
              </View>
              <View style={s.words}>
                <Text style={styleCWords.strong}>{title}</Text>
                <Text style={[styleCWords.small, s.wayWords]}>{words}</Text>
              </View>
            </View>
          ))}
        </View>
      </Screen>
    );
  }

  return (
    <Screen key="code" testID="second-step" scrollRef={pageRef} header={<RoundBack onBack={() => navigation.goBack()} testID="second-step-back" />}
      footer={
        <>
          <PrimaryButton label={attempt?.for === 'password' ? 'Continue' : 'Sign in'} onPress={submit} loading={busy} disabled={code.length < CODE_LENGTH} testID="second-step-submit" />
          <TextLink label="I can’t get a code" tone="accent" disabled={busy} onPress={() => setLost(true)} testID="second-step-help" />
        </>
      }>
      <Headline style={s.title}>Enter your code</Headline>
      <Text style={styleCWords.body}>Open the app that makes your codes: Passwords on an iPhone, Google Authenticator on Android. Type the six digits for TGP Fitness.</Text>
      <SixDigits code={code} onCode={(next) => { setCode(next); setAnswer(null); }} answer={answer} answerRef={inSight.box} editable={!busy} />
      {answer || attempt?.for === 'password' ? null : <Text style={[s.hint, { color: sc.textMuted }]}>This phone will not ask again while you stay signed in.</Text>}
    </Screen>
  );
}

const s = StyleSheet.create({
  title: { marginTop: 8, marginBottom: 8 },
  hint: { ...typography.body, lineHeight: 25 },
  ways: { borderWidth: StyleSheet.hairlineWidth, borderRadius: radius.card, marginTop: 4 },
  way: { flexDirection: 'row', gap: 12, paddingHorizontal: 16, paddingVertical: 14 },
  number: { width: 28, height: 28, borderRadius: radius.chip, alignItems: 'center', justifyContent: 'center', marginTop: 1 },
  numberText: { ...typography.bodySmall, lineHeight: 20, fontFamily: 'Inter_600SemiBold', fontWeight: '600' },
  words: { flex: 1, minWidth: 0 },
  wayWords: { lineHeight: 21, marginTop: 2 },
});
