/** LS-1178 round 2, a break of its own: the notice moves the page whenever it is laid out. The page's own suite has to go red on it. */
jest.mock("../ProgramEditorScreen", () => jest.requireActual("../lsBreak05"));
import "./programPageStyleC.test";
