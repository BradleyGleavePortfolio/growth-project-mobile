/** LS-1178 round 2, a break of its own: the old answer stays under a choice. The page's own suite has to go red on it. */
jest.mock("../ProgramFormScreen", () => jest.requireActual("../lsBreak12"));
import "./programPageStyleC.test";
