import { describe, expect, it } from "vitest";
import { DemoProvider } from "./provider";
import { roleDef, validateAgentOutput } from "./roles";

describe("demo Roblox monetization reviewer", () => {
  it("turns a long instruction into a concise Roblox product name", async () => {
    const brief = "Review an optional watering can cosmetic for 50 Robux. It must be cosmetic only, with no random reward.";
    const output = await new DemoProvider().run({
      ventureKind: "roblox",
      ventureName: "Garden Grove Studio",
      roleKey: "monetization_reviewer",
      brief,
      now: "2026-11-30T00:00:00.000Z",
      currency: "USD",
      project: { id: "project-1", name: "Cozy Garden Co-op", details: {} },
    });
    const def = roleDef("roblox", "monetization_reviewer")!;
    const validated = validateAgentOutput(def, output.output);
    expect(validated.ok).toBe(true);
    if (!validated.ok) return;
    expect(validated.result.proposedAction?.payload.itemName).toBe("Watering Can");
    expect(String(validated.result.proposedAction?.payload.itemName).length).toBeLessThanOrEqual(50);
  });
});
