/**
 * The coach's Codes entry (route `InviteCodes`, reached from Clients, Home,
 * Messages and Settings). GET /coach/codes decides which screen shows:
 *   - answers        -> CoachCodesScreen (create, rotate, turn off, QR, counts)
 *   - 404 (server flag FEATURE_COACH_CODE_TOOLS off, or an older backend)
 *                    -> the legacy InviteCodesScreen, unchanged
 *   - anything else  -> a retry state that says what happened
 * While it loads and when it fails the page is already Codes (CodesPage), so nothing moves when the list arrives.
 */
import React, { useCallback, useEffect, useState } from 'react';
import { Text, View } from 'react-native';
import type { NavigationProp, ParamListBase } from '@react-navigation/native';
import { useTheme } from '../../theme/ThemeProvider';
import { typography } from '../../theme/tokens';
import { PrimaryButton } from '../../ui/buttons/PrimaryButton';
import InviteCodesScreen from './InviteCodesScreen';
import CoachCodesScreen, { CodesPage } from './CoachCodesScreen';
import { Loading, mealStyles } from './meals/mealUi';
import { useCurrentUser } from '../../hooks/useCurrentUser';
import { useLastShareWord, useTeamMember } from '../../lib/coachSetup/shareStop';
import {
  coachCodesApi,
  coachCodesErrorMessage,
  isCodeToolsDisabled,
  type CoachCodeList,
} from '../../api/coachCodesApi';

type State =
  | { kind: 'loading' }
  | { kind: 'tools'; list: CoachCodeList }
  | { kind: 'legacy' }
  | { kind: 'error'; message: string };

export default function CoachCodesEntry({ navigation }: { navigation: NavigationProp<ParamListBase> }) {
  const { semanticColors: sc } = useTheme();
  const [state, setState] = useState<State>({ kind: 'loading' });
  // Until the codes speak for themselves, the last word on the link does, but for a member, whose codes follow the head coach.
  const member = useTeamMember(false);
  const stopped = useLastShareWord(useCurrentUser()?.id) === 'stop' && !member;

  const load = useCallback(async () => {
    setState({ kind: 'loading' });
    try {
      setState({ kind: 'tools', list: await coachCodesApi.list() });
    } catch (err) {
      setState(
        isCodeToolsDisabled(err)
          ? { kind: 'legacy' }
          : { kind: 'error', message: coachCodesErrorMessage(err, 'load') },
      );
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  if (state.kind === 'legacy') return <InviteCodesScreen navigation={navigation} />;
  if (state.kind === 'tools') return <CoachCodesScreen initial={state.list} navigation={navigation} />;
  return (
    <CodesPage navigation={navigation} stopped={stopped} testID="coach-codes-entry">
      {state.kind === 'loading' ? (
        <Loading label="Loading your codes" />
      ) : (
        <View style={[mealStyles.card, { backgroundColor: sc.bgSurface, borderColor: sc.border }]}>
          <Text style={[typography.body, { color: sc.textPrimary }]} accessibilityRole="alert">{state.message}</Text>
          <PrimaryButton label="Try again" onPress={() => void load()} testID="coach-codes-retry" />
        </View>
      )}
    </CodesPage>
  );
}
