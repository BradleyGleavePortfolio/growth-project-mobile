/** LS-1178 round 2, a break of its own: a shared day is an empty box. The page's own suite has to go red on it. */
jest.mock("../ProgramEditorScreen", () => jest.requireActual("../lsBreak06"));
import "./programPageStyleC.test";
