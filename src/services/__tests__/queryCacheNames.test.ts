/**
 * CLIENT-NAME-2-M: the lists the app saves for a quick start (queryClient.ts). An older build saved them as the server
 * sent them, so a list can hold an email address where a name belongs, and a restored list is not read through the name
 * rule again. The new QUERY_CACHE_BUSTER drops such a copy once: the lists are read from the server again. Nothing a
 * person wrote and has not sent is in that copy; those texts have their own places on the phone, and they stay.
 * EXERCISE-LIST-M gave it a new value again: a copy can hold what an outside exercise service sent.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { QueryClient, dehydrate } from '@tanstack/react-query';
import { createIdentityPersistence, persisterKeyForUser, QUERY_CACHE_BUSTER } from '../queryClient';
import { SPACE_OUTBOX_PREFIX } from '../../components/community/space-chat/spaceChatOutbox';
import { CHAT_DRAFT_KEY_PREFIX } from '../../lib/chatDrafts';
import { ACTIVE_WORKOUT_SESSION_KEY_PREFIX } from '../../storage/activeWorkoutSession';
import { AUTOSAVE_MIRROR_KEY_PREFIX } from '../../storage/autosaveMirror';
import { OUTBOX_KEY_PREFIX } from '../messageOutbox';

/** What the builds before this change wrote. */
const OLD = 'tgp-rq-v2-samples';
const KEY = persisterKeyForUser('u1');
const CHAT = ['community', 'space-chat', 'u1', 'c1'];
const CHAT_WITH_ADDRESS = { pages: [{ messages: [{ id: 'm1', sender: { name: 'kim.lee@example.org' } }] }], pageParams: [null] };

const saveCopy = (buster: string) => {
  const from = new QueryClient();
  from.setQueryData(CHAT, CHAT_WITH_ADDRESS);
  return AsyncStorage.setItem(KEY, JSON.stringify({ buster, timestamp: Date.now(), clientState: dehydrate(from) }));
};
async function openApp() {
  const client = new QueryClient();
  const saved = createIdentityPersistence('u1', { client });
  const outcome = await saved.restore();
  saved.retire();
  await saved.drain();
  return { outcome, chat: client.getQueryData(CHAT) };
}

beforeEach(() => AsyncStorage.clear());

it('a copy an older build saved is dropped, so an address in it is never drawn', async () => {
  await saveCopy(OLD);
  expect(await openApp()).toEqual({ outcome: 'empty', chat: undefined });
  expect(await AsyncStorage.getItem(KEY)).toBeNull();
});

it('an answer about an outside exercise, kept by the build before the list was in the app, is gone after the update', async () => {
  const key = ['exercises', 'by-id', '0025'];
  const before = new QueryClient();
  before.setQueryData(key, { id: '0025', name: 'an outside name', gifUrl: 'https://outside.example.com/0025.gif', instructions: ['an outside text'] });
  await AsyncStorage.setItem(KEY, JSON.stringify({ buster: 'tgp-rq-v3-names', timestamp: Date.now(), clientState: dehydrate(before) }));
  const phone = new QueryClient();
  const saved = createIdentityPersistence('u1', { client: phone });
  await saved.restore();
  saved.retire();
  await saved.drain();
  expect(phone.getQueryData(key)).toBeUndefined();
  expect(await AsyncStorage.getItem(KEY)).toBeNull();
});

it('t3: a copy this build saved is used as before', async () => {
  await saveCopy(QUERY_CACHE_BUSTER);
  expect(await openApp()).toEqual({ outcome: 'restored', chat: CHAT_WITH_ADDRESS });
});

it('what a person wrote and has not sent stays on the phone when the old copy goes', async () => {
  const unsent = [
    `${OUTBOX_KEY_PREFIX}u1`, // messages to the coach
    `cache:${SPACE_OUTBOX_PREFIX}u1`, // messages in a space
    `cache:${CHAT_DRAFT_KEY_PREFIX}u1:coach`, // half-typed text
    'tgp.voiceOutbox.v1', // voice notes
    'pending_food_logs_u1', // food, water and weight
    `${ACTIVE_WORKOUT_SESSION_KEY_PREFIX}u1`, // a workout under way
    `${AUTOSAVE_MIRROR_KEY_PREFIX}p1`, // a workout plan being built
  ];
  await Promise.all(unsent.map((k) => AsyncStorage.setItem(k, `kept ${k}`)));
  await saveCopy(OLD);
  expect((await openApp()).outcome).toBe('empty');
  expect(await Promise.all(unsent.map((k) => AsyncStorage.getItem(k)))).toEqual(unsent.map((k) => `kept ${k}`));
});
