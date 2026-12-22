/**
 * ResendVerificationLink — "Send a new link" for a sign-up confirmation email
 * that was lost, filtered to spam or expired (FW-ONB-128 B1).
 *
 * Calls the public POST /auth/resend-verification (live in production). The
 * backend answers the same way whether or not the address exists, is already
 * confirmed or the mail provider refused, so confirmation says the request
 * was sent, never that an email was delivered. agent 132
 *
 * States: idle -> sending -> sent (60 s pause before another request) |
 * limited (429) | offline | invalid (400) | failed (anything else, with
 * Contact support when the screen offers it). When no address is known
 * (EmailVerified opened from an expired link) an email field is shown.
 */
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { authApi } from '../../services/api';
import { useTheme } from '../../theme/ThemeProvider';
import { colors as palette, lightTokens, radius, typography, type SemanticTokens } from '../../theme/tokens';
import { toAuthErrorDetail } from '../../utils/authErrorDetail';
import { isNetworkFailure } from '../../utils/authFailure';

export const RESEND_COOLDOWN_MS = 60_000;

export const RESEND_COPY = {
  action: 'Send a new link',
  again: 'Send another link',
  sending: 'Sending',
  sent: 'Request sent. Check your inbox and your spam folder.',
  limited: 'Too many links were requested. Wait before trying again.',
  offline: 'No connection. Check the connection and try again.',
  invalid: 'Check the email address and try again.',
  missingEmail: 'Enter the email address used at sign-up.',
  failed: 'A new link could not be requested. Try again, or contact support.',
} as const;

type Status = 'idle' | 'sending' | 'sent' | 'limited' | 'offline' | 'invalid' | 'missing' | 'failed';

type Props = {
  /** Address to send to; when empty an email field is shown. */
  email?: string;
  /** Contact support route, shown with the failure and limit messages. */
  onContactSupport?: () => void;
  testID?: string;
  /** SIGNIN-C-M, the picked first-day look (C7 Style B): the field as a card and underlined links, centred or on the left. */
  styleB?: 'center' | 'left';
  /** With `styleB`: a second link, drawn beside this one (B_verify). */
  beside?: React.ReactNode;
};

