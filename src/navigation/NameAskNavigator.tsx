/**
 * NAME-ASK-2-M: RootNavigator's name question and the two account screens its way out opens, as the age step has them
 * (screens/consultation/AgeCheckScreen, AgeCheckNavigator).
 */
import React from 'react';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import NameAskScreen from '../screens/auth/NameAskScreen';
import DeleteAccountScreen from '../screens/settings/DeleteAccountScreen';
import DataExportScreen from '../screens/settings/DataExportScreen';
import { deletionScheduledThisSession } from '../services/deletionSchedule';

const Stack = createNativeStackNavigator();

type Props = { onDone: () => void; onSignOut: () => void; offline: boolean };

export default function NameAskNavigator({ onDone, onSignOut, offline }: Props) {
  // An account on its way to deletion is never asked for a name (lib/nameAsk lacksName): back from there, go on.
  const focus = () => {
    if (deletionScheduledThisSession()) onDone();
  };
  return (
    <Stack.Navigator screenOptions={{ headerShown: false }}>
      <Stack.Screen name="NameAsk" listeners={{ focus }}>
        {({ navigation }) => (
          <NameAskScreen
            onDone={onDone}
            offline={offline}
            onSignOut={onSignOut}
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
