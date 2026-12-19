import { createReadStream } from "node:fs";
import { realpath, stat } from "node:fs/promises";
import { createServer } from "node:http";
import { extname, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";

/** @typedef {import("node:http").IncomingMessage} Req */
/** @typedef {import("node:http").ServerResponse} Res */
/** @typedef {(pathname: string, body: unknown, signal: AbortSignal, onDraft?: (text:string) => void) => Promise<Record<string, unknown>>} Api */
/** @typedef {(req: Req, res: Res) => unknown} PageHandler */

export const MAX_BODY = 64 * 1024;
const NOSNIFF = { "x-content-type-options": "nosniff" };
const OUT = fileURLToPath(new URL("../static/panel/out/", import.meta.url));
const TYPES = /** @type {Record<string, string>} */ ({
  ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8", ".txt": "text/plain; charset=utf-8", ".svg": "image/svg+xml",
  ".png": "image/png", ".jpg": "image/jpeg", ".webp": "image/webp", ".ico": "image/x-icon", ".woff": "font/woff",
  ".woff2": "font/woff2", ".ttf": "font/ttf", ".otf": "font/otf",
});

class HttpError extends Error {
  /** @param {number} status @param {string} message @param {Record<string, string>} [headers] */
  constructor(status, message, headers = {}) {
    super(message);
    this.status = status;
    this.headers = headers;
  }
}

/** @param {Res} res @param {number} status @param {unknown} value @param {Record<string, string>} [headers] */
function sendJson(res, status, value, headers = {}) {
  const text = JSON.stringify(value);
  const type = TYPES[".json"];
  res.writeHead(status, { ...headers, ...NOSNIFF, "cache-control": "no-store", "content-type": type, "content-length": Buffer.byteLength(text) });
  res.end(text);
}

/** @param {unknown} error Only a short single-line `publicMessage` string is shown to the client. */
function publicMessage(error) {
  const message = error && typeof error === "object" && "publicMessage" in error ? error.publicMessage : undefined;
  const safe = typeof message === "string" && /^[^\u0000-\u001f\u007f]{1,200}$/.test(message);
  return safe ? message : "Request failed";
}

/** @param {Req} req @returns {Promise<unknown>} */
async function readJson(req) {
  const tooLarge = () => new HttpError(413, "Request too large", { connection: "close" });
  if (Number(req.headers["content-length"] ?? 0) > MAX_BODY) throw tooLarge();
  /** @type {Buffer[]} */
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > MAX_BODY) throw tooLarge();
    chunks.push(chunk);
  }
  try {
    return JSON.parse(Buffer.concat(chunks).toString("utf8"));
  } catch {
    throw new HttpError(400, "Invalid JSON");
  }
}

/** @param {Req} req @param {Res} res @param {string} pathname @param {Api} api @param {string} origin */
async function handleApi(req, res, pathname, api, origin) {
  if (req.method !== "POST") throw new HttpError(405, "Method not allowed", { allow: "POST" });
  const site = req.headers["sec-fetch-site"];
  const sameOrigin = req.headers.origin === origin && (site === undefined || site === "same-origin");
  if (!sameOrigin || req.headers["x-yggdrasil"] !== "1") throw new HttpError(403, "Forbidden");
  const type = String(req.headers["content-type"] ?? "").split(";")[0].trim().toLowerCase();
  if (type !== "application/json") throw new HttpError(415, "Expected application/json");
  const body = await readJson(req);
  const controller = new AbortController();
  res.once("close", () => res.writableFinished || controller.abort());
  const stream = pathname === "/api/chat" && req.headers.accept === "application/x-ndjson";
  const line = (/** @type {unknown} */ data) => JSON.stringify(data) + "\n";
  function preview(/** @type {string} */ draft) {
    if (controller.signal.aborted) return;
    if (!res.headersSent) res.writeHead(200, { ...NOSNIFF, "cache-control": "no-store", "content-type": "application/x-ndjson" });
    res.write(line({ draft }));
  }
  try {
    const result = stream ? await api(pathname, body, controller.signal, preview) : await api(pathname, body, controller.signal);
    if (!result || typeof result !== "object" || Array.isArray(result)) throw new Error("Invalid result");
    if (res.headersSent) res.end(line({ result }));
    else if (!controller.signal.aborted) sendJson(res, 200, result);
  } catch (error) {
    const failure = { error: publicMessage(error) };
    if (res.headersSent) res.end(line(failure));
    else if (!controller.signal.aborted) sendJson(res, 400, failure);
  }
}

