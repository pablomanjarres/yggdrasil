import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { draftIssues, wantsNewDocument } from "./documents-draft.mjs";

vi.mock("node:child_process", () => ({ execFile: vi.fn(() => { throw new Error("runner must not start"); }) }));
const { api } = await import("./api.mjs");

const KEY = "sample-model-key-0000";
const length = { id: "length", name: "Length", enabled: true, kind: "length", unit: "words", limit: 300, readingTime: true };
const pangram = { id: "scan", name: "Scan", enabled: true, kind: "pangram", show: ["human"], target: 80 };
const prose = (n) => Array.from({ length: n }, (_, i) => `word${i}`).join(" ");
const post = (n = 80) => [
  { id: "p1", kind: "text", value: prose(Math.ceil(n / 2)) },
  { id: "p2", kind: "text", value: prose(Math.floor(n / 2)) },
  { id: "img", kind: "image", value: "Whiteboard with a release checklist" },
];
const first = { title: "First", format: "linkedin", side: "left", width: "regular", corner: "top-right", meters: [], blocks: post(), open: true };
const one = { active: "a1", items: [{ id: "a1", title: "First" }] };
const two = { active: "a1", items: [{ id: "a1", title: "First" }, { id: "b2", title: "Second" }] };

/** @type {import("vitest").Mock<(url: string, init: RequestInit) => Promise<Response>>} */
const fetchMock = vi.fn();
/** @param {unknown[]} content @param {string} [stop] */
const respond = (content, stop = "tool_use") =>
  fetchMock.mockResolvedValueOnce(new Response(JSON.stringify({ content, stop_reason: stop })));
/** @param {string} name @param {unknown} input */
const use = (name, input) => respond([{ type: "tool_use", id: "t", name, input }]);
const body = (/** @type {number} */ i) => JSON.parse(String(fetchMock.mock.calls[i][1].body));
/** @param {string} content @param {unknown} canvas @param {unknown} documents @param {unknown[]} [tools] */
const ask = (content, canvas, documents, tools = []) =>
  api("/api/chat", { messages: [{ role: "user", content }], tools, canvas, documents });

beforeEach(() => {
  vi.stubEnv("ANTHROPIC_API_KEY", KEY);
  vi.stubEnv("ANTHROPIC_MODEL", "sample-model");
  vi.stubGlobal("fetch", fetchMock);
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.clearAllMocks();
  fetchMock.mockReset();
});

describe("intent", () => {
  it("recognizes requests for more posts and leaves revisions alone", () => {
    for (const text of ["Let me move between posts in the canvas. I want more than one.",
      "Write another post about onboarding", "Start a new draft", "quiero otro post", "I want more"]) expect(wantsNewDocument(text)).toBe(true);
    for (const text of ["Make it shorter", "Add more detail to the second paragraph", "Move the canvas right"]) expect(wantsNewDocument(text)).toBe(false);
  });

  it("flags thin or imageless social posts but respects short asks", () => {
    const thin = { type: "canvas", text: "x", patch: { format: "linkedin", blocks: [{ id: "q", kind: "text", value: "What should I write about?" }] } };
    expect(draftIssues(thin, "write a linkedin post")).toHaveLength(3);
    expect(draftIssues(thin, "write a short linkedin post")).toEqual([]);
    expect(draftIssues({ ...thin, patch: { format: "linkedin", blocks: post() } }, "write a linkedin post")).toEqual([]);
  });
});

describe("chat with tabs", () => {
  it("keeps the legacy contract when documents are absent", async () => {
    use("compose_canvas", { message: "Moved.", side: "right" });
    expect(await api("/api/chat", { messages: [{ role: "user", content: "Move it right" }], tools: [], canvas: first })).toEqual({
      type: "canvas", text: "Moved.", patch: { side: "right" },
    });
    expect(body(0).tools.map((/** @type {{name:string}} */ t) => t.name)).toEqual(["compose_canvas", "propose_change"]);
    expect(body(0).tools[0].input_schema.properties.create).toBeUndefined();
  });

  it("turns the move-between-posts request into a new tab instead of propose_change", async () => {
    const request = "Let me move between posts in the canvas. I want more than one.";
    use("propose_change", { request: "Add a post switcher to the canvas" });
    use("compose_canvas", { message: "Started a new post.", create: true, format: "linkedin", blocks: post() });
    const result = await ask(request, first, one);
    expect(result).toMatchObject({ type: "canvas", create: true, patch: { blocks: post() } });
    expect(body(0).tool_choice.name).toBe("compose_canvas");
    expect(body(0).tools[0].input_schema.required).toContain("blocks");
    expect(body(1).tool_choice).toEqual({ type: "tool", name: "compose_canvas", disable_parallel_tool_use: true });
    expect(body(0).system).toContain("never a propose_change");
  });

  it("never overwrites the open post when a new one is asked for", async () => {
    use("compose_canvas", { message: "Wrote another.", format: "linkedin", blocks: post() });
    expect(await ask("Write another post about release checklists", first, one)).toMatchObject({ type: "canvas", create: true });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("revises the active tab by default and switches by id", async () => {
    use("compose_canvas", { message: "Tightened.", blocks: post(72) });
    expect(await ask("Make it tighter", first, two)).not.toHaveProperty("create");
    use("switch_document", { id: "b2", message: "Opened Second." });
    expect(await ask("Go back to the second post", first, two)).toEqual({ type: "switch", id: "b2", text: "Opened Second." });
    expect(body(1).tools.find((/** @type {{name:string}} */ t) => t.name === "switch_document").input_schema.properties.id.enum).toEqual(["b2"]);
  });

  it("turns a question into a finished post with an image slot and enabled meters", async () => {
    respond([{ type: "text", text: "What topic would you like?" }], "end_turn");
    use("compose_canvas", { message: "Drafted.", format: "linkedin", blocks: post(30).filter((b) => b.kind === "text") });
    use("compose_canvas", { message: "Drafted.", format: "linkedin", blocks: post(84) });
    const result = await ask("write a linkedin post", null, { active: "", items: [] }, [length, pangram]);
    expect(result).toMatchObject({ type: "canvas", patch: { format: "linkedin", meters: ["pangram", "length"], blocks: post(84) } });
    expect(body(2).system).toContain("at least 70 words");
    expect(body(2).system).toContain("no image block");
  });

  it("asks to close a tab instead of replacing one when all 12 are open", async () => {
    const items = Array.from({ length: 12 }, (_, i) => ({ id: `d${i}`, title: `Post ${i}` }));
    use("compose_canvas", { message: "New.", blocks: post() });
    expect(await ask("I want another post", first, { active: "d0", items })).toEqual({ type: "message", text: expect.stringMatching(/12 tabs/) });
  });
});
