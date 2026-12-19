import { describe, expect, it } from "vitest";
import { canvasTool } from "./canvas.mjs";
import { documentResult, documentTools, documentsPrompt, readDocuments } from "./documents.mjs";

/** @param {string} publicMessage @param {string} [code] */
const fail = (publicMessage, code) => { throw Object.assign(new Error(publicMessage), { publicMessage, code }); };
const blocks = [{ id: "p1", kind: "text", value: "Second post." }];
const canvas = { title: "First", format: "linkedin", side: "left", width: "regular", corner: "top-right", meters: [], blocks, open: true };
const uuid = "3f2b8c1e-9d4a-4f6b-8a2e-1c7d5e9f0a3b";
const docs = { active: uuid, items: [{ id: uuid, title: "First" }, { id: "b2", title: "Second" }] };
/** @param {unknown} input @param {unknown} [current] */
const read = (input, current = canvas) => readDocuments(input, current, fail);
const many = (/** @type {number} */ n) => Array.from({ length: n }, (_, i) => ({ id: `d${i}`, title: `Post ${i}` }));

describe("readDocuments", () => {
  it("keeps legacy, initial and open tabs as copies", () => {
    expect(read(undefined)).toBeUndefined();
    expect(read({ active: "", items: [] }, null)).toEqual({ active: "", items: [] });
    const copy = read(docs);
    expect(copy).toEqual(docs);
    expect(copy?.items[0]).not.toBe(docs.items[0]);
  });

  it("refuses contents, extra fields, bad ids, long titles, duplicates and inconsistent state", () => {
    const bad = [
      { ...docs, extra: 1 },
      { active: uuid, items: [{ id: uuid, title: "First", blocks }] },
      { active: "", items: [{ id: "a b", title: "x" }] },
      { active: "", items: [{ id: "x".repeat(37), title: "x" }] },
      { active: "", items: [{ id: "a", title: "x".repeat(81) }] },
      { active: "", items: [{ id: "a", title: "x\ny" }] },
      { active: "", items: [{ id: "a", title: "x" }, { id: "a", title: "y" }] },
      { active: "", items: many(13) },
      { active: "missing", items: docs.items },
      { active: 1, items: [] },
    ];
    for (const input of bad) expect(() => read(input, input.active ? canvas : null)).toThrow(/not readable/);
    expect(() => read({ active: "", items: [] }, canvas)).toThrow(/not readable/);
    expect(() => read(docs, null)).toThrow(/not readable/);
  });
});

describe("documentTools and prompt", () => {
  it("adds create to compose_canvas and a bounded switch tool for other tabs", () => {
    const tools = documentTools(canvasTool(canvas, []), docs);
    expect(tools.map((t) => t.name)).toEqual(["compose_canvas", "switch_document"]);
    expect(tools[0].input_schema.properties.create.type).toBe("boolean");
    expect(tools[1].input_schema.properties.id.enum).toEqual(["b2"]);
    expect(documentTools(canvasTool(null, []), { active: "", items: [] }).map((t) => t.name)).toEqual(["compose_canvas"]);
  });

  it("describes tabs as data and steers more posts to create", () => {
    const text = documentsPrompt(docs);
    expect(text).toContain('"title":"Second"');
    expect(text).toContain("create true");
    expect(text).toContain("never a propose_change");
    expect(documentsPrompt({ active: "d0", items: many(12) })).toContain("close a tab first");
  });
});

describe("documentResult", () => {
  /** @param {string} name @param {unknown} input @param {unknown} [current] @param {any} [tabs] */
  const result = (name, input, current = canvas, tabs = docs) => documentResult(name, input, current, [], tabs, fail);

  it("creates a new tab, revises the active one and switches", () => {
    expect(result("compose_canvas", { message: "New post.", create: true, blocks })).toEqual({
      type: "canvas", text: "New post.", patch: { blocks }, create: true,
    });
    expect(result("compose_canvas", { message: "Moved.", side: "right" })).toEqual({ type: "canvas", text: "Moved.", patch: { side: "right" } });
    expect(result("compose_canvas", { message: "First.", blocks }, null, { active: "", items: [] })).toEqual({
      type: "canvas", text: "First.", patch: { blocks },
    });
    expect(result("compose_canvas", { message: "Reopened.", blocks }, null, { active: "", items: [{ id: "a", title: "A" }] }).create).toBe(true);
    expect(result("switch_document", { id: "b2", message: " Opened Second. " })).toEqual({ type: "switch", id: "b2", text: "Opened Second." });
    expect(result("propose_change", { request: "x" })).toBeUndefined();
  });

  it("refuses invalid creates, a full tab bar and unknown switches", () => {
    expect(() => result("compose_canvas", { message: "x", create: true })).toThrow(/canvas change/);
    expect(() => result("compose_canvas", { message: "x", create: "yes", blocks })).toThrow(/canvas change/);
    expect(() => result("compose_canvas", { message: "x", create: true, blocks }, canvas, { active: "d0", items: many(12) })).toThrow(/12 tabs/);
    for (const input of [{ id: uuid, message: "x" }, { id: "zz", message: "x" }, { id: "b2" }, { id: "b2", message: "x", extra: 1 }]) {
      expect(() => result("switch_document", input)).toThrow(/not open/);
    }
  });
});
