import { Linking } from 'react-native';

/** Mail apps on an iPhone, by the address that opens each at its list of mail. Nothing about the person is in it. */
const APPLE = 'message://';
const GMAIL = 'googlegmail://';
const OUTLOOK = 'ms-outlook://';
const YAHOO = 'ymail://';
const OWN: readonly [RegExp, string][] = [
  [/@(?:gmail|googlemail)\./i, GMAIL],
  [/@(?:outlook|hotmail|live|msn)\./i, OUTLOOK],
  [/@(?:yahoo|ymail|rocketmail)\./i, YAHOO],
];

/**
 * Opens the mail app of this iPhone: the one that belongs to the address when it is there, else Mail, else another one. False
 * when none opened. Not for Android: there an inbox opens only through a part of the phone that Linking does not reach.
 */
export async function openMailApp(email: string): Promise<boolean> {
  const own = OWN.find(([domain]) => domain.test(email))?.[1];
  for (const app of new Set([own ?? APPLE, APPLE, GMAIL, OUTLOOK, YAHOO])) {
    try {
      await Linking.openURL(app);
      return true;
    } catch {
      // Not on this phone: the next one.
    }
  }
  return false;
}
