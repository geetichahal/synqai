import { describe, expect, it } from "vitest";
import { joinTranscript, voiceErrorMessage } from "./use-voice";

const res = (transcript: string, isFinal: boolean) => ({ isFinal, 0: { transcript } });

describe("voice typing", () => {
  it("joins finished phrases and the one still being spoken", () => {
    expect(joinTranscript([res("explain binary", true), res(" search", false)])).toEqual({ final: "explain binary", interim: " search" });
    expect(joinTranscript([])).toEqual({ final: "", interim: "" });
  });

  it("explains errors in plain words, and stays quiet when stopped on purpose", () => {
    expect(voiceErrorMessage("not-allowed")).toMatch(/blocked/);
    expect(voiceErrorMessage("no-speech")).toMatch(/Didn't hear/);
    expect(voiceErrorMessage("network")).toMatch(/internet/);
    expect(voiceErrorMessage("aborted")).toBeNull();
    expect(voiceErrorMessage("something-new")).toMatch(/Try again/);
  });
});
