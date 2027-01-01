import * as Application from 'expo-application';
import Constants from 'expo-constants';

/** The app's name and the version that is installed, for the foot of You and Settings: what the store calls it, never typed by hand. */
export const appVersionLine = (): string => `TGP Fitness v${Application.nativeApplicationVersion ?? Constants.expoConfig?.version ?? '1.0.0'}`;
