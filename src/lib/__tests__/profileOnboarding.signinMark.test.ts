/**
 * SIGNIN-MARK-FOLLOWUP-M (LS-1093 C2, LS-1091-MU C1): one account's sign-in read never reaches another account that
 * became the cached one while it was out. The real lib/profileOnboarding and lib/userCache; only the network is mocked.
 */
const mockMe = jest.fn();
jest.mock("../../services/api", () => ({ authApi: { me: () => mockMe() } }));

import AsyncStorage from "@react-native-async-storage/async-storage";
import { prefsStorage } from "../../storage/mmkv";
import { clearUserCache, readUserCache, setUserCache } from "../userCache";
import { onboardingDoneKey, refreshCachedProfile, restoreOnboardingDoneAtSignIn } from "../profileOnboarding";

const A = { id: "client-A", email: "ana.mail.test", role: "student" as const, name: "Ana" };
const B = { id: "client-B", email: "ben.mail.test", role: "student" as const, name: "Ben" };
const DONE = { onboardingCompleted: true, current_weight_lbs: 150 };

/** A's GET /auth/me stays out until `answer` is called. */
function readOut() {
  let answer: (profile: object) => void = () => undefined;
  mockMe.mockReturnValueOnce(
    new Promise((resolve) => {
      answer = (profile) => resolve({ data: { ...A, profile } });
    }),
  );
  return { answer: (profile: object) => answer(profile) };
}

beforeEach(async () => {
  mockMe.mockReset();
  await clearUserCache();
  await AsyncStorage.clear();
});
afterEach(() => {
  jest.restoreAllMocks();
});

it("the cache became another account's during the read: its profile is untouched and nothing is returned", async () => {
  await setUserCache(A);
  const read = readOut();
  const refreshed = refreshCachedProfile(A.id);
  await setUserCache(B);
  read.answer(DONE);
  await expect(refreshed).resolves.toBeNull();
  expect(await readUserCache()).toEqual(B);
});

it("another account cached while the read's profile is being saved: its profile is never returned as this account's", async () => {
  await setUserCache(A);
  const read = readOut();
  let saved: () => void = () => undefined;
  const set = jest.spyOn(prefsStorage, "set").mockImplementationOnce(
    () =>
      new Promise<void>((resolve) => {
        saved = resolve;
      }),
  );
  const restored = restoreOnboardingDoneAtSignIn(A);
  read.answer({ onboardingCompleted: false });
  while (set.mock.calls.length === 0) await new Promise((r) => setImmediate(r));
  await setUserCache({ ...B, profile: { onboardingCompleted: true } });
  saved();
  await restored;
  expect(await AsyncStorage.getItem(onboardingDoneKey(A.id))).toBeNull();
  expect(await AsyncStorage.getItem(onboardingDoneKey(B.id))).toBeNull();
});

it("a sign-in overtaken by another account writes its own mark only, never the phone's shared flag", async () => {
  await AsyncStorage.setItem(onboardingDoneKey(A.id), "true");
  await setUserCache(A);
  const read = readOut();
  const restored = restoreOnboardingDoneAtSignIn(A);
  await setUserCache(B);
  read.answer(DONE);
  await restored;
  expect(await AsyncStorage.getItem("onboarding_complete")).toBeNull();
  expect(await AsyncStorage.getItem(onboardingDoneKey(A.id))).toBe("true");
  expect(await AsyncStorage.getItem(onboardingDoneKey(B.id))).toBeNull();
});