/** @param {string} pathname @returns {string[] | null} */
function safeParts(pathname) {
  let decoded;
  try {
    decoded = decodeURIComponent(pathname);
  } catch {
    return null;
  }
  const parts = decoded.slice(1).split("/");
  const bad = /[\\\u0000]/.test(decoded) || parts.some((part) => part === "" || part === "." || part === "..");
  return bad ? null : parts;
}

/** @param {string} root @param {string} pathname */
async function staticFile(root, pathname) {
  if (pathname === "/" || pathname === "/index.html") return resolve(root, "index.html");
  if (!pathname.startsWith("/_next/static/")) return null;
  const parts = safeParts(pathname);
  if (!parts) return null;
  const real = [resolve(root, "_next", "static"), resolve(root, ...parts)].map((path) => realpath(path));
  const [realBase, realFile] = await Promise.all(real).catch(() => [null, null]);
  return realBase && realFile?.startsWith(realBase + sep) ? realFile : null;
}

/** @param {Req} req @param {Res} res @param {string} root @param {string} pathname */
async function serveStatic(req, res, root, pathname) {
  if (req.method !== "GET" && req.method !== "HEAD") throw new HttpError(405, "Method not allowed", { allow: "GET, HEAD" });
  const file = await staticFile(root, pathname);
  const type = file ? TYPES[extname(file).toLowerCase()] : undefined;
  const info = file && type ? await stat(file).catch(() => null) : null;
  if (!file || !type || !info?.isFile()) throw new HttpError(404, "Not found");
  const cache = pathname.startsWith("/_next/static/") ? "public, max-age=31536000, immutable" : "no-cache";
  res.writeHead(200, { ...NOSNIFF, "content-type": type, "content-length": info.size, "cache-control": cache });
  if (req.method === "HEAD") return void res.end();
  createReadStream(file).on("error", () => res.destroy()).pipe(res);
}

/**
 * @param {{ api: Api, handlePage?: PageHandler, port?: number, root?: string }} options
 * @returns {(req: Req, res: Res) => Promise<void>}
 */
export function createApp({ api, handlePage, port = 3147, root = OUT }) {
  const host = `127.0.0.1:${port}`;
  const origin = `http://${host}`;
  return async (req, res) => {
    try {
      if (req.headers.host !== host) throw new HttpError(403, "Forbidden");
      if (!req.url?.startsWith("/")) throw new HttpError(400, "Bad request");
      const { pathname } = new URL(req.url, origin);
      if (pathname === "/api" || pathname.startsWith("/api/")) return await handleApi(req, res, pathname, api, origin);
      if (handlePage && (req.method === "GET" || req.method === "HEAD")) return void (await handlePage(req, res));
      await serveStatic(req, res, root, pathname);
    } catch (error) {
      if (res.headersSent) return void res.destroy();
      const known = error instanceof HttpError;
      sendJson(res, known ? error.status : 500, { error: known ? error.message : "Server error" }, known ? error.headers : {});
    }
  };
}

/** @param {number} port */
async function startNextDev(port) {
  const { default: next } = await import("next");
  const dir = fileURLToPath(new URL("../static/panel", import.meta.url));
  const app = next({ dev: true, dir, hostname: "127.0.0.1", port, webpack: true });
  await app.prepare();
  return { handlePage: app.getRequestHandler(), upgrade: app.getUpgradeHandler() };
}

async function main() {
  const port = Number(process.env.PORT || 3147);
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error("PORT must be a port number");
  const { api } = await import("./api.mjs");
  const dev = process.argv.includes("--dev") ? await startNextDev(port) : undefined;
  const server = createServer(createApp({ api, handlePage: dev?.handlePage, port }));
  server.on("upgrade", (req, socket, head) => {
    if (dev && req.headers.host === `127.0.0.1:${port}`) return void dev.upgrade(req, socket, head);
    socket.destroy();
  });
  server.listen(port, "127.0.0.1", () => console.log(`Yggdrasil on http://127.0.0.1:${port}`));
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((error) => {
    console.error(error instanceof Error ? error.message : "Server failed to start");
    process.exitCode = 1;
  });
}
