/** LS-1178 round 2, a break of its own: the kept place stays. The page's own suite has to go red on it. */
jest.mock("../ProgramEditorScreen", () => jest.requireActual("../lsBreak04"));
import "./programPageStyleC.test";
