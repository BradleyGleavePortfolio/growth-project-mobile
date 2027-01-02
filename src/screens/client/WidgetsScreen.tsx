import React, { useCallback, useState } from 'react';
import { Alert } from 'react-native';
import { useNavigation, NavigationProp, ParamListBase } from '@react-navigation/native';
import { openFood } from '../../navigation/openFood';

import FadeInView from '../../components/FadeInView';
import { PHYSICIAN_LINE } from '../../components/workout/PhysicianStart';
import { fastingApi } from '../../services/api';
import { useCurrentUser } from '../../hooks/useCurrentUser';
import { usePhysicianOk } from '../../hooks/usePhysicianOk';
import { scheduleFastEndAlert } from '../../utils/fastingAlert';
import { Screen } from '../../ui';
import {
  StyleCGroup, StyleCRow, StyleCSection, StyleCYouBar, StyleCYouBody, StyleCYouMasthead, styleCYouContent,
} from '../../ui/layout/StyleCYouPage';
import { errorStatus } from '../../types/common';

// Wave 5b: WidgetsScreen reduced to the actions that actually work today.
// Per the no-placeholder doctrine, "Coming Soon" widgets, wearables and
// barcode-scanner stubs are removed from the shipped surface. They will
// return when there's a real implementation behind them.

type QuickActionId = 'quick-log' | 'start-fast';

interface QuickAction {
  id: QuickActionId;
  title: string;
  description: string;
  icon: string;
}

const QUICK_ACTIONS: QuickAction[] = [
  {
    id: 'quick-log',
    title: 'Quick log',
    description: 'Open the food log',
    icon: 'add-circle-outline',
  },
  {
    id: 'start-fast',
    title: 'Start fast',
    description: 'Begin a 16:8 fasting session',
    icon: 'play-circle-outline',
  },
];

const DEFAULT_FAST_PROTOCOL = '16:8';

export default function WidgetsScreen() {
  const navigation = useNavigation<NavigationProp<ParamListBase>>();
  const [startingFast, setStartingFast] = useState(false);
  const currentUser = useCurrentUser();
  // FAST-OK (#CABO-E86): no fast starts before the physician's OK; "I have the OK" and a fast that runs are on the Fasting page.
  const { waits } = usePhysicianOk();

  const handleStartFast = useCallback(async () => {
    if (startingFast) return;
    if (waits) {
      navigation.navigate('Fast');
      return;
    }
    Alert.alert(
      'Start 16:8 fast',
      'Begin a 16-hour fast now? Your fasting timer will start immediately.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Start',
          onPress: async () => {
            setStartingFast(true);
            try {
              await fastingApi.start({ protocol: DEFAULT_FAST_PROTOCOL });
              // Same end alert as a fast started on the Fasting screen.
              if (currentUser) {
                const hours = Number(DEFAULT_FAST_PROTOCOL.split(':')[0]);
                await scheduleFastEndAlert(currentUser.id, hours);
              }
              navigation.navigate('Fast');
            } catch (err: unknown) {
              const status = errorStatus(err);
              const message = status === 400 || status === 409
                ? 'A fast is already running. Open Fasting to see it.'
                : 'The fast did not start. Check the connection and try again.';
              Alert.alert('Could not start fast', message);
            } finally {
              setStartingFast(false);
            }
          },
        },
      ],
    );
  }, [startingFast, waits, navigation, currentUser]);

  const handlePress = useCallback(
    (id: QuickActionId) => {
      if (id === 'start-fast') {
        handleStartFast();
        return;
      }
      if (id === 'quick-log') {
        openFood(navigation);
      }
    },
    [navigation, handleStartFast],
  );

  return (
    <Screen edges={['top']} contentStyle={styleCYouContent} header={<StyleCYouBar onBack={() => navigation.goBack()} />}>
      <StyleCYouMasthead title="Shortcuts" />
      <StyleCYouBody>
        <FadeInView>
          <StyleCSection title="Quick actions" heading={false}>
            <StyleCGroup>
              {QUICK_ACTIONS.map((action) => (
                <StyleCRow key={action.id} icon={action.icon} label={action.title} detail={action.id === 'start-fast' && waits ? PHYSICIAN_LINE : action.description}
                  onPress={() => handlePress(action.id)} busy={action.id === 'start-fast' && startingFast} />
              ))}
            </StyleCGroup>
          </StyleCSection>
        </FadeInView>
      </StyleCYouBody>
    </Screen>
  );
}
