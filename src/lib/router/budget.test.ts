import { describe, expect, it } from "vitest";
import { alertToShow, budget, closeAlert, monthKey, nextReset, replyImpact } from "./budget";

const DEC = Date.parse("2026-12-12T10:00:00Z");
const JAN = Date.parse("2027-01-02T10:00:00Z");

describe("budget", () => {
  it("is ok below the warning level", () => {
    expect(budget(1, 2)).toMatchObject({ share: 0.5, remainingUsd: 1, level: "ok" });
  });

  it("warns at the chosen level", () => {
    expect(budget(1.6, 2).level).toBe("warn");
    expect(budget(1.6, 2, 0.9).level).toBe("ok");
    expect(budget(1.0, 2, 0.5).level).toBe("warn");
  });

  it("is reached at the cap, or with less than a cent left", () => {
    expect(budget(2, 2)).toMatchObject({ share: 1, remainingUsd: 0, level: "reached" });
    expect(budget(1.995, 2).level).toBe("reached");
    expect(budget(3, 2).share).toBe(1);
  });

  it("treats a $0 cap as reached", () => {
    expect(budget(0, 0).level).toBe("reached");
  });
});

describe("months", () => {
  it("resets on the first of next month, UTC", () => {
    expect(monthKey(DEC)).toBe("2026-12");
    expect(new Date(nextReset(DEC)).toISOString()).toBe("2027-01-01T00:00:00.000Z");
  });
});

describe("alerts", () => {
  it("shows the current level once per month", () => {
    const warn = budget(1.7, 2);
    expect(alertToShow(warn, null, DEC, true)).toBe("warn");
    const seen = closeAlert(null, "warn", DEC);
    expect(alertToShow(warn, seen, DEC, true)).toBeNull();
    // Reaching the cap is a new alert even after the warning was closed.
    expect(alertToShow(budget(2, 2), seen, DEC, true)).toBe("reached");
    // A new month: closed alerts count again.
    expect(alertToShow(warn, seen, JAN, true)).toBe("warn");
  });

  it("stays quiet when all is fine, or when the paid lane was never used", () => {
    expect(alertToShow(budget(0.2, 2), null, DEC, true)).toBeNull();
    expect(alertToShow(budget(0, 0), null, DEC, false)).toBeNull();
  });

  it("still shows a reached cap after the paid lane is switched off, if money was spent", () => {
    expect(alertToShow(budget(2, 2), null, DEC, false)).toBe("reached");
  });

  it("keeps closed levels for the month without repeats", () => {
    const seen = closeAlert(closeAlert(null, "warn", DEC), "warn", DEC);
    expect(seen).toEqual({ month: "2026-12", levels: ["warn"] });
    expect(closeAlert(seen, "reached", JAN)).toEqual({ month: "2027-01", levels: ["reached"] });
  });
});

describe("replyImpact", () => {
  it("says when the most a reply could cost would cross the warning level", () => {
    expect(replyImpact(1.4, 0.3, 2)).toBe("warn");
    expect(replyImpact(0.2, 0.1, 2)).toBe("ok");
  });

  it("says when it could use up nearly all of the cap", () => {
    expect(replyImpact(1.7, 0.25, 2)).toBe("reached");
  });

  it("doesn't repeat a warning that already applies", () => {
    expect(replyImpact(1.7, 0.01, 2)).toBe("ok");
  });
});
