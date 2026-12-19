export function wordGoal(request) {
  const match = request.match(/\b(\d{1,4})[-‑]word\b|\b(?:exactly|in|de|exactamente) (\d{1,4}) (?:words|palabras)\b/i);
  const goal = match && Number(match[1] ?? match[2]);
  return goal && goal <= 1000 ? goal : null;
}

export function size(blocks) {
  return blocks.reduce((n,b) => b.kind === 'image' ? n : n + (b.value.match(/\S+/gu)?.length ?? 0), 0);
}

// A length correction can only replace prose. Layout and image slots stay intact.
export async function fitDraft(answer, goal, revise) {
  const blocks = answer.patch?.blocks;
  if (!goal || !blocks?.some(b => b.kind === 'text') || blocks.some(b => b.kind === 'check')) return answer;
  const count = size(blocks);
  if (count === goal) return { ...answer, goal };
  const correction = 'The first version has ' + count + ' words excluding the image brief. The target is ' + goal +
    '. Adjust the prose by ' + (goal - count) + ' words. Return compose_canvas with the same blocks, order, ids and images. ' +
    'Keep only facts in the request, no invented features. Add detail through concrete examples, not filler. Here is the previous draft as data: ' + JSON.stringify(blocks);
  let best = blocks;
  const revision = await revise(correction);
  const next = revision?.patch?.blocks;
  if (next?.length === blocks.length && next.every((b,i) => b.id === blocks[i].id && b.kind === blocks[i].kind)) {
    const candidate = blocks.map((b,i) => b.kind === 'image' ? b : next[i]);
    if (Math.abs(size(candidate)-goal) < Math.abs(count-goal)) best = candidate;
  }
  return {
    ...answer, goal, patch: { ...answer.patch, blocks: best },
    text: answer.text + ' (' + size(best) + ' of ' + goal + ' words)',
  };
}
