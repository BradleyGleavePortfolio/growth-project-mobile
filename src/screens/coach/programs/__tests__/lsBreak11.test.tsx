/** LS-1178 round 2, a break of its own: the notice is not brought into sight. The page's own suite has to go red on it. */
jest.mock("../ProgramEditorScreen", () => jest.requireActual("../lsBreak11"));
import "./programPageStyleC.test";
