/** LS-1178 round 2, a break of its own: the line goes to its very end. The page's own suite has to go red on it. */
jest.mock("../ProgramEditorScreen", () => jest.requireActual("../lsBreak09"));
import "./programPageStyleC.test";
