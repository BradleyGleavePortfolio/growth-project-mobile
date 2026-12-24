import React, { useState, useMemo, useRef } from 'react';
import {
  View,
  Text,
  TextInput,
  StyleSheet,
  TouchableOpacity,
  ScrollView,
} from 'react-native';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { Ionicons } from '@expo/vector-icons';
import { AuthStackParamList } from '../../navigation/AuthNavigator';
import { authApi } from '../../services/api';
import { isEmailShape, SIGNUP_INVALID_EMAIL_MESSAGE, toFriendlySignupError } from '../../utils/authErrorMessage';
import { useTheme } from '../../theme/ThemeProvider';
import { lightTokens, radius, type SemanticTokens } from '../../theme/tokens';
import { Headline, Lede, PrimaryButton, Screen, TextLink } from '../../ui';
import { HapticService } from '../../ui/haptics/haptics.service';
import { AndroidKeyboardSpace } from '../../ui/layout/KeyboardAvoidingView';
import { authStyleB, FieldCard, RoundBack, styleBFieldStyles } from './AuthStyleB';
import { useAnswerInSight } from './useAnswerInSight';

type Props = {
  navigation: NativeStackNavigationProp<AuthStackParamList, 'ForgotPassword'>;
};

export default function ForgotPasswordScreen({ navigation }: Props) {
  const { semanticColors: colors = lightTokens } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const [email, setEmail] = useState('');
  const [submitted, setSubmitted] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const pageRef = useRef<ScrollView>(null);
  const sentWords = `The request for ${email.trim()} was submitted. For account privacy, this screen cannot confirm whether an email was sent. If no reset link arrives, contact support.`;
  const answer = useAnswerInSight(pageRef, submitted ? `Reset request submitted. Check your inbox and spam folder. ${sentWords}` : error);

  const handleReset = async () => {
    const trimmed = email.trim();
    answer.asked();
    setError('');
    if (!trimmed) {
      setError('Enter your email to continue.');
      return;
    }
    // Before anything is sent: a typo must not end in the "submitted" card.
    if (!isEmailShape(trimmed)) {
      setError(SIGNUP_INVALID_EMAIL_MESSAGE);
      return;
    }
    setLoading(true);
    try {
      await authApi.forgotPassword(trimmed);
      // The anonymous backend response is identical for a missing account
      // and a refused mail send. A completed request proves submission,
      // not email delivery; do not promise a link that may never arrive.
      setSubmitted(true);
      if (authStyleB()) void HapticService.softImpact();
    } catch (err) {
      // Known words only, never the server's own.
      const { kind, message } = toFriendlySignupError(err);
      const known = kind === 'invalid_email' || kind === 'network' || kind === 'rate_limited';
      setError(known ? message : (err as { response?: { data?: { message?: string } } }).response?.data?.message ?? 'Could not send');
    } finally {
      setLoading(false);
    }
  };

  // C7 Style B (firstRunV2): same request and wording; the sent state is a forest card (softImpact).
  if (authStyleB()) {
    const f = styleBFieldStyles(colors);
    const onForest = { color: colors.textOnAccent };
    return (
      <Screen
        testID="forgot-password-b"
        scrollRef={pageRef}
        header={<RoundBack onBack={() => navigation.goBack()} testID="forgot-back" />}
        footer={
          submitted ? (
            <>
              <PrimaryButton label="Back to login" onPress={() => navigation.navigate('Login')} testID="forgot-back-to-login" />
              <TextLink label="Contact support" tone="accent" onPress={() => navigation.navigate('SupportInbox')} testID="forgot-support" />
            </>
          ) : (
            <PrimaryButton label="Send reset link" onPress={handleReset} loading={loading} testID="forgot-send" />
          )
        }
      >
        <Headline style={styles.bTitle}>Reset password</Headline>
        <Lede style={styles.bLede}>Enter your email to request a reset link</Lede>
        <FieldCard label="EMAIL">
          <TextInput style={f.input} value={email} editable={!submitted} onChangeText={(v) => { setEmail(v); if (error) setError(''); }}
            placeholder="your@email.com" placeholderTextColor={colors.textMuted} keyboardType="email-address" autoCapitalize="none"
            autoCorrect={false} accessibilityLabel="Email" textContentType="emailAddress" />
        </FieldCard>
        {error ? <Text ref={answer.box} style={styles.errorText} accessibilityRole="alert" accessibilityLiveRegion="assertive" testID="forgot-error">{error}</Text> : null}
        {submitted ? (
          <View ref={answer.box} style={[styles.bSent, { backgroundColor: colors.surface.forestBand }]} accessible accessibilityRole="alert" accessibilityLiveRegion="assertive" testID="forgot-sent">
            <View style={styles.bSentRow}>
              <Ionicons name="checkmark" size={17} color={colors.textOnAccent} />
              <Text style={[styles.bSentTitle, onForest]}>Reset request submitted</Text>
            </View>
            <Text style={[styles.successText, styles.bSentBody, onForest]}>Check your inbox and spam folder</Text>
            <Text style={[styles.successText, styles.bSentBody, { color: colors.textOnMastheadMuted }]}>
              {sentWords}
            </Text>
          </View>
        ) : null}
      </Screen>
    );
  }

  return (
    <AndroidKeyboardSpace style={{ backgroundColor: colors.bgPrimary }}><ScrollView contentContainerStyle={styles.container} keyboardShouldPersistTaps="handled" automaticallyAdjustKeyboardInsets>
      {/* Round 3: a11y labels on back, email input, reset CTA */}
      <TouchableOpacity
        style={styles.backButton}
        onPress={() => navigation.goBack()}
        accessibilityRole="button"
        accessibilityLabel="Back"
        accessibilityHint="Returns to previous screen"
      >
        <Ionicons name="arrow-back" size={24} color={colors.textPrimary} />
      </TouchableOpacity>

      <View style={styles.header}>
        <Text style={styles.title} accessibilityRole="header">
          {submitted ? 'Reset request submitted' : 'Reset password'}
        </Text>
        <Text style={styles.subtitle}>
          {submitted
            ? 'Check your inbox and spam folder'
            : "Enter your email to request a reset link"}
        </Text>
      </View>

      {submitted ? (
        <View style={styles.successContainer} accessible accessibilityRole="alert">
          <Ionicons name="checkmark-circle-outline" size={32} color={colors.textMuted} />
          <Text style={styles.successText}>
            {sentWords}
          </Text>
          <TouchableOpacity
            style={styles.backToLogin}
            onPress={() => navigation.navigate('SupportInbox')}
            accessibilityRole="button"
            accessibilityLabel="Contact support"
          >
            <Text style={styles.backToLoginText}>Contact support</Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={styles.backToLogin}
            onPress={() => navigation.navigate('Login')}
            accessibilityRole="button"
            accessibilityLabel="Back to login"
          >
            <Text style={styles.backToLoginText}>Back to login</Text>
          </TouchableOpacity>
        </View>
      ) : (
        <View style={styles.form}>
          <View style={styles.inputContainer}>
            <Text style={styles.label}>Email</Text>
            <TextInput
              style={styles.input}
              value={email}
              onChangeText={(v) => {
                setEmail(v);
                if (error) setError('');
              }}
              placeholder="your@email.com"
              placeholderTextColor={colors.textMuted}
              keyboardType="email-address"
              autoCapitalize="none"
              autoCorrect={false}
              accessibilityLabel="Email"
              textContentType="emailAddress"
            />
            {error ? (
              <Text style={styles.errorText} accessibilityRole="alert">
                {error}
              </Text>
            ) : null}
          </View>

          <TouchableOpacity
            style={styles.resetButton}
            onPress={handleReset}
            activeOpacity={0.8}
            disabled={loading}
            accessibilityRole="button"
            accessibilityLabel="Send reset link"
            accessibilityState={{ disabled: loading, busy: loading }}
          >
            <Text style={styles.resetButtonText}>{loading ? 'Submitting...' : 'Send reset link'}</Text>
          </TouchableOpacity>
        </View>
      )}
    </ScrollView></AndroidKeyboardSpace>
  );
}

