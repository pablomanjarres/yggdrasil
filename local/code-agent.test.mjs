import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("/src/live/catalog.json", () => ({
  default: {
    "App.tsx": "export default function App() { return <main>Chat</main>; }",
    "theme.css": ":root { --ink: #111; }",
    "tools/Counter.tsx": "export function Counter() { return null; }",
    "lib/format.ts": "export const format = (n: number) => String(n);",
  },
}));
vi.mock("/src/live/guide.ts", () => ({ codeGuide: "GUIDE: use React function components." }));
vi.mock("./stream.mjs", () => ({ readStream: vi.fn() }));
const { chat } = await import("./chat.mjs");
const { api } = await import("./api.mjs");
const { wantsCode } = await import("./code-agent.mjs");

const KEY = "sample-model-key-0000";
/** @type {import("vitest").Mock<(url: string, init: RequestInit) => Promise<Response>>} */
const fetchMock = vi.fn();
/** @param {unknown[]} content @param {string} stop */
const respond = (content, stop) =>
  fetchMock.mockResolvedValueOnce(new Response(JSON.stringify({ content, stop_reason: stop })));
/** @param {string} name @param {unknown} input @param {string} [id] */
const use = (name, input, id = "t1") => ({ type: "tool_use", id, name, input });
/** @param {number} [n] */
const sent = (n = 0) => JSON.parse(String(fetchMock.mock.calls[n][1].body));
/** @param {string} content */
const ask = (content) => [{ role: "user", content }];
/** @param {Promise<unknown>} run @param {RegExp} message */
const refused = (run, message) => expect(run).rejects.toMatchObject({ publicMessage: expect.stringMatching(message) });
const edits = (/** @type {Record<string, string|null>} */ files) => JSON.stringify(files);
const names = (/** @type {{tools: {name: string}[]}} */ body) => body.tools.map(t => t.name);

