import { describe, expect, it } from "vitest";
import { trustedOrigins } from "./auth";

describe("trustedOrigins", () => {
  it("trusts the main site and this deployment's own Vercel addresses", () => {
    expect(
      trustedOrigins({
        BETTER_AUTH_URL: "https://synqai-nu.vercel.app/",
        VERCEL_URL: "synqai-abc123-team.vercel.app",
        VERCEL_BRANCH_URL: "synqai-git-main-team.vercel.app",
        VERCEL_PROJECT_PRODUCTION_URL: "synqai-nu.vercel.app",
      }),
    ).toEqual([
      "https://synqai-nu.vercel.app",
      "https://synqai-abc123-team.vercel.app",
      "https://synqai-git-main-team.vercel.app",
    ]);
  });

  it("leaves the default (request origin only) when nothing is set", () => {
    expect(trustedOrigins({})).toBeUndefined();
  });
});
