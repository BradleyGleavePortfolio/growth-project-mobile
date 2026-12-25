/** LS-1178 round 2, a break of its own: the line does not follow the width. The page's own suite has to go red on it. */
jest.mock("../ProgramEditorScreen", () => jest.requireActual("../lsBreak14"));
import "./programPageStyleC.test";
