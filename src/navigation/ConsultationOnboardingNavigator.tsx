/**
 * ConsultationOnboardingNavigator: mounts the consultation onboarding for
 * every new client, coached or coachless (B14, owner decisions 27-28; see
 * RootNavigator). It replaces the lean flow entirely, including the lean
 * flow's skip-to-finish path: the consultation can only finish through
 * POST /me/onboarding/complete. An older server that cannot finish it for
 * this client (409 not_attached / clinic_not_configured) gets the calm
 * server state with Try again (prototype 44), never a dead end.
 *
 * After "Show me around" (Opus B-05): the consultation replaces the Day-1
 * flow and the Day-1 win, so this marks onboarding done locally and in the
 * cached profile (backend #607 complete sets `onboardingCompleted` on the
 * server), and RootNavigator skips the Day-1 and Day-1 win gates while the
 * flag is on. The client lands in the app with Roman's tutorial pending
 * (queued by ConsultationFlow.finish via startClientTutorial).
 *
 * AGEDELETE (App Store 5.1.1(v)): a stack, so the under-16 stop and paused
 * screens open the real Download my data and Delete my account screens, as
 * the age step does (AgeCheckNavigator).
 */
import React, { useCallback } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { useCurrentUser } from '../hooks/useCurrentUser';
import ConsultationFlow from '../screens/consultation/ConsultationFlow';
import DeleteAccountScreen from '../screens/settings/DeleteAccountScreen';
import DataExportScreen from '../screens/settings/DataExportScreen';
import type { CompleteOnboardingResponse } from '../api/consultationApi';
import { authEvents } from '../utils/authEvents';
import { logger } from '../utils/logger';
import { patchUserCache } from '../lib/userCache';
import { signOut } from '../services/authActions';
import { firstNameFor } from '../utils/userName';

const Stack = createNativeStackNavigator();

export default function ConsultationOnboardingNavigator() {
  const user = useCurrentUser();

  const onFinished = useCallback(async (_result: CompleteOnboardingResponse) => {
    try {
      await AsyncStorage.setItem('onboarding_complete', 'true');
      // PROFILE-TRUE-M: the copy here may be older than the food answer just given (a sign-up paused and picked up
      // again), so the list counts as not answered until the server's own row is on the phone. Never None for Nuts.
      await patchUserCache({ profile: { onboardingCompleted: true, dietary_restrictions: null } });
    } catch (err) {
      logger.warn('ConsultationOnboarding', 'could not store completion flag', err);
    }
    authEvents.emit();
  }, []);

  // Wait for the cached user so local resume state is keyed to the right id.
  if (!user) return null;

  return (
    <Stack.Navigator screenOptions={{ headerShown: false }}>
      <Stack.Screen name="Consultation">
        {({ navigation }) => (
          <ConsultationFlow
            userId={user.id}
            // CLIENT-NAME-M: no first name for an address or its part before the at sign (userName.ts): "Good morning."
            firstName={firstNameFor(user)}
            coachName={null}
            coachless={!user.coach_id}
            onFinished={onFinished}
            onSignOut={() => void signOut(user.id)}
            onOpenDataExport={() => navigation.navigate('DataExport')}
            onOpenDeleteAccount={() => navigation.navigate('DeleteAccount')}
          />
        )}
      </Stack.Screen>
      <Stack.Screen name="DeleteAccount" component={DeleteAccountScreen} />
      <Stack.Screen name="DataExport" component={DataExportScreen} />
    </Stack.Navigator>
  );
}
