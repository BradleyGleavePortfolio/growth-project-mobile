import React from 'react';
import { registerRootComponent } from 'expo';
import { useFonts, Inter_400Regular, Inter_500Medium, Inter_600SemiBold, Inter_700Bold } from '@expo-google-fonts/inter';
import { CormorantGaramond_400Regular, CormorantGaramond_500Medium, CormorantGaramond_600SemiBold, CormorantGaramond_700Bold } from '@expo-google-fonts/cormorant-garamond';
import { SafeAreaInsetsContext, SafeAreaFrameContext } from 'react-native-safe-area-context';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { NavigationContainer } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { ThemeProvider } from '../theme/ThemeProvider';
import api, { coachApi } from '../services/api';
import { useCoachStore } from '../store/coachStore';
import NewScreen from '../screens/coach/ClientDetailScreen';
import OldScreen from '../screens/coach/ClientDetailOldLs';

const q = new URLSearchParams(window.location.search);
const set = (name: string, w: number[], r: number[], extra = {}) => ({ id: name, exercise_name: name, sets_completed: w.length, weight_per_set: w, reps_per_set: r, notes: '', plan_assignment_id: 'd', ...extra });
const NOTE = 'Knee pain on squats, I stopped the third set early.';
const LONG = 'Slow start today. The first sets were fine, then the right shoulder pinched each time the bar came down.\n\nI dropped ten pounds and it went away. Could the press be swapped until Monday? Next week I travel, so there is only a hotel gym with dumbbells up to fifty, and I will train on Tuesday and Friday in place of Monday and Thursday. '.repeat(3).slice(0, 999) + '.';
const row = (extra: object, exNote = '') => ({ id: 'w', workout_name: 'Lower A', date: '2026-12-21T00:00:00.000Z', created_at: '2026-12-21T18:00:00.000Z', duration_minutes: 52, notes: '',
  exercises: [set('Back squat', [185, 195, 205], [8, 6, 5], { notes: exNote }), set('Leg press', [270, 270, 270], [12, 12, 10])], ...extra });
const STATES: Record<string, object[]> = {
  both: [row({ post_rpe: 9, post_notes: NOTE })],
  rating: [row({ post_rpe: 10, post_notes: null })],
  note: [row({ post_rpe: null, post_notes: LONG })],
  three: [row({ post_rpe: 9, post_notes: NOTE, notes: 'Trained at the hotel gym.' }, 'Belt on for the last set.')],
  none: [row({ post_rpe: null, post_notes: null })],
  two: [row({ post_rpe: 9, post_notes: NOTE }), { ...row({ post_rpe: 3, post_notes: 'Easy, could add weight.' }), id: 'w2', created_at: '2026-12-21T09:00:00.000Z' }],
};
api.defaults.adapter = async (config) => { throw Object.assign(new Error('Network Error'), { config }); };
Object.assign(coachApi, {
  getClientSummary: async () => ({ data: { client_name: 'Robin Vale', profile: null, today: {}, open_safety_alert: null, weight_logs: [], recent_workouts: STATES[q.get('s') ?? 'both'], recent_assignments: [] } }),
  getClientTimeline: async () => ({ data: { meals: [], workouts: [], weights: [], checkIns: [] } }),
  getClientWeek: async () => ({ data: { week_start: '2026-12-21', today: '2026-12-24', assignments: [] } }),
  getClients: async () => ({ data: [{ id: 'c', name: 'Robin Vale', role: 'student', archived_at: null }] }),
});
void useCoachStore;
const Stack = createNativeStackNavigator();
const Screen = (q.get('v') === 'old' ? OldScreen : NewScreen) as React.ComponentType<object>;
const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
const insets = { top: 47, bottom: 34, left: 0, right: 0 };
function Root() {
  const [ok] = useFonts({ Inter_400Regular, Inter_500Medium, Inter_600SemiBold, Inter_700Bold, CormorantGaramond_400Regular, CormorantGaramond_500Medium, CormorantGaramond_600SemiBold, CormorantGaramond_700Bold });
  if (!ok) return null;
  return (
    <SafeAreaFrameContext.Provider value={{ x: 0, y: 0, width: window.innerWidth, height: window.innerHeight }}>
      <SafeAreaInsetsContext.Provider value={insets}>
        <QueryClientProvider client={client}>
          <ThemeProvider>
            <NavigationContainer>
              <Stack.Navigator screenOptions={{ headerShown: false }}>
                <Stack.Screen name="ClientDetail" component={Screen as never} initialParams={{ clientId: 'c', clientName: 'Robin Vale', initialTab: 'workouts' } as never} />
              </Stack.Navigator>
            </NavigationContainer>
          </ThemeProvider>
        </QueryClientProvider>
      </SafeAreaInsetsContext.Provider>
    </SafeAreaFrameContext.Provider>
  );
}
registerRootComponent(Root);
