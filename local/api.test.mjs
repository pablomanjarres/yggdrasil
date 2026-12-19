import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("node:child_process", () => ({ execFile: vi.fn(() => { throw new Error("runner must not start"); }) }));
vi.mock("./pangram.mjs", () => ({ scan: vi.fn(), scores: vi.fn() }));

const { execFile } = await import("node:child_process");
const { scan } = await import("./pangram.mjs");
const { api } = await import("./api.mjs");

const KEY = "sample-model-key-0000";
const reply = { id: "reply", name: "Reply", enabled: true, kind: "reply", tone: "friendly", language: "English", words: 80, question: false };
const length = { id: "length", name: "Length", enabled: true, kind: "length", unit: "words", limit: 300, readingTime: true };
const skill = { id: "tighten", name: "Tighten", enabled: true, kind: "skill", instruction: "Shorten the text by a third." };
const pangram = { id: "scan", name: "Scan", enabled: true, kind: "pangram", show: ["human"], target: 80 };
const words = (n) => Array.from({ length: n }, (_, i) => `w${i}`).join(" ");

/** @type {import("vitest").Mock<(url: string, init: RequestInit) => Promise<Response>>} */
const fetchMock = vi.fn();
/** @param {string} text @param {string} [stop] */
const answer = (text, stop = "end_turn") =>
  fetchMock.mockResolvedValueOnce(new Response(JSON.stringify({ content: [{ type: "text", text }], stop_reason: stop })));
/** @param {unknown} tools */
const planned = (tools) => answer(JSON.stringify({ tools }));
const sentInput = () => JSON.parse(JSON.parse(String(fetchMock.mock.calls[0][1].body)).messages[0].content);
/** @param {Promise<unknown>} run @param {RegExp} message */
const refused = (run, message) => expect(run).rejects.toMatchObject({ publicMessage: expect.stringMatching(message) });

