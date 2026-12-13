import { describe, expect, it, vi } from "vitest";
import { authorizePublicAuditConsentStateActionV2 } from "./public-audit-capture-consent-state-action-v2.js";

type Options = Parameters<typeof authorizePublicAuditConsentStateActionV2>[0];

const PROMPT_ID = "123e4567-e89b-42d3-a456-426614174000";
const prompt = (intent: "accept_all" | "withdraw", name: string) => ({
  schemaVersion: "public-audit-consent-prompt-v1" as const,
  promptId: PROMPT_ID,
  requiredIntent: intent,
  imageAvailable: true,
  width: 800,
  height: 600,
  controls: [{ controlRef: "control-1", role: "button" as const, name, visible: true as const, enabled: true }],
});
const decision = (intent: "accept_all" | "withdraw") => ({
  promptId: PROMPT_ID,
  bannerStatus: "confirmed" as const,
  intent,
  certainty: "confirmed" as const,
  controlRef: "control-1",
});

function setup(intent: "accept_all" | "withdraw", name: string) {
  const revalidateAndClick = vi.fn<Options["revalidateAndClick"]>(async () => "applied");
  const options: Options = {
    checkpointIndex: intent === "accept_all" ? 2 : 4,
    prompt: prompt(intent, name),
    decision: decision(intent),
    signal: new AbortController().signal,
    deadlineAt: 100,
    now: () => 1,
    revalidateAndClick,
  };
  return { options, revalidateAndClick };
}

describe("authorizePublicAuditConsentStateActionV2", () => {
  it.each([
    ["accept_all", "Accept all cookies", 2],
    ["withdraw", "Withdraw consent", 4],
    ["withdraw", "Reject all cookies", 4],
  ] as const)("authorizes one exact %s control at checkpoint %i", async (intent, name, checkpointIndex) => {
    const { options, revalidateAndClick } = setup(intent, name);
    await expect(authorizePublicAuditConsentStateActionV2(options)).resolves.toEqual({ status: "applied" });
    expect(revalidateAndClick).toHaveBeenCalledTimes(1);
    expect(revalidateAndClick).toHaveBeenCalledWith(expect.objectContaining({
      controlRef: "control-1", role: "button", name, expectedIntent: intent,
      deadlineAt: 100, signal: options.signal,
    }));
    expect(options.checkpointIndex).toBe(checkpointIndex);
  });

  it.each([
    { checkpointIndex: 4, intent: "accept_all" },
    { checkpointIndex: 2, intent: "withdraw" },
    { checkpointIndex: 3, intent: "accept_all" },
  ])("rejects action/checkpoint mismatches before clicking: %o", async ({ checkpointIndex, intent }) => {
    const { options, revalidateAndClick } = setup("accept_all", "Accept all cookies");
    const invalid = { ...options, checkpointIndex, decision: { ...options.decision, intent } } as never;
    await expect(authorizePublicAuditConsentStateActionV2(invalid)).resolves.toMatchObject({ status: "not_applied" });
    expect(revalidateAndClick).not.toHaveBeenCalled();
  });

  it.each([
    ["accept_all", "Manage preferences"],
    ["accept_all", "Accept selected cookies"],
    ["accept_all", "Reject all cookies"],
    ["withdraw", "Manage preferences"],
    ["withdraw", "Accept all cookies"],
  ] as const)("fails closed for semantically incompatible %s control %s", async (intent, name) => {
    const { options, revalidateAndClick } = setup(intent, name);
    await expect(authorizePublicAuditConsentStateActionV2(options)).resolves.toMatchObject({ status: "not_applied" });
    expect(revalidateAndClick).not.toHaveBeenCalled();
  });

  it("requires exactly one matching accessible control and a visual prompt", async () => {
    const duplicate = setup("accept_all", "Accept all cookies");
    duplicate.options.prompt = {
      ...duplicate.options.prompt,
      controls: [...duplicate.options.prompt.controls, {
        controlRef: "control-2", role: "link", name: "Allow all cookies", visible: true, enabled: true,
      }],
    };
    await expect(authorizePublicAuditConsentStateActionV2(duplicate.options)).resolves.toMatchObject({ status: "not_applied" });
    expect(duplicate.revalidateAndClick).not.toHaveBeenCalled();

    const noImage = setup("withdraw", "Withdraw consent");
    noImage.options.prompt = { ...noImage.options.prompt, imageAvailable: false };
    await expect(authorizePublicAuditConsentStateActionV2(noImage.options)).resolves.toMatchObject({ status: "not_applied" });
    expect(noImage.revalidateAndClick).not.toHaveBeenCalled();
  });

  it("does not retry, and keeps uncertain click outcomes uncertain", async () => {
    const { options, revalidateAndClick } = setup("withdraw", "Reject all cookies");
    revalidateAndClick.mockResolvedValue("uncertain");
    await expect(authorizePublicAuditConsentStateActionV2(options)).resolves.toEqual({
      status: "uncertain", causeCode: "consent_action_outcome_uncertain",
    });
    expect(revalidateAndClick).toHaveBeenCalledTimes(1);
  });
});
