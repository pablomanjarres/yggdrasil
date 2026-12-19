import { afterEach, describe, expect, it, vi } from "vitest";
import { scan } from "./pangram.mjs";

const KEY = "test-key-123";
const API = "https://text.external-api.pangram.com/task";

/** @param {unknown} body @param {number} [status] */
const reply = (body, status = 200) =>
  new Response(typeof body === "string" ? body : JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });

const success = {
  stage: "STAGE_SUCCESS",
  fraction_human: 0.6,
  fraction_ai_assisted: 0.15,
  fraction_ai: 0.25,
  headline: "Mixed",
  version: "3.0",
  text: "echoed text",
};

/** @param {...(Response | Error)} responses */
function mockFetch(...responses) {
  const fn = vi.fn(async () => {
    const next = responses.shift();
    if (!next) throw new Error("unexpected call");
    if (next instanceof Error) throw next;
    return next;
  });
  vi.stubGlobal("fetch", fn);
  return fn;
}

/** @param {Promise<unknown>} promise @param {string} message */
async function rejectsWith(promise, message) {
  const error = await promise.then(() => null, (e) => e);
  expect(error).toBeInstanceOf(Error);
  expect(error.message).toBe(message);
  expect(error.message).not.toContain(KEY);
}

afterEach(() => vi.unstubAllGlobals());

describe("scan", () => {
  it("creates a task, polls until success and returns only the fractions", async () => {
    const fetch = mockFetch(
      reply({ task_id: "abc-123" }),
      reply({ stage: "STAGE_PROCESSING" }),
      reply(success),
    );
    await expect(scan("Some text.", KEY, { pollMs: 0 })).resolves.toEqual({ human: 0.6, assisted: 0.15, ai: 0.25 });

    expect(fetch).toHaveBeenCalledTimes(3);
    const [url, init] = fetch.mock.calls[0];
    expect(url).toBe(API);
    expect(init.method).toBe("POST");
    expect(init.redirect).toBe("error");
    expect(init.headers["x-api-key"]).toBe(KEY);
    expect(JSON.parse(init.body)).toEqual({ text: "Some text.", model: "default", public_dashboard_link: false });
    const [pollUrl, pollInit] = fetch.mock.calls[2];
    expect(pollUrl).toBe(`${API}/abc-123`);
    expect(pollInit.method).toBe("GET");
    expect(pollInit.headers["x-api-key"]).toBe(KEY);
    expect(pollInit.redirect).toBe("error");
  });

  it("refuses a missing key or empty text without calling the API", async () => {
    const fetch = mockFetch();
    await rejectsWith(scan("text", ""), "A Pangram API key is required.");
    await rejectsWith(scan("text", /** @type {string} */ (/** @type {unknown} */ (undefined))), "A Pangram API key is required.");
    await rejectsWith(scan("   ", KEY), "Enter some text to scan.");
    expect(fetch).not.toHaveBeenCalled();
  });

  it("reports a provider failure", async () => {
    mockFetch(reply({ task_id: "t1" }), reply({ stage: "STAGE_FAILED" }));
    await rejectsWith(scan("text", KEY, { pollMs: 0 }), "Pangram could not analyze this text.");
  });

  it("maps HTTP errors to short messages", async () => {
    mockFetch(reply({ detail: `bad key ${KEY}` }, 401));
    await rejectsWith(scan("text", KEY), "Pangram rejected the API key.");
    mockFetch(reply({ task_id: "t1" }), reply("oops", 503));
    await rejectsWith(scan("text", KEY, { pollMs: 0 }), "Pangram is unavailable. Try again later.");
  });

  it.each([
    ["non-JSON body", [reply("<html>nope</html>")]],
    ["missing task id", [reply({ id: "t1" })]],
    ["unsafe task id", [reply({ task_id: "../admin" })]],
    ["missing stage", [reply({ task_id: "t1" }), reply({})]],
    ["out of range fraction", [reply({ task_id: "t1" }), reply({ ...success, fraction_human: 1.4 })]],
    ["fractions not summing to 1", [reply({ task_id: "t1" }), reply({ ...success, fraction_ai: 0.9 })]],
    ["string fraction", [reply({ task_id: "t1" }), reply({ ...success, fraction_ai: "0.25" })]],
  ])("rejects an invalid response: %s", async (_name, responses) => {
    mockFetch(...responses);
    await rejectsWith(scan("text", KEY, { pollMs: 0 }), "Pangram returned an invalid response.");
  });

  it("hides network error details", async () => {
    mockFetch(new TypeError(`connect failed with ${KEY}`));
    await rejectsWith(scan("text", KEY), "Could not reach Pangram.");
  });

  it("stops when the caller aborts", async () => {
    const before = new AbortController();
    before.abort();
    const fetch = mockFetch();
    await rejectsWith(scan("text", KEY, { signal: before.signal }), "Scan was cancelled.");
    expect(fetch).not.toHaveBeenCalled();

    const during = new AbortController();
    mockFetch(reply({ task_id: "t1" }), reply({ stage: "STAGE_PROCESSING" }));
    const pending = scan("text", KEY, { signal: during.signal, pollMs: 5_000 });
    setTimeout(() => during.abort(), 20);
    await rejectsWith(pending, "Scan was cancelled.");
  });

  it("gives up after the timeout", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => reply({ task_id: "t1", stage: "STAGE_PROCESSING" })));
    await rejectsWith(scan("text", KEY, { pollMs: 5, timeoutMs: 40 }), "Scan timed out.");
  });
});
