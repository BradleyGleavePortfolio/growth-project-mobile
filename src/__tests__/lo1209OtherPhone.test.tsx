import React from 'react';
import fs from 'fs';
import { Platform } from 'react-native';
import { render, screen } from '@testing-library/react-native';
jest.mock('../theme/useTheme', () => ({ useTheme: () => ({ semanticColors: jest.requireActual('../theme/tokens').lightTokens }) }));
jest.mock('@expo/vector-icons', () => ({ Ionicons: () => null }));
jest.mock('../screens/client/wearables/cards/ActivityBars', () => () => null);
import HealthFitnessEmptyState from '../screens/client/wearables/empty/HealthFitnessEmptyState';
it('TODAY, outside the change: a coach on an iPhone reads "Health Connect" on a client with no health data, and Trust names Android', async () => {
  Object.defineProperty(Platform, 'OS', { configurable: true, value: 'ios' });
  await render(<HealthFitnessEmptyState tone="warm" reduceMotion />);
  expect(screen.getByText(/When your client connects Apple Health or Health Connect/)).toBeTruthy();
  expect(fs.readFileSync('src/screens/TrustCenterScreen.tsx', 'utf8')).toContain('text="Authentication tokens use iOS Keychain or Android Keystore-backed secure storage."');
});
