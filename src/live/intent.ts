const ACTIONS = [
  /\b(?:change|replace|move|shrink|enlarge|restyle|redesign|make|update|rearrange)\b.{0,55}\b(?:app design|design of the app|color scheme|sidebar|composer|top ?bar|toolbar|chat (?:layout|box|input)|welcome (?:screen|page)|font|typography|theme|app layout|entire (?:app|design)|whole (?:app|design))\b/i,
  /\b(?:build|create|code|make|add)\b.{0,28}\b(?:a |my |new |interactive )+(?:\w+ ){0,4}tool\b/i,
  /\b(?:re-?design|rebuild|revamp|overhaul|restyle|re-?skin)\b.{0,40}\b(?:app|application|interface|ui|harness|layout|look)\b/i,
  /\b(?:build|create|make|add|code|design)\b.{0,40}\binteractive\b.{0,40}\b(?:tool|widget|component|app|view|panel)\b/i,
  /\b(?:build|create|make|add|code)\s+(?:me\s+)?(?:a|an)\s+(?:new\s+)?(?:(?!of\b|for\b|about\b)[\w-]+\s+){0,3}(?:widget|calculator|timer|stopwatch|tracker|dashboard|kanban|counter|converter|visuali[sz]er|planner|game)\b/i,
  /\b(?:redise[ñn]a|redise[ñn]ar|rehaz|rehacer)\b.{0,40}\b(?:app|aplicaci[oó]n|interfaz|dise[ñn]o)\b/i,
  /\b(?:crea|creá|construye|haz|hazme|agrega|añade)\b.{0,30}\b(?:herramienta interactiva|widget|calculadora|temporizador|cron[oó]metro|contador|tablero|convertidor|juego)\b/i,
  /\b(?:redesenh[ea]|redesenhar|crie|construa|fa[çc]a)\b.{0,40}\b(?:app|aplicativo|interface|ferramenta interativa|widget|calculadora)\b/i,
  /\b(?:refai[st]|refaire|redessine|cr[ée]e|construis|fais)\b.{0,40}\b(?:l'?app|application|interface|outil interactif|widget|calculatrice|minuteur)\b/i,
];
const NOT_CODE = /workspace\.jsx|\bjira\b|\bplugins?\b|\b(?:post|linkedin|tweet|blog|essay|email|paragraph|article|docs?|documentation|readme|publicaci[oó]n|correo|art[ií]culo|documentaci[oó]n)\b/i;

// Fixed palette for explicit background requests. Values are the only CSS that can come from words.
const PALETTE: Record<string, string> = {
  black: '#000000', negro: '#000000', white: '#ffffff', blanco: '#ffffff', gray: '#808080', grey: '#808080', gris: '#808080',
  charcoal: '#222222', navy: '#000080', blue: '#1d4ed8', azul: '#1d4ed8', green: '#166534', verde: '#166534',
  red: '#b91c1c', rojo: '#b91c1c', purple: '#6b21a8', pink: '#f9a8d4', orange: '#f97316', yellow: '#fde047',
  beige: '#f5f0e1', cream: '#fffdd0', teal: '#0f766e', brown: '#5b3a1e',
};
const HEX = /^#(?:[0-9a-f]{3}|[0-9a-f]{6})$/i;
const BACKGROUND = new Set(['background', 'backgrounds', 'bg', 'background-color', 'fondo']);
// Every other word must be one of these, so content, questions, other targets and compound requests stay with the model.
const FILLER = new Set([
  'make', 'change', 'set', 'turn', 'paint', 'use', 'switch', 'please', 'pls', 'can', 'could', 'would', 'you', 'i', 'said', 'want',
  'told', 'just', 'now', 'again', 'instead', 'actually', 'already', 'should', 'be', 'it', 'the', 'a', 'an', 'my', 'your', 'of',
  'to', 'into', 'in', 'for', 'color', 'colour', 'app', 'application', 'interface', 'ui', 'harness', 'screen', 'whole', 'entire',
  'all', 'so', 'ok', 'okay', 'pure', 'solid', 'plain', 'yes', 'pon', 'poner', 'ponle', 'haz', 'hazme', 'cambia', 'cambiar',
  'el', 'la', 'de', 'del', 'que', 'sea', 'en', 'quiero', 'por', 'favor', 'te', 'dije', 'ya', 'todo', 'toda',
]);
const QUESTION = new Set(['what', 'how', 'why', 'which', 'where', 'when', 'who', 'is', 'are', 'does', 'do', 'did', 'should', 'will', 'shall', 'qué', 'que', 'cómo', 'como', 'cuál']);

// Returns the normalized color for an explicit request to change only the app background, else null.
export function backgroundColor(text: string): string | null {
  if (typeof text !== 'string' || text.length > 200 || /\?\s*$/.test(text)) return null;
  const words = text.toLowerCase()
    .replace(/\b(?:ygg|yggdrasil|app)(?:'s|’s)?(?=\s|$|[.,!;:])/g, 'app')
    .split(/[\s,.!;:]+/).filter(Boolean);
  if (!words.length || QUESTION.has(words[0])) return null;
  let color: string | null = null;
  let background = false;
  for (const word of words) {
    const value = Object.hasOwn(PALETTE, word) ? PALETTE[word] : HEX.test(word) ? word : null;
    if (value) {
      if (color) return null;
      color = value.length === 4 ? '#' + [...value.slice(1)].map(c => c + c).join('') : value;
    } else if (BACKGROUND.has(word)) background = true;
    else if (!FILLER.has(word)) return null;
  }
  return background ? color : null;
}

export function wantsCode(text: string) {
  return typeof text === 'string' && (backgroundColor(text) !== null ||
    (!NOT_CODE.test(text) && ACTIONS.some(pattern => pattern.test(text))));
}
