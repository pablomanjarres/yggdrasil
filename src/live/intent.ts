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

export function wantsCode(text: string) {
  return typeof text === 'string' && !NOT_CODE.test(text) && ACTIONS.some(pattern => pattern.test(text));
}
