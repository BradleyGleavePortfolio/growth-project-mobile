/**
 * FIXAGE3 R9 (#AGE-R9-LABEL): the one way out on a page before the app, opening the four rows (training 6.2: five
 * actions). The age step (AgeCheckScreen) and the name question (screens/auth/NameAskScreen, NAME-ASK-2-M) draw it.
 */
import React, { useEffect, useRef, useState } from 'react';
import { Alert } from 'react-native';
import { type AccountExits as Exits, CONSULT_SUPPORT_SUBJECT, ESCAPE_COPY } from './RevealScreens';
import { useConsultationStyles } from './components';
import { InSight } from './inSight';
import { TextLink } from '../../ui';
import ActionMenu, { type ActionMenuOption } from '../../components/messaging/ActionMenu';
import { SupportEmailFallback, useSupportEmail } from '../../components/support/SupportEmailFallback';
import { prepareSignOutConfirmOnPhone } from '../../services/authActions';
import { logger } from '../../utils/logger';

const MENU: ActionMenuOption[] = [
  { key: 'export', label: 'Download my data', icon: 'download-outline' },
  { key: 'delete', label: 'Delete my account', icon: 'trash-outline', destructive: true },
  { key: 'support', label: ESCAPE_COPY.support, icon: 'mail-outline' },
  { key: 'signOut', label: ESCAPE_COPY.signOut, icon: 'log-out-outline' },
];

/**
 * NAME-ASK-3-M: the box names the workouts and foods that go, as You and Settings do; it never waits on the network.
 * AGE-RECORD-M: one box at a time (their guard), and none once the page is gone.
 */
async function confirmSignOut(onSignOut: () => void, page: { readonly current: boolean }): Promise<void> {
  let body: string | null = ESCAPE_COPY.signOutBody;
  try {
    body = await prepareSignOutConfirmOnPhone(ESCAPE_COPY.signOutBody);
  } catch (err) {
    logger.warn('AccountAndSupport', 'unsent work not read', err);
  }
  if (body === null || !page.current) return;
  Alert.alert(ESCAPE_COPY.signOutTitle, body, [
    { text: ESCAPE_COPY.cancel, style: 'cancel' },
    { text: ESCAPE_COPY.signOut, style: 'destructive', onPress: onSignOut },
  ]);
}

type Props = Exits & { disabled?: boolean; /** The support mail's title. */ subject?: string };

export function AccountAndSupport({ disabled, subject = CONSULT_SUPPORT_SUBJECT, ...exits }: Props) {
  const { onSignOut } = exits;
  const [open, setOpen] = useState(false);
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  const { s, palette } = useConsultationStyles();
  const support = useSupportEmail(subject);
  const run: Record<string, (() => void) | undefined> = {
    export: exits.onOpenDataExport,
    delete: exits.onOpenDeleteAccount,
    support: () => void support.open(),
    signOut: onSignOut && (() => void confirmSignOut(onSignOut, mounted)),
  };
  return (
    <InSight on={support.state !== 'idle' && support.state} style={{ marginTop: 24 }}>
      <TextLink label="Account and support" onPress={() => setOpen(true)} disabled={disabled} testID="age-account-support" />
      <SupportEmailFallback handle={support} textStyle={s.body} linkColor={palette.accentText} testID="consult-support-fallback" />
      <ActionMenu visible={open} options={MENU.filter((o) => run[o.key])} onSelect={(key) => run[key]?.()} onClose={() => setOpen(false)} />
    </InSight>
  );
}
