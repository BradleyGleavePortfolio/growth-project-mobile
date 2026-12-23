/**
 * LS round 2 on growth-project-mobile#1163, in the phone's own layout engine (src/testSupport/phoneScreen.ts, taken byte for byte
 * from alm/phone-layout-2-m).
 * B1: the number of clients takes room from the name. A program's name is whole while nobody has the program, and loses its end
 * ("Phase 1") as soon as one client is on it. Main shows each of these names whole.
 * C1: a name in capitals is broken by letters beside the number.
 */
import React from "react";
import { screen } from "@testing-library/react-native";
import * as P from "./ls1163Page";
jest.mock("../../../../services/api", () => ({
  __esModule: true,
  default: { get: (url: string, config?: { params?: Record<string, string> }) => (jest.requireActual("./ls1163Page") as typeof P).mockGet(url, config) },
  coachApi: { getClients: async () => ({ data: [] }) },
}));
jest.mock("../../../../services/sentry", () => ({ captureError: jest.fn() }));
jest.mock("@expo/vector-icons", () => {
  const { Text: Letter } = jest.requireActual("react-native");
  return { Ionicons: ({ size = 24 }: { size?: number }) => <Letter allowFontScaling={false} style={{ fontFamily: "ionicons", fontSize: size }}>{"\uf100"}</Letter> };
});
jest.mock("../../../../components/coach/ai-entry/useAiEntryStatus", () => ({ useAiEntryStatus: () => ({ visible: true }) }));
jest.mock("../../../../config/featureFlags", () => {
  const actual = jest.requireActual("../../../../config/featureFlags");
  return { ...actual, featureFlags: { ...actual.featureFlags, mealPlansV2: true, mwbAutosave: true, coachLessons: false } };
});
import ProgramsLibraryScreen from "../ProgramsLibraryScreen";

jest.setTimeout(120_000); // the engine is built once, by the first case
let client = P.newClient();
beforeEach(() => { client = P.newClient(); Object.assign(P.mockServer, { programs: [], saved: [], goals: ["Strength"], fail: null, failFrom: 0, hold: null, asked: [] }); });
afterEach(() => client.clear());

const show = async (names: string[], clients: number, size: string, text: number) => {
  P.mockServer.programs = names.map((name) => P.program({ name, id: name, assigned_count: clients }));
  await P.open(ProgramsLibraryScreen, client, size, text);
  const { all } = P.lay();
  await screen.unmount();
  client.clear();
  return all;
};

const PHASES = [1, 2, 3].map((n) => `Strength and Conditioning, Phase ${n}`);
it.each([["375x667", 1], ["360x640", 1], ["390x844", 1.15]] as const)("B1: on a phone of %s with text at %f the phases of a program can be told apart, with 12 clients on each as with none", async (size, text) => {
  expect(P.cut(await show(PHASES, 0, size, text))).toEqual([]); // whole while nobody has it
  expect(P.cut(await show(PHASES, 12, size, text))).toEqual([]);
});

it.each([["360x640", 1], ["390x844", 1.3]] as const)("C1: on a phone of %s with text at %f no name in capitals is broken by letters beside the number", async (size, text) => {
  expect(P.broken(await show(["STRENGTHENING", "WEIGHTLIFTING"], 0, size, text))).toEqual([]);
  expect(P.broken(await show(["STRENGTHENING", "WEIGHTLIFTING"], 12, size, text))).toEqual([]);
});
