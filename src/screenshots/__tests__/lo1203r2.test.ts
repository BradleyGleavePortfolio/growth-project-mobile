/** Seat LO, round 2 of growth-project-mobile#1203: what a road walked again finds on the phone. Not for the pull request. */
import * as Notifications from 'expo-notifications';
import { DEMO_USER } from '../fixtures';
import { seedDemoUser } from '../seed';
import { keepUnsent, unsentAt } from '../../lib/chatDrafts';
import { cacheStorage } from '../../storage/mmkv';
import { answerPushPriming, shouldOfferPushPriming } from '../../tutorial/pushPriming';

const mode = process.env.EXPO_PUBLIC_SCREENSHOT_MODE;
beforeAll(() => { process.env.EXPO_PUBLIC_SCREENSHOT_MODE = '1'; });
afterAll(() => { if (mode === undefined) delete process.env.EXPO_PUBLIC_SCREENSHOT_MODE; else process.env.EXPO_PUBLIC_SCREENSHOT_MODE = mode; });

it('A7: a failed send kept with its key is gone from the phone as well', async () => {
  await keepUnsent(DEMO_USER.id, 'dm:x', { text: 'Tell me how the knees feel', key: 'k1' });
  expect((await unsentAt(DEMO_USER.id, 'dm:x'))?.text).toBe('Tell me how the knees feel');
  await seedDemoUser('client');
  expect((await cacheStorage.getAllKeys()).filter((key) => key.startsWith('chat_draft_'))).toEqual([]);
});

it('A8: the tour walked again after its last press is asked about notices again', async () => {
  jest.spyOn(Notifications, 'getPermissionsAsync').mockResolvedValue({ status: 'undetermined', canAskAgain: true } as never);
  await seedDemoUser('client');
  expect(await shouldOfferPushPriming(DEMO_USER.id)).toBe(true);
  await answerPushPriming(DEMO_USER.id, false);
  await seedDemoUser('client');
  expect(await shouldOfferPushPriming(DEMO_USER.id)).toBe(true);
});
