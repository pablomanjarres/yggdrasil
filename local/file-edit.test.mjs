import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { applyEdits, editFile, editable, readRequest } from "./file-edit.mjs";

const KEY = "sample-model-key-0000";
const SOURCE = "export function greet(name) {\n  return 'Hello ' + name;\n}\n";
const body = (extra = {}) => ({ path: "local/greet.mjs", text: SOURCE, instruction: "Say Hi instead of Hello.", ...extra });

/** @type {import("vitest").Mock<(url: string, init: RequestInit) => Promise<Response>>} */
const fetchMock = vi.fn();
/** @param {unknown} input @param {string} [stop] */
const answer = (input, stop = "tool_use") => fetchMock.mockResolvedValueOnce(new Response(JSON.stringify({
  content: [{ type: "tool_use", id: "t1", name: "edit_file", input }], stop_reason: stop,
})));
const sent = () => JSON.parse(String(fetchMock.mock.calls[0][1].body));
/** @param {() => unknown} run @param {RegExp} message */
const refused = (run, message) => expect(run).toThrow(expect.objectContaining({ publicMessage: expect.stringMatching(message) }));
/** @param {Promise<unknown>} run @param {RegExp} message */
const rejects = (run, message) => expect(run).rejects.toMatchObject({ publicMessage: expect.stringMatching(message) });

beforeEach(() => {
  vi.stubEnv("ANTHROPIC_MODEL", "sample-model");
  vi.stubGlobal("fetch", fetchMock);
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

describe("editFile", () => {
  it("sends only the shown text and returns the edited draft", async () => {
    answer({ message: "Changed the greeting.", edits: [{ old: "'Hello '", new: "'Hi '" }] });
    await expect(editFile(KEY, body())).resolves.toEqual({
      text: SOURCE.replace("Hello", "Hi"), message: "Changed the greeting.",
    });
    const request = sent();
    expect(request.model).toBe("sample-model");
    expect(request.tool_choice).toMatchObject({ type: "tool", name: "edit_file" });
    expect(JSON.parse(request.messages[0].content)).toEqual({
      path: "local/greet.mjs", instruction: "Say Hi instead of Hello.", file: SOURCE,
    });
    expect(fetchMock.mock.calls[0][1].redirect).toBe("error");
  });

  it("applies several replacements in order", async () => {
    answer({ message: "Renamed.", edits: [{ old: "greet(name)", new: "greet(person)" }, { old: "+ name", new: "+ person" }] });
    const { text } = await editFile(KEY, body());
    expect(text).toBe("export function greet(person) {\n  return 'Hello ' + person;\n}\n");
  });

  it("asks for a model key without calling the network", async () => {
    await rejects(editFile(undefined, body()), /Connect Claude/);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it.each([[401, /rejected/], [429, /rate limit/], [500, /model request failed/]])("reports status %s", async (status, message) => {
    fetchMock.mockResolvedValueOnce(new Response("{}", { status }));
    await rejects(editFile(KEY, body()), message);
  });

  it("refuses an answer without exactly one edit_file call", async () => {
    fetchMock.mockResolvedValueOnce(new Response(JSON.stringify({ content: [{ type: "text", text: "Done" }], stop_reason: "end_turn" })));
    await rejects(editFile(KEY, body()), /No complete edit/);
    answer({ message: "x", edits: [{ old: "Hello", new: "Hi" }] }, "max_tokens");
    await rejects(editFile(KEY, body()), /No complete edit/);
  });

  it("reports cancellation", async () => {
    const controller = new AbortController();
    controller.abort();
    fetchMock.mockRejectedValueOnce(new DOMException("aborted", "AbortError"));
    await rejects(editFile(KEY, body(), controller.signal), /cancelled/);
  });
});

describe("readRequest", () => {
  it.each([
    ["an extra field", body({ root: "/" })],
    ["a missing instruction", (({ instruction, ...rest }) => rest)(body())],
    ["a non-string text", body({ text: 4 })],
    ["an array", [body()]],
  ])("rejects %s", (_, input) => refused(() => readRequest(input), /path, its text and an instruction/));

  it.each([
    "README.md", "plugins/plugin.schema.json", "local/../.env", "/etc/passwd", ".hidden/notes.md",
    "static/panel/forge-dist/app.js", "src/secrets/key.ts", "local/api-key.mjs", "local\\api.mjs",
  ])("rejects the path %s", path => refused(() => readRequest(body({ path })), /Only source files/));

  it("accepts source under each allowed root", () => {
    expect(["static/panel/project/Editor.tsx", "local/api.mjs", "src/core/evaluate.ts"].every(editable)).toBe(true);
  });

  it("bounds the request body and instruction", () => {
    refused(() => readRequest(body({ text: "x".repeat(64 * 1024) })), /too large/);
    refused(() => readRequest(body({ instruction: "  " })), /1 to 1,000/);
    refused(() => readRequest(body({ instruction: "x".repeat(1001) })), /1 to 1,000/);
  });

  it("never sends masked or credential-like text", () => {
    refused(() => readRequest(body({ text: "const key = '[redacted]';\n" })), /sensitive/);
    refused(() => readRequest(body({ text: "const k = 'ghp_" + "a".repeat(30) + "';\n" })), /sensitive/);
  });
});

describe("applyEdits", () => {
  const edit = (/** @type {unknown[]} */ edits) => applyEdits(SOURCE, { message: "ok", edits });

  it("inserts replacement text literally", () => {
    expect(edit([{ old: "'Hello '", new: "'$& $1'" }]).text).toContain("'$& $1'");
  });

  it.each([
    ["a missing match", [{ old: "Goodbye", new: "x" }]],
    ["an ambiguous match", [{ old: "e", new: "E" }]],
    ["an empty old string", [{ old: "", new: "x" }]],
    ["an extra edit field", [{ old: "Hello", new: "Hi", path: "/etc/passwd" }]],
    ["no edits", []],
    ["too many edits", Array.from({ length: 25 }, () => ({ old: "Hello", new: "Hello" }))],
  ])("refuses %s", (_, edits) => refused(() => edit(edits), /does not match/));

  it("refuses no-op, oversized and credential results", () => {
    refused(() => edit([{ old: "Hello", new: "Hello" }]), /no change/);
    const big = "Z".repeat(16000);
    refused(() => edit(["Hello", "greet", "return", "name)", "+ name"].map(old => ({ old, new: big }))), /too large/);
    refused(() => edit([{ old: "Hello", new: "ghp_" + "b".repeat(30) }]), /credential/);
  });
});
