import { describe, expect, it, vi } from "vitest";
import { fitDraft, wordGoal } from "./length.mjs";

const photo = { id: "im", kind: "image", value: "A real screenshot of the ticket" };
const answer = (value) => ({
  type: "canvas", text: "Draft ready.",
  patch: { side: "left", blocks: [{ id: "lead", kind: "text", value }, photo] },
});

describe("verified length", () => {
  it("recognizes an explicit target without treating limits or ticket numbers as targets", () => {
    expect(wordGoal("Write a 120-word LinkedIn post")).toBe(120);
    expect(wordGoal("Resúmelo en exactamente 60 palabras")).toBe(60);
    expect(wordGoal("Under 45 words for REF-61")).toBeNull();
  });
  it("uses the measured copy and only accepts closer changes with the same structure", async () => {
    const short = answer("A post.");
    const longer = answer("A longer post.");
    longer.patch.side = "right";
    longer.patch.blocks[1] = { ...photo, value: "Replacement" };
    const revise = vi.fn().mockResolvedValue(longer);
    const result = await fitDraft(short, 3, revise);
    expect(revise).toHaveBeenCalledOnce();
    expect(result.patch).toEqual(answer("A longer post.").patch);
    expect(result.text).toContain("3 of 3");
    expect(result.goal).toBe(3);
    expect((await fitDraft(short, 3, async () => answer("Too many words in this copy."))).patch).toEqual(short.patch);
    expect((await fitDraft(short, 3, async () => null)).patch).toEqual(short.patch);
    longer.patch.blocks.pop();
    expect((await fitDraft(short, 3, revise)).patch).toEqual(short.patch);
  });
  it("skips another request for exact copy, plain chat or a layout change", async () => {
    const revise = vi.fn();
    await fitDraft(answer("Two words"), 2, revise);
    await fitDraft({ type: "message", text: "OK" }, 2, revise);
    await fitDraft({ type: "canvas", patch: { corner: "top-left" } }, 2, revise);
    expect(revise).not.toHaveBeenCalled();
  });
});
