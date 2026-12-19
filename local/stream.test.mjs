import { describe, expect, it, vi } from "vitest";
import { draftText, readStream } from "./stream.mjs";

/** @param {object[]} events */
const sse = (events) => events.map((e) => `event: ${e.type}\ndata: ${JSON.stringify(e)}\n\n`).join("");

/** Splits text into tiny byte chunks so every boundary is crossed. @param {string} text @param {number} [size] */
function respond(text, size = 3, tail) {
  const bytes = new TextEncoder().encode(text);
  let at = 0;
  return new Response(new ReadableStream({
    pull(controller) {
      if (at >= bytes.length) { if (tail) controller.error(tail); else controller.close(); return; }
      controller.enqueue(bytes.slice(at, at + size));
      at += size;
    },
  }));
}

const start = { type: "message_start", message: { id: "m", content: [], stop_reason: null } };
const stop = (reason) => [{ type: "message_delta", delta: { stop_reason: reason } }, { type: "message_stop" }];
const text = (index, parts) => [
  { type: "content_block_start", index, content_block: { type: "text", text: "" } },
  ...parts.map((t) => ({ type: "content_block_delta", index, delta: { type: "text_delta", text: t } })),
  { type: "content_block_stop", index },
];
const tool = (index, name, json, size = 7) => {
  const parts = [];
  for (let i = 0; i < json.length; i += size) parts.push(json.slice(i, i + size));
  return [
    { type: "content_block_start", index, content_block: { type: "tool_use", id: "t1", name, input: {} } },
    ...parts.map((p) => ({ type: "content_block_delta", index, delta: { type: "input_json_delta", partial_json: p } })),
    { type: "content_block_stop", index },
  ];
};
const reject = (body) => expect(readStream(body)).rejects.toHaveProperty("publicMessage");

describe("readStream", () => {
  it("rebuilds text and tool calls like the JSON endpoint", async () => {
    const input = { id: "scan" };
    const body = sse([start, { type: "ping" }, ...text(0, ["Héllo ", "wörld 👋"]), ...tool(1, "propose_run", JSON.stringify(input)), ...stop("tool_use")]);
    await expect(readStream(respond(body.replace(/\n/g, "\r\n")))).resolves.toEqual({
      content: [{ type: "text", text: "Héllo wörld 👋" }, { type: "tool_use", id: "t1", name: "propose_run", input }],
      stop_reason: "tool_use",
    });
  });

  it("streams cumulative canvas writing as plain text", async () => {
    const input = {
      message: "Here is a \"blocks\" draft",
      title: "Launch",
      blocks: [
        { id: "a", kind: "heading", value: "Big \"news\"\ttoday" },
        { id: "b", kind: "image", value: "https://example.com/x.png" },
        { id: "c", kind: "text", value: "Line one\nLine two é   😀" },
      ],
    };
    const drafts = [];
    const result = await readStream(respond(sse([start, ...tool(0, "compose_canvas", JSON.stringify(input), 2), ...stop("tool_use")]), 5), (d) => drafts.push(d));
    expect(result.content[0].input).toEqual(input);
    const last = drafts.at(-1);
    expect(last).toBe("Big \"news\"\ttoday\n\nLine one\nLine two é   😀");
    for (const d of drafts) {
      expect(d).not.toMatch(/[{}\\]|"value"|"kind"/);
      expect(last.startsWith(d)).toBe(true);
    }
    expect(drafts.length).toBeGreaterThan(3);
  });

  it("does not preview other tools and survives a throwing preview", async () => {
    const onDraft = vi.fn(() => { throw new Error("ui"); });
    const json = JSON.stringify({ blocks: [{ kind: "text", value: "secret" }] });
    await readStream(respond(sse([start, ...tool(0, "propose_change", json), ...stop("tool_use")])), onDraft);
    expect(onDraft).not.toHaveBeenCalled();
    await readStream(respond(sse([start, ...tool(0, "compose_canvas", json), ...stop("tool_use")])), onDraft);
    expect(onDraft).toHaveBeenCalled();
  });

  it("rejects truncated, errored, aborted and malformed streams", async () => {
    await reject(respond(sse([start, ...text(0, ["hi"])])));
    await reject(respond(sse([start, ...text(0, ["hi"]), { type: "message_delta", delta: { stop_reason: "end_turn" } }])));
    await reject(respond(sse([start, { type: "content_block_start", index: 0, content_block: { type: "text", text: "" } }, ...stop("end_turn")])));
    await reject(respond(sse([start, { type: "error", error: { type: "overloaded_error" } }])));
    await reject(respond(sse([start, ...tool(0, "propose_run", '{"id":'), ...stop("tool_use")])));
    await reject(respond(`${sse([start])}data: {not json}\n\n`));
    await reject(respond(sse([...text(0, ["hi"]), ...stop("end_turn")])));
    await reject(respond(sse([start, ...text(0, ["hi"])]), 3, new DOMException("aborted", "AbortError")));
  });

  it("rejects oversized answers", async () => {
    const big = "x".repeat(100_000);
    await reject(respond(sse([start, ...text(0, Array(25).fill(big)), ...stop("end_turn")]), 65536));
  });
});

describe("draftText", () => {
  it("handles escapes split at any point", () => {
    const json = JSON.stringify({ blocks: [{ kind: "text", value: "a\"b\\cé 😀 end" }] });
    for (let i = 0; i <= json.length; i++) {
      const out = draftText(json.slice(0, i));
      expect("a\"b\\cé 😀 end".startsWith(out)).toBe(true);
    }
  });

  it("ignores values outside blocks and keys spelled inside strings", () => {
    expect(draftText('{"message":"\\"value\\": no","value":"no","blocks":[{"value":"yes","note":"value"}]}')).toBe("yes");
  });
});
