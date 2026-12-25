/** LS-1178 round 2, a break of its own: the row of days stays in the margin. The page's own suite has to go red on it. */
jest.mock("../ProgramEditorScreen", () => jest.requireActual("../lsBreak08"));
import "./programPageStyleC.test";
