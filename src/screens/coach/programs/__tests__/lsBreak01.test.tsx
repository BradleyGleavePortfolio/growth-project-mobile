/** LS-1178 round 2, a break of its own: both words always beside. The page's own suite has to go red on it. */
jest.mock("../ProgramEditorScreen", () => jest.requireActual("../lsBreak01"));
import "./programPageStyleC.test";
