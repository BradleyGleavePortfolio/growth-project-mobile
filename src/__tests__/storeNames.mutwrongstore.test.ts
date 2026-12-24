jest.mock('../utils/storeName', () => jest.requireActual('../utils/storeName.mutwrongstore'));
/**
 * STORE-ROWS-M (Apple 2.3.10): a line that sends a person to a store names the store of the phone in hand, never the
 * other one. The words around the name are the approved ones, letter for letter.
 */
import { Platform } from 'react-native';
import { AI_CONSENT_SHEET_COPY } from '../components/ai/AiConsentSheet';
import { SUPPORT_EMAIL } from '../constants/support';
import { localDunningError } from '../entitlements/dunning/dunningErrorCopy';

const realOS = Platform.OS;
afterEach(() => Object.defineProperty(Platform, 'OS', { configurable: true, value: realOS }));

it.each([
  ['ios', 'the App Store', /Google|Play|Android/i],
  ['android', 'Google Play', /App Store|Apple|iPhone/i],
])('%s: both lines say %s alone', (os, store, foreign) => {
  Object.defineProperty(Platform, 'OS', { configurable: true, value: os });
  const card = localDunningError('CARD_SHEET_UNAVAILABLE').message.split(' Reference: ')[0]; // each failure adds its own reference
  expect(AI_CONSENT_SHEET_COPY.updateApp).toBe(
    `The wording for this choice has changed since this version of the app. Update the app from ${store}, then allow AI help.`,
  );
  expect(card).toBe(
    `This version of the app cannot open the card form. Update the app from ${store}, then tap Update card again. If you are on the latest version, email ${SUPPORT_EMAIL}.`,
  );
  for (const line of [AI_CONSENT_SHEET_COPY.updateApp, card]) expect(line).not.toMatch(foreign);
});