beforeEach(() => {
  vi.stubEnv("ANTHROPIC_API_KEY", KEY);
  vi.stubEnv("ANTHROPIC_MODEL", "sample-model");
  vi.stubGlobal("fetch", fetchMock);
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

describe("live app code from ordinary chat", () => {
  it("forces write_app_code for an explicit redesign and returns complete edits", async () => {
    const app = "export default function App() { return <main className='dark'>Chat</main>; }";
    respond([use("write_app_code", { message: "Dark layout", edits: edits({ "App.tsx": app, "theme.css": ".app {color:white}", "tools/Pomodoro.tsx": "export {}" }) })], "tool_use");
    await expect(chat(KEY, ask("Redesign the entire app with a dark sidebar"), [], undefined, "", undefined, undefined, undefined, undefined, undefined, { files: {} }))
      .resolves.toEqual({ type: "code", text: "Dark layout", edits: { "App.tsx": app, "theme.css": ".app {color:white}", "tools/Pomodoro.tsx": "export {}" } });
    const body = sent();
    expect(body.tool_choice).toEqual({ type: "tool", name: "write_app_code", disable_parallel_tool_use: true });
    expect(names(body)).toEqual(["propose_change", "write_app_code", "read_app_file"]);
    expect(body.system).toContain("GUIDE: use React function components.");
    expect(body.system).toContain("tools/Counter.tsx");
    expect(body.system).toContain("never say the change is live");
    expect(body.system).not.toContain("String(n)");
  });

  it("retrieves omitted files before applying a combined app and tool change", async () => {
    const theme = { path: "theme.css", source: ".app { color:navy }" };
    const tool = { path: "tools/Rate.tsx", source: "export default () => <div>Rate</div>" };
    respond([use("write_app_code", { message: "Redesign", edits: [theme] })], "tool_use");
    respond([use("write_app_code", { message: "Redesign and calculator", edits: [theme,tool] })], "tool_use");
    const messages = ask("Redesign the entire app and build a calculator");
    const result = await api("/api/chat", { messages, tools: [], code: {} });
    expect(result).toMatchObject({ type: "code", edits: { "theme.css": theme.source, "tools/Rate.tsx": tool.source } });
    expect(sent(1).system).toContain("omitted part");
  });

  it("sends browser overrides, keeps content requests on auto and answers plainly", async () => {
    respond([{ type: "text", text: "Here is a summary." }], "end_turn");
    await expect(chat(KEY, ask("Summarize the release notes"), [], undefined, "", undefined, undefined, undefined, undefined, undefined,
      { files: { "App.tsx": "OVERRIDE_APP" } })).resolves.toEqual({ type: "message", text: "Here is a summary." });
    expect(sent().tool_choice.type).toBe("auto");
    expect(sent().system).toContain("OVERRIDE_APP");
  });

  it("reads one catalog file on request, then accepts the edit", async () => {
    respond([use("read_app_file", { name: "lib/format.ts" }, "r1")], "tool_use");
    respond([use("write_app_code", { message: "Reset theme", edits: edits({ "theme.css": null }) })], "tool_use");
    await expect(chat(KEY, ask("Use the number formatter in the header"), [], undefined, "", undefined, undefined, undefined, undefined, undefined, { files: {} }))
      .resolves.toEqual({ type: "code", text: "Reset theme", edits: { "theme.css": null } });
    const follow = sent(1).messages;
    expect(follow[1].role).toBe("assistant");
    expect(follow[2].content[0]).toMatchObject({ type: "tool_result", tool_use_id: "r1" });
    expect(follow[2].content[0].content).toContain("String(n)");
  });

  it("forces a repair with the compiler report through the api", async () => {
    respond([use("write_app_code", { message: "Fixed", edits: edits({ "App.tsx": "export default () => null;" }) })], "tool_use");
    const result = await api("/api/chat", { messages: ask("fix it"), tools: [], code: { "App.tsx": "broken(" }, repair: "App.tsx(1,8): ')' expected." });
    expect(result).toMatchObject({ type: "code" });
    expect(sent().tool_choice.name).toBe("write_app_code");
    expect(sent().system).toContain("')' expected.");
  });

  it("refuses edits outside editable files, bad JSON and bad overrides", async () => {
    const run = () => chat(KEY, ask("Restyle the app"), [], undefined, "", undefined, undefined, undefined, undefined, undefined, { files: {} });
    respond([use("write_app_code", { message: "x", edits: edits({ "lib/format.ts": "x" }) })], "tool_use");
    await refused(run(), /Only catalog files/);
    respond([use("write_app_code", { message: "x", edits: edits({ "tools/lowercase.tsx": "x" }) })], "tool_use");
    await refused(run(), /Only catalog files/);
    respond([use("write_app_code", { message: "x", edits: "{not json" })], "tool_use");
    await refused(run(), /incomplete/);
    respond([use("write_app_code", { message: "x", edits: edits({ "App.tsx": "  " }) })], "tool_use");
    await refused(run(), /incomplete/);
    await refused(chat(KEY, ask("hi"), [], undefined, "", undefined, undefined, undefined, undefined, undefined, { files: { "../x.ts": "a" } }), /Check the app code/);
  });

  it("keeps legacy requests without code tools", async () => {
    respond([{ type: "text", text: "ok" }], "end_turn");
    await api("/api/chat", { messages: ask("Redesign the entire app"), tools: [] });
    expect(names(sent())).toEqual(["propose_change"]);
    respond([use("write_app_code", { message: "x", edits: edits({ "App.tsx": "x" }) })], "tool_use");
    await refused(chat(KEY, ask("Redesign the app"), []), /not available/);
  });
});

describe("wantsCode", () => {
  it.each([
    "Redesign the entire app", "Build an interactive tool to compare prices", "make me a pomodoro timer",
    "Rediseña toda la aplicación", "crea una herramienta interactiva para gastos", "Redesenhe o app inteiro",
    "Refais l'interface en mode sombre",
  ])("forces code for %s", (text) => expect(wantsCode(text)).toBe(true));
  it.each([
    "Write a LinkedIn post about our new dashboard", "Edit Workspace.jsx to add a tab", "Add a plugin that summarizes text",
    "Make a list of tools for writers", "How do I redesign docs navigation?", "Tighten this paragraph", "Build a Jira widget",
  ])("leaves %s on auto", (text) => expect(wantsCode(text)).toBe(false));
});
