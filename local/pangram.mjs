// Standalone adapter for the Pangram text detection REST API.

const API = "https://text.external-api.pangram.com/task";
const DEFAULT_TIMEOUT_MS = 60_000;
const MAX_TIMEOUT_MS = 120_000;
const DEFAULT_POLL_MS = 1_000;
const TASK_ID = /^[A-Za-z0-9._-]{1,128}$/;

/** @typedef {{ human: number, assisted: number, ai: number }} Scores */
/** @typedef {{ signal?: AbortSignal, timeoutMs?: number, pollMs?: number }} ScanOptions */

/**
 * Scores a text and returns the human, AI-assisted and AI fractions (0..1).
 * @param {string} text
 * @param {string} key
 * @param {ScanOptions} [options]
 * @returns {Promise<Scores>}
 */
export async function scan(text, key, options = {}) {
  if (typeof key !== "string" || key.trim() === "") throw new Error("A Pangram API key is required.");
  if (typeof text !== "string" || text.trim() === "") throw new Error("Enter some text to scan.");
  if (options.signal?.aborted) throw new Error("Scan was cancelled.");

  const timeoutMs = clamp(options.timeoutMs, DEFAULT_TIMEOUT_MS, 1, MAX_TIMEOUT_MS);
  const pollMs = clamp(options.pollMs, DEFAULT_POLL_MS, 0, 10_000);
  const timeout = AbortSignal.timeout(timeoutMs);
  const signal = options.signal ? AbortSignal.any([options.signal, timeout]) : timeout;

  try {
    const created = await request(API, key, signal, {
      method: "POST",
      body: JSON.stringify({ text, model: "default", public_dashboard_link: false }),
    });
    const taskId = created?.task_id;
    if (typeof taskId !== "string" || !TASK_ID.test(taskId)) throw invalid();

    for (;;) {
      const task = await request(`${API}/${encodeURIComponent(taskId)}`, key, signal, { method: "GET" });
      if (task?.stage === "STAGE_SUCCESS") return scores(task);
      if (task?.stage === "STAGE_FAILED") throw new SafeError("Pangram could not analyze this text.");
      if (typeof task?.stage !== "string") throw invalid();
      await sleep(pollMs, signal);
    }
  } catch (error) {
    if (options.signal?.aborted) throw new Error("Scan was cancelled.");
    if (timeout.aborted) throw new Error("Scan timed out.");
    if (error instanceof SafeError) throw new Error(error.message);
    throw new Error("Could not reach Pangram.");
  }
}

class SafeError extends Error {}

function invalid() {
  return new SafeError("Pangram returned an invalid response.");
}

/**
 * @param {string} url
 * @param {string} key
 * @param {AbortSignal} signal
 * @param {{ method: string, body?: string }} init
 * @returns {Promise<Record<string, unknown> | null>}
 */
async function request(url, key, signal, init) {
  /** @type {Record<string, string>} */
  const headers = { "x-api-key": key, accept: "application/json" };
  if (init.body !== undefined) headers["content-type"] = "application/json";
  const response = await fetch(url, { ...init, headers, signal, redirect: "error" });
  if (!response.ok) throw new SafeError(statusMessage(response.status));
  let body;
  try {
    body = await response.json();
  } catch {
    throw invalid();
  }
  if (body === null || typeof body !== "object" || Array.isArray(body)) throw invalid();
  return body;
}

/** @param {number} status */
function statusMessage(status) {
  if (status === 401 || status === 403) return "Pangram rejected the API key.";
  if (status === 402) return "Pangram credits are exhausted.";
  if (status === 413) return "The text is too long for Pangram.";
  if (status === 429) return "Pangram rate limit reached. Try again later.";
  if (status >= 500) return "Pangram is unavailable. Try again later.";
  return "Pangram rejected the request.";
}

/**
 * @param {Record<string, unknown>} task
 * @returns {Scores}
 */
export function scores(task) {
  const human = task.fraction_human;
  const assisted = task.fraction_ai_assisted;
  const ai = task.fraction_ai;
  const values = [human, assisted, ai];
  const valid = values.every((v) => typeof v === "number" && Number.isFinite(v) && v >= 0 && v <= 1);
  if (!valid) throw invalid();
  const sum = /** @type {number[]} */ (values).reduce((a, b) => a + b, 0);
  if (Math.abs(sum - 1) > 0.01) throw invalid();
  return { human: /** @type {number} */ (human), assisted: /** @type {number} */ (assisted), ai: /** @type {number} */ (ai) };
}

/**
 * @param {unknown} value
 * @param {number} fallback
 * @param {number} min
 * @param {number} max
 */
function clamp(value, fallback, min, max) {
  if (typeof value !== "number" || !Number.isFinite(value)) return fallback;
  return Math.min(max, Math.max(min, value));
}

/**
 * @param {number} ms
 * @param {AbortSignal} signal
 * @returns {Promise<void>}
 */
function sleep(ms, signal) {
  return new Promise((resolve, reject) => {
    if (signal.aborted) return reject(signal.reason);
    const onAbort = () => {
      clearTimeout(timer);
      reject(signal.reason);
    };
    const timer = setTimeout(() => {
      signal.removeEventListener("abort", onAbort);
      resolve();
    }, ms);
    signal.addEventListener("abort", onAbort, { once: true });
  });
}
