import { describe, expect, it } from "vitest";
import { readSse, type SseEvent } from "./sse";
import { cut, streamResponse } from "./test-utils";

async function events(chunks: (string | Uint8Array)[]) {
  const out: SseEvent[] = [];
  for await (const e of readSse(streamResponse(chunks).body!)) out.push(e);
  return out;
}

describe("readSse", () => {
  it("reads simple data events", async () => {
    expect(await events(["data: a\n\ndata: b\n\n"])).toEqual([
      { event: undefined, data: "a" },
      { event: undefined, data: "b" },
    ]);
  });

  it("keeps the event name (Anthropic uses these)", async () => {
    expect(await events(["event: ping\ndata: {}\n\n"])).toEqual([{ event: "ping", data: "{}" }]);
  });

  it("joins multi-line data", async () => {
    expect(await events(["data: line1\ndata: line2\n\n"])).toEqual([{ event: undefined, data: "line1\nline2" }]);
  });

  it("ignores comments and keep-alives", async () => {
    expect(await events([": OPENROUTER PROCESSING\n\ndata: x\n\n"])).toEqual([{ event: undefined, data: "x" }]);
  });

  it("gives the same result however the network cuts the stream", async () => {
    const text = 'data: {"a":1}\r\n\r\nevent: e\r\ndata: two\r\ndata: lines\r\n\r\ndata: last\r\n\r\n';
    const expected = await events([text]);
    expect(expected).toHaveLength(3);
    for (const size of [1, 2, 3, 5, 7]) {
      expect(await events(cut(text, size))).toEqual(expected);
    }
  });

  it("handles a character split across two chunks", async () => {
    const bytes = new TextEncoder().encode("data: héllo 🚀\n\n");
    const at = bytes.indexOf(0xf0) + 2; // in the middle of the emoji
    expect(await events([bytes.slice(0, at), bytes.slice(at)])).toEqual([{ event: undefined, data: "héllo 🚀" }]);
  });

  it("delivers the last event even without a final blank line", async () => {
    expect(await events(["data: a\n\ndata: b"])).toEqual([
      { event: undefined, data: "a" },
      { event: undefined, data: "b" },
    ]);
  });
});
