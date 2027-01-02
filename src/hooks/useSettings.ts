import { useState, useEffect, useCallback } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { setHapticsEnabled } from '../ui/haptics/haptics.service';
import { profileApi } from '../services/api';
import { readUserCache } from '../lib/userCache';

// The signed-in client's settings on this phone; signOut() removes it (services/authActions).
export const SETTINGS_KEY = 'gp_client_settings';

export interface ClientSettings {
  unit: 'lbs' | 'kg';
  mealsPerDay: number;
  waterGoalOz: number;
  calorieDisplay: 'net' | 'gross';
  dailyCheckin: boolean;
  mealReminders: boolean;
  fastingAlerts: boolean;
  weeklySummary: boolean;
  hapticsEnabled: boolean;
}

export const DEFAULT_SETTINGS: ClientSettings = {
  unit: 'lbs',
  mealsPerDay: 4,
  waterGoalOz: 100,
  calorieDisplay: 'net',
  dailyCheckin: true,
  mealReminders: true,
  // On by default, like the backend's fasting_enabled: scheduleFastingAlert
  // (utils/notifications.ts) schedules the end-of-fast alert only while this is on.
  fastingAlerts: true,
  weeklySummary: true,
  hapticsEnabled: true,
};

// Every mounted useSettings() sees a save at once (e.g. Water Goal on the Food Log).
const listeners = new Set<(s: ClientSettings) => void>();
// The newest settings of the person signed in. A change builds on these, never on the copy its page held at the tap.
let newest: ClientSettings | null = null;
// Which of these two hold an answer, not the default. Only an answer is kept on the phone, so a later one is still taken.
const ANSWERS = ['waterGoalOz', 'mealsPerDay'] as const;
const known = new Set<keyof ClientSettings>();
/** Written beside the settings since version 13. An older file holds the default as well, so there a default says nothing. */
type Kept = Partial<ClientSettings> & { answersOnly?: true };
const isAnswer = (saved: Kept | null, key: (typeof ANSWERS)[number]) =>
  typeof saved?.[key] === 'number' && (!!saved.answersOnly || saved[key] !== DEFAULT_SETTINGS[key]);
const keep = (s: ClientSettings) => {
  const kept: Kept = { ...s, answersOnly: true };
  ANSWERS.forEach((key) => { if (!known.has(key)) delete kept[key]; });
  return AsyncStorage.setItem(SETTINGS_KEY, JSON.stringify(kept));
};

// Settings > Water goal and Meals per day also save to the profile (water_goal_oz,
// meals_per_day), and the consultation writes the meals there. A phone without one
// of the two saved on it (new install, second phone) takes the profile's instead
// of showing the default. At most one profile read per app session, for both; a
// failed read (offline, signed out) is tried again the next time settings load.
let profileSeed: Promise<ClientSettings | null> | null = null;
// Moved by signOut: a seed started, or a page opened, for the person signing out writes nothing.
let seedEpoch = 0;

const answered = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v) && v > 0;

async function seedFromProfile(epoch: number): Promise<ClientSettings | null> {
  if (!(await readUserCache())) throw new Error('not signed in');
  const res = await profileApi.get();
  const { water_goal_oz: goal, meals_per_day: meals } = (res.data ?? {}) as { water_goal_oz?: unknown; meals_per_day?: unknown };
  const stored = await AsyncStorage.getItem(SETTINGS_KEY);
  const saved: Partial<ClientSettings> = stored ? JSON.parse(stored) : {};
  // What is saved on this phone, also in the meantime, wins.
  const found: Partial<ClientSettings> = {};
  if (answered(goal) && !known.has('waterGoalOz')) found.waterGoalOz = Math.round(goal);
  // Settings' stepper runs from 2 to 6.
  if (answered(meals) && !known.has('mealsPerDay')) found.mealsPerDay = Math.min(6, Math.max(2, Math.round(meals)));
  if (!Object.keys(found).length || epoch !== seedEpoch) return null;
  const next: ClientSettings = { ...(newest ?? { ...DEFAULT_SETTINGS, ...saved }), ...found };
  newest = next;
  ANSWERS.forEach((key) => { if (key in found) known.add(key); });
  await keep(next);
  return next;
}

/**
 * signOut() (services/authActions), before it removes SETTINGS_KEY: the next person on this phone starts from
 * DEFAULT_SETTINGS and her own profile's water goal and meals (a new seed), and haptics go back to the default.
 */
export function resetSettingsAtSignOut(): void {
  seedEpoch += 1;
  profileSeed = null;
  newest = null;
  known.clear();
  setHapticsEnabled(DEFAULT_SETTINGS.hapticsEnabled);
}

export function useSettings() {
  const [settings, setSettings] = useState<ClientSettings>(DEFAULT_SETTINGS);
  const [loaded, setLoaded] = useState(false);
  // LATE-ANSWERS-M: the count this page was opened in. After a sign-out a late answer in it writes, tells and switches nothing.
  const [openedIn] = useState(() => seedEpoch);

  useEffect(() => {
    loadSettings();
    listeners.add(setSettings);
    return () => {
      listeners.delete(setSettings);
    };
  }, []);

  const loadSettings = async () => {
    try {
      const stored = await AsyncStorage.getItem(SETTINGS_KEY);
      if (openedIn !== seedEpoch) return;
      const saved: Partial<ClientSettings> | null = stored ? JSON.parse(stored) : null;
      ANSWERS.forEach((key) => { if (isAnswer(saved, key)) known.add(key); });
      const hasBoth = ANSWERS.every((key) => known.has(key));
      if (saved) {
        const parsed: ClientSettings = { ...DEFAULT_SETTINGS, ...saved };
        newest ??= parsed;
        setSettings(parsed);
        // Sync haptics service with persisted preference on load
        setHapticsEnabled(parsed.hapticsEnabled);
      }
      if (!hasBoth && !profileSeed) {
        profileSeed = seedFromProfile(seedEpoch);
        void profileSeed.then(
          (seeded) => { if (seeded) listeners.forEach((notify) => notify(seeded)); },
          () => { profileSeed = null; },
        );
      }
    } catch {
      if (openedIn !== seedEpoch) return;
      await AsyncStorage.removeItem(SETTINGS_KEY);
      setSettings(DEFAULT_SETTINGS);
    } finally {
      setLoaded(true);
    }
  };

  const saveSettings = useCallback(async (updated: ClientSettings) => {
    if (openedIn !== seedEpoch) return;
    newest = updated;
    setSettings(updated);
    listeners.forEach((notify) => notify(updated));
    await keep(updated);
  }, [openedIn]);

  const updateSetting = useCallback(
    <K extends keyof ClientSettings>(key: K, value: ClientSettings[K]) => {
      if (openedIn !== seedEpoch) return;
      const updated = { ...(newest ?? settings), [key]: value };
      known.add(key);
      saveSettings(updated);
      // Keep HapticService in sync whenever hapticsEnabled is toggled
      if (key === 'hapticsEnabled') {
        setHapticsEnabled(value as boolean);
      }
    },
    [settings, saveSettings, openedIn],
  );

  return { settings, loaded, saveSettings, updateSetting };
}