export default function ResendVerificationLink({ email, onContactSupport, testID = 'resend-verification', styleB, beside }: Props) {
  const { semanticColors: colors = lightTokens } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const knownEmail = (email ?? '').trim();
  const [typedEmail, setTypedEmail] = useState('');
  const [status, setStatus] = useState<Status>('idle');
  const [cooldownUntil, setCooldownUntil] = useState<number | null>(null);
  const [secondsLeft, setSecondsLeft] = useState(0);
  const inFlight = useRef(false);

  useEffect(() => {
    if (cooldownUntil === null) return;
    const tick = () => {
      const seconds = Math.max(0, Math.ceil((cooldownUntil - Date.now()) / 1000));
      setSecondsLeft(seconds);
      if (seconds === 0) setCooldownUntil(null);
    };
    const timer = setInterval(tick, 1000);
    return () => clearInterval(timer);
  }, [cooldownUntil]);

  const startCooldown = () => {
    setSecondsLeft(RESEND_COOLDOWN_MS / 1000);
    setCooldownUntil(Date.now() + RESEND_COOLDOWN_MS);
  };

  const send = async () => {
    if (inFlight.current || (cooldownUntil !== null && Date.now() < cooldownUntil)) return;
    const address = knownEmail || typedEmail.trim();
    if (!address) {
      setStatus('missing');
      return;
    }
    inFlight.current = true;
    setStatus('sending');
    try {
      await authApi.resendVerification(address);
      setStatus('sent');
      startCooldown();
    } catch (err) {
      const httpStatus = toAuthErrorDetail(err).status;
      if (httpStatus === 429) {
        setStatus('limited');
        startCooldown();
      } else if (httpStatus === 400) setStatus('invalid');
      else if (isNetworkFailure(err)) setStatus('offline');
      else setStatus('failed');
    } finally {
      inFlight.current = false;
    }
  };

  const message: string | null =
    status === 'sent' ? RESEND_COPY.sent
      : status === 'limited' ? RESEND_COPY.limited
        : status === 'offline' ? RESEND_COPY.offline
          : status === 'invalid' ? RESEND_COPY.invalid
            : status === 'missing' ? RESEND_COPY.missingEmail
              : status === 'failed' ? RESEND_COPY.failed
                : null;
  const showSupport = onContactSupport && (status === 'failed' || status === 'limited');
  const sending = status === 'sending';
  const action = status === 'sent' ? RESEND_COPY.again : RESEND_COPY.action;
  const label = sending ? RESEND_COPY.sending : secondsLeft > 0 ? `${action} in ${secondsLeft}s` : action;
  const disabled = sending || secondsLeft > 0;
  // LO-1136 B2: beside a second link the count is one width from 60 to 1, so that link keeps its place on a 390 wide
  // phone. The figure space is as wide as a figure; a screen reader hears the plain label.
  const steady = !!beside && secondsLeft > 0;

  const button = (
    <TouchableOpacity
      style={[styles.button, styleB === 'left' && styles.flush]}
      onPress={send}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled, busy: sending }}
      testID={`${testID}-button`}
    >
      {sending ? (
        <ActivityIndicator color={colors.accentText} />
      ) : (
        <Text style={[styles.link, styleB && (disabled ? styles.waiting : styles.underlined), steady && styles.figures]}>
          {steady ? label.replace(/ (\d)s$/, ' \u2007$1s') : label}
        </Text>
      )}
    </TouchableOpacity>
  );

  return (
    <View style={[styles.wrap, styleB === 'left' && styles.left, styleB === 'center' && styles.snug]} testID={testID}>
      {knownEmail ? null : (
        <TextInput
          style={[styles.input, styleB && styles.card]}
          value={typedEmail}
          onChangeText={setTypedEmail}
          placeholder="you@email.com"
          placeholderTextColor={colors.textMuted}
          keyboardType="email-address"
          autoCapitalize="none"
          autoCorrect={false}
          accessibilityLabel="Email for a new link"
          testID={`${testID}-email`}
        />
      )}
      {message ? (
        <Text style={[styles.message, styleB && styles.graphite, styleB === 'left' && styles.start]} accessibilityLiveRegion="polite" testID={`${testID}-message`}>
          {message}
        </Text>
      ) : null}
      {showSupport ? (
        <Text
          style={[styles.link, styleB && styles.underlined]}
          accessibilityRole="link"
          accessibilityLabel="Contact support"
          testID={`${testID}-support`}
          onPress={onContactSupport}
        >
          Contact support
        </Text>
      ) : null}
      {beside ? <View style={[styles.row, steady && styles.close]}>{button}{beside}</View> : button}
    </View>
  );
}

const makeStyles = (colors: SemanticTokens) =>
  StyleSheet.create({
    wrap: { alignItems: 'center', gap: 8, marginTop: 16, alignSelf: 'stretch' },
    input: {
      alignSelf: 'stretch',
      minHeight: 44,
      borderBottomWidth: StyleSheet.hairlineWidth,
      borderBottomColor: colors.border,
      color: colors.textPrimary,
      fontFamily: 'Inter_400Regular',
      fontSize: 16,
      paddingVertical: 10,
    },
    message: {
      fontFamily: 'Inter_400Regular',
      fontSize: 14,
      lineHeight: 20,
      color: colors.textMuted,
      textAlign: 'center',
    },
    button: { minHeight: 44, minWidth: 44, justifyContent: 'center', alignItems: 'center', paddingHorizontal: 8 },
    link: { fontFamily: 'Inter_600SemiBold', fontSize: 15, color: colors.accentText, textAlign: 'center' },
    left: { alignItems: 'flex-start' },
    snug: { marginTop: 0 },
    start: { textAlign: 'left' },
    row: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'center', columnGap: 16 },
    close: { columnGap: 8 },
    flush: { paddingHorizontal: 0 },
    card: { borderWidth: 1, borderColor: colors.border, borderBottomWidth: 1, borderRadius: radius.card, backgroundColor: colors.bgSurface, paddingHorizontal: 16, minHeight: 56 },
    graphite: { color: palette.graphite },
    underlined: { ...typography.body, textDecorationLine: 'underline' },
    waiting: { ...typography.bodySmall, color: palette.graphite },
    figures: { fontVariant: ['tabular-nums'] },
  });
