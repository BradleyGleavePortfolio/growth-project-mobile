/** LS-1178 round 2: the page's own suite over the layout engine of growth-project-mobile#1175 as it is open now. */
jest.mock("../../../../testSupport/phoneScreen", () => jest.requireActual("../../../../testSupport/lsPhoneScreen1175"));
import "./programPageStyleC.test";
