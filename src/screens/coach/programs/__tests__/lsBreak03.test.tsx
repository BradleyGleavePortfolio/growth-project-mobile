/** LS-1178 round 2, a break of its own: the line counts the whole phone. The page's own suite has to go red on it. */
jest.mock("../ProgramEditorScreen", () => jest.requireActual("../lsBreak03"));
import "./programPageStyleC.test";
