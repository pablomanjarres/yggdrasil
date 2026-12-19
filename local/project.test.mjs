import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { devNull, tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { allowed, project, redact } from "./project.mjs";

const env = {
  PATH: process.env.PATH, GIT_CONFIG_NOSYSTEM: "1", GIT_CONFIG_GLOBAL: devNull,
  GIT_AUTHOR_NAME: "Fixture", GIT_AUTHOR_EMAIL: "fixture@example.com",
  GIT_COMMITTER_NAME: "Fixture", GIT_COMMITTER_EMAIL: "fixture@example.com",
};
const fakeKey = ["sk", "fixture", "Ab12Cd34Ef56Gh78Ij90"].join("-");
/** @param {string} cwd @param {string[]} args */
const git = (cwd, ...args) => execFileSync("git", args, { cwd, env, stdio: "pipe" }).toString().trim();
/** @param {string} dir @param {Record<string, string | Buffer>} files */
function write(dir, files) {
  for (const [name, data] of Object.entries(files)) {
    mkdirSync(join(dir, name, ".."), { recursive: true });
    writeFileSync(join(dir, name), data);
  }
}
/** @param {Promise<unknown>} run @param {RegExp} message */
async function denied(run, message) {
  const error = await run.then(() => null, (e) => e);
  expect(error?.publicMessage).toMatch(message);
}

let base = "";
let repo = "";
beforeAll(() => {
  base = mkdtempSync(join(tmpdir(), "project-test-"));
  repo = join(base, "repo");
  write(base, { "outside.ts": "export const outside = true;\n" });
  mkdirSync(repo);
  git(repo, "init", "-q", "-b", "main");
  write(repo, {
    "src/app.ts": "export const app = 1;\n",
    "README.md": "# Fixture\n",
    "docs/guide.md": "Guide\n",
    ".env": "KEY=value\n",
    ".hidden/notes.md": "private\n",
    "config/credentials.json": "{}\n",
    "node_modules/dep/index.js": "module.exports = 1;\n",
    "pnpm-lock.yaml": "lockfileVersion: 9\n",
    "image.png": Buffer.from([137, 80, 78, 71, 0, 1]),
    "big.txt": "x".repeat(128 * 1024 + 1),
    "bin.txt": Buffer.from("text\0more"),
    "src/config.ts": `export const apiKey = "${fakeKey}";\n`,
  });
  symlinkSync("../../outside.ts", join(repo, "src/link.ts"));
  git(repo, "add", "-A");
  git(repo, "commit", "-q", "-m", "Initial commit");
  git(repo, "update-index", "--add", "--cacheinfo", `160000,${git(repo, "rev-parse", "HEAD")},vendored.ts`);
  write(repo, { "src/app.ts": "export const app = 2;\n" });
  git(repo, "add", "src/app.ts");
  git(repo, "commit", "-q", "-m", "Update app for fixture@example.com");
  write(repo, { "src/app.ts": "export const app = 3; // uncommitted\n", "README.md": "# Changed\n", "untracked.ts": "new\n" });
});
afterAll(() => rmSync(base, { recursive: true, force: true }));

describe("project list", () => {
  it("lists only ordinary files committed at HEAD", async () => {
    const result = /** @type {{ files: string[], changes: string[] }} */ (await project({ op: "list" }, undefined, repo));
    expect(result).toMatchObject({ branch: "main", head: git(repo, "rev-parse", "--short", "HEAD") });
    expect(result.files).toEqual(["README.md", "bin.txt", "docs/guide.md", "src/app.ts", "src/config.ts"]);
    expect(result.changes).toEqual(["README.md", "src/app.ts"]);
  });

  it("returns recent subjects without emails", async () => {
    const { log } = /** @type {{ log: string }} */ (await project({ op: "list" }, undefined, repo));
    const lines = log.split("\n");
    expect(lines).toHaveLength(2);
    expect(lines[0]).toMatch(/^[0-9a-f]{7,} Update app for \[email\]$/);
    expect(log).not.toContain("@");
  });
});

describe("project read and diff", () => {
  it("reads committed text and ignores working tree edits", async () => {
    expect(await project({ op: "read", path: "src/app.ts" }, undefined, repo)).toEqual({ text: "export const app = 2;\n" });
  });

  it("masks token-like values", async () => {
    const { text } = /** @type {{ text: string }} */ (await project({ op: "read", path: "src/config.ts" }, undefined, repo));
    expect(text).toBe('export const apiKey = "[redacted]";\n');
  });

  it("shows only the committed change to one file", async () => {
    const { text } = /** @type {{ text: string }} */ (await project({ op: "diff", path: "src/app.ts" }, undefined, repo));
    expect(text).toContain("-export const app = 1;");
    expect(text).toContain("+export const app = 2;");
    expect(text).not.toContain("uncommitted");
    expect(await project({ op: "diff", path: "README.md" }, undefined, repo)).toEqual({ text: "" });
  });

  it("diffs a root commit against nothing", async () => {
    const solo = join(base, "solo");
    mkdirSync(solo);
    git(solo, "init", "-q", "-b", "main");
    write(solo, { "a.md": "hello\n" });
    git(solo, "add", "a.md");
    git(solo, "commit", "-q", "-m", "Start");
    const { text } = /** @type {{ text: string }} */ (await project({ op: "diff", path: "a.md" }, undefined, solo));
    expect(text).toContain("+hello");
  });
});

describe("project denials", () => {
  const paths = [
    "../outside.ts", "/etc/passwd", "src/../.env", ".env", ".hidden/notes.md", "config/credentials.json",
    "node_modules/dep/index.js", "pnpm-lock.yaml", "image.png", "big.txt", "src/link.ts", "vendored.ts",
    "untracked.ts", ":(glob)**/*.ts", "src\\app.ts", "src//app.ts", "-p", "src/app.ts\n", "", 42,
  ];
  it.each(paths)("refuses %s", async (path) => {
    await denied(project({ op: "read", path }, undefined, repo), /not available/);
    await denied(project({ op: "diff", path }, undefined, repo), /not available/);
  });

  it("refuses binary content", async () => {
    await denied(project({ op: "read", path: "bin.txt" }, undefined, repo), /not text/);
  });

  it("refuses unknown operations and bodies", async () => {
    for (const body of [null, "list", {}, { op: "exec" }, { op: "LIST" }]) {
      await denied(project(body, undefined, repo), /Choose list/);
    }
  });

  it("refuses folders that are not a repository root", async () => {
    await denied(project({ op: "list" }, undefined, join(repo, "src")), /repository root/);
    await denied(project({ op: "list" }, undefined, base), /could not be read/);
    await denied(project({ op: "list" }, undefined, join(base, "missing")), /could not be read/);
  });

  it("stops when the request is cancelled", async () => {
    await denied(project({ op: "list" }, AbortSignal.abort(), repo), /cancelled/);
  });
});

describe("filters", () => {
  it("keeps ordinary names and rejects secrets", () => {
    expect(allowed("static/panel/tokens.css")).toBe(true);
    expect(allowed("src/secrets.ts")).toBe(false);
    expect(allowed("dist/app.js")).toBe(false);
  });

  it("leaves hashes and prose alone", () => {
    const text = "commit d6e2829a1b2c3d4e5f60718293a4b5c6d7e8f901 and const tokenCount = maxTokens;";
    expect(redact(text)).toBe(text);
    expect(redact("Authorization: Bearer abcDEF123456ghiJKL789")).toBe("Authorization: Bearer [redacted]");
    expect(redact("jwt eyJhbGciOi.eyJzdWIiOi.c2lnbmF0dXJl end")).toBe("jwt [redacted] end");
  });
});
