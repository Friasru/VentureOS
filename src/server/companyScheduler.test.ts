import { describe, expect, it } from "vitest";
import { autopilotDue } from "./companyScheduler";

describe("company autopilot cadence", () => {
  const now = Date.parse("2026-11-30T12:00:00.000Z");

  it("starts when no autonomous cycle has run", () => {
    expect(autopilotDue(null, now)).toBe(true);
  });

  it("waits a full day after the last automatic start", () => {
    expect(autopilotDue("2026-11-30T11:59:59.000Z", now)).toBe(false);
    expect(autopilotDue("2026-11-29T12:00:00.000Z", now)).toBe(true);
  });

  it("starts a bounded repair cycle without waiting for the next daily slot", () => {
    expect(autopilotDue("2026-11-30T11:59:59.000Z", now, true)).toBe(true);
  });

  it("does not treat corrupt timestamps as permission to run", () => {
    expect(autopilotDue("not-a-date", now)).toBe(false);
  });
});
