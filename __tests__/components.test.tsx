import React from "react";
import { render } from "@testing-library/react-native";

import { ConfirmCard, Disambiguation } from "../src/components/ConfirmCard";
import type { ParseResponse } from "../src/api/schemas";

function parse(over: Partial<ParseResponse> = {}): ParseResponse {
  return {
    intent: "udhaar",
    customerMatches: [{ id: "c1", name: "Suresh", hint: "गली 3", score: 0.9 }],
    newCustomerName: null,
    items: [{ name: "doodh", qty: 2, unit: "packet" }],
    amount: 100,
    statedBalance: null,
    confidence: 0.9,
    amountOptions: null,
    missing: [],
    spokenReadback: "readback",
    spokenReply: null,
    requiresConfirmation: true,
    autoSaveEligible: false,
    requiresApproval: false,
    warnings: [],
    ...over,
  };
}

describe("ConfirmCard", () => {
  test("shows name, amount, items", async () => {
    const screen = await render(
      <ConfirmCard parse={parse()} customerName="Suresh" amount={100} />,
    );
    expect(screen.getByTestId("confirm-card")).toBeTruthy();
    expect(screen.getByText("Suresh")).toBeTruthy();
    expect(screen.getByText("₹100")).toBeTruthy();
  });

  test("shows warnings and approval badge", async () => {
    const screen = await render(
      <ConfirmCard
        parse={parse({
          warnings: [{ code: "CREDIT_LIMIT", message: "Limit paar", spoken: "Pakka?" }],
          requiresApproval: true,
        })}
        customerName="Suresh"
        amount={2000}
      />,
    );
    expect(screen.getByTestId("warning")).toBeTruthy();
    expect(screen.getByText("Limit paar", { exact: false })).toBeTruthy();
    expect(screen.getByTestId("approval-badge")).toBeTruthy();
  });
});

describe("Disambiguation", () => {
  test("renders tappable options for each match", async () => {
    const onPick = jest.fn();
    const screen = await render(
      <Disambiguation
        name="Suresh"
        matches={[
          { id: "a", name: "Suresh", hint: "गली 3" },
          { id: "b", name: "Suresh", hint: "doodhwala" },
        ]}
        onPick={onPick}
      />,
    );
    expect(screen.getByTestId("option-a")).toBeTruthy();
    expect(screen.getByTestId("option-b")).toBeTruthy();
  });
});
