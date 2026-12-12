/**
 * Server-Sent Events reader.
 *
 * Every provider streams replies as SSE: lines like `data: {...}` separated
 * by blank lines. Network chunks don't line up with those lines (a chunk can
 * end mid-line, mid-"\r\n" or even mid-character), so we buffer and split
 * properly instead of assuming one chunk = one event.
 */
import { networkError } from "./errors";

export interface SseEvent {
  event?: string;
  data: string;
}

export function isAbortError(e: unknown): boolean {
  return typeof e === "object" && e !== null && (e as { name?: unknown }).name === "AbortError";
}

export async function* readSse(body: ReadableStream<Uint8Array>): AsyncGenerator<SseEvent> {
  const reader = body.getReader();
  const decoder = new TextDecoder(); // stream mode handles characters split across chunks
  let buffer = "";
  let eventName: string | undefined;
  let dataLines: string[] = [];

  function* handleLine(line: string): Generator<SseEvent> {
    if (line === "") {
      // A blank line ends the event.
      if (dataLines.length > 0) yield { event: eventName, data: dataLines.join("\n") };
      eventName = undefined;
      dataLines = [];
      return;
    }
    if (line.startsWith(":")) return; // comment / keep-alive (OpenRouter sends these)
    const colon = line.indexOf(":");
    const field = colon === -1 ? line : line.slice(0, colon);
    let value = colon === -1 ? "" : line.slice(colon + 1);
    if (value.startsWith(" ")) value = value.slice(1);
    if (field === "data") dataLines.push(value);
    else if (field === "event") eventName = value;
  }

  try {
    while (true) {
      let chunk: ReadableStreamReadResult<Uint8Array>;
      try {
        chunk = await reader.read();
      } catch (e) {
        if (isAbortError(e)) throw e;
        throw networkError(e); // connection dropped mid-reply
      }
      if (chunk.done) break;

      buffer += decoder.decode(chunk.value, { stream: true });
      // A trailing "\r" may be the first half of "\r\n": keep it for the next chunk.
      const held = buffer.endsWith("\r") ? "\r" : "";
      const lines = buffer.slice(0, buffer.length - held.length).replace(/\r\n?/g, "\n").split("\n");
      buffer = lines.pop()! + held;
      for (const line of lines) yield* handleLine(line);
    }
    buffer += decoder.decode();
    // The stream may end without a final blank line.
    for (const line of buffer.replace(/\r\n?/g, "\n").split("\n")) yield* handleLine(line);
    yield* handleLine("");
  } finally {
    // If the caller stops early (user pressed Stop), close the connection.
    await reader.cancel().catch(() => {});
  }
}
