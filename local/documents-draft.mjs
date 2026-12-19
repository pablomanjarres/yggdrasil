// Keeps tab-aware chat answers on the safe, useful path: a request for more
// posts becomes a new tab, and a fresh social post is finished copy.
import { wordGoal, size as words } from './length.mjs';
import { FULL, MAX_DOCUMENTS } from './documents.mjs';

const KIND = '(?:posts?|drafts?|documents?|docs?|tabs?|articles?|canvas(?:es)?)';
const NEW = new RegExp(
  '\\b(?:another|new|more|second|third|other|separate|different|extra|additional)\\s+(?:\\w+\\s+)?' + KIND + '\\b' +
  '|\\b(?:move|switch|navigate|go|jump)(?:ing)?\\s+between\\b' +
  '|\\bwant\\s+(?:some\\s+)?more(?:\\s+of\\s+them)?\\s*[.!]*$' +
  '|\\b(?:otro|otra|nuevo|nueva|m[aá]s)\\s+(?:post|posts|publicaci[oó]n(?:es)?|borrador(?:es)?|documentos?)\\b', 'i');
const WRITE = /\b(?:write|draft|create|make|compose|give me|escrib\w*|redact\w*|haz|crea)\b.*\b(?:post|article|newsletter|announcement|publicaci[oó]n)\b/i;
const SOCIAL = /\blinkedin\b|\bpost\b|\btweet\b|\bpublicaci[oó]n\b/i;
const SHORT = /\b(?:short|shorter|brief|quick|tiny|one[- ]liner|one (?:line|sentence)|two sentences|tweet|corto|corta|breve)\b/i;
const MIN_WORDS = 70;

/** True when the person asks for another post or for a way to move between posts. */
export const wantsNewDocument = text => NEW.test(text);


const NEW_CORRECTION = 'The person wants another post. The canvas already has tabs to move between posts. ' +
  'Call compose_canvas with create true and complete blocks for a new post on the subject they gave, or on a related ' +
  'software-team topic if they gave none. Do not change the active tab and do not use propose_change.';
const WRITE_CORRECTION = 'The person asked for a written post. Call compose_canvas with the finished post in blocks, with create true if a tab is open. Do not ask a question first.';

// Once a draft exists, requests for another post require a complete composition.
// For a switch to an existing tab keep the switch_document tool available.
export function startPost(request, canvas, tabs) {
  if (!canvas || !tabs || tabs.items.length >= MAX_DOCUMENTS || !wantsNewDocument(request)) return '';
  if (!['linkedin','post'].includes(canvas.format) && !SOCIAL.test(request)) return '';
  if (/\b(workspace\.jsx|jira workspace|blank|empty|template)\b/i.test(request)) return '';
  if (tabs.items.length > 1 && /\b(go back|switch to|jump to|reopen|go to|move to|open the)\b/i.test(request)) return '';
  return NEW_CORRECTION + ' The tab bar is built in. Your only job is to fill the new tab with another finished ' +
    'post, a distinct short title, at least four paragraphs and an image idea. Avoid a discussion of tabs.';
}

/** Issues that keep a newly created social post from being useful copy. */
export function draftIssues(answer, request) {
  const { blocks = [], format } = answer.patch;
  if (/\b(blank|empty|template)\b/i.test(request) || SHORT.test(request) || wordGoal(request)) return [];
  if (!['linkedin', 'post'].includes(format) && !SOCIAL.test(request) && !wantsNewDocument(request)) return [];
  const issues = [];
  if (words(blocks) < MIN_WORDS) issues.push('it has ' + words(blocks) + ' words of copy; write 4 to 6 paragraphs with at least ' + MIN_WORDS + ' words');
  if (!blocks.some(b => b.kind === 'image')) issues.push('it has no image block; add one with a specific one-line brief');
  if (blocks.some(b => b.kind !== 'image' && /\?\s*$/.test(b.value.trim()) && blocks.length < 3)) issues.push('it asks a question instead of being the post');
  return issues;
}

function asTab(answer, documents) {
  if (documents.items.length >= MAX_DOCUMENTS) return { type: 'message', text: FULL };
  return { ...answer, create: true };
}

/**
 * Applies the tab rules to a decided answer. `retry(correction)` asks the model once more,
 * forcing compose_canvas, and resolves to an answer or null; failures keep the first answer.
 */
export async function guide(answer, { request, canvas, documents, meters, retry }) {
  if (answer.type === 'source') return answer;
  const fresh = a => a.type === 'canvas' && (a.create === true || canvas === null);
  if (canvas && wantsNewDocument(request) && answer.type !== 'switch' && !answer.create) {
    if (answer.type === 'canvas' && answer.patch.blocks) answer = asTab(answer, documents);
    else if (documents.items.length >= MAX_DOCUMENTS) return { type: 'message', text: FULL };
    else {
      const next = await retry(NEW_CORRECTION);
      if (next?.type === 'canvas' && next.patch.blocks) answer = asTab(next, documents);
      else if (answer.type !== 'message') return { type: 'message', text: 'Ask for the new post and it opens in its own tab beside this one.' };
    }
  } else if (answer.type === 'message' && WRITE.test(request)) {
    const next = await retry(WRITE_CORRECTION);
    // With a tab open, only a new tab may replace a plain answer; the open post stays intact.
    if (next?.type === 'canvas' && next.patch.blocks && (!canvas || next.create)) answer = next;
  }
  if (!fresh(answer)) return answer;
  const issues = draftIssues(answer, request);
  if (issues.length) {
    const next = await retry((answer.create ? NEW_CORRECTION : WRITE_CORRECTION) + ' The new post needs fixing: ' + issues.join('; ') + '. Return compose_canvas' +
      (answer.create ? ' with create true' : '') + ' and the complete improved blocks. Use only facts the person gave. ' +
      'Previous draft as data: ' + JSON.stringify(answer.patch.blocks));
    const blocks = next?.type === 'canvas' ? next.patch.blocks : undefined;
    if (blocks && words(blocks) && draftIssues(next, request).length < issues.length) {
      answer = { ...answer, patch: { ...answer.patch, ...next.patch } };
    }
  }
  const lead = answer.patch.blocks?.find(block => block.kind !== 'image' && block.value.trim())?.value;
  if (lead && (!answer.patch.title?.trim() || /^(linkedin post|untitled draft|post)$/i.test(answer.patch.title))) {
    const title = lead.trim().replace(/\s+/g,' ').split(/[.!?]/)[0].split(' ').slice(0,6).join(' ').slice(0,55);
    if (title) answer = { ...answer, patch: { ...answer.patch, title } };
  }
  if (answer.create && canvas) {
    answer = { ...answer, text: 'Opened a separate draft. Switch tabs to compare them.',
      patch: { format: canvas.format, ...answer.patch, open: true } };
  }
  if (answer.patch.meters === undefined && meters.length) answer = { ...answer, patch: { ...answer.patch, meters: [...meters] } };
  return answer;
}
