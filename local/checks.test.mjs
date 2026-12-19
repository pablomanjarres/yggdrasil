import { fileURLToPath } from "node:url";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const calls = vi.hoisted(() => /** @type {any[]} */ ([]));
vi.mock("node:child_process", () => ({
  execFile: vi.fn((file, args, options, callback) => { calls.push({ file, args, options, callback }); }),
}));

const { runCheck } = await import("./checks.mjs");
const root = fileURLToPath(new URL("../", import.meta.url));
const fakeKey = ["sk", "fixture", "Ab12Cd34Ef56Gh78Ij90"].join("-");

/** Waits for the queued spawn, then finishes it. */
async function finish(failure, stdout = "", stderr = "") {
  await vi.waitFor(() => expect(calls.length).toBeGreaterThan(0));
  calls.at(-1).callback(failure, stdout, stderr);
}

beforeEach(() => { calls.length = 0; });
afterEach(() => { vi.unstubAllEnvs(); });

describe("runCheck", () => {
  it.each([
    ["test", "node_modules/vitest/vitest.mjs"],
    ["typecheck", "node_modules/typescript/bin/tsc"],
  ])("runs only the fixed %s command with node", async (name, script) => {
    const pending = runCheck(name);
    await finish(null, "ok");
    await pending;
    expect(calls).toHaveLength(1);
    expect(calls[0].file).toBe(process.execPath);
    expect(calls[0].args[0]).toBe(script);
    expect(calls[0].options.cwd).toBe(root);
    expect(calls[0].options.timeout).toBeGreaterThan(0);
    expect(calls[0].options.maxBuffer).toBeGreaterThan(0);
  });

  it.each([
    "lint", "test; rm -rf /", "../test", "constructor", "__proto__", "toString", "hasOwnProperty",
    "", undefined, null, 1, ["test"], { name: "test" },
  ])("rejects %j without spawning", async name => {
    await expect(runCheck(/** @type {any} */ (name))).rejects.toThrow("Unknown check");
    expect(calls).toHaveLength(0);
  });

  it("passes no caller arguments into the command", async () => {
    const pending = runCheck("test", undefined);
    await finish(null);
    await pending;
    expect(calls[0].args).toEqual(["node_modules/vitest/vitest.mjs", "run", "--maxWorkers=2"]);
  });

  it("gives the subprocess a minimal environment without secrets", async () => {
    vi.stubEnv("ANTHROPIC_API_KEY", fakeKey);
    vi.stubEnv("PANGRAM_API_KEY", fakeKey);
    vi.stubEnv("NODE_OPTIONS", "--require ./evil.js");
    const pending = runCheck("typecheck");
    await finish(null);
    await pending;
    const env = calls[0].options.env;
    expect(Object.keys(env).sort()).toEqual(["CI", "LANG", "NO_COLOR", "PATH", "TMPDIR"]);
    expect(JSON.stringify(env)).not.toContain(fakeKey);
    expect(env.CI).toBe("1");
  });

  it("forwards the abort signal", async () => {
    const controller = new AbortController();
    const pending = runCheck("test", controller.signal);
    await finish(null);
    await pending;
    expect(calls[0].options.signal).toBe(controller.signal);
  });

  it("refuses a second check while one runs, then frees the slot", async () => {
    const first = runCheck("test");
    await expect(runCheck("typecheck")).rejects.toMatchObject({
      message: "Busy", publicMessage: "A project check is already running.",
    });
    expect(calls).toHaveLength(1);
    await finish(null, "done");
    await first;
    const second = runCheck("typecheck");
    await finish(null);
    await expect(second).resolves.toMatchObject({ passed: true });
  });

  it("reports a failing check with its output", async () => {
    const pending = runCheck("test");
    await finish(Object.assign(Error("exit 1"), { code: 1 }), "1 failed", "Error: expected");
    await expect(pending).resolves.toEqual({ passed: false, output: "1 failed\nError: expected" });
  });

  it("explains an interrupted check with no output", async () => {
    const pending = runCheck("test");
    await finish(Object.assign(Error("aborted"), { name: "AbortError" }));
    await expect(pending).resolves.toEqual({ passed: false, output: "Check interrupted." });
  });

  it("says the check passed when it prints nothing", async () => {
    const pending = runCheck("typecheck");
    await finish(null);
    await expect(pending).resolves.toEqual({ passed: true, output: "Check passed." });
  });

  it("redacts secrets and the checkout path from output", async () => {
    const pending = runCheck("test");
    await finish(null, `FAIL ${root}src/a.test.ts\nkey ${fakeKey}`, `token=${fakeKey}`);
    const { output } = await pending;
    expect(output).not.toContain(fakeKey);
    expect(output).not.toContain(root);
    expect(output).toContain("FAIL src/a.test.ts");
    expect(output).toContain("[redacted]");
  });

  it("caps the output length", async () => {
    const pending = runCheck("test");
    await finish(null, "x ".repeat(20000));
    expect((await pending).output.length).toBeLessThanOrEqual(16000);
  });
});
