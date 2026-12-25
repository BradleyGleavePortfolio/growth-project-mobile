/** LS-1178 round 2, a break of its own: every new server version takes the answer away. The page's own suite has to go red on it. */
jest.mock("../ProgramFormScreen", () => jest.requireActual("../lsBreak13"));
import "./programPageStyleC.test";