beforeEach(() => {
  vi.stubEnv("ANTHROPIC_API_KEY", KEY);
  vi.stubEnv("ANTHROPIC_MODEL", "sample-model");
  vi.stubEnv("PANGRAM_API_KEY", "");
  vi.stubEnv("PANGRAM_RUNNER", "");
  vi.stubGlobal("fetch", fetchMock);
});
afterEach(() => {
  expect(execFile).not.toHaveBeenCalled();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

describe("missing providers", () => {
  it("reports status without calling a provider", async () => {
    vi.stubEnv("ANTHROPIC_API_KEY", "");
    expect(await api("/api/status", {})).toEqual({ model: false, pangram: false });
    vi.stubEnv("PANGRAM_RUNNER", "relative/runner.mjs");
    expect((await api("/api/status", {})).pangram).toBe(false);
  });
  it("refuses model and scan steps that are not connected", async () => {
    vi.stubEnv("ANTHROPIC_API_KEY", "");
    await refused(api("/api/plan", { text: "Add a step", tools: [] }), /Connect the model/);
    await refused(api("/api/run", { text: "Some post", tool: reply }), /Connect the model/);
    await refused(api("/api/run", { text: words(60), tool: pangram }), /Connect Pangram/);
    expect(fetchMock).not.toHaveBeenCalled();
  });
});

describe("run validation", () => {
  it("refuses short scans before reaching the detector", async () => {
    vi.stubEnv("PANGRAM_API_KEY", "sample-detector-key");
    await refused(api("/api/run", { text: words(49), tool: pangram }), /50 words/);
    expect(scan).not.toHaveBeenCalled();
  });
  it("refuses disabled, unknown and extended tools, empty text and other routes", async () => {
    const cases = [
      { text: "Post", tool: { ...reply, enabled: false } },
      { text: "Post", tool: { ...reply, endpoint: "https://example.test" } },
      { text: "Post", tool: { ...skill, kind: "browse" } },
      { text: "Post", tool: { ...skill, instruction: "" } },
    ];
    for (const body of cases) await refused(api("/api/run", body), /enabled tool/);
    await refused(api("/api/run", { text: "  ", tool: reply }), /12,000/);
    await refused(api("/api/send", { text: "Post", tool: reply }), /enabled tool/);
    await refused(api("/api/run", { text: "Post", tool: length }), /browser/);
    expect(fetchMock).not.toHaveBeenCalled();
  });
  it("runs a custom skill on the supplied text only", async () => {
    answer("Short text.");
    expect(await api("/api/run", { text: "A longer sample text.", tool: skill, status: "draft" })).toEqual({ output: "Short text." });
    expect(sentInput()).toEqual({ source: "A longer sample text." });
  });
});

describe("plan", () => {
  const tools = [reply, length];
  it("returns a valid plan with a new skill and sends only the change and tools", async () => {
    planned([...tools, skill]);
    const body = { text: "Add a step that tightens drafts", tools, status: { model: true }, draft: "Private draft body", output: "Prior output" };
    expect(await api("/api/plan", body)).toEqual({ tools: [...tools, skill] });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(sentInput()).toEqual({ request: body.text, tools });
    const sent = String(fetchMock.mock.calls[0][1].body);
    for (const value of ["Private draft body", "Prior output"]) expect(sent).not.toContain(value);
    expect(sent).not.toContain(KEY);
  });
  it("refuses unsupported actions", async () => {
    answer('{"unsupported":true}');
    await refused(api("/api/plan", { text: "Send this to my manager", tools }), /outside the current tool set/);
  });
  it("refuses invalid model output", async () => {
    answer("not json");
    await refused(api("/api/plan", { text: "Add a step", tools }), /unreadable/);
    answer("{}", "max_tokens");
    await refused(api("/api/plan", { text: "Add a step", tools }), /No complete result/);
    planned([...tools, { ...skill, command: "rm -rf" }]);
    await refused(api("/api/plan", { text: "Add a step", tools }), /invalid/);
    planned([...tools, { ...skill, enabled: "yes" }]);
    await refused(api("/api/plan", { text: "Add a step", tools }), /invalid/);
  });
  it("refuses duplicate names or IDs in the input and the proposal", async () => {
    await refused(api("/api/plan", { text: "Add a step", tools: [reply, { ...skill, name: "REPLY" }] }), /invalid/);
    await refused(api("/api/plan", { text: "Add a step", tools: [reply, { ...skill, id: "reply" }] }), /invalid/);
    expect(fetchMock).not.toHaveBeenCalled();
    planned([...tools, { ...skill, name: "length" }]);
    await refused(api("/api/plan", { text: "Add a step", tools }), /invalid/);
  });
  it("refuses long change requests before calling the model", async () => {
    await refused(api("/api/plan", { text: "x".repeat(1001), tools }), /1,000/);
    expect(fetchMock).not.toHaveBeenCalled();
  });
  it("keeps the key out of errors", async () => {
    fetchMock.mockRejectedValueOnce(new Error(`connect failed for ${KEY}`));
    fetchMock.mockResolvedValueOnce(new Response(`bad key ${KEY}`, { status: 401 }));
    for (const pattern of [/interrupted/, /rejected/]) {
      const error = await api("/api/plan", { text: "Add a step", tools }).catch((e) => e);
      expect(error.publicMessage).toMatch(pattern);
      expect(`${error.message} ${error.publicMessage} ${error.stack}`).not.toContain(KEY);
    }
  });
});

describe("chat canvas", () => {
  const messages = [{ role: "user", content: "Draft a post about v2." }];
  const blocks = [{ id: "p1", kind: "text", value: "v2 is out." }];
  it("passes the canvas and only enabled tools to the canvas tool", async () => {
    fetchMock.mockResolvedValueOnce(new Response(JSON.stringify({
      content: [{ type: "tool_use", id: "t", name: "compose_canvas", input: { message: "Drafted.", meters: ["length"], blocks } }], stop_reason: "tool_use",
    })));
    const result = await api("/api/chat", { messages, tools: [length, { ...pangram, enabled: false }], canvas: null });
    expect(result).toEqual({ type: "canvas", text: "Drafted.", patch: { meters: ["length"], blocks } });
    const body = JSON.parse(String(fetchMock.mock.calls[0][1].body));
    expect(body.tools[0].input_schema.properties.meters.items.enum).toEqual(["length"]);
  });
  it("refuses an unreadable canvas before calling the model", async () => {
    await refused(api("/api/chat", { messages, tools: [], canvas: { title: "x" } }), /not readable/);
    expect(fetchMock).not.toHaveBeenCalled();
  });
  it("streams when a draft listener is given", async () => {
    const event = (data) => `event: ${data.type}\ndata: ${JSON.stringify(data)}\n\n`;
    const sse = [
      { type: "message_start", message: { content: [], stop_reason: null } },
      { type: "content_block_start", index: 0, content_block: { type: "text", text: "" } },
      { type: "content_block_delta", index: 0, delta: { type: "text_delta", text: "Hi" } },
      { type: "content_block_stop", index: 0 },
      { type: "message_delta", delta: { stop_reason: "end_turn" } },
      { type: "message_stop" },
    ].map(event).join("");
    fetchMock.mockResolvedValueOnce(new Response(sse, { headers: { "content-type": "text/event-stream" } }));
    const onDraft = vi.fn();
    expect(await api("/api/chat", { messages, tools: [], canvas: null }, undefined, onDraft)).toEqual({ type: "message", text: "Hi" });
    expect(JSON.parse(String(fetchMock.mock.calls[0][1].body)).stream).toBe(true);
  });
});
