import { describe, expect, it } from "vitest";
import { REQUEST_STEPS } from "./request-view-copy.js";

describe("REQUEST_STEPS", () => {
  it("keeps the approved literal copy of step 1, without any authorization wording", () => {
    const [first] = REQUEST_STEPS;
    expect(first?.title).toBe("1. Nos dices el dominio");
    expect(first?.text).toBe("Indicas el dominio y empezamos");
    expect(first?.text).not.toMatch(/confirmas|puedes pedirlo/iu);
  });
});
