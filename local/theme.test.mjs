import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const BASE_THEME = ".app {\n  --paper: #fdfdfb;\n  --ink: #1d2925;\n}\n.app.dark {\n  --paper: #141916;\n  --ink: #f2f6f1;\n}\n";
vi.mock("/src/live/catalog.json", () => ({
  default: {
    "App.tsx": "export default function App() { return <main>Chat</main>; }",
    "theme.css": BASE_THEME,
  },
}));
vi.mock("/src/live/guide.ts", () => ({ codeGuide: "GUIDE" }));
vi.mock("./stream.mjs", () => ({ readStream: vi.fn() }));
const { chat } = await import("./chat.mjs");
const { backgroundColor, wantsCode } = await import("../src/live/intent.ts");
const { backgroundEdit } = await import("./theme.mjs");
const { contrast, themeWithBackground } = await import("../src/live/palette.ts");

const KEY = "sample-model-key-0000";
/** @type {import("vitest").Mock<(url: string, init: RequestInit) => Promise<Response>>} */
const fetchMock = vi.fn();
/** @param {string} content */
const ask = (content) => [{ role: "user", content }];
/** @param {string} text @param {Record<string, string>} [files] */
const send = (text, files = {}) => chat(KEY, ask(text), [], undefined, "", undefined, undefined, undefined, undefined, undefined, { files });
/** @param {string} css @param {string} selector */
const tokens = (css, selector) => {
  const start = css.lastIndexOf(selector + " {");
  const body = css.slice(start, css.indexOf("}", start));
  return Object.fromEntries([...body.matchAll(/(--[a-z]+): (#[0-9a-f]{6})/g)].map(m => [m[1], m[2]]));
};

beforeEach(() => vi.stubGlobal("fetch", fetchMock));
afterEach(() => { vi.unstubAllGlobals(); vi.clearAllMocks(); });

describe("explicit app background requests from chat", () => {
  it.each([
    ["make the background of ygg black", "#000000"],
    ["black background i said", "#000000"],
    ["Make Yggdrasil's background black.", "#000000"],
    ["can you change the app background to white please", "#ffffff"],
    ["set the background colour to #1A2b3C", "#1a2b3c"],
    ["background #fff", "#ffffff"],
    ["pon el fondo de ygg negro", "#000000"],
  ])("returns complete theme.css for %j without a model call", async (text, hex) => {
    const answer = await send(text);
    expect(fetchMock).not.toHaveBeenCalled();
    expect(answer).toMatchObject({ type: "code", edits: { "theme.css": expect.stringContaining("--paper: " + hex) } });
    expect(answer.edits["theme.css"].startsWith(BASE_THEME.trimEnd())).toBe(true);
    expect(wantsCode(text)).toBe(true);
  });

  it.each([
    "what is the background color of ygg?", "how do I make the background black?", "Write a LinkedIn post with a black background",
    "generate an image with a black background", "make the sidebar background black", "make the background black and build a calculator",
    "make the background black with white text", "don't make the background black", "make the background black or white",
    "make the background black; } body { display: none", "set the background to #12345", "set the background to url(x.png)",
    "make the canvas background black", "make it black", "turn ygg navy", "Make the Jira workspace background black",
  ])("leaves %j to the model", async (text) => {
    expect(backgroundColor(text)).toBeNull();
    fetchMock.mockResolvedValueOnce(new Response(JSON.stringify({ content: [{ type: "text", text: "ok" }], stop_reason: "end_turn" })));
    await expect(send(text)).resolves.toEqual({ type: "message", text: "ok" });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("keeps compile repairs and legacy browsers on the model path", async () => {
    fetchMock.mockResolvedValueOnce(new Response(JSON.stringify({ content: [{ type: "text", text: "ok" }], stop_reason: "end_turn" })));
    await chat(KEY, ask("make the background black"), []);
    expect(JSON.parse(String(fetchMock.mock.calls[0][1].body)).tools.map((/** @type {{name: string}} */ t) => t.name)).toEqual(["propose_change"]);
  });
});

describe("themeWithBackground", () => {
  const personal = ".app { --paper: #fdfdfb; }\n.app .brand-mark { letter-spacing: 2px; }\n";

  it("keeps personal CSS, replaces its own block on repeat and restores cleanly", () => {
    const black = themeWithBackground(personal, "#000000");
    expect(black.startsWith(personal.trimEnd())).toBe(true);
    const red = themeWithBackground(black, "#ff0000");
    expect(red.match(/ygg:background start/g)).toHaveLength(1);
    expect(red).toContain("--paper: #ff0000");
    expect(red).not.toContain("--paper: #000000");
    expect(red).toContain(".brand-mark { letter-spacing: 2px; }");
    expect(themeWithBackground(red, "#000000")).toBe(black);
  });

  it.each(["#000000", "#ffffff", "#ff0000", "#ffff00", "#808080", "#1a2b3c", "#000080"])("keeps text readable on %s in light and dark", (hex) => {
    const css = themeWithBackground("", hex);
    for (const selector of [".app", ".app.dark"]) expect(css).toContain(selector);
    const t = tokens(css, ".app,\n.app.dark");
    expect(t["--paper"]).toBe(hex);
    expect(contrast(t["--ink"], t["--paper"])).toBeGreaterThanOrEqual(hex === "#000000" || hex === "#ffffff" ? 15 : 4.5);
    expect(contrast(t["--ink"], t["--panel"])).toBeGreaterThanOrEqual(4.5);
    expect(contrast(t["--muted"], t["--paper"])).toBeGreaterThanOrEqual(4.5);
    expect(contrast(t["--muted"], t["--panel"])).toBeGreaterThanOrEqual(4.5);
    expect(contrast(t["--brand"], t["--paper"])).toBeGreaterThanOrEqual(3);
    expect(contrast(t["--button"], t["--brand"])).toBeGreaterThanOrEqual(4.5);
    expect(css).toMatch(["#ffffff", "#ffff00", "#808080", "#ff0000"].includes(hex) ? /color-scheme: light/ : /color-scheme: dark/);
  });

  it("builds the edit from browser overrides before the catalog", () => {
    const answer = backgroundEdit("black background", { "theme.css": personal });
    expect(answer?.edits["theme.css"]).toContain(".brand-mark");
    expect(answer?.text).not.toMatch(/live|applied|done/i);
    expect(backgroundEdit("hello", { "theme.css": BASE_THEME })).toBeNull();
  });
});
