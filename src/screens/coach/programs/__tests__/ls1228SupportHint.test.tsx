/** LS seat, round 1 of growth-project-mobile#1228: a link to the support page is spoken as what the page is, with e-mail and with a chat. */
import React from "react";
import { render } from "@testing-library/react-native";

jest.mock("@react-navigation/native", () => ({ useNavigation: () => ({ navigate: jest.fn() }) }));

import { FailureBox } from "../ProgramUi";
import type { ProgramFailure } from "../../../../utils/programErrors";

it.each([null, "ab12"])("SH1 Contact support on a program that failed (reference %s): no word of a chat", async (reference) => {
  const failure = { code: "x", status: 500, message: "The program did not load.", reference, support: true, reload: false } as unknown as ProgramFailure;
  const view = await render(<FailureBox failure={failure} />);
  expect(view.getByLabelText("Contact support").props.accessibilityHint).not.toMatch(/chat/i);
});
