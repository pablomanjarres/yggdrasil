import { mkdir, mkdtemp, rm, symlink, writeFile } from "node:fs/promises";
import { createServer, request } from "node:http";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { MAX_BODY, createApp } from "./server.mjs";

let dir = "";
let port = 0;
/** @type {import("node:http").Server} */
let server;
/** @type {import("vitest").Mock<(pathname: string, body: unknown, signal: AbortSignal, preview?: (draft:string)=>void) => Promise<Record<string, unknown>>>} */
const api = vi.fn();
/** @type {import("vitest").Mock<(req: import("node:http").IncomingMessage, res: import("node:http").ServerResponse) => void>} */
const page = vi.fn((_req, res) => void res.end("dev page"));
/** @type {ReturnType<typeof createApp>} */
let app;

/**
 * @param {string} method @param {string} path
 * @param {{ headers?: Record<string, string>, body?: string, destroy?: boolean }} [options]
 * @returns {Promise<{ status: number, headers: import("node:http").IncomingHttpHeaders, text: string }>}
 */
function call(method, path, options = {}) {
  return new Promise((done, fail) => {
    const headers = { host: `127.0.0.1:${port}`, ...options.headers };
    const req = request({ host: "127.0.0.1", port, method, path, headers }, (res) => {
      let text = "";
      res.setEncoding("utf8").on("data", (part) => (text += part));
      res.on("end", () => done({ status: res.statusCode ?? 0, headers: res.headers, text }));
    });
    req.on("error", options.destroy ? () => done({ status: 0, headers: {}, text: "" }) : fail);
    if (!options.destroy) return void req.end(options.body);
    req.write(options.body ?? "");
    setTimeout(() => req.destroy(), 50);
  });
}

const apiHeaders = () => ({ origin: `http://127.0.0.1:${port}`, "content-type": "application/json", "x-yggdrasil": "1" });

/** @param {string} path @param {unknown} body @param {Record<string, string>} [headers] */
function post(path, body, headers = {}) {
  const base = { ...apiHeaders(), "sec-fetch-site": "same-origin" };
  return call("POST", path, { headers: { ...base, ...headers }, body: JSON.stringify(body) });
}

beforeAll(async () => {
  dir = await mkdtemp(join(tmpdir(), "ygg-server-"));
  const files = {
    "out/index.html": "<p>home</p>", "out/404.html": "missing", "out/secret.txt": "secret", "outside.js": "outside",
    "out/_next/static/chunks/app.js": "run()", "out/_next/static/chunks/notes.env": "x", "out/_next/static/media/plex.woff2": "font",
  };
  for (const [name, text] of Object.entries(files)) {
    await mkdir(dirname(join(dir, name)), { recursive: true });
    await writeFile(join(dir, name), text);
  }
  await symlink(join(dir, "outside.js"), join(dir, "out/_next/static/chunks/link.js"));
  server = createServer((req, res) => void app(req, res));
  await new Promise((ready) => server.listen(0, "127.0.0.1", () => ready(null)));
  const address = server.address();
  port = typeof address === "object" && address ? address.port : 0;
});

beforeEach(() => {
  api.mockReset();
  page.mockClear();
  app = createApp({ api, port, root: join(dir, "out") });
});

afterAll(async () => {
  await Promise.all([new Promise((closed) => server.close(() => closed(null))), rm(dir, { recursive: true, force: true })]);
});

describe("static files", () => {
  it("serves the index, chunks and fonts with their types", async () => {
    const home = await call("GET", "/");
    expect([home.status, home.text, home.headers["content-type"]]).toEqual([200, "<p>home</p>", "text/html; charset=utf-8"]);
    expect((await call("GET", "/index.html")).text).toBe("<p>home</p>");
    const chunk = await call("GET", "/_next/static/chunks/app.js?v=1");
    expect([chunk.text, chunk.headers["content-type"]]).toEqual(["run()", "text/javascript; charset=utf-8"]);
    expect(chunk.headers["cache-control"]).toContain("immutable");
    expect((await call("GET", "/_next/static/media/plex.woff2")).headers["content-type"]).toBe("font/woff2");
  });

  it("answers HEAD without a body", async () => {
    const head = await call("HEAD", "/_next/static/chunks/app.js");
    expect([head.status, head.text, head.headers["content-length"]]).toEqual([200, "", "5"]);
  });

  it.each([
    "/_next/static/../../secret.txt", "/_next/static/%2e%2e/%2e%2e/secret.txt", "/_next/static/..%5c..%5csecret.txt",
    "/_next/static/chunks%2f..%2f..%2f..%2fsecret.txt", "/_next/static/chunks/%00app.js", "/_next/static/chunks/link.js",
    "/_next/static/chunks", "/_next/static/chunks/notes.env", "/_next/static/%E0%A4%A", "/secret.txt", "/404.html",
  ])("refuses %s", async (path) => {
    const reply = await call("GET", path);
    expect([reply.status, reply.text]).toEqual([404, '{"error":"Not found"}']);
  });

  it("allows only GET and HEAD for pages", async () => {
    const reply = await call("POST", "/", { body: "{}" });
    expect([reply.status, reply.headers.allow]).toEqual([405, "GET, HEAD"]);
  });

  it("hands pages to the dev handler but keeps the API", async () => {
    app = createApp({ api, handlePage: page, port, root: join(dir, "out") });
    api.mockResolvedValue({ ok: true });
    expect((await call("GET", "/_next/static/chunks/app.js")).text).toBe("dev page");
    expect((await post("/api/tools", {})).text).toBe('{"ok":true}');
    expect(page).toHaveBeenCalledTimes(1);
  });
});

