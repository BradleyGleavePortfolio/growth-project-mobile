/** LS-1178 round 2, a break of its own: a word is read to a screen reader. The page's own suite has to go red on it. */
jest.mock("../ProgramEditorScreen", () => jest.requireActual("../lsBreak02"));
import "./programPageStyleC.test";
