/**
 * @jest-environment ./src/__tests__/helpers/phoneZone.cjs
 * @jest-environment-options {"tz": "Asia/Kolkata"}
 *
 * WEIGH-IN-NOW-M: every case of weighInNow.test.tsx on a phone in Kolkata, where the hours turn at half past in UTC.
 */
import './weighInNow.test';
