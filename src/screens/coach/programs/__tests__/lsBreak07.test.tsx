/** LS-1178 round 2, a break of its own: a word grows without an end. The page's own suite has to go red on it. */
jest.mock("../ProgramEditorScreen", () => jest.requireActual("../lsBreak07"));
import "./programPageStyleC.test";
