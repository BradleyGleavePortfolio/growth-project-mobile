/**
 * AgeCheckScreen (AGEGATE16, owner ruling #C8-UNDER18-B): a client who
 * reached the app without a date of birth on file (an earlier build's setup,
 * or any way in that skipped the consultation) is asked once before
 * entering. It is the consultation's own B2 question ("When were you born?")
 * and, under 16, its calm final stop screen (prototype 45), so there is no
 * new wording. The chapter eyebrow is left off: this is not a chapter.
 * Continue saves only the date of birth (PUT /profile, the same field the
 * consultation fills) and opens the app; under 16 nothing is saved.
 * FIXAGE R4: the question and the stop screen keep the ways out every
 * refused client has (the consultation's escape row, and the payment
 * lockout's data and deletion rows, which open the real screens).
 * AGE-RECORD-M: a save can be answered up to 30 s later. By then this phone may hold another account, or none: such an
 * answer writes nothing, says nothing and opens nothing.
 * PROFILE-SAVE-M: a failed read of this phone looks the same while the step stands, so the next tap on Continue tries
 * again, and reads whose record it is first.
 */
import React, { useMemo, useRef, useState } from 'react';
import { Alert } from 'react-native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import QuestionScreen from './QuestionScreen';
import { type AccountExits as Exits, EscapeRow } from './RevealScreens';
import { AccountAndSupport } from './AccountAndSupport';
import DeleteAccountScreen from '../settings/DeleteAccountScreen';
import DataExportScreen from '../settings/DataExportScreen';
import { screenById } from '../../lib/consultation/definitions';
import type { Answers, ScreenDef } from '../../lib/consultation/types';
import { profileApi } from '../../services/api';
import { patchUserCache, readUserCache, readUserCacheSync } from '../../lib/userCache';
import { errorMessage } from '../../types/common';
import { HapticService } from '../../ui/haptics/haptics.service';
import { logger } from '../../utils/logger';
import { settleAgeConfirmation } from '../../lib/ageGate';

const AGE_SCREEN: ScreenDef = { ...(screenById('B2') as ScreenDef), eyebrow: undefined };

export default function AgeCheckScreen({ onConfirmed, ...exits }: { onConfirmed: () => void } & Exits) {
  const [answers, setAnswers] = useState<Answers>({});
  const now = useMemo(() => new Date(), []);
  const saving = useRef(false);

  const save = async (patch?: Answers) => {
    const dob = patch?.B2;
    if (typeof dob !== 'string' || saving.current) return;
    saving.current = true;
    const who = readUserCacheSync() ?? (await readUserCache());
    const held = () => {
      const now = readUserCacheSync();
      return who !== null && now !== null && now.id === who.id;
    };
    try {
      await profileApi.update({ date_of_birth: dob });
    } catch (err) {
      saving.current = false;
      if (!held()) return;
      HapticService.error();
      Alert.alert(
        "Couldn't save",
        errorMessage(err, 'Profile changes were not saved. Check the connection and try again.'),
      );
      return;
    }
    if (!held()) {
      saving.current = false;
      return;
    }
    try {
      await patchUserCache({ profile: { date_of_birth: dob } });
    } catch (err) {
      // RootNavigator reads it from the server instead.
      logger.warn('AgeCheckScreen', 'date of birth not cached', err);
    }
    if (!held()) {
      saving.current = false;
      return;
    }
    HapticService.success();
    // FIXAGE R3: requests refused for age while this was open are sent again.
    settleAgeConfirmation(true);
    onConfirmed();
  };

  return (
    <QuestionScreen
      screen={AGE_SCREEN}
      answers={answers}
      progress={null}
      ctx={{}}
      now={now}
      onAnswer={(key, value) => setAnswers((a) => ({ ...a, [key]: value }))}
      onNext={(patch) => void save(patch)}
      onBack={null}
      onFinishLater={null}
      escape={(stopped) =>
        stopped ? <EscapeRow {...exits} /> : <AccountAndSupport {...exits} />
      }
    />
  );
}

const AgeStack = createNativeStackNavigator();

/** RootNavigator's age step: the question plus the two account screens it opens. */
export function AgeCheckNavigator({ onConfirmed, onSignOut }: { onConfirmed: () => void; onSignOut: () => void }) {
  return (
    <AgeStack.Navigator
      screenOptions={{ headerShown: false }}
      // NAME-ASK-3-M: an account page still open over the name question comes along (that stack has the same screen
      // names), but alone: the step goes under it, so its Go back finds the step.
      screenListeners={({ navigation }) => ({
        focus: () => {
          const { routes } = navigation.getState();
          if (routes[0].name !== 'AgeCheck') navigation.reset({ index: routes.length, routes: [{ name: 'AgeCheck' }, ...(routes as { name: string }[])] });
        },
      })}
    >
      <AgeStack.Screen name="AgeCheck">
        {({ navigation }) => (
          <AgeCheckScreen
            onConfirmed={onConfirmed}
            onSignOut={onSignOut}
            onOpenDataExport={() => navigation.navigate('DataExport')}
            onOpenDeleteAccount={() => navigation.navigate('DeleteAccount')}
          />
        )}
      </AgeStack.Screen>
      <AgeStack.Screen name="DeleteAccount" component={DeleteAccountScreen} />
      <AgeStack.Screen name="DataExport" component={DataExportScreen} />
    </AgeStack.Navigator>
  );
}