const makeStyles = (colors: SemanticTokens) =>
  StyleSheet.create({
  container: {
    flexGrow: 1,
    backgroundColor: colors.bgPrimary,
    paddingHorizontal: 24,
    paddingTop: 60,
    paddingBottom: 40,
  },
  backButton: {
    width: 44,
    height: 44,
    justifyContent: 'center',
    marginBottom: 24,
  },
  header: {
    marginBottom: 40,
  },
  title: {
    fontFamily: 'CormorantGaramond_400Regular',
    fontSize: 32,
    lineHeight: 35,
    letterSpacing: 0.6,
    fontWeight: '400',
    color: colors.textPrimary,
    marginBottom: 8,
  },
  subtitle: {
    fontFamily: 'Inter_400Regular',
    fontSize: 16,
    lineHeight: 26,
    letterSpacing: -0.16,
    color: colors.textMuted,
  },
  form: {
    gap: 24,
  },
  inputContainer: {
    gap: 8,
  },
  label: {
    fontFamily: 'Inter_500Medium',
    fontSize: 14,
    fontWeight: '600',
    color: colors.textMuted,
    letterSpacing: 1.2,
    textTransform: 'uppercase',
  },
  input: {
    backgroundColor: colors.bgPrimary,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
    padding: 16,
    fontSize: 16,
    fontFamily: 'Inter_400Regular',
    color: colors.textPrimary,
  },
  resetButton: {
    backgroundColor: colors.accent,
    paddingVertical: 16,
    borderRadius: radius.button,
    alignItems: 'center',
  },
  resetButtonText: {
    fontFamily: 'Inter_600SemiBold',
    color: colors.textOnAccent,
    fontSize: 14,
    fontWeight: '600',
  },
  successContainer: {
    alignItems: 'center',
    gap: 20,
    paddingTop: 40,
  },
  successText: {
    fontFamily: 'Inter_400Regular',
    color: colors.textPrimary,
    fontSize: 16,
    textAlign: 'center',
    lineHeight: 24,
    paddingHorizontal: 20,
  },
  backToLogin: {
    marginTop: 20,
    minHeight: 44,
    justifyContent: 'center',
  },
  backToLoginText: {
    fontFamily: 'Inter_500Medium',
    color: colors.accent,
    fontSize: 16,
    fontWeight: '600',
  },
  errorText: {
    fontFamily: 'Inter_400Regular',
    fontSize: 13,
    color: colors.textPrimary,
    marginTop: 4,
  },
  bTitle: { marginTop: 8 },
  bLede: { marginBottom: 24 },
  bSent: { borderRadius: radius.sheet, padding: 18, marginTop: 12, gap: 8 },
  bSentRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  bSentTitle: { fontFamily: 'Inter_600SemiBold', fontSize: 13, lineHeight: 22 },
  bSentBody: { textAlign: 'left', paddingHorizontal: 0 },

  });
