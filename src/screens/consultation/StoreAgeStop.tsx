/**
 * StoreAgeStop (AGE-PART-1, #CABO-E78): the under-16 stop screen of the date-of-birth question (prototype 45) for a phone
 * whose store account is under 16 (lib/storeAge). There is no date to change, so that button is not here. The ways out
 * stay and open the real screens; signed out, only Contact support is left. RootNavigator shows it in place of every
 * page, so it has a navigator of its own.
 */
import React from 'react';
import { Text } from 'react-native';
import { DefaultTheme, NavigationContainer } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import OfflineBanner from '../../components/OfflineBanner';
import { Colors } from '../../constants/colors';
import { MIN_CLIENT_AGE } from '../../lib/ageGate';
import { Headline } from '../../ui';
import { ScreenArea } from '../../ui/layout/ScreenArea';
import DataExportScreen from '../settings/DataExportScreen';
import DeleteAccountScreen from '../settings/DeleteAccountScreen';
import { ForestCard, Frame, useConsultationStyles } from './components';
import { type AccountExits, EscapeRow } from './RevealScreens';

function StopPage(exits: AccountExits) {
  const { s } = useConsultationStyles();
  return (
    <Frame look="tiles" testID="store-age-stop">
      <ForestCard>
        <Headline style={s.forestTitle}>{`TGP Fitness is for ages ${MIN_CLIENT_AGE} and up.`}</Headline>
        <Text style={[s.mutedSmall, s.onForestMuted, { marginTop: 12 }]}>{`Your app store account shows an age under ${MIN_CLIENT_AGE}.`}</Text>
      </ForestCard>
      <EscapeRow {...exits} />
    </Frame>
  );
}

const Stack = createNativeStackNavigator();
const theme = { ...DefaultTheme, colors: { ...DefaultTheme.colors, background: Colors.background } };

/** `onSignOut` only for somebody who is signed in. */
export default function StoreAgeStop({ onSignOut }: { onSignOut?: () => void }) {
  return (
    <NavigationContainer theme={theme}>
      <OfflineBanner />
      <ScreenArea>
        <Stack.Navigator screenOptions={{ headerShown: false }}>
          <Stack.Screen name="StoreAgeStop">
            {({ navigation }) =>
              onSignOut ? (
                <StopPage
                  onSignOut={onSignOut}
                  onOpenDataExport={() => navigation.navigate('DataExport')}
                  onOpenDeleteAccount={() => navigation.navigate('DeleteAccount')}
                />
              ) : (
                <StopPage />
              )
            }
          </Stack.Screen>
          <Stack.Screen name="DeleteAccount" component={DeleteAccountScreen} />
          <Stack.Screen name="DataExport" component={DataExportScreen} />
        </Stack.Navigator>
      </ScreenArea>
    </NavigationContainer>
  );
}