describe("host", () => {
  it.each(["localhost:PORT", "127.0.0.1", "127.0.0.1:1", "evil.test"])("rejects %s", async (host) => {
    expect((await call("GET", "/", { headers: { host: host.replace("PORT", String(port)) } })).status).toBe(403);
  });
});

describe("api", () => {
  it("streams transient previews only to an opted-in chat and terminates with the validated result", async () => {
    api.mockImplementation(async (_path, _body, _signal, preview) => {
      preview?.("a\nb");
      return { type: "canvas" };
    });
    const res = await post("/api/chat", {}, { accept: "application/x-ndjson" });
    expect(res.headers["content-type"]).toEqual("application/x-ndjson");
    expect(res.text.trim().split("\n").map(s => JSON.parse(s))).toEqual([{ draft: "a\nb" }, { result: { type: "canvas" } }]);
    api.mockImplementation((_path, _body, _signal, preview) => {
      preview?.("discard this");
      throw new Error("internal detail");
    });
    const failed = await post("/api/chat", {}, { accept: "application/x-ndjson" });
    expect(failed.text).toContain('"error":"Request failed"');
    expect(failed.text).not.toContain("internal detail");
  });

  it("calls the api with the pathname, body and a signal", async () => {
    api.mockResolvedValue({ tools: [] });
    const reply = await post("/api/tools/list?x=1", { a: 1 });
    expect([reply.status, JSON.parse(reply.text)]).toEqual([200, { tools: [] }]);
    expect(api).toHaveBeenCalledWith("/api/tools/list", { a: 1 }, expect.any(AbortSignal));
    expect(reply.headers["access-control-allow-origin"]).toBeUndefined();
    expect(reply.headers["cache-control"]).toBe("no-store");
  });

  it.each([
    ["no origin", { origin: "" }, 403], ["a localhost origin", { origin: "http://localhost:3147" }, 403],
    ["a null origin", { origin: "null" }, 403], ["a cross-site fetch", { "sec-fetch-site": "cross-site" }, 403],
    ["no marker header", { "x-yggdrasil": "" }, 403], ["form content", { "content-type": "text/plain" }, 415],
  ])("rejects %s", async (_name, headers, status) => {
    expect((await post("/api/tools", {}, /** @type {Record<string, string>} */ (headers))).status).toBe(status);
    expect(api).not.toHaveBeenCalled();
  });

  it("rejects methods other than POST and preflights", async () => {
    for (const method of ["GET", "OPTIONS", "PUT"]) {
      const reply = await call(method, "/api/tools");
      expect([reply.status, reply.headers.allow]).toEqual([405, "POST"]);
    }
  });

  it("limits the body to 64 KiB", async () => {
    api.mockResolvedValue({ ok: true });
    expect((await post("/api/tools", "a".repeat(MAX_BODY - 2))).status).toBe(200);
    expect((await post("/api/tools", "a".repeat(MAX_BODY))).status).toBe(413);
    expect((await post("/api/tools", "a".repeat(MAX_BODY + 10), { "transfer-encoding": "chunked" })).status).toBe(413);
    expect(api).toHaveBeenCalledTimes(1);
  });

  it("rejects malformed JSON and returns only safe public error messages", async () => {
    const bad = await call("POST", "/api/tools", { headers: apiHeaders(), body: "{" });
    expect([bad.status, bad.text, api.mock.calls.length]).toEqual([400, '{"error":"Invalid JSON"}', 0]);
    api.mockRejectedValueOnce(new Error("token abc at /Users/x"));
    expect((await post("/api/x", {})).text).toBe('{"error":"Request failed"}');
    api.mockRejectedValueOnce(Object.assign(new Error("inner"), { publicMessage: "Tool name is taken" }));
    expect(await post("/api/x", {})).toMatchObject({ status: 400, text: '{"error":"Tool name is taken"}' });
    api.mockRejectedValueOnce(Object.assign(new Error("inner"), { publicMessage: "bad\nline" }));
    expect((await post("/api/x", {})).text).toBe('{"error":"Request failed"}');
    api.mockResolvedValueOnce(/** @type {never} */ (["not", "an", "object"]));
    expect((await post("/api/x", {})).status).toBe(400);
  });

  it("aborts the api call when the client disconnects", async () => {
    /** @type {Promise<boolean>} */
    const aborted = new Promise((seen) => {
      api.mockImplementation((_path, _body, signal) => new Promise(() => signal.addEventListener("abort", () => seen(true))));
    });
    await call("POST", "/api/slow", { headers: { ...apiHeaders(), "content-length": "2" }, body: "{}", destroy: true });
    expect(await aborted).toBe(true);
  });
});
